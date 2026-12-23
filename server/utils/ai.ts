import type { H3Event } from 'h3'

export interface ServerGeminiConfig {
  apiKey: string
  model: string
  baseUrl?: string
}

export function getServerGeminiConfig(event: H3Event): ServerGeminiConfig {
  const runtimeConfig = useRuntimeConfig(event)

  const apiKey = (
    runtimeConfig.geminiApiKey
    || process.env.NUXT_GEMINI_API_KEY
    || process.env.GEMINI_API_KEY
    || process.env.GOOGLE_GENERATIVE_AI_API_KEY
    || ''
  ).trim()

  const model = (
    runtimeConfig.geminiModel
    || process.env.NUXT_GEMINI_MODEL
    || process.env.GEMINI_MODEL
    || 'gemini-2.5-flash'
  ).trim()

  const baseUrl = (
    runtimeConfig.geminiBaseUrl
    || process.env.NUXT_GEMINI_BASE_URL
    || process.env.GEMINI_BASE_URL
    || ''
  ).trim()

  return {
    apiKey,
    model,
    baseUrl: baseUrl || undefined,
  }
}
