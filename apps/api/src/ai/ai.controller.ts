import { Body, Controller, Get, Post } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { CurrentUser, Roles } from '../common'
import { AskAiDto, QueryAiDto } from '../dto'
import { AiService } from './ai.service'

@ApiTags('AI 助手')
@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Get('knowledge')
  @Roles('MANAGER', 'RECEPTIONIST')
  listKnowledge() {
    return this.ai.listKnowledge()
  }

  @Post('rebuild-knowledge')
  @Roles('MANAGER')
  @ApiOperation({ summary: '重建知识库索引（幂等）' })
  rebuildKnowledge() {
    return this.ai.rebuildKnowledge()
  }

  @Post('ask')
  @Roles('MANAGER', 'RECEPTIONIST')
  @ApiOperation({ summary: '基于知识库的问答，回答附带出处' })
  ask(@Body() body: AskAiDto, @CurrentUser() user: any) {
    return this.ai.ask(body.question, user?.sub)
  }

  @Post('weekly-report')
  @Roles('MANAGER')
  @ApiOperation({ summary: '生成经营周报草稿，需人工确认' })
  weeklyReport(@CurrentUser() user: any) {
    return this.ai.weeklyReport(user?.sub)
  }

  @Post('query')
  @Roles('MANAGER', 'RECEPTIONIST')
  @ApiOperation({ summary: '受限自然语言问数，只允许查询预定义指标' })
  query(@Body() body: QueryAiDto, @CurrentUser() user: any) {
    return this.ai.query(body.question, user?.sub)
  }
}
