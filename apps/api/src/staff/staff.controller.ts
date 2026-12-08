import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, Patch, Post, Query } from '@nestjs/common'
import { ApiTags, ApiOperation } from '@nestjs/swagger'
import * as bcrypt from 'bcryptjs'
import { PrismaService } from '../prisma.service'
import { CurrentUser, Roles } from '../common'
import { CreateStaffDto, UpdateStaffDto, ResetPasswordDto } from '../dto'

const ALLOWED_ROLES = ['MANAGER', 'RECEPTIONIST', 'COACH']

@ApiTags('员工账号')
@Controller('staff')
@Roles('MANAGER')
export class StaffController {
  constructor(private prisma: PrismaService) {}

  private safe(staff: any) {
    const { passwordHash, ...rest } = staff
    return rest
  }

  @Get()
  async list(@Query('includeInactive') includeInactive?: string) {
    const list = await this.prisma.staff.findMany({
      where: includeInactive === '1' ? undefined : { active: true },
      orderBy: { createdAt: 'asc' },
    })
    return list.map((s) => this.safe(s))
  }

  @Post()
  @ApiOperation({ summary: '创建员工账号' })
  async create(@Body() body: CreateStaffDto) {
    const { username, password, name, role, phone } = body
    if (!username || !password || !name) {
      throw new BadRequestException('账号、密码、姓名为必填项')
    }
    if (password.length < 6) {
      throw new BadRequestException('密码至少 6 位')
    }
    if (role && !ALLOWED_ROLES.includes(role)) {
      throw new BadRequestException('角色无效')
    }
    const exists = await this.prisma.staff.findUnique({ where: { username } })
    if (exists) throw new BadRequestException('该账号已存在')

    const staff = await this.prisma.staff.create({
      data: {
        username,
        passwordHash: bcrypt.hashSync(password, 10),
        name,
        role: role || 'RECEPTIONIST',
        phone: phone || null,
      },
    })
    return this.safe(staff)
  }

  @Patch(':id')
  @ApiOperation({ summary: '编辑员工账号' })
  async update(@Param('id') id: string, @Body() body: UpdateStaffDto, @CurrentUser() user: any) {
    const target = await this.prisma.staff.findUnique({ where: { id } })
    if (!target) throw new BadRequestException('员工不存在')

    // 禁止把自己降级或停用，避免把自己锁在门外
    if (target.id === user.sub) {
      if (body.active === false) throw new ForbiddenException('不能停用自己')
      if (body.role && body.role !== 'MANAGER') throw new ForbiddenException('不能降级自己')
    }
    if (body.role && !ALLOWED_ROLES.includes(body.role)) {
      throw new BadRequestException('角色无效')
    }

    const staff = await this.prisma.staff.update({
      where: { id },
      data: {
        ...(body.name ? { name: body.name } : {}),
        ...(body.role ? { role: body.role } : {}),
        ...(body.phone !== undefined ? { phone: body.phone || null } : {}),
        ...(body.active !== undefined ? { active: body.active } : {}),
      },
    })
    return this.safe(staff)
  }

  @Patch(':id/password')
  @ApiOperation({ summary: '重置密码' })
  async resetPassword(@Param('id') id: string, @Body() body: ResetPasswordDto) {
    if (!body.password || body.password.length < 6) {
      throw new BadRequestException('密码至少 6 位')
    }
    await this.prisma.staff.update({
      where: { id },
      data: { passwordHash: bcrypt.hashSync(body.password, 10) },
    })
    return { success: true }
  }
}
