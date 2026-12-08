import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { AppModule } from './app.module'
import { PrismaService } from './prisma.service'
import * as bcrypt from 'bcryptjs'

export async function createTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile()
  const app = moduleRef.createNestApplication()
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }))
  await app.init()
  return app
}

/** 清空所有业务表（按外键依赖顺序） */
export async function resetDb(prisma: PrismaService) {
  await prisma.aiAuditLog.deleteMany({})
  await prisma.knowledgeChunk.deleteMany({})
  await prisma.waitlist.deleteMany({})
  await prisma.analyticsDaily.deleteMany({})
  await prisma.notification.deleteMany({})
  await prisma.consumption.deleteMany({})
  await prisma.checkIn.deleteMany({})
  await prisma.booking.deleteMany({})
  await prisma.coachLeave.deleteMany({})
  await prisma.saleOrder.deleteMany({})
  await prisma.memberCard.deleteMany({})
  await prisma.schedule.deleteMany({})
  await prisma.classTemplate.deleteMany({})
  await prisma.cardProduct.deleteMany({})
  await prisma.member.deleteMany({})
  await prisma.staff.deleteMany({})
}

/** 种入测试基础数据：三个角色账号 + 一个教练 + 若干会员与卡 */
export async function seedTestData(prisma: PrismaService) {
  const hash = bcrypt.hashSync('123456', 10)
  const admin = await prisma.staff.create({ data: { username: 'admin', passwordHash: hash, name: '店长', role: 'MANAGER' } })
  const front = await prisma.staff.create({ data: { username: 'front', passwordHash: hash, name: '前台', role: 'RECEPTIONIST' } })
  const coach = await prisma.staff.create({ data: { username: 'coach', passwordHash: hash, name: '王磊', role: 'COACH' } })

  const product = await prisma.cardProduct.create({
    data: { name: '测试次卡', type: 'TIMES', price: 1000, totalTimes: 10, validityDays: 365 },
  })
  const tpl = await prisma.classTemplate.create({
    data: { name: '测试瑜伽', type: 'GROUP', coachId: coach.id, coachName: coach.name, durationMin: 60, capacity: 20 },
  })

  // 3 个会员 + 3 张次卡（用于并发抢名额）
  const cards: string[] = []
  for (let i = 1; i <= 3; i++) {
    const member = await prisma.member.create({ data: { name: `会员${i}`, phone: `1390000000${i}` } })
    const card = await prisma.memberCard.create({
      data: {
        memberId: member.id, productId: product.id, type: 'TIMES', status: 'ACTIVE',
        remainingTimes: 10, validFrom: new Date(), validTo: new Date(Date.now() + 365 * 86400000),
      },
    })
    cards.push(card.id)
  }

  return { admin, front, coach, product, tpl, cards }
}

/** 调用登录接口拿 token */
export async function login(app: INestApplication, username: string): Promise<string> {
  const res = await request(app).post('/auth/login').send({ username, password: '123456' })
  if (res.status !== 201 && res.status !== 200) throw new Error(`登录失败: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body.token
}

import supertest from 'supertest'

/** 包装 supertest，允许直接传 INestApplication */
export const request = (app: INestApplication) => supertest(app.getHttpServer())
