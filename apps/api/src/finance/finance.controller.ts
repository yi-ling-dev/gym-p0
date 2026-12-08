import { Controller, Get, Query } from '@nestjs/common'
import { PrismaService } from '../prisma.service'
import { Roles } from '../common'

@Controller('finance')
@Roles('MANAGER')
export class FinanceController {
  constructor(private prisma: PrismaService) {}

  @Get('sales')
  async sales(@Query('from') from?: string, @Query('to') to?: string) {
    return this.prisma.saleOrder.findMany({
      where: from || to ? { createdAt: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } } : undefined,
      include: { member: true, product: true, operator: true },
      orderBy: { createdAt: 'desc' },
      take: 500,
    })
  }

  @Get('consumptions')
  async consumptions(@Query('from') from?: string, @Query('to') to?: string) {
    return this.prisma.consumption.findMany({
      where: from || to ? { createdAt: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } } : undefined,
      // 带上持卡会员，流水才能定位到是谁的卡被扣次
      include: { card: { include: { member: true } }, booking: true },
      orderBy: { createdAt: 'desc' },
      take: 500,
    })
  }
}
