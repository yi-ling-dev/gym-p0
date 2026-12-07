import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common'
import { PrismaService } from '../prisma.service'
import { Roles } from '../common'

@Controller('members')
export class MembersController {
  constructor(private prisma: PrismaService) {}

  @Get()
  @Roles('MANAGER', 'RECEPTIONIST')
  async list(@Query('q') q?: string) {
    return this.prisma.member.findMany({
      where: q ? { OR: [{ name: { contains: q } }, { phone: { contains: q } }] } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { cards: true },
    })
  }

  @Get(':id')
  @Roles('MANAGER', 'RECEPTIONIST')
  async detail(@Param('id') id: string) {
    return this.prisma.member.findUniqueOrThrow({
      where: { id },
      include: { cards: { include: { product: true } }, bookings: { include: { schedule: true }, orderBy: { createdAt: 'desc' }, take: 50 } },
    })
  }

  @Post()
  @Roles('MANAGER', 'RECEPTIONIST')
  async create(@Body() body: any) {
    return this.prisma.member.create({
      data: {
        name: body.name,
        phone: body.phone,
        gender: body.gender || null,
        birthDate: body.birthDate ? new Date(body.birthDate) : null,
        emergencyName: body.emergencyName || null,
        emergencyPhone: body.emergencyPhone || null,
        healthNotes: body.healthNotes || null,
      },
    })
  }

  @Patch(':id')
  @Roles('MANAGER', 'RECEPTIONIST')
  async update(@Param('id') id: string, @Body() body: any) {
    const { name, gender, birthDate, emergencyName, emergencyPhone, healthNotes, status } = body
    return this.prisma.member.update({
      where: { id },
      data: {
        name, gender, emergencyName, emergencyPhone, healthNotes, status,
        ...(birthDate ? { birthDate: new Date(birthDate) } : {}),
      },
    })
  }
}
