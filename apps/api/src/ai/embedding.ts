/**
 * 轻量向量化：把文本切成字符二元组后做哈希分桶。
 * 优点是零依赖、可离线运行；缺点是不如专业 embedding 精准。
 * 配置 LLM_EMBED_MODEL 后会改用厂商的 embedding 接口，此函数作为降级方案。
 */
export function hashEmbedding(text: string, dim = 64): number[] {
  const vec = new Array(dim).fill(0)
  const normalized = text.toLowerCase().replace(/\s+/g, '')
  const tokens: string[] = []
  for (let i = 0; i < normalized.length - 1; i++) tokens.push(normalized.slice(i, i + 2))
  if (tokens.length === 0) tokens.push(normalized)
  for (const token of tokens) {
    let h = 2166136261
    for (let i = 0; i < token.length; i++) {
      h ^= token.charCodeAt(i)
      h = Math.imul(h, 16777619)
    }
    vec[Math.abs(h) % dim] += 1
  }
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0)) || 1
  return vec.map((v) => Number((v / norm).toFixed(6)))
}

export function cosine(a: number[], b: number[]): number {
  // 维度不一致说明索引是用另一个 embedding 模型建的（例如切换厂商后未重建知识库）。
  // 截断计算会得到看似正常、实则无意义的相似度，因此直接判 0，由上层触发重建。
  if (a.length !== b.length) return 0
  const len = a.length
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  return dot / ((Math.sqrt(na) * Math.sqrt(nb)) || 1)
}
