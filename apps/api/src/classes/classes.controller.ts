import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common'
import { ApiTags, ApiOperation } from '@nestjs/swagger'
import { PrismaService } from '../prisma.service'
import { CurrentUser, Roles } from '../common'
import { CreateTemplateDto, CreateScheduleDto } from '../dto'

@ApiTags('课程排期')
@Controller()
export class ClassesController {
  constructor(private prisma: PrismaService) {}

  @Get('class-templates')
  async templates() {
    return this.prisma.classTemplate.findMany({ where: { active: true }, orderBy: { createdAt: 'asc' } })
  }

  @Post('class-templates')
  @ApiOperation({ summary: '新建课程模板' })
  @Roles('MANAGER')
  async createTemplate(@Body() body: CreateTemplateDto) {
    return this.prisma.classTemplate.create({
      data: {
        name: body.name,
        type: body.type || 'GROUP',
        coachId: body.coachId,
        coachName: body.coachName,
        durationMin: Number(body.durationMin || 60),
        capacity: Number(body.capacity || 20),
      },
    })
  }

  @Get('schedules')
  async schedules(@Query('from') from?: string, @Query('to') to?: string, @CurrentUser() user?: any) {
    return this.prisma.schedule.findMany({
      where: {
        status: 'SCHEDULED',
        // 教练只能看到店长排给自己的课
        ...(user?.role === 'COACH' ? { coachId: user.sub } : {}),
        ...(from || to
          ? {
              startAt: {
                ...(from ? { gte: new Date(from) } : {}),
                ...(to ? { lte: new Date(to) } : {}),
              },
            }
          : {}),
      },
      include: { leaves: true },
      orderBy: { startAt: 'asc' },
      take: 300,
    })
  }

  @Post('schedules')
  @ApiOperation({ summary: '排课（新增场次）' })
  @Roles('MANAGER')
  async createSchedule(@Body() body: CreateScheduleDto) {
    const tpl = await this.prisma.classTemplate.findUniqueOrThrow({ where: { id: body.templateId } })
    const startAt = new Date(body.startAt)
    const endAt = new Date(startAt.getTime() + tpl.durationMin * 60000)
    return this.prisma.schedule.create({
      data: {
        templateId: tpl.id,
        coachId: tpl.coachId,
        coachName: tpl.coachName,
        title: tpl.name,
        type: tpl.type,
        startAt,
        endAt,
        capacity: Number(body.capacity || tpl.capacity),
      },
    })
  }

  @Patch('schedules/:id/cancel')
  @Roles('MANAGER')
  async cancelSchedule(@Param('id') id: string) {
    const schedule = await this.prisma.schedule.findUniqueOrThrow({ where: { id } })
    if (schedule.status !== 'SCHEDULED') throw new BadRequestException('场次已取消')
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.schedule.update({ where: { id }, data: { status: 'CANCELLED' } })
      const bookings = await tx.booking.findMany({ where: { scheduleId: id, status: 'BOOKED' } })
      for (const b of bookings) {
        await tx.booking.update({ where: { id: b.id }, data: { status: 'CANCELLED' } })
        await this.refund(tx, b.memberCardId, b.id)
        await tx.notification.create({
          data: {
            targetType: 'MEMBER', targetId: b.memberId, type: 'CLASS_CANCELLED',
            title: '课程取消', content: `您预约的「${schedule.title}」已取消，已退还扣次。`,
          },
        })
      }
      return updated
    })
  }

  private async refund(tx: any, cardId: string, bookingId: string) {
    const card = await tx.memberCard.findUniqueOrThrow({ where: { id: cardId } })
    if (card.type === 'TIMES') {
      await tx.memberCard.update({ where: { id: cardId }, data: { remainingTimes: { increment: 1 } } })
    } else if (card.type === 'PT') {
      await tx.memberCard.update({ where: { id: cardId }, data: { remainingSessions: { increment: 1 } } })
    }
    await tx.consumption.create({ data: { cardId, bookingId, type: 'REFUND', amount: 0 } })
  }
}
