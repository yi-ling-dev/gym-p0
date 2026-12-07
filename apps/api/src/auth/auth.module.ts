import { Module } from '@nestjs/common'
import { JwtAuthGuard, RolesGuard } from '../common'
import { APP_GUARD } from '@nestjs/core'
import { AuthController } from './auth.controller'

@Module({
  controllers: [AuthController],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AuthModule {}
