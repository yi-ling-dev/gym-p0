import { hashEmbedding } from './embedding'

export interface AiContext {
  title: string
  content: string
  category?: string
  keywords?: string[]
  score?: number
}

export interface AiAnswer {
  answer: string
  citations: string[]
}

export interface AiProvider {
  readonly name: string
  embed(texts: string[]): Promise<number[][]>
  answer(question: string, contexts: AiContext[]): Promise<AiAnswer>
  weeklyReport(details: Record<string, unknown>): Promise<string>
  classifyMetric(question: string, metrics: { key: string; label: string }[]): Promise<string | null>
}

/** 无 API Key 时的离线实现：保证项目 clone 下来就能演示 */
export class MockAiProvider implements AiProvider {
  readonly name = 'mock'

  async embed(texts: string[]) {
    return texts.map((text) => hashEmbedding(text))
  }

  /** 关键词命中数：同义说法也能被识别，比单字符重合稳定 */
  private keywordHits(question: string, ctx: AiContext): number {
    const q = question.toLowerCase()
    let hits = 0
    for (const kw of ctx.keywords || []) {
      if (q.includes(kw.toLowerCase())) hits++
    }
    // 标题分词命中也算分
    if (q.includes(ctx.title.replace(/规则|处理|与补办|与升级/g, ''))) hits += 0.5
    return hits
  }

  async answer(question: string, contexts: AiContext[]): Promise<AiAnswer> {
    if (!contexts.length) {
      return { answer: '知识库中暂无相关资料，请联系前台确认。', citations: [] }
    }
    // 综合关键词命中与向量相似度重新排序，取最相关的资料作答
    const ranked = [...contexts].sort((a, b) => {
      const sa = this.keywordHits(question, a) * 2 + (a.score || 0)
      const sb = this.keywordHits(question, b) * 2 + (b.score || 0)
      return sb - sa
    })
    const best = ranked[0]
    const hits = this.keywordHits(question, best)
    // 相关度过低时不硬套答案，避免"答非所问"
    if (hits === 0 && (best.score || 0) < 0.35) {
      const suggestions = ranked.slice(0, 3).map((c) => `《${c.title}》`).join('、')
      return {
        answer: `知识库里没有直接对应的规定。你可以换个说法，或参考这些内容：${suggestions}。仍不确定请联系前台确认。`,
        citations: ranked.slice(0, 3).map((c) => c.title),
      }
    }
    // 答案 = 核心结论（全文，不再截断 140 字）+ 相关规则补充
    const lines = [best.content]
    const supporting = ranked.slice(1).filter((c) => this.keywordHits(question, c) > 0).slice(0, 2)
    if (supporting.length) {
      lines.push('', '相关规则：' + supporting.map((c) => `《${c.title}》${c.content}`).join(' '))
    }
    lines.push('', '以上来自门店知识库，具体执行以店长书面确认为准。')
    return {
      answer: `根据《${best.title}》：\n${lines.join('\n')}`,
      citations: [best.title, ...supporting.map((c) => c.title)],
    }
  }

  async weeklyReport(details: Record<string, unknown>): Promise<string> {
    // 字段名已是中文标签 + 带单位（如「累计营收: 14392 元」），直接取用
    const d = details as Record<string, string>
    return [
      `本周经营简报（AI 生成，需店长确认）`,
      `1. 营收 ${d['累计营收'] ?? '0 元'}，新增会员 ${d['新增会员'] ?? '0 人'}。`,
      `2. 预约 ${d['预约人次'] ?? '0 人次'}，签到 ${d['签到人次'] ?? '0 人次'}，到课率 ${d['到课率'] ?? '0%'}。`,
      `3. 取消 ${d['取消人次'] ?? '0 人次'}，爽约 ${d['爽约人次'] ?? '0 人次'}，爽约率 ${d['爽约率'] ?? '0%'}，建议前台对高风险会员进行回访。`,
      `4. 流失预警名单 ${d['流失预警会员'] ?? '0 人'}，建议优先联系 30 天未到店会员。`,
    ].join('\n')
  }

  async classifyMetric(question: string, metrics: { key: string; label: string }[]): Promise<string | null> {
    const aliases: Record<string, string[]> = {
      revenue: ['营收', '收入', '卖了多少钱', '业绩'],
      newMembers: ['新增会员', '新会员', '拉新'],
      bookings: ['预约', '订课'],
      checkIns: ['签到', '到店'],
      attendanceRate: ['到课率', '出勤率', '签到率'],
      noShowRate: ['爽约率', '放鸽子'],
      churnRisk: ['流失', '召回', '预警'],
    }
    for (const metric of metrics) {
      const words = [metric.label, ...(aliases[metric.key] || [])]
      if (words.some((word) => question.includes(word))) return metric.key
    }
    return null
  }
}

/** 真正调用大模型；配置 LLM_API_KEY 后自动启用 */
export class HttpAiProvider implements AiProvider {
  readonly name = 'http'

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly model: string,
    private readonly embedModel: string,
  ) {}

  private async post(path: string, body: unknown) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 45000)
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      if (!response.ok) {
        throw new Error(`LLM 请求失败: ${response.status} ${await response.text()}`)
      }
      return response.json() as Promise<any>
    } finally {
      clearTimeout(timer)
    }
  }

  /**
   * 多数厂商（含阿里云百炼）限制单次最多 10 条文本，超出会直接 400。
   * 这里统一分批请求后拼接，调用方无需关心批次上限。
   */
  private async embedBatch(texts: string[], batchSize = 10) {
    const result: number[][] = []
    for (let i = 0; i < texts.length; i += batchSize) {
      const data = await this.post('/embeddings', {
        model: this.embedModel,
        input: texts.slice(i, i + batchSize),
      })
      const items = (data.data as any[]).sort((a, b) => a.index - b.index)
      result.push(...items.map((item) => item.embedding as number[]))
    }
    return result
  }

  /**
   * 部分厂商（如 DeepSeek）不提供 embedding 接口。
   * 未配置 LLM_EMBED_MODEL 时降级为本地哈希向量，检索质量略降但功能完整，
   * 避免因缺少向量接口导致整个问答不可用。
   */
  async embed(texts: string[]) {
    if (!this.embedModel) {
      return texts.map((text) => hashEmbedding(text))
    }
    try {
      return await this.embedBatch(texts)
    } catch (error) {
      // 向量接口不可用时同样降级，不影响答案生成
      console.warn(`[AI] embedding 接口调用失败，降级为本地哈希向量：${(error as Error).message}`)
      return texts.map((text) => hashEmbedding(text))
    }
  }

  private async chat(messages: { role: string; content: string }[]) {
    const data = await this.post('/chat/completions', {
      model: this.model,
      messages,
      temperature: 0.2,
    })
    return (data.choices?.[0]?.message?.content as string) || ''
  }

  async answer(question: string, contexts: AiContext[]): Promise<AiAnswer> {
    if (!contexts.length) {
      return { answer: '知识库中暂无相关资料，请联系前台确认。', citations: [] }
    }
    const material = contexts
      .map((item, index) => `[${index + 1}] ${item.title}\n${item.content}`)
      .join('\n\n')
    const text = await this.chat([
      {
        role: 'system',
        content: '你是健身房前台助手。只能依据提供的门店资料回答问题，资料不足时明确说不知道，不要编造政策。回答要简洁实用，并在结尾用「依据：[编号]」的形式列出引用到的资料编号。',
      },
      { role: 'user', content: `资料：\n${material}\n\n问题：${question}` },
    ])
    // 引用来源：优先解析模型标注的编号，回退到正文提及的标题，避免有答案却无出处
    const numbered = Array.from(text.matchAll(/\[(\d+)\]/g)).map((m) => Number(m[1]) - 1)
    const byNumber = numbered.filter((i) => i >= 0 && i < contexts.length).map((i) => contexts[i].title)
    const byTitle = contexts.filter((item) => text.includes(item.title)).map((item) => item.title)
    const citations = [...new Set(byNumber.length ? byNumber : byTitle)]
    return { answer: text, citations }
  }

  async weeklyReport(details: Record<string, unknown>): Promise<string> {
    const fields = Object.entries(details)
      .map(([key, value]) => `- ${key}：${value}`)
      .join('\n')
    return this.chat([
      {
        role: 'system',
        content: [
          '你是健身房店长助理，根据下方提供的经营数据写一段简短、可执行的中文周报，分点说明。',
          '铁律：只能引用下方明确给出的字段数值。',
          '严禁编造或推算未提供的指标，包括但不限于：环比变化、客单价、课程类型占比、渠道来源、体验客户数、目标值、阈值对比。',
          '如果某个维度没有数据，就不要写，不要用"持平""略有下降"之类没有依据的表述。',
          '建议部分只允许基于已有数据做定性判断，并明确标注为建议。',
          '全文必须使用中文：字段名沿用下方给出的中文名称，数值连同单位一起写，禁止出现英文指标名或英文缩写。',
        ].join('\n'),
      },
      { role: 'user', content: `本周经营数据（仅这些字段可用）：\n${fields}` },
    ])
  }

  async classifyMetric(question: string, metrics: { key: string; label: string }[]): Promise<string | null> {
    const text = await this.chat([
      {
        role: 'system',
        content: `把用户问题映射到一个指标 key，只输出 key，不匹配输出 none。可选：${metrics.map((m) => `${m.key}(${m.label})`).join('、')}`,
      },
      { role: 'user', content: question },
    ])
    const key = text.trim().replace(/[^a-zA-Z]/g, '')
    return metrics.some((m) => m.key === key) ? key : null
  }
}

export function createAiProvider(): AiProvider {
  const apiKey = process.env.LLM_API_KEY
  if (!apiKey) {
    return new MockAiProvider()
  }
  return new HttpAiProvider(
    process.env.LLM_BASE_URL || 'https://api.openai.com/v1',
    apiKey,
    process.env.LLM_MODEL || 'gpt-4o-mini',
    process.env.LLM_EMBED_MODEL || 'text-embedding-3-small',
  )
}
