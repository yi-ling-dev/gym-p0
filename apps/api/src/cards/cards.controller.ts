import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common'
import { ApiTags, ApiOperation } from '@nestjs/swagger'
import { PrismaService } from '../prisma.service'
import { CurrentUser, Roles } from '../common'
import { CreateCardProductDto, IssueCardDto, RenewCardDto } from '../dto'

@ApiTags('卡务')
@Controller()
export class CardsController {
  constructor(private prisma: PrismaService) {}

  @Get('card-products')
  @Roles('MANAGER', 'RECEPTIONIST')
  async products() {
    return this.prisma.cardProduct.findMany({ where: { active: true }, orderBy: { createdAt: 'asc' } })
  }

  @Post('card-products')
  @ApiOperation({ summary: '新建卡产品' })
  @Roles('MANAGER')
  async createProduct(@Body() body: CreateCardProductDto) {
    return this.prisma.cardProduct.create({
      data: {
        name: body.name,
        type: body.type,
        price: Number(body.price),
        totalTimes: body.totalTimes ? Number(body.totalTimes) : null,
        totalSessions: body.totalSessions ? Number(body.totalSessions) : null,
        validityDays: body.validityDays ? Number(body.validityDays) : null,
      },
    })
  }

  @Get('members/:id/cards')
  @Roles('MANAGER', 'RECEPTIONIST')
  async memberCards(@Param('id') id: string) {
    return this.prisma.memberCard.findMany({
      where: { memberId: id },
      include: { product: true },
      orderBy: { createdAt: 'desc' },
    })
  }

  @Post('members/:id/cards')
  @ApiOperation({ summary: '发卡' })
  @Roles('MANAGER', 'RECEPTIONIST')
  async issueCard(@Param('id') memberId: string, @Body() body: IssueCardDto, @CurrentUser() user: any) {
    const product = await this.prisma.cardProduct.findUniqueOrThrow({ where: { id: body.productId } })
    const now = new Date()
    const validTo = product.validityDays ? new Date(now.getTime() + product.validityDays * 86400000) : null
    return this.prisma.$transaction(async (tx) => {
      const card = await tx.memberCard.create({
        data: {
          memberId,
          productId: product.id,
          type: product.type,
          status: 'ACTIVE',
          remainingTimes: product.totalTimes,
          remainingSessions: product.totalSessions,
          validFrom: now,
          validTo,
        },
      })
      await tx.saleOrder.create({
        data: { memberId, cardId: card.id, productId: product.id, amount: product.price, operatorId: user.sub },
      })
      return card
    })
  }

  @Patch('cards/:id/freeze')
  @Roles('MANAGER', 'RECEPTIONIST')
  async freeze(@Param('id') id: string) {
    const card = await this.prisma.memberCard.findUniqueOrThrow({ where: { id } })
    if (card.status !== 'ACTIVE') throw new BadRequestException('仅生效中的卡可冻结')
    return this.prisma.memberCard.update({
      where: { id },
      data: { status: 'FROZEN', frozenAt: new Date() },
    })
  }

  @Patch('cards/:id/unfreeze')
  @Roles('MANAGER', 'RECEPTIONIST')
  async unfreeze(@Param('id') id: string) {
    const card = await this.prisma.memberCard.findUniqueOrThrow({ where: { id } })
    if (card.status !== 'FROZEN') throw new BadRequestException('仅冻结中的卡可解冻')
    const days = Math.max(0, Math.ceil((Date.now() - (card.frozenAt?.getTime() ?? Date.now())) / 86400000))
    return this.prisma.memberCard.update({
      where: { id },
      data: {
        status: 'ACTIVE',
        frozenAt: null,
        frozenDays: { increment: days },
        ...(card.validTo ? { validTo: new Date(card.validTo.getTime() + days * 86400000) } : {}),
      },
    })
  }

  @Patch('cards/:id/renew')
  @ApiOperation({ summary: '续费/延期' })
  @Roles('MANAGER', 'RECEPTIONIST')
  async renew(@Param('id') id: string, @Body() body: RenewCardDto) {
    const card = await this.prisma.memberCard.findUniqueOrThrow({ where: { id } })
    const base = card.validTo && card.validTo > new Date() ? card.validTo : new Date()
    return this.prisma.memberCard.update({
      where: { id },
      data: {
        status: 'ACTIVE',
        ...(body.days ? { validTo: new Date(base.getTime() + body.days * 86400000) } : {}),
        ...(body.times ? { remainingTimes: { increment: body.times } } : {}),
        ...(body.sessions ? { remainingSessions: { increment: body.sessions } } : {}),
      },
    })
  }

  @Get('cards/expiring')
  @Roles('MANAGER', 'RECEPTIONIST')
  async expiring(@Query('days') days = '7') {
    const until = new Date(Date.now() + Number(days) * 86400000)
    return this.prisma.memberCard.findMany({
      where: { status: 'ACTIVE', validTo: { lte: until } },
      include: { member: true },
      orderBy: { validTo: 'asc' },
    })
  }
}
