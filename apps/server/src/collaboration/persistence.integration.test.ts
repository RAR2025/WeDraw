import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import {
  connect,
  createServer as createTcpServer,
  type AddressInfo,
  type Socket,
} from 'node:net'
import { PrismaClient } from '@prisma/client'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import * as sync from 'y-protocols/sync'
import WebSocket from 'ws'
import * as Y from 'yjs'
import {
  COLLABORATION_PROTOCOL_VERSION,
  COLLAB_SOCKET_PATH,
  DURABLE_UPDATE,
  SYNC,
} from '@collabdraw/shared'
import { attachCollaboration } from './server.js'
import {
  compactBoardDocument,
  loadBoardDocument,
  persistBoardUpdate,
} from './persistence.js'

const databaseUrl = process.env.TEST_DATABASE_URL
const limits = { count: 100, bytes: 1_000_000, ageMs: 60_000 }
const origin = 'http://localhost:5173'

function localEdit(doc: Y.Doc, id: string, value: string) {
  const vector = Y.encodeStateVector(doc)
  const element = new Y.Map()
  element.set('type', value)
  element.set('x', 15)
  doc.getMap('elements').set(id, element)
  return Y.encodeStateAsUpdate(doc, vector)
}

function frame(type: number, body: (encoder: encoding.Encoder) => void) {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, type)
  body(encoder)
  return encoding.toUint8Array(encoder)
}

describe.skipIf(!databaseUrl)('durable collaboration with PostgreSQL', () => {
  let db: PrismaClient
  let ownerId: string
  const uid = 'persistence:' + randomUUID()
  const boards: string[] = []
  const docs: Y.Doc[] = []
  const freshDoc = () => {
    const doc = new Y.Doc()
    docs.push(doc)
    return doc
  }

  beforeAll(async () => {
    db = new PrismaClient({ datasourceUrl: databaseUrl! })
    ownerId = (await db.user.create({ data: { firebaseUid: uid } })).id
  })
  afterAll(async () => {
    for (const doc of docs) doc.destroy()
    if (!db) return
    const where = { boardId: { in: boards } }
    try {
      await db.boardSnapshot.deleteMany({ where })
      await db.boardUpdate.deleteMany({ where })
      await db.board.deleteMany({ where: { id: { in: boards } } })
      await db.user.deleteMany({ where: { id: ownerId } })
    } finally {
      await db.$disconnect()
    }
  })
  async function board() {
    const { id } = await db.board.create({
      data: { ownerId, title: 'Persistence fixture' },
    })
    boards.push(id)
    return id
  }
  function change(boardId: string, bytes: Uint8Array) {
    return {
      boardId,
      generation: 1,
      actorId: ownerId,
      updateId: randomUUID(),
      bytes,
    }
  }
  async function restored(boardId: string) {
    const doc = freshDoc()
    const { state } = await loadBoardDocument(db, boardId, ownerId)
    Y.applyUpdate(doc, state)
    return doc.getMap('elements').toJSON()
  }

  it('loads an empty document without allocating updates or snapshots', async () => {
    const id = await board()
    expect(await restored(id)).toEqual({})
    expect(await db.boardSnapshot.count({ where: { boardId: id } })).toBe(0)
    expect(await db.boardUpdate.count({ where: { boardId: id } })).toBe(0)
  })

  it.each(['count', 'bytes'])(
    'compacts at the %s threshold and retains receipts across pruning',
    async (threshold) => {
      const id = await board()
      const original = freshDoc()
      const first = change(id, localEdit(original, 'one', 'rectangle'))
      const compact =
        threshold === 'count'
          ? { ...limits, count: 1 }
          : { ...limits, bytes: 1 }
      const results = await Promise.all([
        persistBoardUpdate(db, first, compact),
        persistBoardUpdate(db, first, compact),
      ])
      expect(results.map((result) => result.sequence)).toEqual([1, 1])
      expect(
        await db.boardSnapshot.findFirst({ where: { boardId: id } }),
      ).toMatchObject({ throughSeq: 1 })
      expect(await db.boardUpdate.count({ where: { boardId: id } })).toBe(0)
      await expect(
        persistBoardUpdate(
          db,
          { ...first, bytes: new Uint8Array([0, 0]) },
          limits,
        ),
      ).rejects.toMatchObject({ code: 'UPDATE_ID_CONFLICT' })
      await expect(
        persistBoardUpdate(db, { ...first, generation: 2 }, limits),
      ).rejects.toMatchObject({ code: 'STALE_GENERATION' })
      const second = change(id, localEdit(original, 'two', 'ellipse'))
      expect((await persistBoardUpdate(db, second, limits)).sequence).toBe(2)
      expect(await restored(id)).toEqual(original.getMap('elements').toJSON())
    },
  )

  it('serializes age-based compaction against a concurrent append', async () => {
    const id = await board()
    const original = freshDoc()
    await persistBoardUpdate(
      db,
      change(id, localEdit(original, 'one', 'rectangle')),
      limits,
    )
    const second = change(id, localEdit(original, 'two', 'ellipse'))
    let release!: () => void
    let locked!: () => void
    const acquired = new Promise<void>((resolve) => {
      locked = resolve
    })
    const barrier = new Promise<void>((resolve) => {
      release = resolve
    })
    const lock = db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM boards WHERE id = ${id}::uuid FOR UPDATE`
      locked()
      await barrier
    })
    await acquired
    const work = Promise.all([
      compactBoardDocument(db, id, new Date(Date.now() + 1000)),
      persistBoardUpdate(db, second, limits),
    ])
    release()
    await lock
    await work
    const snapshot = await db.boardSnapshot.findFirstOrThrow({
      where: { boardId: id },
    })
    expect([1, 2]).toContain(snapshot.throughSeq)
    const tail = await db.boardUpdate.findMany({ where: { boardId: id } })
    expect(tail.map(({ seq }) => seq)).toEqual(
      snapshot.throughSeq === 1 ? [2] : [],
    )
    expect(await restored(id)).toEqual(original.getMap('elements').toJSON())
  })

  it('retries a write after a PostgreSQL disconnect and reloads it through a restarted server', async () => {
    const target = new URL(databaseUrl!)
    const upstreamHost = target.hostname
    const upstreamPort = Number(target.port || 5432)
    const connections = new Set<Socket>()
    let available = true
    const proxy = createTcpServer((client) => {
      if (!available) return client.destroy()
      const upstream = connect(upstreamPort, upstreamHost)
      for (const socket of [client, upstream]) {
        connections.add(socket)
        socket.on('error', () => socket.destroy())
        socket.on('close', () => {
          connections.delete(socket)
          client.destroy()
          upstream.destroy()
        })
      }
      client.pipe(upstream).pipe(client)
    })
    proxy.listen(0, '127.0.0.1')
    await once(proxy, 'listening')
    target.hostname = '127.0.0.1'
    target.port = String((proxy.address() as AddressInfo).port)
    target.searchParams.set('connect_timeout', '1')
    const proxiedDb = new PrismaClient({ datasourceUrl: target.href })
    const id = await board()
    const original = freshDoc()
    const first = change(id, localEdit(original, 'one', 'rectangle'))

    async function start() {
      const server = createServer()
      const drain = attachCollaboration(
        server,
        {
          db: proxiedDb,
          verifyToken: async () => ({
            uid,
            sub: uid,
            aud: 'persistence-test',
            iss: 'persistence-test',
            iat: 0,
            auth_time: 0,
            exp: Date.now() / 1000 + 3600,
            firebase: { identities: {}, sign_in_provider: 'custom' },
          }),
        },
        [origin],
        limits,
      )
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      const socket = new WebSocket(
        'ws://127.0.0.1:' +
          (server.address() as AddressInfo).port +
          COLLAB_SOCKET_PATH,
        { origin },
      )
      const controls: Record<string, unknown>[] = []
      const received = freshDoc()
      let synced = false
      socket.on('message', (data, binary) => {
        if (!binary) {
          controls.push(JSON.parse(data.toString()))
          return
        }
        if (!Buffer.isBuffer(data)) return
        const decoder = decoding.createDecoder(data)
        if (decoding.readVarUint(decoder) !== SYNC) return
        const subtype = decoding.readVarUint(decoder)
        Y.applyUpdate(received, decoding.readVarUint8Array(decoder))
        if (subtype === sync.messageYjsSyncStep2) synced = true
      })
      await once(socket, 'open')
      socket.send(
        JSON.stringify({
          type: 'authenticate',
          version: COLLABORATION_PROTOCOL_VERSION,
          boardId: id,
          token: 'fixture',
          clientId: received.clientID,
          generation: 1,
        }),
      )
      await expect
        .poll(() => controls.some(({ type }) => type === 'ready'))
        .toBe(true)
      socket.send(
        frame(SYNC, (encoder) => sync.writeSyncStep1(encoder, received)),
      )
      await expect.poll(() => synced).toBe(true)
      return {
        controls,
        received,
        send() {
          socket.send(
            frame(DURABLE_UPDATE, (encoder) => {
              encoding.writeVarUint(encoder, 1)
              encoding.writeVarString(encoder, first.updateId)
              encoding.writeVarUint8Array(encoder, first.bytes)
            }),
          )
        },
        async stop() {
          await drain()
          await new Promise<void>((resolve) => server.close(() => resolve()))
        },
      }
    }

    let running: Awaited<ReturnType<typeof start>> | undefined
    try {
      running = await start()
      available = false
      for (const socket of connections) socket.destroy()
      running.send()
      await expect
        .poll(
          () => running!.controls.find(({ type }) => type === 'save-failed'),
          { timeout: 7000 },
        )
        .toMatchObject({ retryable: true, clientUpdateId: first.updateId })
      expect(
        running.controls.some(({ type }) => type === 'durable-receipt'),
      ).toBe(false)
      available = true
      running.send()
      await expect
        .poll(() =>
          running!.controls.find(({ type }) => type === 'durable-receipt'),
        )
        .toMatchObject({ sequence: 1, clientUpdateId: first.updateId })
      await running.stop()
      running = await start()
      await expect
        .poll(() => running!.received.getMap('elements').toJSON())
        .toEqual(original.getMap('elements').toJSON())
      running.send()
      await expect
        .poll(() =>
          running!.controls.find(({ type }) => type === 'durable-receipt'),
        )
        .toMatchObject({ sequence: 1, clientUpdateId: first.updateId })
    } finally {
      await running?.stop()
      await proxiedDb.$disconnect()
      for (const socket of connections) socket.destroy()
      await new Promise<void>((resolve) => proxy.close(() => resolve()))
    }
  }, 20_000)
})
