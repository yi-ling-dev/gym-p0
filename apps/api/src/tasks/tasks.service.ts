import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { PrismaService } from '../prisma.service'
import { AnalyticsService } from '../analytics/analytics.service'

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name)

  constructor(private prisma: PrismaService, private readonly analytics: AnalyticsService) {}

  @Cron(CronExpression.EVERY_DAY_AT_1AM)
  async refreshAnalytics() {
    // 只重算最近 7 天，历史日期保持不动；upsert 保证幂等
    await this.analytics.materialize(new Date(Date.now() - 7 * 86400000))
  }

  @Cron(CronExpression.EVERY_HOUR)
  async expireCards() {
    const now = new Date()
    await this.prisma.memberCard.updateMany({
      where: { status: 'ACTIVE', validTo: { lte: now } },
      data: { status: 'EXPIRED' },
    })
    const soon = new Date(now.getTime() + 7 * 86400000)
    const cards = await this.prisma.memberCard.findMany({
      where: { status: 'ACTIVE', validTo: { lte: soon, gt: now } },
      select: { id: true, memberId: true, validTo: true },
    })
    // 幂等：按「卡 + 自然日」生成 bizId，同一张卡一天最多提醒一次，
    // 避免每小时扫描时对同一张卡重复轰炸（7 天窗口原本会产生约 168 条）
    const day = now.toISOString().slice(0, 10)
    let created = 0
    for (const card of cards) {
      const bizId = `CARD_EXPIRING_${card.id}_${day}`
      const exists = await this.prisma.notification.findFirst({ where: { bizId, type: 'CARD_EXPIRING' } })
      if (exists) continue
      await this.prisma.notification.create({
        data: {
          targetType: 'MEMBER', targetId: card.memberId, type: 'CARD_EXPIRING', bizId,
          title: '会员卡即将到期',
          content: `您的会员卡将于 ${card.validTo?.toISOString().slice(0, 10)} 到期，请及时续费。`,
        },
      })
      created++
    }
    this.logger.log(`到期扫描完成，扫描 ${cards.length} 张，新增 ${created} 条，幂等跳过 ${cards.length - created} 条`)
  }

  @Cron(CronExpression.EVERY_30_MINUTES)
  async markNoShows() {
    const hours = Number(process.env.NOSHOW_HOURS_AFTER || 1)
    const threshold = new Date(Date.now() - hours * 3600000)
    const bookings = await this.prisma.booking.findMany({
      where: { status: 'BOOKED', schedule: { startAt: { lte: threshold } } },
    })
    let handled = 0
    for (const b of bookings) {
      const done = await this.prisma.$transaction(async (tx) => {
        // 条件更新保证幂等：仅仍处于 BOOKED 的记录会被处理。
        // 即使任务重试或多实例并发扫描，也不会重复扣减 bookedCount / 重复发通知。
        const claimed = await tx.booking.updateMany({
          where: { id: b.id, status: 'BOOKED' },
          data: { status: 'NO_SHOW', noShowAt: new Date() },
        })
        if (claimed.count === 0) return false
        await tx.schedule.update({ where: { id: b.scheduleId }, data: { bookedCount: { decrement: 1 } } })
        // 预约时已扣次，爽约不再重复扣，仅标记不退还
        await tx.consumption.create({ data: { cardId: b.memberCardId, bookingId: b.id, type: 'NO_SHOW', amount: 0 } })
        await tx.notification.create({
          data: {
            targetType: 'MEMBER', targetId: b.memberId, type: 'NO_SHOW',
            title: '爽约记录', content: '您有一次预约未签到，已按规则扣除相应次数。',
          },
        })
        return true
      })
      if (done) handled++
    }
    this.logger.log(`爽约扫描完成，扫描 ${bookings.length} 条，实际处理 ${handled} 条（重复扫描已幂等跳过）`)
  }
}
