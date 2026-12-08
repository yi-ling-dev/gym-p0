import { Controller, Get, Post, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { Roles } from '../common'
import { AnalyticsService } from './analytics.service'

@ApiTags('经营分析')
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('overview')
  @Roles('MANAGER', 'RECEPTIONIST')
  @ApiOperation({ summary: '经营驾驶舱数据：趋势、热力图、教练负荷、流失预警' })
  overview(@Query('days') days?: string) {
    const parsed = Number(days || 30)
    return this.analytics.overview(Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 180) : 30)
  }

  @Post('rebuild')
  @Roles('MANAGER')
  @ApiOperation({ summary: '手动重算指标物化（幂等）' })
  rebuild() {
    return this.analytics.rebuildAll()
  }
}
