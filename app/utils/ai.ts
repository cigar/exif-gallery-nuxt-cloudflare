import type { AlbumSummaryHint, ImageAnalysisResult, PhotoExifContext } from '~~/shared/utils/ai-analysis'
import { generateText } from 'ai'
import {
  base64ToUint8Array,
  buildEnhancedAiPrompt,
  extractDataUrlInfo,
  parseAiImageAnalysis,
} from '~~/shared/utils/ai-analysis'
import { useAIConfig } from '../composables/useAIConfig'
import { createAIClient } from './aiProviders'

export interface AiAnalysisContext {
  exif?: PhotoExifContext
  existingTags?: string[]
  albums?: AlbumSummaryHint[]
  useLibraryHints?: boolean
}

const EMPTY_RESULT: ImageAnalysisResult = {
  title: '',
  caption: '',
  tags: [],
  semanticDescription: '',
}

let cachedHints: { fetchedAt: number, tags: string[], albums: AlbumSummaryHint[] } | null = null
const HINTS_TTL_MS = 60_000

async function getLibraryHints(): Promise<{ tags: string[], albums: AlbumSummaryHint[] }> {
  if (cachedHints && Date.now() - cachedHints.fetchedAt < HINTS_TTL_MS) {
    return { tags: cachedHints.tags, albums: cachedHints.albums }
  }

  const [tagsRes, albumsRes] = await Promise.all([
    $fetch<{ data?: Array<{ name?: string }> }>('/api/tags', { params: { limit: 30 } }).catch(() => null),
    $fetch<{ data?: Array<{ slug?: string, title?: string, description?: string | null, locationName?: string | null }> }>('/api/albums').catch(() => null),
  ])

  const tags = (tagsRes?.data || [])
    .map(t => t.name?.trim() || '')
    .filter(Boolean)

  const albums: AlbumSummaryHint[] = (albumsRes?.data || [])
    .filter(a => Boolean(a.slug && a.title))
    .map(a => ({
      slug: a.slug!,
      title: a.title!,
      description: a.description ?? null,
      locationName: a.locationName ?? null,
    }))

  cachedHints = {
    fetchedAt: Date.now(),
    tags,
    albums,
  }

  return { tags, albums }
}

/**
 * 获取 AI 图片分析
 * 优先使用浏览器本地配置的供应商 API Key；
 * 如果本地未配置 API Key 且服务端环境变量 / Workers AI 已配置，则自动通过服务端代理调用。
 */
export async function getAiImageAnalysis(
  imageFile: File,
  compress = true,
  context?: AiAnalysisContext,
): Promise<ImageAnalysisResult> {
  const { config, selectedProvider, fetchServerAIStatus } = useAIConfig()

  if (!config.value.enabled) {
    console.error('[AI] AI is disabled. Please enable it in the settings.')
    return EMPTY_RESULT
  }

  const { locale } = useNuxtApp().$i18n
  const configuredLang = config.value.outputLanguage || 'auto'
  const resolvedLanguage: 'en' | 'zh' = configuredLang === 'auto'
    ? (String(locale.value).toLowerCase().startsWith('zh') ? 'zh' : 'en')
    : configuredLang

  let existingTags = context?.existingTags
  let albums = context?.albums

  if (context?.useLibraryHints !== false && (!existingTags || !albums)) {
    const hints = await getLibraryHints()
    if (!existingTags)
      existingTags = hints.tags
    if (!albums)
      albums = hints.albums
  }

  const AI_IMAGE_PROMPT = buildEnhancedAiPrompt({
    language: resolvedLanguage,
    exif: context?.exif,
    existingTags,
    albums,
  })

  const dataUrl = await getCompressedImageBase64(imageFile, compress)
  const { base64, mediaType } = extractDataUrlInfo(dataUrl, imageFile.type || 'image/jpeg')

  // 1. 若当前选中供应商已配置本地 API Key，则直接从客户端调用
  if (selectedProvider.value?.apiKey) {
    const model = createAIClient(selectedProvider.value)
    if (!model) {
      throw new Error('Failed to initialize AI client.')
    }

    try {
      const { text } = await generateText({
        model,
        messages: [{
          role: 'user',
          content: [
            {
              type: 'text',
              text: AI_IMAGE_PROMPT,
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
    catch (error) {
      console.error('Error generating image analysis (client):', error)
      throw error
    }
  }

  // 2. 本地未配置 API Key 时，回退到服务端环境变量 / Workers AI
  const serverStatus = await fetchServerAIStatus()
  if (serverStatus.configured) {
    try {
      return await $fetch<ImageAnalysisResult>('/api/ai/analyze', {
        method: 'POST',
        body: {
          imageBase64: dataUrl,
          mediaType,
          prompt: AI_IMAGE_PROMPT,
        },
      })
    }
    catch (error) {
      console.error('Error generating image analysis (server):', error)
      throw error
    }
  }

  throw new Error('AI secret key is missing. Please provide it in the settings or configure server AI.')
}

/**
 * 通过已上传图片的 URL（如 `/photos/xxx`）调用 AI 分析
 * 用于后台编辑弹窗单张补全与全库/批量补全历史照片
 */
export async function getAiImageAnalysisFromUrl(
  imageUrl: string,
  compress = false,
  context?: AiAnalysisContext,
): Promise<ImageAnalysisResult> {
  const response = await fetch(imageUrl)
  if (!response.ok) {
    throw new Error(`Failed to load image for AI analysis (${response.status})`)
  }
  const blob = await response.blob()
  const mimeType = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/jpeg'
  const file = new File([blob], 'photo.jpg', { type: mimeType })
  return getAiImageAnalysis(file, compress, context)
}
