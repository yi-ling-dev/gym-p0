import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../prisma.service'
import { CreateWaitlistDto } from '../dto'

@Injectable()
export class WaitlistService {
  constructor(private prisma: PrismaService) {}

  async list(scheduleId?: string) {
    return this.prisma.waitlist.findMany({
      where: {
        ...(scheduleId ? { scheduleId } : {}),
        status: 'WAITING',
      },
      include: { member: true, schedule: true },
      orderBy: { createdAt: 'asc' },
      take: 200,
    })
  }

  async join(body: CreateWaitlistDto) {
    const schedule = await this.prisma.schedule.findUniqueOrThrow({ where: { id: body.scheduleId } })
    if (schedule.status !== 'SCHEDULED') throw new BadRequestException('场次已取消')
    if (schedule.startAt <= new Date()) throw new BadRequestException('场次已开始，无法候补')
    if (schedule.bookedCount < schedule.capacity) throw new BadRequestException('当前还有空位，请直接预约')

    const card = await this.prisma.memberCard.findUniqueOrThrow({ where: { id: body.memberCardId } })
    if (card.status !== 'ACTIVE') throw new BadRequestException('会员卡不可用')
    if (card.validTo && card.validTo <= new Date()) throw new BadRequestException('会员卡已过期')

    const duplicate = await this.prisma.waitlist.findFirst({
      where: { scheduleId: body.scheduleId, memberId: card.memberId, status: 'WAITING' },
    })
    if (duplicate) throw new ConflictException('该会员已在此场次的候补队列中')

    const entry = await this.prisma.waitlist.create({
      data: { scheduleId: body.scheduleId, memberId: card.memberId, memberCardId: card.id },
      include: { member: true, schedule: true },
    })
    await this.prisma.notification.create({
      data: {
        targetType: 'MEMBER', targetId: card.memberId, type: 'WAITLIST_JOIN',
        title: '候补排队成功',
        content: `「${schedule.title}」当前已满，已为您加入候补。有空位时会自动通知并占位。`,
      },
    })
    return entry
  }

  async cancel(id: string) {
    const entry = await this.prisma.waitlist.findUnique({ where: { id } })
    if (!entry) throw new NotFoundException('候补记录不存在')
    if (entry.status !== 'WAITING') throw new BadRequestException('该候补已处理，无法取消')
    await this.prisma.waitlist.update({ where: { id }, data: { status: 'CANCELLED' } })
    return { ok: true }
  }

  /**
   * 取消预约后自动补位。必须在调用方的事务内执行，
   * 通过条件更新保证并发下不会超卖。
   */
  async promoteNext(tx: any, schedule: any) {
    const candidates = await tx.waitlist.findMany({
      where: { scheduleId: schedule.id, status: 'WAITING' },
      orderBy: { createdAt: 'asc' },
      take: 10,
    })

    for (const entry of candidates) {
      const existing = await tx.booking.findFirst({
        where: {
          scheduleId: schedule.id,
          memberId: entry.memberId,
          status: { in: ['BOOKED', 'CHECKED_IN'] },
        },
      })
      if (existing) {
        await tx.waitlist.update({ where: { id: entry.id }, data: { status: 'CANCELLED' } })
        continue
      }

      const card = await tx.memberCard.findUnique({ where: { id: entry.memberCardId } })
      const usable =
        card &&
        card.status === 'ACTIVE' &&
        (!card.validTo || card.validTo > new Date()) &&
        (card.type === 'MONTH' || card.type === 'YEAR' ||
          (card.type === 'TIMES' && (card.remainingTimes ?? 0) > 0) ||
          (card.type === 'PT' && (card.remainingSessions ?? 0) > 0))
      if (!usable) {
        await tx.waitlist.update({ where: { id: entry.id }, data: { status: 'EXPIRED' } })
        continue
      }

      // 容量条件更新：只有真的还有空位才会成功
      const claimed = await tx.schedule.updateMany({
        where: { id: schedule.id, status: 'SCHEDULED', bookedCount: { lt: schedule.capacity } },
        data: { bookedCount: { increment: 1 } },
      })
      if (claimed.count === 0) break

      if (card.type === 'TIMES') {
        await tx.memberCard.update({
          where: { id: card.id },
          data: { remainingTimes: { decrement: 1 } },
        })
      } else if (card.type === 'PT') {
        await tx.memberCard.update({
          where: { id: card.id },
          data: { remainingSessions: { decrement: 1 } },
        })
      }

      const code = `W${Math.random().toString(36).slice(2, 9).toUpperCase()}`
      await tx.booking.create({
        data: {
          scheduleId: schedule.id,
          memberId: entry.memberId,
          memberCardId: card.id,
          status: 'BOOKED',
          code,
        },
      })
      await tx.waitlist.update({
        where: { id: entry.id },
        data: { status: 'PROMOTED', promotedAt: new Date() },
      })
      await tx.consumption.create({ data: { cardId: card.id, type: 'BOOK', amount: 0 } })
      await tx.notification.create({
        data: {
          targetType: 'MEMBER', targetId: entry.memberId, type: 'WAITLIST_PROMOTED',
          title: '候补成功',
          content: `您候补的「${schedule.title}」已有空位，已自动为您预约，预约码 ${code}。`,
        },
      })
      return { promoted: true, memberId: entry.memberId, code }
    }
    return { promoted: false }
  }
}
