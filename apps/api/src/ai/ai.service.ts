import { Inject, Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma.service'
import { AnalyticsService } from '../analytics/analytics.service'
import { AiProvider, AiContext, MockAiProvider } from './ai-provider'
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

/**
 * 周报字段的中文标签与单位。
 * 周报是给店长看的，字段名和数值都必须直接可读，
 * 因此传给模型和返回给前端的都是「累计营收: 14392 元」而不是 revenue: 14392。
 */
const REPORT_FIELDS: { key: string; label: string; unit: string }[] = [
  { key: 'revenue', label: '累计营收', unit: '元' },
  { key: 'newMembers', label: '新增会员', unit: '人' },
  { key: 'bookings', label: '预约人次', unit: '人次' },
  { key: 'checkIns', label: '签到人次', unit: '人次' },
  { key: 'attendanceRate', label: '到课率', unit: '%' },
  { key: 'noShows', label: '爽约人次', unit: '人次' },
  { key: 'noShowRate', label: '爽约率', unit: '%' },
  { key: 'cancellations', label: '取消人次', unit: '人次' },
  { key: 'churnRisk', label: '流失预警会员', unit: '人' },
]

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name)
  /** 大模型不可用时的兜底实现，保证问答链路不会整体中断 */
  private readonly fallback = new MockAiProvider()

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
    // 先算向量，全部成功后再动数据库：避免接口失败时把知识库删空
    const vectors = await this.provider.embed(
      DEFAULT_KNOWLEDGE.map((item) => `${item.title} ${item.content} ${item.keywords.join(' ')}`),
    )
    if (vectors.length !== DEFAULT_KNOWLEDGE.length) {
      throw new Error(`向量数量 ${vectors.length} 与知识条目 ${DEFAULT_KNOWLEDGE.length} 不一致，已中止重建`)
    }
    const rows = DEFAULT_KNOWLEDGE.map((item, i) => ({
      category: item.category,
      title: item.title,
      content: item.content,
      embedding: JSON.stringify(vectors[i]),
    }))
    await this.prisma.$transaction([
      this.prisma.knowledgeChunk.deleteMany({}),
      ...rows.map((row) => this.prisma.knowledgeChunk.create({ data: row })),
    ])
    return { count: rows.length, provider: this.provider.name }
  }

  /**
   * 切换 embedding 模型后旧索引维度对不上（例如本地 64 维 → 厂商 1024 维），
   * 此时检索结果全是噪音。检测到维度不一致就自动重建一次索引。
   */
  private async ensureIndexMatches<T extends { embedding: string }>(chunks: T[], queryVector: number[]) {
    const first = chunks[0]
    if (!first || !queryVector.length) return chunks
    let stored: number[] = []
    try {
      stored = JSON.parse(first.embedding) as number[]
    } catch {
      stored = []
    }
    if (stored.length === queryVector.length) return chunks

    this.logger.warn(
      `知识库索引维度 ${stored.length} 与当前 embedding 模型 ${queryVector.length} 不一致，自动重建索引`,
    )
    await this.rebuildKnowledge()
    return this.prisma.knowledgeChunk.findMany()
  }

  async ask(question: string, staffId?: string) {
    let chunks = await this.prisma.knowledgeChunk.findMany()
    const [queryVector] = await this.provider.embed([question])
    chunks = await this.ensureIndexMatches(chunks, queryVector)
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
    let generated: { answer: string; citations: string[] }
    let degraded = false
    try {
      generated = await this.provider.answer(question, contexts)
    } catch (error) {
      // 大模型不可用（Key 失效、限流、超时）时降级为本地模板回答，保证问答仍可用
      degraded = true
      this.logger.warn(`大模型调用失败，降级为本地回答：${(error as Error).message}`)
      generated = await this.fallback.answer(question, contexts)
    }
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
      provider: degraded ? 'mock' : this.provider.name,
      degraded,
    }
  }

  async weeklyReport(staffId?: string) {
    const overview = await this.analytics.overview(7)
    const raw: Record<string, number> = { ...overview.totals, churnRisk: overview.churn.length }
    // 转成中文标签 + 单位：模型看到的字段名就是最终展示文案，不会输出英文 key
    const details: Record<string, string> = {}
    for (const field of REPORT_FIELDS) {
      const value = raw[field.key]
      if (value === undefined) continue
      // 百分比紧贴数字（62%），其余单位用空格分隔（14392 元）
      details[field.label] = field.unit === '%' ? `${value}%` : `${value} ${field.unit}`
    }
    let report: string
    let degraded = false
    try {
      report = await this.provider.weeklyReport(details)
    } catch (error) {
      degraded = true
      this.logger.warn(`大模型调用失败，周报降级为本地模板：${(error as Error).message}`)
      report = await this.fallback.weeklyReport(details)
    }
    await this.prisma.aiAuditLog.create({
      data: { staffId, type: 'WEEKLY_REPORT', prompt: JSON.stringify(details), answer: report },
    })
    return { report, provider: degraded ? 'mock' : this.provider.name, details, degraded }
  }

  async query(question: string, staffId?: string) {
    let key: string | null
    let degraded = false
    try {
      key = await this.provider.classifyMetric(question, METRICS)
    } catch (error) {
      degraded = true
      this.logger.warn(`大模型调用失败，问数降级为本地规则：${(error as Error).message}`)
      key = await this.fallback.classifyMetric(question, METRICS)
    }
    const metric = key ? await this.analytics.metricValue(key, 30) : null
    const answer = metric
      ? `近 30 天${metric.label}为 ${metric.value}${metric.unit}。数据来自经营指标聚合表。`
      : '这个问题超出了预定义指标范围，请换一种问法，例如“最近营收多少”或“到课率怎么样”。'
    await this.prisma.aiAuditLog.create({
      data: { staffId, type: 'QUERY', prompt: question, answer },
    })
    return {
      answer,
      metric,
      provider: degraded ? 'mock' : this.provider.name,
      supported: Boolean(metric),
      degraded,
    }
  }
}
