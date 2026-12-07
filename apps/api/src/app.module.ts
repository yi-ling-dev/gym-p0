import { Module } from '@nestjs/common'
import { ScheduleModule } from '@nestjs/schedule'
import { PrismaModule } from './prisma.module'
import { AuthModule } from './auth/auth.module'
import { MembersModule } from './members/members.module'
import { CardsModule } from './cards/cards.module'
import { ClassesModule } from './classes/classes.module'
import { BookingsModule } from './bookings/bookings.module'
import { NotificationsModule } from './notifications/notifications.module'
import { TasksModule } from './tasks/tasks.module'
import { FinanceModule } from './finance/finance.module'
import { StaffModule } from './staff/staff.module'
import { CoachModule } from './coach/coach.module'

@Module({
  imports: [PrismaModule, ScheduleModule.forRoot(), AuthModule, MembersModule, CardsModule, ClassesModule, BookingsModule, NotificationsModule, TasksModule, FinanceModule, StaffModule, CoachModule],
})
export class AppModule {}
