import type { ServerOpenAICandidate, ServerWorkersAICandidate } from '../../utils/ai'
import { db } from '@nuxthub/db'
import { desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { getServerAICandidates } from '../../utils/ai'

const searchBodySchema = z.object({
  query: z.string().trim().min(1).max(200),
  limit: z.number().int().min(1).max(60).optional().default(24),
})

interface EmbeddingResponse {
  data?: Array<{ embedding?: number[] }>
}

interface WorkersAIEmbeddingResponse {
  data?: number[][]
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length)
  if (len === 0)
    return 0
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < len; i++) {
    const x = a[i] ?? 0
    const y = b[i] ?? 0
    dot += x * y
    normA += x * x
    normB += y * y
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB)
  return denom > 0 ? dot / denom : 0
}

async function fetchOpenAIEmbeddings(
  candidate: ServerOpenAICandidate,
  texts: string[],
  model: string,
): Promise<number[][]> {
  const base = candidate.baseUrl.replace(/\/+$/, '')
  const response = await fetch(`${base}/embeddings`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${candidate.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      input: texts,
    }),
  })

  if (!response.ok) {
    throw new Error(`OpenAI-compatible embeddings failed (${response.status})`)
  }

  const json = await response.json() as EmbeddingResponse
  if (!Array.isArray(json.data) || json.data.length !== texts.length) {
    throw new Error('Unexpected embeddings response shape')
  }

  return json.data.map(item => item.embedding || [])
}

async function fetchWorkersAIEmbeddings(
  candidate: ServerWorkersAICandidate,
  texts: string[],
): Promise<number[][]> {
  // Cloudflare Workers AI bge-m3 支持单次批量编码（按 50 条分批避免超限）
  const batchSize = 50
  const results: number[][] = []

  for (let i = 0; i < texts.length; i += batchSize) {
    const slice = texts.slice(i, i + batchSize)
    const raw = await candidate.ai.run('@cf/baai/bge-m3', {
      text: slice,
    }) as WorkersAIEmbeddingResponse

    if (!Array.isArray(raw?.data) || raw.data.length !== slice.length) {
      throw new Error('Unexpected Workers AI embedding response')
    }
    results.push(...raw.data)
  }

  return results
}

function buildPhotoSearchText(p: typeof schema.photo.$inferSelect): string {
  return [
    p.title,
    p.caption,
    p.semanticDescription,
    p.tags,
    p.locationName,
    p.make,
    p.model,
    p.lensModel,
  ].filter(Boolean).join(' | ')
}

export default eventHandler(async (event) => {
  const rawBody: unknown = await readBody(event)
  const parsed = searchBodySchema.safeParse(rawBody)
  if (!parsed.success) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid search query' })
  }

  const { query, limit } = parsed.data

  const photos = await db.query.photo.findMany({
    where: eq(schema.photo.hidden, false),
    orderBy: desc(schema.photo.takenAt),
    limit: 250,
  })

  if (photos.length === 0) {
    return {
      data: [],
      mode: 'empty' as const,
      scores: {} as Record<string, number>,
    }
  }

  const docs = photos.map(p => buildPhotoSearchText(p) || p.fileName)
  const allTexts = [query, ...docs]

  const candidates = getServerAICandidates(event)
  const embeddingModel = (process.env.NUXT_OPENAI_EMBEDDING_MODEL || process.env.OPENAI_EMBEDDING_MODEL || 'qwen3-embedding:4b').trim()

  let vectors: number[][] | null = null
  let usedProvider: string = 'keyword'

  // 1. 优先尝试 OpenAI/Ollama 兼容 Embedding（例如内网 qwen3-embedding:4b）
  const openaiCandidate = candidates.find((c): c is ServerOpenAICandidate => c.provider === 'openai')
  if (openaiCandidate) {
    try {
      vectors = await fetchOpenAIEmbeddings(openaiCandidate, allTexts, embeddingModel)
      usedProvider = `openai:${embeddingModel}`
    }
    catch (error) {
      console.warn('[AI Search] OpenAI/Ollama embedding failed, falling back:', error instanceof Error ? error.message : error)
    }
  }

  // 2. 降级到 Cloudflare Workers AI 多语言 bge-m3 Embedding
  if (!vectors) {
    const workersCandidate = candidates.find((c): c is ServerWorkersAICandidate => c.provider === 'workers-ai')
    if (workersCandidate) {
      try {
        vectors = await fetchWorkersAIEmbeddings(workersCandidate, allTexts)
        usedProvider = 'workers-ai:@cf/baai/bge-m3'
      }
      catch (error) {
        console.warn('[AI Search] Workers AI embedding failed, falling back to keyword:', error instanceof Error ? error.message : error)
      }
    }
  }

  if (vectors && vectors.length === allTexts.length) {
    const queryVec = vectors[0]!
    const scored = photos
      .map((photo, idx) => ({
        photo,
        score: cosineSimilarity(queryVec, vectors![idx + 1]!),
      }))
      .filter(item => item.score >= 0.28)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)

    const scores: Record<string, number> = {}
    for (const item of scored) {
      scores[item.photo.id] = Number(item.score.toFixed(3))
    }

    return {
      data: scored.map(item => item.photo),
      mode: 'embedding' as const,
      provider: usedProvider,
      scores,
    }
  }

  // 3. 最终兜底：多词本地模糊匹配
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  const matched = photos
    .map((photo, idx) => {
      const text = docs[idx]!.toLowerCase()
      const hitCount = terms.reduce((acc, term) => acc + (text.includes(term) ? 1 : 0), 0)
      return { photo, score: hitCount / Math.max(terms.length, 1) }
    })
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)

  const scores: Record<string, number> = {}
  for (const item of matched) {
    scores[item.photo.id] = Number(item.score.toFixed(3))
  }

  return {
    data: matched.map(item => item.photo),
    mode: 'keyword' as const,
    provider: 'keyword',
    scores,
  }
})
