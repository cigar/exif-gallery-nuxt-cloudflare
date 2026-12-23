import type { ImageAnalysisResult } from '~~/shared/utils/ai-analysis'
import { generateText } from 'ai'
import { base64ToUint8Array, extractDataUrlInfo, parseAiImageAnalysis } from '~~/shared/utils/ai-analysis'
import { useAIConfig } from '../composables/useAIConfig'
import { createAIClient } from './aiProviders'

const EMPTY_RESULT: ImageAnalysisResult = {
  title: '',
  caption: '',
  tags: [],
  semanticDescription: '',
}

/**
 * 获取 AI 图片分析
 * 优先使用浏览器本地配置的供应商 API Key；
 * 如果本地未配置 API Key 且服务端环境变量已配置 Gemini，则自动通过服务端代理调用。
 */
export async function getAiImageAnalysis(imageFile: File, compress = true): Promise<ImageAnalysisResult> {
  const { config, selectedProvider, fetchServerAIStatus } = useAIConfig()

  if (!config.value.enabled) {
    console.error('[AI] AI is disabled. Please enable it in the settings.')
    return EMPTY_RESULT
  }

  const { t } = useNuxtApp().$i18n
  const AI_IMAGE_PROMPT = `${t('ai.question')}\n`
    + `- ${t('ai.title')}\n`
    + `- ${t('ai.caption')}\n`
    + `- ${t('ai.tags')}\n`
    + `- ${t('ai.semantic')}\n\n`
    + '请严格按照以下JSON格式返回结果：{"title": "", "caption": "", "tags": [], "semanticDescription": ""}'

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

  // 2. 本地未配置 API Key 时，回退到服务端环境变量配置的 Gemini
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

  throw new Error('AI secret key is missing. Please provide it in the settings or configure NUXT_GEMINI_API_KEY on the server.')
}

/**
 * 通过已上传图片的 URL（如 `/photos/xxx`）调用 AI 分析
 * 用于后台编辑弹窗单张补全与批量补全历史照片
 */
export async function getAiImageAnalysisFromUrl(imageUrl: string, compress = false): Promise<ImageAnalysisResult> {
  const response = await fetch(imageUrl)
  if (!response.ok) {
    throw new Error(`Failed to load image for AI analysis (${response.status})`)
  }
  const blob = await response.blob()
  const mimeType = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/jpeg'
  const file = new File([blob], 'photo.jpg', { type: mimeType })
  return getAiImageAnalysis(file, compress)
}
