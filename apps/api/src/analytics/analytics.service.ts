import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma.service'

const DAY = 86400000

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function num(value: unknown): number {
  if (typeof value === 'number') return value
  if (value && typeof value === 'object' && 'toNumber' in value) {
    return Number((value as { toNumber: () => number }).toNumber())
  }
  return Number(value ?? 0)
}

type Bucket = {
  revenue: number
  newMembers: number
  activeMembers: number
  bookings: number
  checkIns: number
  noShows: number
  cancellations: number
  capacity: number
  booked: number
}

function emptyBucket(): Bucket {
  return {
    revenue: 0, newMembers: 0, activeMembers: 0, bookings: 0,
    checkIns: 0, noShows: 0, cancellations: 0, capacity: 0, booked: 0,
  }
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name)

  constructor(private prisma: PrismaService) {}

  /** 幂等物化：按自然日 upsert，重复执行不会产生重复数据。since 用于限制重算范围。 */
  async materialize(since?: Date): Promise<number> {
    const filter = since ? { gte: since } : {}
    const [orders, members, bookings, checkIns, schedules, cards] = await Promise.all([
      this.prisma.saleOrder.findMany({ where: { createdAt: filter } }),
      this.prisma.member.findMany({ where: { createdAt: filter } }),
      this.prisma.booking.findMany({
        where: { createdAt: filter },
        include: { schedule: true },
      }),
      this.prisma.checkIn.findMany({ where: { at: filter } }),
      this.prisma.schedule.findMany({ where: { startAt: filter } }),
      this.prisma.memberCard.findMany(),
    ])

    const buckets = new Map<string, Bucket>()
    const bucketOf = (key: string) => {
      let bucket = buckets.get(key)
      if (!bucket) {
        bucket = emptyBucket()
        buckets.set(key, bucket)
      }
      return bucket
    }

    for (const order of orders) {
      bucketOf(dayKey(order.createdAt)).revenue += num(order.amount)
    }
    for (const member of members) {
      bucketOf(dayKey(member.createdAt)).newMembers += 1
    }
    for (const booking of bookings) {
      bucketOf(dayKey(booking.createdAt)).bookings += 1
      if (booking.status === 'NO_SHOW' && booking.noShowAt) {
        bucketOf(dayKey(booking.noShowAt)).noShows += 1
      }
      if (booking.status === 'CANCELLED') {
        bucketOf(dayKey(booking.schedule.startAt)).cancellations += 1
      }
    }
    for (const checkIn of checkIns) {
      bucketOf(dayKey(checkIn.at)).checkIns += 1
    }
    for (const schedule of schedules) {
      const bucket = bucketOf(dayKey(schedule.startAt))
      bucket.capacity += schedule.capacity
      bucket.booked += schedule.bookedCount
    }

    // 有效会员按当天在有效期内的卡去重，属于口径定义的一部分
    for (const [date, bucket] of buckets) {
      const start = new Date(`${date}T00:00:00.000Z`)
      const end = new Date(`${date}T23:59:59.999Z`)
      const memberIds = new Set<string>()
      for (const card of cards) {
        if (card.validFrom > end) continue
        if (card.validTo && card.validTo < start) continue
        memberIds.add(card.memberId)
      }
      bucket.activeMembers = memberIds.size
    }

    for (const [date, bucket] of buckets) {
      await this.prisma.analyticsDaily.upsert({
        where: { date },
        update: { ...bucket, revenue: bucket.revenue },
        create: { date, ...bucket, revenue: bucket.revenue },
      })
    }
    this.logger.log(`指标物化完成，更新 ${buckets.size} 天`)
    return buckets.size
  }

  async overview(days = 30) {
    const since = new Date(Date.now() - days * DAY)
    // 只统计到今天，物化任务会把未来排期也写入聚合表，趋势图不应显示未来日期
    const dateRange = { gte: dayKey(since), lte: dayKey(new Date()) }
    let daily = await this.prisma.analyticsDaily.findMany({
      where: { date: dateRange },
      orderBy: { date: 'asc' },
    })
    if (!daily.length) {
      await this.materialize(since)
      daily = await this.prisma.analyticsDaily.findMany({
        where: { date: dateRange },
        orderBy: { date: 'asc' },
      })
    }

    const [schedules, bookings, churn] = await Promise.all([
      this.prisma.schedule.findMany({
        where: { startAt: { gte: new Date(Date.now() - 180 * DAY) } },
      }),
      this.prisma.booking.findMany({
        where: { createdAt: { gte: since } },
        include: { schedule: true },
      }),
      this.churnRisk(),
    ])

    const heatMap = new Map<string, { day: number; hour: number; booked: number; capacity: number; count: number }>()
    for (const schedule of schedules) {
      const day = schedule.startAt.getUTCDay()
      const hour = schedule.startAt.getUTCHours()
      const key = `${day}-${hour}`
      const cell = heatMap.get(key) || { day, hour, booked: 0, capacity: 0, count: 0 }
      cell.booked += schedule.bookedCount
      cell.capacity += schedule.capacity
      cell.count += 1
      heatMap.set(key, cell)
    }
    const heatmap = [...heatMap.values()].map((cell) => ({
      ...cell,
      rate: cell.capacity ? Math.round((cell.booked / cell.capacity) * 100) : 0,
    }))

    const coachMap = new Map<string, { coachId: string; coachName: string; sessions: number; booked: number; capacity: number; checkIns: number; noShows: number }>()
    for (const schedule of schedules) {
      const entry = coachMap.get(schedule.coachId) || {
        coachId: schedule.coachId,
        coachName: schedule.coachName,
        sessions: 0, booked: 0, capacity: 0, checkIns: 0, noShows: 0,
      }
      entry.sessions += 1
      entry.booked += schedule.bookedCount
      entry.capacity += schedule.capacity
      coachMap.set(schedule.coachId, entry)
    }
    for (const booking of bookings) {
      const entry = coachMap.get(booking.schedule.coachId)
      if (!entry) continue
      if (booking.status === 'CHECKED_IN') entry.checkIns += 1
      if (booking.status === 'NO_SHOW') entry.noShows += 1
    }
    const coaches = [...coachMap.values()]
      .map((entry) => ({ ...entry, rate: entry.capacity ? Math.round((entry.booked / entry.capacity) * 100) : 0 }))
      .sort((a, b) => b.sessions - a.sessions)

    const totals = daily.reduce(
      (acc, row) => ({
        revenue: acc.revenue + num(row.revenue),
        newMembers: acc.newMembers + row.newMembers,
        bookings: acc.bookings + row.bookings,
        checkIns: acc.checkIns + row.checkIns,
        noShows: acc.noShows + row.noShows,
        cancellations: acc.cancellations + row.cancellations,
      }),
      { revenue: 0, newMembers: 0, bookings: 0, checkIns: 0, noShows: 0, cancellations: 0 },
    )
    const attendanceRate = totals.bookings ? Math.round((totals.checkIns / totals.bookings) * 100) : 0
    const noShowRate = totals.bookings ? Math.round((totals.noShows / totals.bookings) * 100) : 0

    return {
      days,
      daily: daily.map((row) => ({
        date: row.date,
        revenue: num(row.revenue),
        newMembers: row.newMembers,
        activeMembers: row.activeMembers,
        bookings: row.bookings,
        checkIns: row.checkIns,
        noShows: row.noShows,
        cancellations: row.cancellations,
        rate: row.capacity ? Math.round((row.booked / row.capacity) * 100) : 0,
      })),
      heatmap,
      coaches,
      churn,
      totals: { ...totals, attendanceRate, noShowRate },
    }
  }

  /** 流失风险：规则打分，分数与原因同时返回，前台可直接跟进 */
  async churnRisk() {
    const members = await this.prisma.member.findMany({
      include: {
        cards: true,
        bookings: { include: { schedule: true } },
      },
    })
    const now = Date.now()
    return members
      .map((member) => {
        let score = 0
        const reasons: string[] = []
        const visits = member.bookings
          .filter((booking) => booking.status === 'CHECKED_IN' && booking.checkedInAt)
          .map((booking) => booking.checkedInAt!.getTime())
        const lastVisit = visits.length ? Math.max(...visits) : member.createdAt.getTime()
        const idleDays = Math.floor((now - lastVisit) / DAY)
        if (idleDays > 30) {
          score += 40
          reasons.push(`已 ${idleDays} 天未到店`)
        } else if (idleDays > 14) {
          score += 20
          reasons.push(`已 ${idleDays} 天未到店`)
        }
        const activeCards = member.cards.filter(
          (card) => card.status === 'ACTIVE' && (!card.validTo || card.validTo.getTime() > now),
        )
        if (!activeCards.length) {
          score += 30
          reasons.push('暂无有效会员卡')
        }
        const timesCards = activeCards.filter((card) => card.type === 'TIMES')
        if (timesCards.length && timesCards.every((card) => (card.remainingTimes ?? 0) <= 2)) {
          score += 15
          reasons.push('剩余次数不足 3 次')
        }
        const noShows = member.bookings.filter((booking) => booking.status === 'NO_SHOW').length
        if (noShows > 0) {
          score += 10
          reasons.push(`有 ${noShows} 次爽约记录`)
        }
        return {
          memberId: member.id,
          name: member.name,
          phone: member.phone,
          score,
          idleDays,
          reasons,
        }
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 20)
  }

  /** 受限问数：只返回预定义指标，不执行模型生成的任意 SQL */
  async metricValue(key: string, days = 30) {
    const since = new Date(Date.now() - days * DAY)
    const rows = await this.prisma.analyticsDaily.findMany({
      where: { date: { gte: dayKey(since), lte: dayKey(new Date()) } },
      orderBy: { date: 'asc' },
    })
    const sum = (pick: (row: (typeof rows)[number]) => number) => rows.reduce((acc, row) => acc + pick(row), 0)
    const bookings = sum((row) => row.bookings)

    switch (key) {
      case 'revenue':
        return { key, label: '累计营收', value: sum((row) => num(row.revenue)), unit: '元' }
      case 'newMembers':
        return { key, label: '新增会员', value: sum((row) => row.newMembers), unit: '人' }
      case 'bookings':
        return { key, label: '预约人次', value: bookings, unit: '人次' }
      case 'checkIns':
        return { key, label: '签到人次', value: sum((row) => row.checkIns), unit: '人次' }
      case 'attendanceRate':
        return {
          key, label: '到课率',
          value: bookings ? Math.round((sum((row) => row.checkIns) / bookings) * 100) : 0,
          unit: '%',
        }
      case 'noShowRate':
        return {
          key, label: '爽约率',
          value: bookings ? Math.round((sum((row) => row.noShows) / bookings) * 100) : 0,
          unit: '%',
        }
      case 'churnRisk':
        return { key, label: '流失预警会员', value: (await this.churnRisk()).length, unit: '人' }
      default:
        return null
    }
  }

  async rebuildAll() {
    return this.materialize()
  }
}
