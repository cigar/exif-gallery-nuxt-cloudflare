import type { H3Event } from 'h3'

export type ServerAIProviderType = 'openai' | 'gemini' | 'workers-ai'

export interface WorkersAIBinding {
  run: (model: string, inputs: Record<string, unknown>) => Promise<unknown>
}

export interface ServerOpenAICandidate {
  provider: 'openai'
  apiKey: string
  baseUrl: string
  model: string
}

export interface ServerGeminiCandidate {
  provider: 'gemini'
  apiKey: string
  baseUrl?: string
  model: string
}

export interface ServerWorkersAICandidate {
  provider: 'workers-ai'
  ai: WorkersAIBinding
  model: string
}

export type ServerAICandidate
  = | ServerOpenAICandidate
    | ServerGeminiCandidate
    | ServerWorkersAICandidate

const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1'
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini'
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash'
const DEFAULT_WORKERS_AI_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct'

function getWorkersAIBinding(event: H3Event): WorkersAIBinding | null {
  const cfContext = event.context.cloudflare as { env?: Record<string, unknown> } | undefined
  const ai = cfContext?.env?.AI
  if (ai && typeof ai === 'object' && 'run' in ai && typeof (ai as { run?: unknown }).run === 'function') {
    return ai as WorkersAIBinding
  }
  return null
}

function normalizePreferredProvider(value: string): ServerAIProviderType | null {
  const normalized = value.trim().toLowerCase()
  if (normalized === 'openai')
    return 'openai'
  if (normalized === 'gemini' || normalized === 'google')
    return 'gemini'
  if (normalized === 'workers-ai' || normalized === 'workers_ai' || normalized === 'cloudflare' || normalized === 'cf')
    return 'workers-ai'
  return null
}

export function getServerAICandidates(event: H3Event): ServerAICandidate[] {
  const runtimeConfig = useRuntimeConfig(event)

  const preferred = normalizePreferredProvider(
    String(runtimeConfig.aiProvider || process.env.NUXT_AI_PROVIDER || process.env.AI_PROVIDER || ''),
  )

  const openaiApiKey = String(
    runtimeConfig.openaiApiKey
    || process.env.NUXT_OPENAI_API_KEY
    || process.env.OPENAI_API_KEY
    || '',
  ).trim().replace(/^Bearer\s+/i, '').trim()

  const openaiBaseUrl = String(
    runtimeConfig.openaiBaseUrl
    || process.env.NUXT_OPENAI_BASE_URL
    || process.env.NUXT_OLLAMA_URL
    || process.env.OPENAI_BASE_URL
    || DEFAULT_OPENAI_BASE_URL,
  ).trim()

  const openaiModel = String(
    runtimeConfig.openaiModel
    || process.env.NUXT_OPENAI_MODEL
    || process.env.OPENAI_MODEL
    || DEFAULT_OPENAI_MODEL,
  ).trim()

  const geminiApiKey = String(
    runtimeConfig.geminiApiKey
    || process.env.NUXT_GEMINI_API_KEY
    || process.env.GEMINI_API_KEY
    || process.env.GOOGLE_GENERATIVE_AI_API_KEY
    || '',
  ).trim()

  const geminiModel = String(
    runtimeConfig.geminiModel
    || process.env.NUXT_GEMINI_MODEL
    || process.env.GEMINI_MODEL
    || DEFAULT_GEMINI_MODEL,
  ).trim()

  const geminiBaseUrl = String(
    runtimeConfig.geminiBaseUrl
    || process.env.NUXT_GEMINI_BASE_URL
    || process.env.GEMINI_BASE_URL
    || '',
  ).trim()

  const workersAiModel = String(
    runtimeConfig.workersAiModel
    || process.env.NUXT_WORKERS_AI_MODEL
    || process.env.WORKERS_AI_MODEL
    || DEFAULT_WORKERS_AI_MODEL,
  ).trim()

  const workersAI = getWorkersAIBinding(event)

  const candidates: ServerAICandidate[] = []

  if (openaiApiKey) {
    candidates.push({
      provider: 'openai',
      apiKey: openaiApiKey,
      baseUrl: openaiBaseUrl || DEFAULT_OPENAI_BASE_URL,
      model: openaiModel || DEFAULT_OPENAI_MODEL,
    })
  }

  if (geminiApiKey) {
    candidates.push({
      provider: 'gemini',
      apiKey: geminiApiKey,
      baseUrl: geminiBaseUrl || undefined,
      model: geminiModel || DEFAULT_GEMINI_MODEL,
    })
  }

  if (workersAI) {
    candidates.push({
      provider: 'workers-ai',
      ai: workersAI,
      model: workersAiModel || DEFAULT_WORKERS_AI_MODEL,
    })
  }

  if (preferred) {
    candidates.sort((a, b) => {
      if (a.provider === preferred && b.provider !== preferred)
        return -1
      if (b.provider === preferred && a.provider !== preferred)
        return 1
      return 0
    })
  }

  return candidates
}
