import { Controller, Get, Param, Patch, Query } from '@nestjs/common'
import { PrismaService } from '../prisma.service'

@Controller('notifications')
export class NotificationsController {
  constructor(private prisma: PrismaService) {}

  @Get()
  async list(@Query('targetId') targetId?: string, @Query('unreadOnly') unreadOnly?: string) {
    return this.prisma.notification.findMany({
      where: { ...(targetId ? { targetId } : {}), ...(unreadOnly === '1' ? { read: false } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
  }

  @Patch(':id/read')
  async read(@Param('id') id: string) {
    return this.prisma.notification.update({ where: { id }, data: { read: true } })
  }

  @Patch('read-all')
  async readAll(@Query('targetId') targetId?: string) {
    return this.prisma.notification.updateMany({ where: { targetId, read: false }, data: { read: true } })
  }
}
