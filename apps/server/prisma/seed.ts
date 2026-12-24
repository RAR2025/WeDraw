import { createPrismaClient } from '../src/database/prisma.js'

if (process.env.NODE_ENV === 'production') {
  throw new Error('Development fixtures cannot be seeded in production')
}

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required to seed development fixtures')
}

const prisma = createPrismaClient(databaseUrl)
const boardId = '53d825f5-f8a7-4d3b-ad14-6b564f81b6e2'
const commentId = 'ac082553-b278-4267-ac27-292595ea4b5f'

try {
  await prisma.$transaction(async (tx) => {
    const owner = await tx.user.upsert({
      where: { firebaseUid: 'seed:owner' },
      update: {},
      create: {
        firebaseUid: 'seed:owner',
        displayName: 'Demo owner',
        email: 'owner@example.test',
      },
    })
    const editor = await tx.user.upsert({
      where: { firebaseUid: 'seed:editor' },
      update: {},
      create: {
        firebaseUid: 'seed:editor',
        displayName: 'Demo editor',
        email: 'editor@example.test',
      },
    })
    const viewer = await tx.user.upsert({
      where: { firebaseUid: 'seed:viewer' },
      update: {},
      create: {
        firebaseUid: 'seed:viewer',
        displayName: 'Demo viewer',
        email: 'viewer@example.test',
      },
    })
    await tx.board.upsert({
      where: { id: boardId },
      update: {},
      create: {
        id: boardId,
        ownerId: owner.id,
        title: 'WeDraw demo board',
      },
    })
    for (const [userId, role] of [
      [editor.id, 'EDITOR'],
      [viewer.id, 'VIEWER'],
    ] as const) {
      await tx.boardMember.upsert({
        where: { boardId_userId: { boardId, userId } },
        update: {},
        create: { boardId, userId, role },
      })
    }
    await tx.comment.upsert({
      where: { id: commentId },
      update: {},
      create: {
        id: commentId,
        boardId,
        authorId: editor.id,
        anchorX: 80,
        anchorY: 120,
        body: 'Add ideas for the next planning session here.',
      },
    })
  })
  console.info('Development fixtures are ready.')
} finally {
  await prisma.$disconnect()
}
