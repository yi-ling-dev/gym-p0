import { PrismaClient } from '@prisma/client'
import * as bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

async function main() {
  const hash = await bcrypt.hash('123456', 10)

  for (const [username, name, role] of [
    ['admin', '陈思远', 'MANAGER'],
    ['front', '林晓', 'RECEPTIONIST'],
    ['coach', '王磊', 'COACH'],
  ]) {
    await prisma.staff.upsert({
      where: { username },
      update: { name, role },
      create: { username, passwordHash: hash, name, role },
    })
  }

  const coach = await prisma.staff.findUniqueOrThrow({ where: { username: 'coach' } })

  await prisma.cardProduct.upsert({
    where: { id: 'seed-times' },
    update: {},
    create: { id: 'seed-times', name: '次卡 20 次', type: 'TIMES', price: 1999, totalTimes: 20, validityDays: 365 },
  })
  await prisma.cardProduct.upsert({
    where: { id: 'seed-month' },
    update: {},
    create: { id: 'seed-month', name: '月卡', type: 'MONTH', price: 399, validityDays: 30 },
  })
  await prisma.cardProduct.upsert({
    where: { id: 'seed-pt' },
    update: {},
    create: { id: 'seed-pt', name: '私教课包 10 节', type: 'PT', price: 2999, totalSessions: 10, validityDays: 180 },
  })

  const member = await prisma.member.upsert({
    where: { phone: '13800000001' },
    update: {},
    create: {
      name: '演示会员',
      phone: '13800000001',
      gender: 'FEMALE',
      emergencyName: '家属',
      emergencyPhone: '13900000001',
      healthNotes: '无特殊疾病',
    },
  })

  const existingCard = await prisma.memberCard.findFirst({ where: { memberId: member.id, type: 'TIMES' } })
  if (!existingCard) {
    const product = await prisma.cardProduct.findUniqueOrThrow({ where: { id: 'seed-times' } })
    const validTo = new Date(Date.now() + 365 * 86400000)
    const card = await prisma.memberCard.create({
      data: {
        memberId: member.id,
        productId: product.id,
        type: 'TIMES',
        status: 'ACTIVE',
        remainingTimes: 20,
        validFrom: new Date(),
        validTo,
      },
    })
    await prisma.saleOrder.create({
      data: { memberId: member.id, cardId: card.id, productId: product.id, amount: product.price, operatorId: coach.id },
    })
  }

  const template = await prisma.classTemplate.findFirst({ where: { name: '瑜伽基础' } })
  let tplId = template?.id
  if (!tplId) {
    const created = await prisma.classTemplate.create({
      data: { name: '瑜伽基础', type: 'GROUP', coachId: coach.id, coachName: coach.name, durationMin: 60, capacity: 2 },
    })
    tplId = created.id
  }

  const tomorrow = new Date(Date.now() + 86400000)
  tomorrow.setHours(10, 0, 0, 0)
  const count = await prisma.schedule.count({ where: { templateId: tplId, startAt: tomorrow } })
  if (count === 0) {
    await prisma.schedule.create({
      data: {
        templateId: tplId,
        coachId: coach.id,
        coachName: coach.name,
        title: '瑜伽基础',
        type: 'GROUP',
        startAt: tomorrow,
        endAt: new Date(tomorrow.getTime() + 60 * 60000),
        capacity: 2,
      },
    })
  }

  console.log('Seed 完成：账号 admin/front/coach 密码均为 123456')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
