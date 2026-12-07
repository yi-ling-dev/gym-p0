import { Module } from '@nestjs/common'
import { PrismaModule } from '../prisma.module'
import { CoachController } from './coach.controller'

@Module({
  imports: [PrismaModule],
  controllers: [CoachController],
})
export class CoachModule {}
