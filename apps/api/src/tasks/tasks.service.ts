import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { PrismaService } from '../prisma.service'

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name)

  constructor(private prisma: PrismaService) {}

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
      select: { memberId: true, validTo: true },
    })
    for (const card of cards) {
      await this.prisma.notification.create({
        data: {
          targetType: 'MEMBER', targetId: card.memberId, type: 'CARD_EXPIRING',
          title: '会员卡即将到期',
          content: `您的会员卡将于 ${card.validTo?.toISOString().slice(0, 10)} 到期，请及时续费。`,
        },
      })
    }
    this.logger.log(`到期扫描完成，处理 ${cards.length} 张临近到期卡`)
  }

  @Cron(CronExpression.EVERY_30_MINUTES)
  async markNoShows() {
    const hours = Number(process.env.NOSHOW_HOURS_AFTER || 1)
    const threshold = new Date(Date.now() - hours * 3600000)
    const bookings = await this.prisma.booking.findMany({
      where: { status: 'BOOKED', schedule: { startAt: { lte: threshold } } },
    })
    for (const b of bookings) {
      await this.prisma.$transaction(async (tx) => {
        await tx.booking.update({ where: { id: b.id }, data: { status: 'NO_SHOW', noShowAt: new Date() } })
        await tx.schedule.update({ where: { id: b.scheduleId }, data: { bookedCount: { decrement: 1 } } })
        // 预约时已扣次，爽约不再重复扣，仅标记不退还
        await tx.consumption.create({ data: { cardId: b.memberCardId, bookingId: b.id, type: 'NO_SHOW', amount: 0 } })
        await tx.notification.create({
          data: {
            targetType: 'MEMBER', targetId: b.memberId, type: 'NO_SHOW',
            title: '爽约记录', content: '您有一次预约未签到，已按规则扣除相应次数。',
          },
        })
      })
    }
    this.logger.log(`爽约扫描完成，处理 ${bookings.length} 条`)
  }
}
