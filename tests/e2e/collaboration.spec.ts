import { randomUUID } from 'node:crypto'
import { expect, test, type Page, type WebSocketRoute } from '@playwright/test'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/prisma/client.js'
import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import * as sync from 'y-protocols/sync'
import * as Y from 'yjs'

const databaseUrl = process.env.TEST_DATABASE_URL
test.skip(
  !databaseUrl || !process.env.TEST_AUTH_EMULATOR_HOST,
  'Requires local Auth and a migrated test database',
)

const path = '/api/v1/collaboration'

async function register(page: Page, name: string) {
  const email = name + '-' + randomUUID().slice(0, 8) + '@example.test'
  await page.goto('/register')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('New password', { exact: true }).fill(randomUUID())
  const profile = page.waitForResponse(
    (res) => res.url().endsWith('/users/me') && res.ok(),
  )
  await page.getByRole('button', { name: 'Create account' }).click()
  const response = await profile
  const token = response.request().headers().authorization!.split(' ')[1]!
  const { data } = (await response.json()) as { data: { id: string } }
  await expect(page).toHaveURL(/\/dashboard$/)
  return { id: data.id, token, name: email.split('@')[0]! }
}

function status(page: Page) {
  return page.getByRole('status', { name: 'Collaboration connection' })
}

function saveStatus(page: Page) {
  return page.getByRole('status', { name: 'Save status' })
}

function count(page: Page) {
  return page.locator('[data-metric="element-count"]')
}

async function point(page: Page, x: number, y: number) {
  const canvas = await page
    .getByRole('region', { name: 'Canvas viewport' })
    .boundingBox()
  if (!canvas) throw new Error('Canvas is not available')
  return { x: canvas.x + x, y: canvas.y + y }
}

async function draw(page: Page, tool: string, x: number) {
  const start = await point(page, x, 250)
  await page.getByRole('button', { name: tool + ' tool' }).click()
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 65, start.y + 55)
  await page.mouse.up()
}

async function select(page: Page, x: number) {
  await page.getByRole('button', { name: 'Select tool' }).click()
  const pos = await point(page, x + 30, 251)
  await page.mouse.click(pos.x, pos.y)
  await expect(page.locator('[data-metric="selected-count"]')).toHaveText(
    '1 selected',
  )
}

async function controlNetwork(page: Page) {
  let active: WebSocketRoute | undefined
  let upstream: WebSocketRoute | undefined
  let blockConnections = false
  let holdUpdates = false
  let rejectUpdate = false
  const pending: Buffer[] = []
  await page.routeWebSocket('**' + path, (peer) => {
    if (blockConnections) {
      void peer.close({ code: 4000 })
      return
    }
    active = peer
    const server = peer.connectToServer()
    upstream = server
    peer.onMessage((message) => {
      if (typeof message !== 'string' && message[0] === 4) {
        if (rejectUpdate) {
          rejectUpdate = false
          const decoder = decoding.createDecoder(message)
          decoding.readVarUint(decoder)
          decoding.readVarUint(decoder)
          peer.send(
            JSON.stringify({
              type: 'save-failed',
              clientUpdateId: decoding.readVarString(decoder),
              retryable: false,
            }),
          )
          return
        }
        if (holdUpdates) {
          pending.push(message)
          return
        }
      }
      server.send(message)
    })
  })
  return {
    hold() {
      holdUpdates = true
    },
    rejectNext() {
      rejectUpdate = true
    },
    get buffered() {
      return pending.length
    },
    flush({ duplicate = false } = {}) {
      holdUpdates = false
      for (const frame of pending.splice(0)) {
        upstream!.send(frame)
        if (duplicate) upstream!.send(frame)
      }
    },
    async disconnect() {
      blockConnections = true
      await upstream?.close({ code: 4000 })
      await active?.close({ code: 4000 })
    },
    reconnect() {
      blockConnections = false
    },
  }
}

async function attemptWrite(
  page: Page,
  boardId: string,
  token: string,
  kind: boolean | 'durable',
  generation?: number,
) {
  const doc = new Y.Doc()
  const record = new Y.Map<unknown>()
  for (const [key, value] of Object.entries({
    type: 'rectangle',
    x: 0,
    y: 0,
    width: 40,
    height: 40,
    rotation: 0,
    order: 10,
  }))
    record.set(key, value)
  doc.getMap('elements').set(randomUUID(), record)
  const encoder = encoding.createEncoder()
  if (kind === 'durable') {
    encoding.writeVarUint(encoder, 4)
    encoding.writeVarUint(encoder, generation ?? 1)
    encoding.writeVarString(encoder, randomUUID())
    encoding.writeVarUint8Array(encoder, Y.encodeStateAsUpdate(doc))
  } else {
    encoding.writeVarUint(encoder, 0)
    if (kind) sync.writeSyncStep2(encoder, doc)
    else sync.writeUpdate(encoder, Y.encodeStateAsUpdate(doc))
  }
  try {
    return await page.evaluate(
      ({ boardId, token, helloId, bytes, path, generation }) =>
        new Promise<number>((resolve, reject) => {
          const url = new URL(path, location.href)
          url.protocol = 'ws:'
          const socket = new WebSocket(url)
          const timeout = setTimeout(() => {
            socket.close()
            reject(new Error('Expected the socket to reject the request'))
          }, 5000)
          socket.onopen = () =>
            socket.send(
              JSON.stringify({
                type: 'authenticate',
                version: 2,
                boardId,
                token,
                clientId: helloId,
                generation,
              }),
            )
          socket.onmessage = (event) => {
            if (
              typeof event.data === 'string' &&
              JSON.parse(event.data).type === 'ready'
            )
              socket.send(Uint8Array.from(bytes))
          }
          socket.onclose = (event) => {
            clearTimeout(timeout)
            resolve(event.code)
          }
        }),
      {
        boardId,
        token,
        helloId: doc.clientID,
        generation,
        bytes: [...encoding.toUint8Array(encoder)],
        path,
      },
    )
  } finally {
    doc.destroy()
  }
}

test('isolated editors converge through concurrent edits and reconnects with local undo and permissions', async ({
  browser,
}, testInfo) => {
  test.setTimeout(90_000)
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl! }),
  })
  const contexts = await Promise.all(
    Array.from({ length: 3 }, () =>
      browser.newContext({ viewport: { width: 1440, height: 900 } }),
    ),
  )
  const [owner, editor, viewer] = (await Promise.all(
    contexts.map((context) => context.newPage()),
  )) as [Page, Page, Page]
  const boards: string[] = []
  const users: string[] = []
  const errors: string[] = []
  for (const page of [owner, editor, viewer])
    page.on('pageerror', (error) => errors.push(error.message))
  try {
    const accounts = await Promise.all([
      register(owner, 'owner'),
      register(editor, 'editor'),
      register(viewer, 'viewer'),
    ])
    users.push(...accounts.map(({ id }) => id))
    const main = await db.board.create({
      data: {
        title: 'Shared canvas',
        ownerId: users[0]!,
        members: {
          create: [
            { userId: users[1]!, role: 'EDITOR' },
            { userId: users[2]!, role: 'VIEWER' },
          ],
        },
      },
    })
    boards.push(main.id)
    const isolated = await db.board.create({
      data: { title: 'Separate canvas', ownerId: users[0]! },
    })
    boards.push(isolated.id)

    const [ownerNetwork, editorNetwork] = await Promise.all([
      controlNetwork(owner),
      controlNetwork(editor),
    ])
    const target = '/board/' + main.id
    await owner.goto(target)
    await expect(status(owner)).toHaveText('Connected')
    await draw(owner, 'Rectangle', 240)
    await editor.goto(target)
    await expect(status(editor)).toHaveText('Connected')
    await expect(count(editor)).toHaveText('1 element')
    await expect(saveStatus(owner)).toHaveText('Saved')

    const cursor = await point(editor, 540, 180)
    await editor.mouse.move(cursor.x, cursor.y)
    await expect(
      owner.locator('[data-remote-cursor="' + accounts[1]!.name + '"]'),
    ).toBeVisible()
    await expect(
      owner.getByRole('list', { name: 'Connected users' }),
    ).toContainText(accounts[1]!.name)

    ownerNetwork.hold()
    editorNetwork.hold()
    await Promise.all([
      draw(owner, 'Ellipse', 370),
      draw(editor, 'Diamond', 500),
    ])
    await expect
      .poll(() => [ownerNetwork.buffered, editorNetwork.buffered])
      .toEqual([1, 1])
    await expect(saveStatus(owner)).toHaveText('Saving')
    ownerNetwork.flush({ duplicate: true })
    editorNetwork.flush()
    await Promise.all([
      expect(count(owner)).toHaveText('3 elements'),
      expect(count(editor)).toHaveText('3 elements'),
    ])

    await Promise.all([select(owner, 240), select(editor, 240)])
    ownerNetwork.hold()
    editorNetwork.hold()
    const width = (page: Page, value: number) =>
      page.getByRole('button', { name: value + ' pixels', exact: true })
    await Promise.all([width(owner, 4).click(), width(editor, 6).click()])
    await expect
      .poll(() => [ownerNetwork.buffered, editorNetwork.buffered])
      .toEqual([1, 1])
    ownerNetwork.flush()
    editorNetwork.flush()
    await expect
      .poll(async () => {
        const a = await width(owner, 4).getAttribute('aria-pressed')
        const b = await width(editor, 4).getAttribute('aria-pressed')
        return a === b
      })
      .toBe(true)
    const winningWidth =
      (await width(owner, 4).getAttribute('aria-pressed')) === 'true' ? 4 : 6
    await expect(width(editor, winningWidth)).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await draw(owner, 'Rectangle', 850)
    await expect(count(editor)).toHaveText('4 elements')
    await editor.keyboard.press('Delete')
    await expect(count(owner)).toHaveText('3 elements')
    await owner.getByRole('button', { name: 'Undo', exact: true }).click()
    await expect(count(editor)).toHaveText('2 elements')
    await select(editor, 500)
    await owner.getByRole('button', { name: 'Redo', exact: true }).click()
    await expect(count(editor)).toHaveText('3 elements')

    await editorNetwork.disconnect()
    await expect(status(editor)).toHaveText('Reconnecting')
    await expect(saveStatus(editor)).toHaveText('Offline')
    await expect(
      owner.getByRole('list', { name: 'Connected users' }),
    ).not.toContainText(accounts[1]!.name)
    await Promise.all([
      draw(owner, 'Rectangle', 600),
      draw(editor, 'Rectangle', 730),
    ])
    editorNetwork.reconnect()
    await expect(status(editor)).toHaveText('Connected')
    await Promise.all([
      expect(count(editor)).toHaveText('5 elements'),
      expect(count(owner)).toHaveText('5 elements'),
    ])

    await viewer.goto(target)
    await expect(status(viewer)).toHaveText('Connected')
    await expect(count(viewer)).toHaveText('5 elements')
    await expect(viewer.getByText('View only')).toBeVisible()
    await expect(
      viewer.getByRole('toolbar', { name: 'Canvas tools' }),
    ).toHaveCount(0)
    for (const step2 of [false, true, 'durable'] as const) {
      expect(
        await attemptWrite(viewer, main.id, accounts[2]!.token, step2),
      ).toBe(4003)
    }

    expect(
      await attemptWrite(viewer, main.id, accounts[2]!.token, true, 999),
    ).toBe(4004)

    const separate = await contexts[0]!.newPage()
    await separate.goto('/board/' + isolated.id)
    await expect(status(separate)).toHaveText('Connected')
    await expect(count(separate)).toHaveText('0 elements')
    await expect(
      separate.getByRole('list', { name: 'Connected users' }),
    ).not.toContainText(accounts[1]!.name)
    await draw(separate, 'Rectangle', 240)
    await expect(count(owner)).toHaveText('5 elements')
    expect(
      await attemptWrite(viewer, isolated.id, accounts[2]!.token, true),
    ).toBe(4003)

    await expect(saveStatus(owner)).toHaveText('Saved')
    await owner.reload()
    await expect(saveStatus(owner)).toHaveText('Saved')
    await expect(count(owner)).toHaveText('5 elements')
    await select(owner, 500)

    const persistedSnapshot = await db.boardSnapshot.findFirstOrThrow({
      where: { boardId: main.id },
    })
    expect(persistedSnapshot.throughSeq).toBeGreaterThan(0)
    const duplicateResponse = await owner.request.post(
      '/api/v1/boards/' + main.id + '/duplicate',
      {
        headers: { Authorization: 'Bearer ' + accounts[0]!.token },
      },
    )
    expect(duplicateResponse.status()).toBe(201)
    const duplicate = (await duplicateResponse.json()) as {
      data: { id: string }
    }
    boards.push(duplicate.data.id)
    const copy = await contexts[0]!.newPage()
    const copyNetwork = await controlNetwork(copy)
    await copy.goto('/board/' + duplicate.data.id)
    await expect(saveStatus(copy)).toHaveText('Saved')
    await expect(count(copy)).toHaveText('5 elements')
    await select(copy, 500)
    copyNetwork.rejectNext()
    await draw(copy, 'Ellipse', 1000)
    await expect(saveStatus(copy)).toHaveText('Save failed')
    await copy.reload()
    await expect(saveStatus(copy)).toHaveText('Saved')
    await expect(count(copy)).toHaveText('5 elements')

    for (const width of [1440, 375, 320]) {
      await owner.setViewportSize({ width, height: 812 })
      expect(
        await owner.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width)
      if (width !== 320)
        await owner.screenshot({
          path: testInfo.outputPath('collaboration-' + width + '.png'),
        })
    }
    await owner.setViewportSize({ width: 1440, height: 900 })
    await db.boardMember.update({
      where: { boardId_userId: { boardId: main.id, userId: users[1]! } },
      data: { role: 'VIEWER' },
    })
    await draw(editor, 'Ellipse', 920)
    await expect(status(editor)).toHaveText('Access changed')
    await expect(count(owner)).toHaveText('5 elements')
    expect(errors).toEqual([])
  } finally {
    await Promise.all(contexts.map((context) => context.close()))
    await db.boardMember.deleteMany({ where: { boardId: { in: boards } } })
    await db.boardUpdate.deleteMany({ where: { boardId: { in: boards } } })
    await db.boardSnapshot.deleteMany({ where: { boardId: { in: boards } } })
    await db.board.deleteMany({ where: { id: { in: boards } } })
    await db.user.deleteMany({ where: { id: { in: users } } })
    await db.$disconnect()
  }
})
