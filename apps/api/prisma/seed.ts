import { PrismaClient } from '@prisma/client'
import * as bcrypt from 'bcryptjs'
import { AnalyticsService } from '../src/analytics/analytics.service'
import { DEFAULT_KNOWLEDGE } from '../src/ai/knowledge'
import { hashEmbedding } from '../src/ai/embedding'

const prisma = new PrismaClient()
const DAY = 86400000
const HISTORY_DAYS = 180
const MEMBER_COUNT = 60

// 固定种子的伪随机数，保证重复 seed 得到同一批演示数据
let randomState = 20261208
function rand() {
  randomState = (randomState * 1664525 + 1013904223) % 4294967296
  return randomState / 4294967296
}
function pick<T>(items: T[]): T {
  return items[Math.floor(rand() * items.length)]
}
function pad(n: number, width = 3) {
  return String(n).padStart(width, '0')
}
function utcDay(offset: number) {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset))
}

async function clearGeneratedData() {
  const where = { id: { startsWith: 'seed-' } }
  await prisma.aiAuditLog.deleteMany({ where })
  await prisma.knowledgeChunk.deleteMany({ where })
  await prisma.waitlist.deleteMany({ where })
  await prisma.notification.deleteMany({ where })
  await prisma.consumption.deleteMany({ where })
  await prisma.checkIn.deleteMany({ where })
  await prisma.booking.deleteMany({ where })
  await prisma.coachLeave.deleteMany({ where })
  await prisma.saleOrder.deleteMany({ where })
  await prisma.memberCard.deleteMany({ where })
  await prisma.schedule.deleteMany({ where })
  await prisma.classTemplate.deleteMany({ where })
  await prisma.member.deleteMany({ where })
}

async function main() {
  randomState = 20261208
  await clearGeneratedData()
  const hash = await bcrypt.hash('123456', 10)

  const accounts: Array<[string, string, string]> = [
    ['admin', '陈思远', 'MANAGER'],
    ['front', '林晓', 'RECEPTIONIST'],
    ['coach', '王磊', 'COACH'],
    ['coach-li', '李娜', 'COACH'],
    ['coach-zhang', '张强', 'COACH'],
  ]
  for (const [username, name, role] of accounts) {
    await prisma.staff.upsert({
      where: { username },
      update: { name, role },
      create: { username, passwordHash: hash, name, role },
    })
  }
  const admin = await prisma.staff.findUniqueOrThrow({ where: { username: 'admin' } })
  const front = await prisma.staff.findUniqueOrThrow({ where: { username: 'front' } })
  const coaches = await Promise.all(
    ['coach', 'coach-li', 'coach-zhang'].map((username) =>
      prisma.staff.findUniqueOrThrow({ where: { username } }),
    ),
  )

  const products = [
    { id: 'seed-times', name: '次卡 20 次', type: 'TIMES', price: 1999, totalTimes: 20, validityDays: 365 },
    { id: 'seed-month', name: '月卡', type: 'MONTH', price: 399, validityDays: 30 },
    { id: 'seed-quarter', name: '季卡', type: 'MONTH', price: 999, validityDays: 90 },
    { id: 'seed-year', name: '年卡', type: 'YEAR', price: 2999, validityDays: 365 },
    { id: 'seed-pt', name: '私教课包 10 节', type: 'PT', price: 2999, totalSessions: 10, validityDays: 180 },
  ]
  for (const product of products) {
    await prisma.cardProduct.upsert({
      where: { id: product.id },
      update: {},
      create: product,
    })
  }

  const templates = [
    { name: '瑜伽基础', type: 'GROUP', capacity: 16 },
    { name: '力量训练', type: 'GROUP', capacity: 12 },
    { name: '动感单车', type: 'GROUP', capacity: 20 },
    { name: '普拉提塑形', type: 'GROUP', capacity: 14 },
    { name: 'HIIT 燃脂', type: 'GROUP', capacity: 12 },
  ]
  for (let i = 0; i < templates.length; i++) {
    const coach = coaches[i % coaches.length]
    await prisma.classTemplate.upsert({
      where: { id: `seed-tpl-${i + 1}` },
      update: {},
      create: {
        id: `seed-tpl-${i + 1}`,
        name: templates[i].name,
        type: templates[i].type,
        coachId: coach.id,
        coachName: coach.name,
        durationMin: 60,
        capacity: templates[i].capacity,
      },
    })
  }

  const surnames = ['王', '李', '张', '刘', '陈', '杨', '赵', '黄', '周', '吴', '徐', '孙']
  const givenNames = ['子涵', '思远', '雨桐', '浩然', '欣怡', '明轩', '嘉宁', '一鸣', '若曦', '博文', '语嫣', '晨曦']
  const members: any[] = []
  const cards: any[] = []
  const orders: any[] = []

  for (let i = 1; i <= MEMBER_COUNT; i++) {
    const createdAt = new Date(utcDay(-HISTORY_DAYS + Math.floor((i / MEMBER_COUNT) * (HISTORY_DAYS - 5))).getTime() + Math.floor(rand() * DAY))
    const member = {
      id: `seed-member-${pad(i)}`,
      name: `${pick(surnames)}${pick(givenNames)}`,
      phone: `139${pad(10000000 + i, 8)}`,
      gender: i % 2 ? 'FEMALE' : 'MALE',
      status: i % 17 === 0 ? 'INACTIVE' : 'ACTIVE',
      createdAt,
      healthNotes: i % 9 === 0 ? '膝关节旧伤，避免高强度跳跃' : null,
    }
    members.push(member)

    const productCount = i % 5 === 0 ? 2 : 1
    for (let j = 0; j < productCount; j++) {
      const product = products[(i + j * 2) % products.length]
      const validFrom = new Date(createdAt.getTime() + (j + 1) * DAY)
      const expired = (i + j) % 9 === 0
      const validTo = expired
        ? new Date(Date.now() - (5 + (i % 20)) * DAY)
        : new Date(validFrom.getTime() + product.validityDays * DAY)
      const initialTimes = product.totalTimes ? product.totalTimes + Math.floor(rand() * 10) : null
      const initialSessions = product.totalSessions ? product.totalSessions + Math.floor(rand() * 4) : null
      cards.push({
        id: `seed-card-${pad(i)}-${j}`,
        memberId: member.id,
        productId: product.id,
        type: product.type,
        status: expired ? 'EXPIRED' : 'ACTIVE',
        remainingTimes: initialTimes,
        remainingSessions: initialSessions,
        validFrom,
        validTo,
        createdAt: validFrom,
      })
      orders.push({
        id: `seed-order-${pad(i)}-${j}`,
        memberId: member.id,
        cardId: `seed-card-${pad(i)}-${j}`,
        productId: product.id,
        amount: product.price,
        operatorId: front.id,
        createdAt: validFrom,
      })
    }
  }
  await prisma.member.createMany({ data: members as any })
  await prisma.memberCard.createMany({ data: cards as any })
  await prisma.saleOrder.createMany({ data: orders as any })

  const schedules: any[] = []
  const bookings: any[] = []
  const checkIns: any[] = []
  const consumptions: any[] = []
  const usedTimes = new Map<string, number>()
  let bookingSeq = 0

  const slots = [7, 10, 14, 19]
  for (let offset = -HISTORY_DAYS + 1; offset <= 14; offset++) {
    const date = utcDay(offset)
    const weekday = date.getUTCDay()
    const weekend = weekday === 0 || weekday === 6
    for (let s = 0; s < slots.length; s++) {
      const count = weekend ? 2 : 1
      for (let k = 0; k < count; k++) {
        const tplIndex = (Math.abs(offset) + s * 2 + k) % templates.length
        const tpl = templates[tplIndex]
        const coach = coaches[tplIndex % coaches.length]
        const scheduleId = `seed-sched-${offset + HISTORY_DAYS}-${s}-${k}`
        const startAt = new Date(date.getTime() + slots[s] * 3600000)
        const schedule = {
          id: scheduleId,
          templateId: `seed-tpl-${tplIndex + 1}`,
          coachId: coach.id,
          coachName: coach.name,
          title: tpl.name,
          type: 'GROUP',
          startAt,
          endAt: new Date(startAt.getTime() + 3600000),
          capacity: tpl.capacity,
          bookedCount: 0,
          createdAt: new Date(startAt.getTime() - 14 * DAY),
        }

        const isFuture = startAt.getTime() > Date.now()
        // 近期到店率下降，制造流失信号；周末更热门
        const recentFactor = offset > -30 ? 0.5 : 1
        const fillRate = (weekend ? 0.68 : 0.48) * recentFactor * (0.7 + rand() * 0.6)
        const wanted = Math.max(0, Math.min(schedule.capacity, Math.round(schedule.capacity * fillRate)))
        const eligible = cards.filter((card) => card.validFrom <= startAt && (!card.validTo || card.validTo >= startAt))
        const chosen: any[] = []
        const pool = [...eligible]
        while (chosen.length < wanted && pool.length) {
          const index = Math.floor(rand() * pool.length)
          chosen.push(pool.splice(index, 1)[0])
        }

        let activeCount = 0
        for (const card of chosen) {
          bookingSeq++
          const code = `SEED${pad(bookingSeq, 5)}`
          let status = 'CHECKED_IN'
          if (isFuture) status = 'BOOKED'
          else {
            const roll = rand()
            if (roll < 0.14) status = 'CANCELLED'
            else if (roll < 0.24) status = 'NO_SHOW'
          }
          if (status === 'BOOKED' || status === 'CHECKED_IN') activeCount++
          const bookingId = `seed-booking-${pad(bookingSeq, 5)}`
          bookings.push({
            id: bookingId,
            scheduleId,
            memberId: card.memberId,
            memberCardId: card.id,
            status,
            code,
            createdAt: new Date(startAt.getTime() - (2 + rand() * 10) * DAY),
            checkedInAt: status === 'CHECKED_IN' ? new Date(startAt.getTime() + 8 * 60000) : null,
            noShowAt: status === 'NO_SHOW' ? new Date(startAt.getTime() + 70 * 60000) : null,
          })
          if (status === 'CHECKED_IN') {
            checkIns.push({
              id: `seed-checkin-${pad(bookingSeq, 5)}`,
              bookingId,
              operatorId: front.id,
              at: new Date(startAt.getTime() + 8 * 60000),
            })
          }
          if (status !== 'CANCELLED') {
            consumptions.push({
              id: `seed-consumption-${pad(bookingSeq, 5)}`,
              cardId: card.id,
              bookingId,
              type: status === 'NO_SHOW' ? 'NO_SHOW' : 'BOOK',
              amount: 0,
              createdAt: new Date(startAt.getTime() - 2 * DAY),
            })
            usedTimes.set(card.id, (usedTimes.get(card.id) || 0) + 1)
          }
        }
        schedule.bookedCount = activeCount
        schedules.push(schedule)
      }
    }
  }

  await prisma.schedule.createMany({ data: schedules as any })
  for (let i = 0; i < bookings.length; i += 500) {
    await prisma.booking.createMany({ data: bookings.slice(i, i + 500) as any })
  }
  for (let i = 0; i < consumptions.length; i += 500) {
    await prisma.consumption.createMany({ data: consumptions.slice(i, i + 500) as any })
  }
  for (let i = 0; i < checkIns.length; i += 500) {
    await prisma.checkIn.createMany({ data: checkIns.slice(i, i + 500) as any })
  }

  // 把已消耗次数回写到次卡/私教卡，保证页面剩余次数与历史一致
  for (const card of cards) {
    const used = usedTimes.get(card.id) || 0
    if (card.type === 'TIMES') {
      card.remainingTimes = Math.max(0, (card.remainingTimes ?? 0) - used)
    } else if (card.type === 'PT') {
      card.remainingSessions = Math.max(0, (card.remainingSessions ?? 0) - used)
    }
    await prisma.memberCard.update({
      where: { id: card.id },
      data: { remainingTimes: card.remainingTimes, remainingSessions: card.remainingSessions },
    })
  }

  const notifications = [
    ['CARD_EXPIRING', '会员卡即将到期', '您的会员卡将于 7 天后到期，请及时续费。'],
    ['BOOKING_OK', '预约成功', '您已成功预约明天的瑜伽基础课程。'],
    ['WAITLIST_PROMOTED', '候补成功', '您候补的动感单车课程已有空位，已自动预约。'],
    ['NO_SHOW', '爽约记录', '您有一次预约未签到，已按规则扣除相应次数。'],
  ]
  for (let i = 0; i < notifications.length; i++) {
    const [type, title, content] = notifications[i]
    await prisma.notification.create({
      data: {
        id: `seed-notification-${i + 1}`,
        targetType: 'MEMBER',
        targetId: `seed-member-${pad(i + 1)}`,
        type,
        title,
        content,
        read: i % 3 === 0,
        createdAt: new Date(Date.now() - i * 3600000),
      },
    })
  }

  const vectors = DEFAULT_KNOWLEDGE.map((item) => hashEmbedding(`${item.title} ${item.content}`))
  for (let i = 0; i < DEFAULT_KNOWLEDGE.length; i++) {
    await prisma.knowledgeChunk.create({
      data: {
        id: `seed-kb-${pad(i + 1)}`,
        ...DEFAULT_KNOWLEDGE[i],
        embedding: JSON.stringify(vectors[i]),
      },
    })
  }

  const analytics = new AnalyticsService(prisma as any)
  const days = await analytics.materialize()
  const counts = {
    members: await prisma.member.count(),
    cards: await prisma.memberCard.count(),
    schedules: await prisma.schedule.count(),
    bookings: await prisma.booking.count(),
    checkIns: await prisma.checkIn.count(),
    analyticsDays: days,
  }
  console.log('Seed 完成：账号 admin/front/coach 密码均为 123456')
  console.log('演示数据:', JSON.stringify(counts))
  void admin
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
