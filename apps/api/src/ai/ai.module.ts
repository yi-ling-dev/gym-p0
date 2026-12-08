import { Module } from '@nestjs/common'
import { AnalyticsModule } from '../analytics/analytics.module'
import { AiService } from './ai.service'
import { AiController } from './ai.controller'
import { createAiProvider } from './ai-provider'

@Module({
  imports: [AnalyticsModule],
  controllers: [AiController],
  providers: [AiService, { provide: 'AI_PROVIDER', useFactory: createAiProvider }],
  exports: [AiService],
})
export class AiModule {}
