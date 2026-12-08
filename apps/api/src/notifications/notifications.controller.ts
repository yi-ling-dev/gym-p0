import { Controller, ForbiddenException, Get, Param, Patch, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { PrismaService } from '../prisma.service'
import { CurrentUser } from '../common'

@ApiTags('站内通知')
@Controller('notifications')
export class NotificationsController {
  constructor(private prisma: PrismaService) {}

  // 可见范围完全由后端根据 JWT 身份判定，前端零信任：
  // - 会员事件通知（预约/到期/爽约等）全店可见
  // - 员工专属通知（targetType=STAFF，如请假申请/审批结果）仅本人可见
  private visibleWhere(userId: string) {
    return {
      OR: [
        { targetType: { not: 'STAFF' } },
        { targetType: 'STAFF', targetId: userId },
      ],
    }
  }

  @Get()
  @ApiOperation({ summary: '获取当前用户可见通知（忽略前端传入的 targetId）' })
  async list(@CurrentUser() user: any, @Query('unreadOnly') unreadOnly?: string) {
    return this.prisma.notification.findMany({
      where: {
        ...this.visibleWhere(user.sub),
        ...(unreadOnly === '1' ? { read: false } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
  }

  @Patch(':id/read')
  @ApiOperation({ summary: '标记单条通知已读（仅本人可见的通知）' })
  async read(@Param('id') id: string, @CurrentUser() user: any) {
    const result = await this.prisma.notification.updateMany({
      where: { id, ...this.visibleWhere(user.sub) },
      data: { read: true },
    })
    if (result.count === 0) throw new ForbiddenException('无权操作该通知')
    return { ok: true, count: result.count }
  }

  @Patch('read-all')
  @ApiOperation({ summary: '将当前用户全部可见未读通知标为已读' })
  async readAll(@CurrentUser() user: any) {
    return this.prisma.notification.updateMany({
      where: { ...this.visibleWhere(user.sub), read: false },
      data: { read: true },
    })
  }
}
