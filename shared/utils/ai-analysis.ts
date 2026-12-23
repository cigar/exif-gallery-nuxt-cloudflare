import { z } from 'zod'

export interface ImageAnalysisResult {
  title: string
  caption: string
  tags: string[]
  semanticDescription: string
}

const imageAnalysisSchema = z.object({
  title: z.string().optional().default(''),
  caption: z.string().optional().default(''),
  tags: z.union([
    z.array(z.string()),
    z.string().transform(val => val.split(/[,，]/).map(s => s.trim()).filter(Boolean)),
  ]).optional().default([]),
  semanticDescription: z.string().optional().default(''),
})

const SUPPORTED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
])

export function cleanUpAiTextResponse(text: string): string {
  return text.trim().replace(/[\n\r]+/g, ' ')
}

export function extractDataUrlInfo(
  dataUrl: string,
  fallbackMediaType = 'image/jpeg',
): { base64: string, mediaType: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,([\s\S]+)$/)
  if (match && match[1] && match[2]) {
    const rawMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase()
    const mediaType = SUPPORTED_IMAGE_MIME_TYPES.has(rawMime) ? rawMime : 'image/jpeg'
    return {
      mediaType,
      base64: match[2],
    }
  }

  const normalizedFallback = fallbackMediaType.toLowerCase() === 'image/jpg'
    ? 'image/jpeg'
    : fallbackMediaType.toLowerCase()

  return {
    mediaType: SUPPORTED_IMAGE_MIME_TYPES.has(normalizedFallback) ? normalizedFallback : 'image/jpeg',
    base64: dataUrl,
  }
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const { base64: cleanBase64 } = extractDataUrlInfo(base64)
  const binary = atob(cleanBase64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

export function parseAiImageAnalysis(text: string): ImageAnalysisResult {
  const trimmed = text.trim()
  const fenceStart = trimmed.indexOf('```')
  let candidate = trimmed
  if (fenceStart !== -1) {
    const firstNewline = trimmed.indexOf('\n', fenceStart)
    const fenceEnd = firstNewline !== -1 ? trimmed.indexOf('```', firstNewline + 1) : -1
    if (firstNewline !== -1 && fenceEnd !== -1) {
      candidate = trimmed.slice(firstNewline + 1, fenceEnd).trim()
    }
  }

  const firstBrace = candidate.indexOf('{')
  const lastBrace = candidate.lastIndexOf('}')
  const jsonStr = firstBrace !== -1 && lastBrace > firstBrace
    ? candidate.slice(firstBrace, lastBrace + 1)
    : candidate

  const parsed: unknown = JSON.parse(jsonStr)
  const validated = imageAnalysisSchema.parse(parsed)

  return {
    title: cleanUpAiTextResponse(validated.title),
    caption: cleanUpAiTextResponse(validated.caption),
    tags: validated.tags
      .map(tag => cleanUpAiTextResponse(tag))
      .filter(Boolean)
      .slice(0, 6),
    semanticDescription: cleanUpAiTextResponse(validated.semanticDescription),
  }
}
