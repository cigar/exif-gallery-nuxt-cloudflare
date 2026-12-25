import { z } from 'zod'

export type PhotoColorTone = 'warm' | 'cool' | 'monochrome' | 'green' | 'blue' | 'golden' | 'vivid'

export interface ImageAnalysisResult {
  title: string
  caption: string
  tags: string[]
  semanticDescription: string
  colorTone?: PhotoColorTone
  mood?: string
  suggestedAlbumSlug?: string
}

export interface PhotoExifContext {
  make?: string
  model?: string
  lensModel?: string
  focalLength?: number
  focalLengthIn35mmFormat?: number
  fNumber?: number
  iso?: number
  exposureTime?: number
  locationName?: string
  takenAt?: Date | string
}

export interface AlbumSummaryHint {
  slug: string
  title: string
  description?: string | null
  locationName?: string | null
}

export const PHOTO_COLOR_TONES: ReadonlyArray<{
  value: PhotoColorTone
  swatch: string
  keywords: string[]
}> = [
  { value: 'warm', swatch: '#ea580c', keywords: ['暖色', '暖调', '橙', '红', '黄', 'warm', 'orange', 'red'] },
  { value: 'golden', swatch: '#eab308', keywords: ['金色', '日落', '夕阳', '黄昏', '日出', 'golden', 'sunset', 'sunrise'] },
  { value: 'cool', swatch: '#0284c7', keywords: ['冷色', '冷调', '青', '紫', '夜', 'cool', 'cyan', 'night'] },
  { value: 'blue', swatch: '#2563eb', keywords: ['蓝', '蔚蓝', '天空', '海', 'blue', 'sky', 'ocean'] },
  { value: 'green', swatch: '#16a34a', keywords: ['绿', '森林', '草', '自然', '树', 'green', 'forest', 'nature'] },
  { value: 'monochrome', swatch: '#525252', keywords: ['黑白', '单色', '灰', '极简', 'monochrome', 'black and white', 'bw'] },
  { value: 'vivid', swatch: '#db2777', keywords: ['鲜艳', '多彩', '霓虹', '色彩', 'vivid', 'colorful', 'neon'] },
]

const VALID_COLOR_TONES = new Set<string>(PHOTO_COLOR_TONES.map(c => c.value))

const imageAnalysisSchema = z.object({
  title: z.string().optional().default(''),
  caption: z.string().optional().default(''),
  tags: z.union([
    z.array(z.string()),
    z.string().transform(val => val.split(/[,，]/).map(s => s.trim()).filter(Boolean)),
  ]).optional().default([]),
  semanticDescription: z.string().optional().default(''),
  colorTone: z.string().optional(),
  mood: z.string().optional(),
  suggestedAlbumSlug: z.string().optional(),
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

export function formatExifContextForPrompt(exif?: PhotoExifContext): string {
  if (!exif)
    return ''

  const parts: string[] = []
  const camera = [exif.make, exif.model].filter(Boolean).join(' ').trim()
  if (camera)
    parts.push(`Camera: ${camera}`)
  if (exif.lensModel)
    parts.push(`Lens: ${exif.lensModel}`)
  if (exif.focalLengthIn35mmFormat || exif.focalLength)
    parts.push(`Focal length: ${exif.focalLengthIn35mmFormat || exif.focalLength}mm`)
  if (exif.fNumber)
    parts.push(`Aperture: f/${exif.fNumber}`)
  if (exif.exposureTime) {
    const shutter = exif.exposureTime >= 1
      ? `${exif.exposureTime}s`
      : `1/${Math.round(1 / exif.exposureTime)}s`
    parts.push(`Shutter: ${shutter}`)
  }
  if (exif.iso)
    parts.push(`ISO: ${exif.iso}`)
  if (exif.locationName)
    parts.push(`Location: ${exif.locationName}`)
  if (exif.takenAt) {
    const d = exif.takenAt instanceof Date ? exif.takenAt : new Date(exif.takenAt)
    if (!Number.isNaN(d.getTime())) {
      parts.push(`Taken at: ${d.toISOString()}`)
    }
  }

  return parts.join('; ')
}

export function buildEnhancedAiPrompt(options: {
  basePrompt?: string
  language: 'en' | 'zh'
  exif?: PhotoExifContext
  existingTags?: string[]
  albums?: AlbumSummaryHint[]
}): string {
  const isZh = options.language === 'zh'
  const sections: string[] = []

  if (options.basePrompt) {
    sections.push(options.basePrompt)
  }
  else if (isZh) {
    sections.push(
      '请分析这张照片，用简体中文提供以下信息：\n'
      + '- title：不超过8个字的简洁标题\n'
      + '- caption：不超过25个字描述照片要点，无需标点符号\n'
      + '- tags：最多3-4个关键词标签，描述主要元素（避免形容词和副词）\n'
      + '- semanticDescription：简要直接地描述照片内容与光线构图，无需引导性语句',
    )
  }
  else {
    sections.push(
      'Analyze this photograph and provide the following fields strictly in English:\n'
      + '- title: A concise title (within 6 words)\n'
      + '- caption: A brief summary of the key subject (within 12 words, no trailing punctuation)\n'
      + '- tags: Up to 3-4 concise keyword tags describing main elements (avoid adjectives and adverbs)\n'
      + '- semanticDescription: A direct, concise description of the scene, subject, lighting, and composition without introductory phrases',
    )
  }

  const exifSummary = formatExifContextForPrompt(options.exif)
  if (exifSummary) {
    sections.push(
      isZh
        ? `摄影 EXIF 上下文（仅供理解拍摄环境与风格参考，不要直接生硬抄写参数）：${exifSummary}`
        : `Camera EXIF context (for understanding shooting conditions and style only; do not mechanically copy raw numbers): ${exifSummary}`,
    )
  }

  if (options.existingTags && options.existingTags.length > 0) {
    sections.push(
      isZh
        ? `图库已有高频标签（请优先复用其中贴合的标签，保持标签体系统一，无合适标签再新建）：${options.existingTags.slice(0, 30).join(', ')}`
        : `Existing popular gallery tags (prefer reusing matching tags for consistency; only create new ones when needed): ${options.existingTags.slice(0, 30).join(', ')}`,
    )
  }

  sections.push(
    isZh
      ? '请同时识别画面主色调 colorTone（仅限以下值之一：warm、golden、cool、blue、green、monochrome、vivid）和 2-4 字中文氛围词 mood（如：宁静、电影感、复古、明快），并在 semanticDescription 中自然融入画面的色彩氛围。'
      : 'Also identify the dominant colorTone (must be one of: warm, golden, cool, blue, green, monochrome, vivid) and a 1-2 word English mood (e.g. serene, cinematic, vintage, vibrant), naturally weaving the lighting and color atmosphere into semanticDescription.',
  )

  if (options.albums && options.albums.length > 0) {
    const albumLines = options.albums
      .slice(0, 20)
      .map(a => `- slug="${a.slug}" title="${a.title}"${a.locationName ? ` location="${a.locationName}"` : ''}${a.description ? ` desc="${a.description}"` : ''}`)
      .join('\n')
    sections.push(
      isZh
        ? `图库现有相册列表（如照片高度匹配某个相册，请在 suggestedAlbumSlug 填入对应 slug，否则留空字符串 ""）：\n${albumLines}`
        : `Existing gallery albums (if this photo strongly matches an album, set suggestedAlbumSlug to its slug; otherwise use ""):\n${albumLines}`,
    )
  }

  sections.push(
    isZh
      ? '重要：title、caption、tags、mood、semanticDescription 必须全部使用简体中文。请严格按照以下 JSON 格式返回结果（不要输出多余解释）：{"title": "", "caption": "", "tags": [], "semanticDescription": "", "colorTone": "warm", "mood": "", "suggestedAlbumSlug": ""}'
      : 'IMPORTANT: title, caption, tags, mood, and semanticDescription MUST all be written in English. Return strictly valid JSON matching this schema with no extra commentary: {"title": "", "caption": "", "tags": [], "semanticDescription": "", "colorTone": "warm", "mood": "", "suggestedAlbumSlug": ""}',
  )

  return sections.join('\n\n')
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

  const normalizedColor = validated.colorTone?.trim().toLowerCase()
  const colorTone = normalizedColor && VALID_COLOR_TONES.has(normalizedColor)
    ? normalizedColor as PhotoColorTone
    : undefined

  return {
    title: cleanUpAiTextResponse(validated.title),
    caption: cleanUpAiTextResponse(validated.caption),
    tags: validated.tags
      .map(tag => cleanUpAiTextResponse(tag))
      .filter(Boolean)
      .slice(0, 6),
    semanticDescription: cleanUpAiTextResponse(validated.semanticDescription),
    colorTone,
    mood: validated.mood ? cleanUpAiTextResponse(validated.mood) : undefined,
    suggestedAlbumSlug: validated.suggestedAlbumSlug ? cleanUpAiTextResponse(validated.suggestedAlbumSlug) : undefined,
  }
}
