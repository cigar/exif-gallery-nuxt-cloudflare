import type { ServerAICandidate, ServerWorkersAICandidate } from '../../utils/ai'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { generateText } from 'ai'
import { z } from 'zod'
import { base64ToUint8Array, extractDataUrlInfo, parseAiImageAnalysis } from '~~/shared/utils/ai-analysis'
import { getServerAICandidates } from '../../utils/ai'

const analyzeBodySchema = z.object({
  imageBase64: z.string().min(1),
  mediaType: z.string().optional(),
  prompt: z.string().min(1),
})

function extractWorkersAIText(result: unknown): string {
  if (typeof result === 'string') {
    return result
  }
  if (!result || typeof result !== 'object') {
    throw new Error('Empty response from Cloudflare Workers AI')
  }

  const record = result as Record<string, unknown>

  if (typeof record.response === 'string') {
    return record.response
  }

  if (record.response && typeof record.response === 'object') {
    return JSON.stringify(record.response)
  }

  if (Array.isArray(record.choices) && record.choices.length > 0) {
    const first = record.choices[0] as { message?: { content?: unknown } } | undefined
    const content = first?.message?.content
    if (typeof content === 'string') {
      return content
    }
  }

  throw new Error('Unexpected response format from Cloudflare Workers AI')
}

async function runWorkersAI(
  candidate: ServerWorkersAICandidate,
  prompt: string,
  dataUrl: string,
): Promise<string> {
  const payload = {
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: prompt,
          },
          {
            type: 'image_url',
            image_url: {
              url: dataUrl,
            },
          },
        ],
      },
    ],
    max_tokens: 512,
  }

  try {
    const response = await candidate.ai.run(candidate.model, payload)
    return extractWorkersAIText(response)
  }
  catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    // Meta Llama 3.2 首次调用需要先同意许可协议
    if (message.includes('5016') || message.toLowerCase().includes('agree')) {
      await candidate.ai.run(candidate.model, { prompt: 'agree' })
      const retryResponse = await candidate.ai.run(candidate.model, payload)
      return extractWorkersAIText(retryResponse)
    }
    throw error
  }
}

async function runCandidate(
  candidate: ServerAICandidate,
  prompt: string,
  base64: string,
  mediaType: string,
  dataUrl: string,
): Promise<string> {
  if (candidate.provider === 'workers-ai') {
    return runWorkersAI(candidate, prompt, dataUrl)
  }

  if (candidate.provider === 'openai') {
    const client = createOpenAICompatible({
      name: 'server-openai',
      baseURL: candidate.baseUrl,
      apiKey: candidate.apiKey,
    })

    const { text } = await generateText({
      model: client.chatModel(candidate.model),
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

    return text
  }

  const client = createGoogleGenerativeAI({
    apiKey: candidate.apiKey,
    baseURL: candidate.baseUrl,
  })

  const { text } = await generateText({
    model: client(candidate.model),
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

  return text
}

export default eventHandler(async (event) => {
  await requireUserSession(event)

  const candidates = getServerAICandidates(event)
  if (candidates.length === 0) {
    throw createError({
      statusCode: 503,
      statusMessage: 'No server AI provider is configured',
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
  const normalizedDataUrl = `data:${mediaType};base64,${base64}`

  const errors: string[] = []

  for (const candidate of candidates) {
    try {
      const text = await runCandidate(candidate, prompt, base64, mediaType, normalizedDataUrl)
      return parseAiImageAnalysis(text)
    }
    catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      console.warn(`[AI] Server provider "${candidate.provider}" (${candidate.model}) failed:`, message)
      errors.push(`${candidate.provider}: ${message}`)
    }
  }

  throw createError({
    statusCode: 502,
    statusMessage: errors.join(' | ') || 'AI analysis failed',
  })
})
