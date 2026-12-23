import { getServerGeminiConfig } from '../../utils/ai'

export default eventHandler(async (event) => {
  await requireUserSession(event)

  const { apiKey, model } = getServerGeminiConfig(event)

  return {
    configured: Boolean(apiKey),
    provider: 'gemini' as const,
    model,
  }
})
