import { Body, Controller, Get, Post, Request, SetMetadata, UnauthorizedException } from '@nestjs/common'
import { ApiTags, ApiOperation, ApiBody } from '@nestjs/swagger'
import { PrismaService } from '../prisma.service'
import { LoginDto } from '../dto'
import * as bcrypt from 'bcryptjs'
import * as jwt from 'jsonwebtoken'

@ApiTags('认证')
@Controller('auth')
export class AuthController {
  constructor(private prisma: PrismaService) {}

  @Post('login')
  @ApiOperation({ summary: '登录' })
  @SetMetadata('public', true)
  async login(@Body() body: LoginDto) {
    const staff = await this.prisma.staff.findUnique({ where: { username: body.username } })
    if (!staff || !staff.active || !(await bcrypt.compare(body.password, staff.passwordHash))) {
      throw new UnauthorizedException('用户名或密码错误')
    }
    const token = jwt.sign(
      { sub: staff.id, username: staff.username, role: staff.role, name: staff.name },
      process.env.JWT_SECRET || 'dev-only-secret-change-me',
      { expiresIn: '12h' },
    )
    return { token, user: { id: staff.id, username: staff.username, name: staff.name, role: staff.role } }
  }

  @Get('me')
  me(@Request() req: any) {
    return req.user
  }
}
