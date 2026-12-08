import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Param, Patch, Post, Query } from '@nestjs/common'
import { ApiTags, ApiOperation } from '@nestjs/swagger'
import { PrismaService } from '../prisma.service'
import { CurrentUser, Roles } from '../common'
import { RequestLeaveDto, ReviewLeaveDto } from '../dto'

@ApiTags('教练工作台')
@Controller('coach')
export class CoachController {
  constructor(private prisma: PrismaService) {}

  // 我的课表：只看店长排给自己的场次
  @Get('schedules')
  @Roles('COACH')
  async mySchedules(@CurrentUser() user: any, @Query('from') from?: string, @Query('to') to?: string) {
    return this.prisma.schedule.findMany({
      where: {
        coachId: user.sub,
        ...(from || to ? { startAt: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } } : {}),
      },
      include: { leaves: true, bookings: { select: { id: true, status: true } } },
      orderBy: { startAt: 'asc' },
      take: 300,
    })
  }

  // 出勤点名：教练只看自己场次下的学员，且脱敏（不含健康备注/紧急联系人）
  @Get('students')
  @Roles('COACH')
  async students(@CurrentUser() user: any, @Query('scheduleId') scheduleId?: string) {
    return this.prisma.booking.findMany({
      where: {
        schedule: { coachId: user.sub },
        ...(scheduleId ? { scheduleId } : {}),
      },
      include: {
        schedule: { select: { id: true, title: true, startAt: true, endAt: true } },
        member: { select: { id: true, name: true, phone: true } },
        card: { select: { type: true } },
      },
      orderBy: { schedule: { startAt: 'asc' } },
      take: 500,
    })
  }

  // 按学员记录出勤（签到）
  @Post('attendance/:bookingId/check-in')
  @Roles('COACH')
  async checkIn(@Param('bookingId') bookingId: string, @CurrentUser() user: any) {
    const booking = await this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId } })
    const schedule = await this.prisma.schedule.findUniqueOrThrow({ where: { id: booking.scheduleId } })
    if (schedule.coachId !== user.sub) throw new ForbiddenException('只能给自己课程的学员签到')
    if (booking.status !== 'BOOKED') throw new BadRequestException('该学员已签到或预约已取消')
    return this.prisma.$transaction(async (tx) => {
      await tx.booking.update({ where: { id: bookingId }, data: { status: 'CHECKED_IN', checkedInAt: new Date() } })
      await tx.checkIn.create({ data: { bookingId, operatorId: user.sub } })
      return { ok: true }
    })
  }

  // 标记缺席（不重复扣次，预约时已扣）
  @Post('attendance/:bookingId/no-show')
  @Roles('COACH')
  async markNoShow(@Param('bookingId') bookingId: string, @CurrentUser() user: any) {
    const booking = await this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId } })
    const schedule = await this.prisma.schedule.findUniqueOrThrow({ where: { id: booking.scheduleId } })
    if (schedule.coachId !== user.sub) throw new ForbiddenException('只能记录自己课程的学员')
    if (booking.status !== 'BOOKED') throw new BadRequestException('仅已预约未签到的学员可标记缺席')
    return this.prisma.booking.update({ where: { id: bookingId }, data: { status: 'NO_SHOW', noShowAt: new Date() } })
  }

  // 教练请假：落库 + 通知店长
  @Post('leaves')
  @Roles('COACH')
  @ApiOperation({ summary: '提交请假申请' })
  async requestLeave(@Body() body: RequestLeaveDto, @CurrentUser() user: any) {
    const schedule = await this.prisma.schedule.findUniqueOrThrow({ where: { id: body.scheduleId } })
    if (schedule.coachId !== user.sub) throw new ForbiddenException('只能对自己的课程请假')
    if (schedule.status !== 'SCHEDULED') throw new BadRequestException('该场次已取消')
    if (!body.reason?.trim()) throw new BadRequestException('请填写请假原因')
    const dup = await this.prisma.coachLeave.findFirst({
      where: { scheduleId: body.scheduleId, coachId: user.sub, status: 'PENDING' },
    })
    if (dup) throw new ConflictException('该场次已提交请假申请')

    return this.prisma.$transaction(async (tx) => {
      const leave = await tx.coachLeave.create({
        data: { coachId: user.sub, coachName: user.name, scheduleId: body.scheduleId, reason: body.reason.trim() },
      })
      const managers = await tx.staff.findMany({ where: { role: 'MANAGER', active: true } })
      for (const m of managers) {
        await tx.notification.create({
          data: {
            targetType: 'STAFF', targetId: m.id, type: 'COACH_LEAVE', bizId: leave.id,
            title: '教练请假申请',
            content: `${user.name} 教练申请「${schedule.title}」（${schedule.startAt.toLocaleString('zh-CN')}）请假，原因：${body.reason.trim()}`,
          },
        })
      }
      return leave
    })
  }

  @Get('leaves')
  @Roles('COACH')
  async myLeaves(@CurrentUser() user: any) {
    return this.prisma.coachLeave.findMany({
      where: { coachId: user.sub },
      include: { schedule: { select: { title: true, startAt: true, status: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
  }

  // 店长查看全部请假申请
  @Get('leaves/all')
  @Roles('MANAGER')
  async allLeaves() {
    return this.prisma.coachLeave.findMany({
      include: { schedule: { select: { title: true, startAt: true, status: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
  }

  // 店长审批请假（批准时联动场次：取消课程、退还学员扣次、逐个通知）
  @Patch('leaves/:id/review')
  @Roles('MANAGER')
  @ApiOperation({ summary: '审批请假（店长），批准时自动取消该场次并退还学员' })
  async reviewLeave(@Param('id') id: string, @Body() body: ReviewLeaveDto, @CurrentUser() user: any) {
    return this.prisma.$transaction(async (tx) => {
      const leave = await tx.coachLeave.findUniqueOrThrow({
        where: { id },
        include: { schedule: true },
      })
      if (leave.status !== 'PENDING') throw new BadRequestException('该请假申请已处理')

      const updated = await tx.coachLeave.update({
        where: { id },
        data: { status: body.approve ? 'APPROVED' : 'REJECTED' },
      })

      // 店长已处理：把对应的「教练请假申请」通知标为已读（含全部店长）
      await tx.notification.updateMany({
        where: { type: 'COACH_LEAVE', bizId: id, read: false },
        data: { read: true },
      })
      // 审批结果通知教练本人
      await tx.notification.create({
        data: {
          targetType: 'STAFF', targetId: leave.coachId, type: 'LEAVE_REVIEW', bizId: leave.id,
          title: body.approve ? '请假已批准' : '请假未批准',
          content: `你申请的「${leave.schedule.title}」请假已${body.approve ? '批准' : '未批准'}。`,
        },
      })

      // 批准请假 → 业务联动：场次取消，已预约学员全部退次并通知（体现业务闭环而非只改状态）
      let affectedBookings = 0
      if (body.approve && leave.schedule.status === 'SCHEDULED') {
        const bookings = await tx.booking.findMany({
          where: { scheduleId: leave.scheduleId, status: { in: ['BOOKED', 'CHECKED_IN'] } },
        })
        await tx.schedule.update({
          where: { id: leave.scheduleId },
          data: { status: 'CANCELLED', bookedCount: 0 },
        })
        for (const b of bookings) {
          if (b.status === 'BOOKED') {
            await tx.booking.update({ where: { id: b.id }, data: { status: 'CANCELLED' } })
            const card = await tx.memberCard.findUniqueOrThrow({ where: { id: b.memberCardId } })
            if (card.type === 'TIMES') {
              await tx.memberCard.update({ where: { id: card.id }, data: { remainingTimes: { increment: 1 } } })
            } else if (card.type === 'PT') {
              await tx.memberCard.update({ where: { id: card.id }, data: { remainingSessions: { increment: 1 } } })
            }
            await tx.consumption.create({ data: { cardId: card.id, bookingId: b.id, type: 'REFUND', amount: 0 } })
          }
          await tx.notification.create({
            data: {
              targetType: 'MEMBER', targetId: b.memberId, type: 'CLASS_CANCELLED', bizId: leave.id,
              title: '课程取消通知',
              content: `您预约的「${leave.schedule.title}」（${leave.schedule.startAt.toLocaleString('zh-CN')}）因教练请假已取消，${b.status === 'BOOKED' ? '预约扣次已退还' : '如需协助请联系前台'}。`,
            },
          })
          affectedBookings++
        }
      }

      return { ...updated, affectedBookings }
    })
  }

  // 店长取消请假（教练撤回）
  @Patch('leaves/:id/withdraw')
  @Roles('COACH')
  async withdrawLeave(@Param('id') id: string, @CurrentUser() user: any) {
    const leave = await this.prisma.coachLeave.findUniqueOrThrow({ where: { id } })
    if (leave.coachId !== user.sub) throw new ForbiddenException('只能撤回自己的请假')
    if (leave.status !== 'PENDING') throw new BadRequestException('已处理的请假不可撤回')
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.coachLeave.update({ where: { id }, data: { status: 'WITHDRAWN' } })
      // 教练已撤回：对应申请通知不再需要处理，标记已读
      await tx.notification.updateMany({
        where: { type: 'COACH_LEAVE', bizId: id, read: false },
        data: { read: true },
      })
      return updated
    })
  }
}
