import { Inject, Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma.service'
import { AnalyticsService } from '../analytics/analytics.service'
import { AiProvider, AiContext } from './ai-provider'
import { cosine } from './embedding'
import { DEFAULT_KNOWLEDGE, KEYWORDS_BY_TITLE } from './knowledge'

export const METRICS = [
  { key: 'revenue', label: '累计营收' },
  { key: 'newMembers', label: '新增会员' },
  { key: 'bookings', label: '预约人次' },
  { key: 'checkIns', label: '签到人次' },
  { key: 'attendanceRate', label: '到课率' },
  { key: 'noShowRate', label: '爽约率' },
  { key: 'churnRisk', label: '流失预警会员' },
]

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name)

  constructor(
    private prisma: PrismaService,
    private analytics: AnalyticsService,
    @Inject('AI_PROVIDER') private provider: AiProvider,
  ) {}

  listKnowledge() {
    return this.prisma.knowledgeChunk.findMany({ orderBy: { createdAt: 'asc' } })
  }

  /** 重建知识索引；没有配置 LLM Key 时使用本地哈希向量 */
  async rebuildKnowledge() {
    const vectors = await this.provider.embed(
      DEFAULT_KNOWLEDGE.map((item) => `${item.title} ${item.content} ${item.keywords.join(' ')}`),
    )
    await this.prisma.knowledgeChunk.deleteMany({})
    for (let i = 0; i < DEFAULT_KNOWLEDGE.length; i++) {
      const item = DEFAULT_KNOWLEDGE[i]
      await this.prisma.knowledgeChunk.create({
        data: {
          category: item.category,
          title: item.title,
          content: item.content,
          embedding: JSON.stringify(vectors[i]),
        },
      })
    }
    return { count: DEFAULT_KNOWLEDGE.length, provider: this.provider.name }
  }

  async ask(question: string, staffId?: string) {
    const chunks = await this.prisma.knowledgeChunk.findMany()
    const [queryVector] = await this.provider.embed([question])
    const q = question.toLowerCase()
    const keywordScore = (title: string) =>
      (KEYWORDS_BY_TITLE[title] || []).reduce((sum, kw) => sum + (q.includes(kw.toLowerCase()) ? 1 : 0), 0)

    const ranked = chunks
      .map((chunk) => {
        let vector: number[] = []
        try {
          vector = JSON.parse(chunk.embedding) as number[]
        } catch {
          vector = []
        }
        // 关键词命中权重高于向量相似度，保证"换说法"也能召回正确政策
        const score = cosine(queryVector, vector) + keywordScore(chunk.title) * 0.5
        return { chunk, score }
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)

    const contexts: AiContext[] = ranked.map(({ chunk, score }) => ({
      title: chunk.title,
      content: chunk.content,
      category: chunk.category,
      keywords: KEYWORDS_BY_TITLE[chunk.title] || [],
      score,
    }))
    const generated = await this.provider.answer(question, contexts)
    await this.prisma.aiAuditLog.create({
      data: {
        staffId,
        type: 'ASK',
        prompt: question,
        answer: generated.answer,
        citations: JSON.stringify(generated.citations),
      },
    })
    this.logger.log(`AI 问答完成，检索 ${contexts.length} 条资料，引用 ${generated.citations.length} 条`)
    return {
      answer: generated.answer,
      citations: generated.citations,
      sources: contexts.map((item) => ({ title: item.title, category: item.category })),
      provider: this.provider.name,
    }
  }

  async weeklyReport(staffId?: string) {
    const overview = await this.analytics.overview(7)
    const details: Record<string, number> = {
      ...overview.totals,
      churnRisk: overview.churn.length,
    }
    const report = await this.provider.weeklyReport(details)
    await this.prisma.aiAuditLog.create({
      data: { staffId, type: 'WEEKLY_REPORT', prompt: JSON.stringify(details), answer: report },
    })
    return { report, provider: this.provider.name, details }
  }

  async query(question: string, staffId?: string) {
    const key = await this.provider.classifyMetric(question, METRICS)
    const metric = key ? await this.analytics.metricValue(key, 30) : null
    const answer = metric
      ? `近 30 天${metric.label}为 ${metric.value}${metric.unit}。数据来自经营指标聚合表。`
      : '这个问题超出了预定义指标范围，请换一种问法，例如“最近营收多少”或“到课率怎么样”。'
    await this.prisma.aiAuditLog.create({
      data: { staffId, type: 'QUERY', prompt: question, answer },
    })
    return { answer, metric, provider: this.provider.name, supported: Boolean(metric) }
  }
}
