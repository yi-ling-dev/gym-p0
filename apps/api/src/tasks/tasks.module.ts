import { Module } from '@nestjs/common'
import { TasksService } from './tasks.service'
import { AnalyticsModule } from '../analytics/analytics.module'

@Module({ imports: [AnalyticsModule], providers: [TasksService] })
export class TasksModule {}
