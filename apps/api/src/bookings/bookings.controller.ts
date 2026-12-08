import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, Param, Post, Query } from '@nestjs/common'
import { ApiTags, ApiOperation } from '@nestjs/swagger'
import { PrismaService } from '../prisma.service'
import { CurrentUser, Roles } from '../common'
import { CreateBookingDto, CheckInDto } from '../dto'
import { WaitlistService } from '../waitlist/waitlist.service'

@ApiTags('预约签到')
@Controller('bookings')
export class BookingsController {
  constructor(private prisma: PrismaService, private readonly waitlist: WaitlistService) {}

  @Get()
  async list(@Query('scheduleId') scheduleId?: string, @Query('memberId') memberId?: string, @Query('date') date?: string, @CurrentUser() user?: any) {
    return this.prisma.booking.findMany({
      where: {
        ...(scheduleId ? { scheduleId } : {}),
        ...(memberId ? { memberId } : {}),
        // 教练只能看到自己场次下的预约记录
        ...(user?.role === 'COACH' ? { schedule: { coachId: user.sub } } : {}),
        ...(date ? { schedule: { startAt: { gte: new Date(`${date}T00:00:00`), lt: new Date(`${date}T23:59:59`) } } } : {}),
      },
      include: { schedule: true, member: true, card: true },
      orderBy: { createdAt: 'desc' },
      take: 300,
    })
  }

  @Post()
  @ApiOperation({ summary: '预约（事务原子占位防超卖）' })
  @Roles('MANAGER', 'RECEPTIONIST')
  async create(@Body() body: CreateBookingDto, @CurrentUser() user: any) {
    const schedule = await this.prisma.schedule.findUniqueOrThrow({ where: { id: body.scheduleId } })
    if (schedule.status !== 'SCHEDULED') throw new BadRequestException('场次已取消')
    if (schedule.startAt <= new Date()) throw new BadRequestException('场次已开始，无法预约')

    return this.prisma.$transaction(async (tx) => {
      const card = await tx.memberCard.findUniqueOrThrow({ where: { id: body.memberCardId } })
      if (card.status !== 'ACTIVE') throw new BadRequestException('会员卡不可用')
      if (card.validTo && card.validTo <= new Date()) throw new BadRequestException('会员卡已过期')

      const dup = await tx.booking.findFirst({
        where: { scheduleId: body.scheduleId, memberId: card.memberId, status: { in: ['BOOKED', 'CHECKED_IN'] } },
      })
      if (dup) throw new ConflictException('该会员已预约此场次')

      // 原子占位：容量未满才会更新成功，避免并发超卖
      const claimed = await tx.schedule.updateMany({
        where: { id: body.scheduleId, status: 'SCHEDULED', bookedCount: { lt: schedule.capacity } },
        data: { bookedCount: { increment: 1 } },
      })
      if (claimed.count === 0) throw new ConflictException('名额已满')

      if (card.type === 'TIMES') {
        const dec = await tx.memberCard.updateMany({
          where: { id: card.id, remainingTimes: { gt: 0 } },
          data: { remainingTimes: { decrement: 1 } },
        })
        if (dec.count === 0) throw new BadRequestException('剩余次数不足')
      } else if (card.type === 'PT') {
        const dec = await tx.memberCard.updateMany({
          where: { id: card.id, remainingSessions: { gt: 0 } },
          data: { remainingSessions: { decrement: 1 } },
        })
        if (dec.count === 0) throw new BadRequestException('剩余课时不足')
      } else if (card.type === 'MONTH' || card.type === 'YEAR') {
        // 有效期卡不扣次
      } else {
        throw new BadRequestException('不支持的卡类型')
      }

      const code = Math.random().toString(36).slice(2, 10).toUpperCase()
      const booking = await tx.booking.create({
        data: {
          scheduleId: body.scheduleId,
          memberId: card.memberId,
          memberCardId: card.id,
          status: 'BOOKED',
          code,
        },
      })
      await tx.consumption.create({ data: { cardId: card.id, bookingId: booking.id, type: 'BOOK', amount: 0 } })
      await tx.notification.create({
        data: {
          targetType: 'MEMBER', targetId: card.memberId, type: 'BOOKING_OK',
          title: '预约成功', content: `已预约「${schedule.title}」，预约码 ${code}。`,
        },
      })
      return booking
    })
  }

  @Delete(':id')
  @Roles('MANAGER', 'RECEPTIONIST')
  async cancel(@Param('id') id: string) {
    return this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findUniqueOrThrow({ where: { id } })
      if (booking.status !== 'BOOKED') throw new BadRequestException('当前预约不可取消')
      const schedule = await tx.schedule.findUniqueOrThrow({ where: { id: booking.scheduleId } })
      const hours = Number(process.env.CANCEL_HOURS_BEFORE || 2)
      const inTime = schedule.startAt.getTime() - Date.now() > hours * 3600000

      await tx.booking.update({ where: { id }, data: { status: 'CANCELLED' } })
      await tx.schedule.update({ where: { id: schedule.id }, data: { bookedCount: { decrement: 1 } } })

      if (inTime) {
        const card = await tx.memberCard.findUniqueOrThrow({ where: { id: booking.memberCardId } })
        if (card.type === 'TIMES') {
          await tx.memberCard.update({ where: { id: card.id }, data: { remainingTimes: { increment: 1 } } })
        } else if (card.type === 'PT') {
          await tx.memberCard.update({ where: { id: card.id }, data: { remainingSessions: { increment: 1 } } })
        }
        await tx.consumption.create({ data: { cardId: card.id, bookingId: id, type: 'REFUND', amount: 0 } })
      }
      await tx.notification.create({
        data: {
          targetType: 'MEMBER', targetId: booking.memberId, type: 'BOOKING_CANCELLED',
          title: '预约取消', content: inTime ? `已取消「${schedule.title}」，扣次已退还。` : `已取消「${schedule.title}」，超过规定时间，扣次不退还。`,
        },
      })
      // 与取消在同一事务内补位：要么都成功，要么都回滚
      const promotion = await this.waitlist.promoteNext(tx, schedule)
      return { ok: true, refunded: inTime, promotion }
    })
  }

  @Post('check-in')
  @ApiOperation({ summary: '核销签到' })
  async checkIn(@Body() body: CheckInDto, @CurrentUser() user: any) {
    const booking = await this.prisma.booking.findUnique({ where: { code: body.code?.toUpperCase() } })
    if (!booking) throw new BadRequestException('预约码不存在')
    if (booking.status !== 'BOOKED') throw new BadRequestException('该预约已核销或已取消')
    if (user.role === 'COACH') {
      const schedule = await this.prisma.schedule.findUniqueOrThrow({ where: { id: booking.scheduleId } })
      if (schedule.coachId !== user.sub) throw new ForbiddenException('只能核销自己课程的学员')
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.booking.update({ where: { id: booking.id }, data: { status: 'CHECKED_IN', checkedInAt: new Date() } })
      await tx.checkIn.create({ data: { bookingId: booking.id, operatorId: user.sub } })
    })
    return { ok: true, memberId: booking.memberId, scheduleId: booking.scheduleId }
  }
}
