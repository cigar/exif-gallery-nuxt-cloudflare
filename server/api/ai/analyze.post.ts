import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { generateText } from 'ai'
import { z } from 'zod'
import { base64ToUint8Array, extractDataUrlInfo, parseAiImageAnalysis } from '~~/shared/utils/ai-analysis'
import { getServerGeminiConfig } from '../../utils/ai'

const analyzeBodySchema = z.object({
  imageBase64: z.string().min(1),
  mediaType: z.string().optional(),
  prompt: z.string().min(1),
})

export default eventHandler(async (event) => {
  await requireUserSession(event)

  const { apiKey, model, baseUrl } = getServerGeminiConfig(event)
  if (!apiKey) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Server Gemini API key is not configured',
    })
  }

  const rawBody: unknown = await readBody(event)
  const parsedBody = analyzeBodySchema.safeParse(rawBody)
  if (!parsedBody.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid AI analyze request payload',
    })
  }

  const { imageBase64, mediaType: inputMediaType, prompt } = parsedBody.data
  const { base64, mediaType } = extractDataUrlInfo(imageBase64, inputMediaType || 'image/jpeg')

  try {
    const client = createGoogleGenerativeAI({
      apiKey,
      baseURL: baseUrl,
    })

    const { text } = await generateText({
      model: client(model),
      messages: [{
        role: 'user',
        content: [
          {
            type: 'text',
            text: prompt,
          },
          {
            type: 'file',
            mediaType,
            data: base64ToUint8Array(base64),
          },
        ],
      }],
    })

    return parseAiImageAnalysis(text)
  }
  catch (error: unknown) {
    console.error('[AI] Server Gemini analysis failed:', error)
    const message = error instanceof Error ? error.message : 'AI analysis failed'
    throw createError({
      statusCode: 502,
      statusMessage: message,
    })
  }
})
