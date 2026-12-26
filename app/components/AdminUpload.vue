<script setup lang="ts">
import type { AIOutputLanguage } from '~/composables/useAIConfig'
import type { CompressMultiResultOption } from '~/utils/compress'
import pLimit from 'p-limit'
import { appendGalleryDerivatives } from '~/utils/gallery-derivative-upload'

interface FileEntry {
  id: number
  file: File
  aiLoading?: boolean
  uploadLoading?: boolean
  compressedFile?: compressFiles
  photo: IPhotoForm
}

interface AlbumOption {
  slug: string
  title: string
  photoCount: number
}

const { t } = useI18n()
const { loggedIn } = useUserSession()

let fileId = 0

const files = ref<FileEntry[]>([])
const uploadLoading = ref(false)
const batchAiRunning = ref(false)
const showAdvancedConfig = ref(false)
const isDraggingOver = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)

// 业务预设：目标相册 & 批量标签
const albums = ref<AlbumOption[]>([])
const targetAlbumSlug = ref<string>('__none__')
const batchTagsInput = ref('')

const { config: uploadConfig } = useUploadConfig()
const { config: aiConfig, serverAIStatus, fetchServerAIStatus } = useAIConfig()

const canUseAI = computed(() => Boolean(aiConfig.value.enabled || serverAIStatus.value.configured))

const outputLanguage = computed<AIOutputLanguage>({
  get: () => aiConfig.value.outputLanguage || 'auto',
  set: (val) => {
    aiConfig.value.outputLanguage = val
  },
})

const selectedAlbum = computed(() =>
  albums.value.find(a => a.slug === targetAlbumSlug.value) || null,
)

async function loadAlbums() {
  try {
    const res = await $fetch<{ data?: AlbumOption[] }>('/api/albums', {
      params: { includeAll: 'true' },
    })
    albums.value = res.data || []
  }
  catch {
    // 忽略相册列表加载失败
  }
}

function isEntryCompressing(entry: FileEntry): boolean {
  return entry.compressedFile?.jpeg === 'loading'
    || entry.compressedFile?.webp === 'loading'
    || entry.compressedFile?.avif === 'loading'
    || entry.compressedFile?.thumbnail === 'loading'
}

function isEntryReady(entry: FileEntry): boolean {
  return !entry.aiLoading && !isEntryCompressing(entry) && !entry.uploadLoading
}

const readyFiles = computed(() => files.value.filter(isEntryReady))
const processingCount = computed(() => files.value.filter(f => f.aiLoading || isEntryCompressing(f)).length)
const uploadingCount = computed(() => files.value.filter(f => f.uploadLoading).length)
const readyPercent = computed(() => {
  if (files.value.length === 0)
    return 0
  return Math.round((readyFiles.value.length / files.value.length) * 100)
})

function handleBeforeUnload(event: BeforeUnloadEvent) {
  if (files.value.length > 0) {
    event.preventDefault()
  }
}

onMounted(() => {
  if (loggedIn.value) {
    fetchServerAIStatus()
    loadAlbums()
  }
  window.addEventListener('beforeunload', handleBeforeUnload)
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', handleBeforeUnload)
})

watch(loggedIn, (isLoggedIn) => {
  if (isLoggedIn) {
    fetchServerAIStatus()
    loadAlbums()
  }
})

function setFile(fileEntry: FileEntry) {
  const index = files.value.findIndex(f => f.id === fileEntry.id)
  if (index !== -1) {
    files.value[index] = { ...fileEntry }
  }
}

function mergeTags(existing?: string, extra?: string): string {
  const list = [
    ...(existing ? existing.split(',') : []),
    ...(extra ? extra.split(/[,，]/) : []),
  ]
    .map(s => s.trim())
    .filter(Boolean)
  return Array.from(new Set(list)).join(',')
}

function applyBatchTagsToQueue() {
  const raw = batchTagsInput.value.trim()
  if (!raw || files.value.length === 0)
    return
  files.value = files.value.map(entry => ({
    ...entry,
    photo: {
      ...entry.photo,
      tags: mergeTags(entry.photo.tags, raw),
    },
  }))
  toast.success(t('upload_photo.batch_tags_applied', { count: files.value.length }))
}

const pStore = usePhotosStore()
const photosStore = pStore.photosStore

const uploadLimit = pLimit(4)
const derivativeLimit = pLimit(2)
async function upload(fileEntry: FileEntry) {
  fileEntry.uploadLoading = true
  setFile(fileEntry)
  const formData = new FormData()
  if (
    fileEntry.compressedFile?.jpeg instanceof File
    || fileEntry.compressedFile?.webp instanceof File
    || fileEntry.compressedFile?.avif instanceof File
  ) {
    Object.entries(fileEntry.compressedFile || {}).forEach(([type, compressedFile]) => {
      if (compressedFile) {
        formData.append(type, compressedFile)
      }
    })
  }
  else {
    if (fileEntry.compressedFile?.thumbnail instanceof File) {
      formData.append('thumbnail', fileEntry.compressedFile.thumbnail)
    }
    if (fileEntry.file.type === 'image/webp')
      formData.append('webp', fileEntry.file)
    else if (fileEntry.file.type === 'image/avif')
      formData.append('avif', fileEntry.file)
    else
      formData.append('jpeg', fileEntry.file)
  }
  formData.append('fileModified', fileEntry.file.lastModified.toString())
  Object.entries(fileEntry.photo).forEach(([key, value]) => {
    if (value instanceof Date) {
      formData.append(key, value.toISOString())
    }
    else if (typeof value === 'number' || typeof value === 'boolean') {
      formData.append(key, value.toString())
    }
    else if (value != null) {
      formData.append(key, value)
    }
  })

  try {
    await derivativeLimit(() => appendGalleryDerivatives(formData, fileEntry.file)).catch(() => {
      // Unsupported encoders must not block a normal photo upload.
    })
    const response = await uploadLimit(() => $fetch<{
      success: boolean
      photoId?: string
      galleryDerivatives?: number[]
    }>('/api/photos/upload', {
      method: 'POST',
      body: formData,
    }))

    if (response.success) {
      // 若指定了目标相册，自动归入该相册
      if (response.photoId && selectedAlbum.value) {
        try {
          await $fetch(`/api/albums/${selectedAlbum.value.slug}/photos`, {
            method: 'POST',
            body: { photoIds: [response.photoId] },
          })
          toast.success(t('upload_photo.upload_success', { title: fileEntry.photo.title || '' }).trim(), {
            description: t('upload_photo.album_assigned', { title: selectedAlbum.value.title }),
          })
        }
        catch {
          toast.success(t('upload_photo.upload_success', { title: fileEntry.photo.title || '' }).trim(), {
            description: fileEntry.file.name,
          })
        }
      }
      else {
        toast.success(t('upload_photo.upload_success', { title: fileEntry.photo.title || '' }).trim(), { description: fileEntry.file.name })
      }

      if (response.galleryDerivatives?.length !== 2)
        toast.warning(t('upload_photo.derivatives_warning'), { description: fileEntry.file.name })
      const index = files.value.findIndex(f => f.id === fileEntry.id)
      if (index !== -1) {
        files.value.splice(index, 1)
      }
      photosStore.clear()
    }
    else {
      toast.error(t('upload_photo.upload_failed'), { description: t('upload_photo.ai_error_retry') })
      fileEntry.uploadLoading = false
      setFile(fileEntry)
    }
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('upload_photo.upload_failed'), {
      description: error instanceof Error ? error.message : t('upload_photo.upload_failed'),
    })
    fileEntry.uploadLoading = false
    setFile(fileEntry)
  }
}

async function uploadReady() {
  const targets = readyFiles.value
  if (targets.length === 0)
    return
  uploadLoading.value = true
  await Promise.allSettled(targets.map(upload)).finally(() => {
    uploadLoading.value = false
  })
}

async function runAiForAll() {
  if (batchAiRunning.value || files.value.length === 0)
    return
  if (!aiConfig.value.enabled && serverAIStatus.value.configured) {
    aiConfig.value.enabled = true
  }
  batchAiRunning.value = true
  try {
    const targets = files.value.filter(f => !f.aiLoading && !f.uploadLoading)
    await Promise.allSettled(targets.map(entry => processFileAiDescription(entry)))
  }
  finally {
    batchAiRunning.value = false
  }
}

function clearQueue() {
  if (uploadingCount.value > 0)
    return
  files.value = []
}

async function processFileExif(fileEntry: FileEntry) {
  const photo = await getExifData(fileEntry.file).catch((e) => {
    console.warn('parse exif data failed: ', e)
    return {} as ReturnType<typeof getExifData>
  })
  if (!photo.takenAt) {
    photo.takenAt = new Date(fileEntry.file.lastModified)
  }
  fileEntry.photo = { ...fileEntry.photo, ...photo }
  setFile(fileEntry)
}

async function processFileCompress(fileEntry: FileEntry) {
  const fileType = fileEntry.file.type
  const baseFormats = toRaw(uploadConfig.value).formats

  const formatsConfig: CompressMultiResultOption = {}
  const formatKeys = ['jpeg', 'webp', 'avif', 'thumbnail'] as const
  const autoResize = uploadConfig.value.enableAutoResize

  for (const key of formatKeys) {
    const enabled = baseFormats[key]
    if (!enabled)
      continue
    if (fileType === 'image/webp' && (key === 'jpeg' || key === 'webp'))
      continue
    if (fileType === 'image/avif' && (key === 'jpeg' || key === 'webp' || key === 'avif'))
      continue

    switch (key) {
      case 'jpeg':
        formatsConfig.jpeg = { target: 'jpeg', autoResize }
        break
      case 'webp':
        formatsConfig.webp = { target: 'webp', autoResize }
        break
      case 'avif':
        formatsConfig.avif = { target: 'avif', autoResize }
        break
      case 'thumbnail':
        formatsConfig.thumbnail = { target: 'thumbnail' }
        break
    }
  }

  fileEntry.compressedFile = Object.fromEntries(Object.entries(formatsConfig).map(
    ([type, value]) => [type, value ? 'loading' : undefined],
  ))
  if (formatsConfig.thumbnail && aiConfig.value.enabled) {
    fileEntry.aiLoading = true
  }
  setFile(fileEntry)
  await compressImageMultiResult(
    fileEntry.file,
    formatsConfig,
    async (type, file) => {
      fileEntry.compressedFile = {
        ...fileEntry.compressedFile,
        [type]: file,
      }
      setFile(fileEntry)
      if (type === 'thumbnail' && aiConfig.value.enabled) {
        await processFileAiDescription(fileEntry, file)
      }
    },
  )
}

const aiLimit = pLimit(1)
async function processFileAiDescription(fileEntry: FileEntry, thumbnailFile?: File) {
  fileEntry.aiLoading = true
  setFile(fileEntry)
  try {
    const thumbnail = thumbnailFile || fileEntry.compressedFile?.thumbnail
    const hasThumbnail = thumbnail instanceof File
    const fileToAnalyze = hasThumbnail ? thumbnail : fileEntry.file
    const aiData = await aiLimit(() => getAiImageAnalysis(fileToAnalyze, !hasThumbnail, {
      exif: {
        make: fileEntry.photo.make,
        model: fileEntry.photo.model,
        lensModel: fileEntry.photo.lensModel,
        focalLength: fileEntry.photo.focalLength,
        focalLengthIn35mmFormat: fileEntry.photo.focalLengthIn35mmFormat,
        fNumber: fileEntry.photo.fNumber,
        iso: fileEntry.photo.iso,
        exposureTime: fileEntry.photo.exposureTime,
        locationName: fileEntry.photo.locationName,
        takenAt: fileEntry.photo.takenAt,
      },
      useLibraryHints: true,
    }))
    fileEntry.photo = {
      ...fileEntry.photo,
      title: aiData.title,
      caption: aiData.caption,
      semanticDescription: aiData.semanticDescription,
      tags: mergeTags(batchTagsInput.value, aiData.tags.join(',')),
    }
  }
  catch (error: unknown) {
    console.error('Failed to get AI description', error)
    toast.error($t('upload_photo.ai_error'), { description: (error as Error)?.message || $t('upload_photo.ai_error_retry') })
  }
  finally {
    fileEntry.aiLoading = false
    setFile(fileEntry)
  }
}

async function processFile(fileEntry: FileEntry) {
  await processFileExif(fileEntry)
  const task: Promise<unknown>[] = []
  const willGenerateThumbnail = uploadConfig.value.enableCompression && uploadConfig.value.formats.thumbnail
  if (uploadConfig.value.enableCompression) {
    task.push(processFileCompress(fileEntry))
  }
  if (!willGenerateThumbnail && aiConfig.value.enabled) {
    task.push(processFileAiDescription(fileEntry))
  }
  await Promise.allSettled(task)
}

async function processFiles(rawFiles: File[]) {
  const imageFiles = rawFiles.filter(file => file.type.startsWith('image/') || /\.(?:heic|heif|jpg|jpeg|png|webp|avif)$/i.test(file.name))
  if (imageFiles.length === 0)
    return
  const initialTags = mergeTags('', batchTagsInput.value)
  const fileEntries: FileEntry[] = imageFiles.map((file, index) => ({
    id: fileId + index,
    file,
    photo: initialTags ? { tags: initialTags } : {},
  }))
  files.value.push(...fileEntries)
  fileId += imageFiles.length
  Promise.allSettled(fileEntries.map(processFile))
}

function triggerFileInput() {
  fileInputRef.value?.click()
}

function handleFileInputChange(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.files && input.files.length > 0) {
    processFiles(Array.from(input.files))
    input.value = ''
  }
}

function handleDrop(event: DragEvent) {
  isDraggingOver.value = false
  if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
    processFiles(Array.from(event.dataTransfer.files))
  }
}

const activeId = ref<number>()

function closeFile(id: number) {
  const index = files.value.findIndex(f => f.id === id)
  if (index !== -1) {
    files.value.splice(index, 1)
  }
}
</script>

<template>
  <div
    class="mx-auto p-3 flex flex-col gap-3 max-w-7xl w-full sm:p-4 sm:gap-4"
    :class="{ 'pb-36 sm:pb-8': files.length > 0 }"
  >
    <!-- 隐藏的原生文件选择器 -->
    <input
      ref="fileInputRef"
      type="file"
      accept="image/*"
      multiple
      class="hidden"
      @change="handleFileInputChange"
    >

    <!-- 顶部工作台标题 + 快捷预设（目标相册 / 批量标签 / 高级压缩与 AI 设置折叠） -->
    <div class="p-3.5 border rounded-xl bg-card flex flex-col gap-3 sm:p-4">
      <div class="flex flex-wrap gap-2 items-start justify-between">
        <div class="min-w-0">
          <h1 class="text-lg font-semibold">
            {{ $t('upload_photo.studio_title') }}
          </h1>
          <p class="text-xs text-muted-foreground mt-0.5">
            {{ $t('upload_photo.studio_desc') }}
          </p>
        </div>

        <div class="flex flex-wrap gap-2 items-center">
          <Select v-if="canUseAI" v-model="outputLanguage">
            <SelectTrigger class="text-xs h-8 w-28" :title="$t('ai_config.output_language')">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">
                {{ $t('ai_config.lang_auto') }}
              </SelectItem>
              <SelectItem value="en">
                {{ $t('ai_config.lang_en') }}
              </SelectItem>
              <SelectItem value="zh">
                {{ $t('ai_config.lang_zh') }}
              </SelectItem>
            </SelectContent>
          </Select>

          <Button
            variant="outline"
            size="sm"
            class="text-xs h-8"
            @click="showAdvancedConfig = !showAdvancedConfig"
          >
            <div class="i-lucide-sliders-horizontal mr-1.5 size-3.5" />
            <span>{{ $t('upload_photo.advanced_settings') }}</span>
            <div :class="showAdvancedConfig ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="ml-1 size-3.5" />
          </Button>
        </div>
      </div>

      <!-- 业务快捷预设行：目标相册 + 批量附加标签 -->
      <div class="pt-2.5 border-t gap-3 grid grid-cols-1 sm:grid-cols-2">
        <div class="flex flex-col gap-1">
          <Label class="text-xs text-muted-foreground font-medium">{{ $t('upload_photo.target_album') }}</Label>
          <Select v-model="targetAlbumSlug">
            <SelectTrigger class="text-xs h-9">
              <SelectValue :placeholder="$t('upload_photo.target_album_none')" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">
                {{ $t('upload_photo.target_album_none') }}
              </SelectItem>
              <SelectItem v-for="album in albums" :key="album.slug" :value="album.slug">
                {{ album.title }} ({{ album.photoCount }})
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div class="flex flex-col gap-1">
          <Label class="text-xs text-muted-foreground font-medium">{{ $t('upload_photo.batch_tags') }}</Label>
          <div class="flex gap-1.5">
            <Input
              v-model="batchTagsInput"
              :placeholder="$t('upload_photo.batch_tags_placeholder')"
              class="text-xs flex-1 h-9"
            />
            <Button
              v-if="files.length > 0 && batchTagsInput.trim()"
              variant="secondary"
              size="sm"
              class="text-xs shrink-0 h-9"
              @click="applyBatchTagsToQueue"
            >
              {{ $t('upload_photo.apply_batch_tags') }}
            </Button>
          </div>
        </div>
      </div>

      <!-- 折叠收纳的高级压缩与 AI 供应商配置 -->
      <Collapsible v-model:open="showAdvancedConfig">
        <CollapsibleContent class="pt-3 border-t">
          <UploadConfig :disabled="files.length > 0" />
        </CollapsibleContent>
      </Collapsible>
    </div>

    <!-- 双形态现代拖拽上传区：空队列时宽敞居中，有待传照片时自动折叠为紧凑添加条 -->
    <div
      v-if="files.length === 0"
      role="button"
      tabindex="0"
      class="px-6 py-12 border-2 rounded-2xl border-dashed bg-card/60 flex flex-col gap-4 cursor-pointer transition-all items-center justify-center touch-manipulation sm:py-16"
      :class="isDraggingOver ? 'border-primary bg-primary/5 scale-[0.995]' : 'border-border hover:border-primary/50 hover:bg-muted/30'"
      @click="triggerFileInput"
      @keydown.enter.prevent="triggerFileInput"
      @dragover.prevent="isDraggingOver = true"
      @dragleave.prevent="isDraggingOver = false"
      @drop.prevent="handleDrop"
    >
      <div class="rounded-2xl bg-primary/10 flex h-14 w-14 items-center justify-center">
        <div class="i-lucide-image-plus text-primary size-7" />
      </div>
      <div class="text-center flex flex-col gap-1">
        <p class="text-base font-semibold">
          {{ $t('upload_photo.dropzone_title') }}
        </p>
        <p class="text-xs text-muted-foreground">
          {{ $t('upload_photo.dropzone_hint') }}
        </p>
      </div>
      <Button size="sm" class="mt-1 px-5 h-9">
        <div class="i-lucide-upload mr-1.5 size-4" />
        <span>{{ $t('upload_photo.dropzone_select') }}</span>
      </Button>
      <div class="mt-2 flex flex-wrap gap-2 items-center justify-center">
        <span class="text-[11px] text-muted-foreground px-2.5 py-1 rounded-full bg-muted/70 flex gap-1 items-center">
          <div class="i-lucide-camera size-3" />
          {{ $t('upload_photo.dropzone_feature_exif') }}
        </span>
        <span class="text-[11px] text-muted-foreground px-2.5 py-1 rounded-full bg-muted/70 flex gap-1 items-center">
          <div class="i-lucide-zap size-3" />
          {{ $t('upload_photo.dropzone_feature_compress') }}
        </span>
        <span v-if="canUseAI" class="text-[11px] text-muted-foreground px-2.5 py-1 rounded-full bg-muted/70 flex gap-1 items-center">
          <div class="i-lucide-sparkles size-3" />
          {{ $t('upload_photo.dropzone_feature_ai') }}
        </span>
      </div>
    </div>

    <!-- 紧凑态继续添加照片条 -->
    <div
      v-else
      role="button"
      tabindex="0"
      class="px-4 py-3 border rounded-xl border-dashed bg-card flex gap-3 cursor-pointer transition-colors items-center justify-between touch-manipulation"
      :class="isDraggingOver ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50 hover:bg-muted/30'"
      @click="triggerFileInput"
      @keydown.enter.prevent="triggerFileInput"
      @dragover.prevent="isDraggingOver = true"
      @dragleave.prevent="isDraggingOver = false"
      @drop.prevent="handleDrop"
    >
      <div class="flex gap-2.5 min-w-0 items-center">
        <div class="rounded-lg bg-primary/10 flex shrink-0 h-8 w-8 items-center justify-center">
          <div class="i-lucide-image-plus text-primary size-4" />
        </div>
        <span class="text-xs font-medium truncate sm:text-sm">
          {{ $t('upload_photo.dropzone_add_more') }}
        </span>
      </div>
      <Button variant="outline" size="sm" class="text-xs shrink-0 h-8 pointer-events-none">
        {{ $t('upload_photo.dropzone_select') }}
      </Button>
    </div>

    <!-- 队列状态与批量操作栏：桌面端吸顶，移动端悬浮在底部拇指热区 -->
    <div
      v-if="files.length"
      class="p-3 border border-primary/35 rounded-xl bg-background/95 flex flex-col gap-2 shadow-lg inset-x-2 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] fixed z-45 backdrop-blur-md touch-manipulation sm:rounded-lg sm:shadow-sm sm:inset-x-auto sm:bottom-auto sm:top-14 sm:sticky sm:z-40"
    >
      <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div class="text-xs flex flex-wrap gap-2 items-center justify-between sm:text-sm sm:justify-start">
          <span class="font-medium">
            {{ $t('upload_photo.queue_summary', { total: files.length, ready: readyFiles.length, processing: processingCount }) }}
          </span>
          <Badge v-if="uploadingCount > 0" variant="secondary" class="text-[11px]">
            <div class="i-lucide-loader-2 mr-1 size-3 animate-spin" />
            {{ $t('upload_photo.uploading_count', { count: uploadingCount }) }}
          </Badge>
        </div>

        <div class="flex gap-1.5 w-full items-center sm:gap-2 sm:w-auto">
          <ProButton
            v-if="canUseAI"
            variant="outline"
            size="sm"
            class="text-xs flex-1 h-9 sm:flex-none sm:h-8"
            :loading="batchAiRunning"
            :disabled="uploadingCount > 0"
            @click="runAiForAll"
          >
            <div class="i-lucide-sparkles mr-1 size-3.5" />
            <span class="truncate">{{ $t('upload_photo.ai_all_button') }}</span>
          </ProButton>
          <Button
            variant="outline"
            size="icon"
            class="shrink-0 h-9 w-9 sm:px-3 sm:h-8 sm:w-auto"
            :disabled="uploadingCount > 0"
            :title="$t('upload_photo.clear_queue')"
            @click="clearQueue"
          >
            <div class="i-lucide-list-x size-4 sm:mr-1 sm:size-3.5" />
            <span class="text-xs hidden sm:inline">{{ $t('upload_photo.clear_queue') }}</span>
          </Button>
          <ProButton
            size="sm"
            class="text-xs flex-1 h-9 sm:flex-none sm:h-8"
            :disabled="readyFiles.length === 0 || !loggedIn"
            :loading="uploadLoading"
            @click="loggedIn && uploadReady()"
          >
            <div class="i-lucide-upload mr-1 size-3.5" />
            <span class="truncate">
              {{
                readyFiles.length < files.length
                  ? $t('upload_photo.upload_ready', { count: readyFiles.length })
                  : $t('upload_photo.upload_all')
              }}
            </span>
          </ProButton>
        </div>
      </div>

      <div class="rounded-full bg-muted h-1.5 w-full overflow-hidden">
        <div
          class="bg-primary h-full transition-all duration-300"
          :style="{ width: `${readyPercent}%` }"
        />
      </div>
    </div>

    <!-- 待传照片队列 -->
    <div v-if="files.length > 0" class="flex flex-col gap-3">
      <UploadPhoto
        v-for="file in files"
        :id="file.id"
        :key="file.id"
        v-model:active-id="activeId"
        v-model="file.photo"
        :file="file.file"
        :compress-file="file.compressedFile"
        :ai-loading="file.aiLoading"
        :upload-loading="file.uploadLoading"
        :can-use-ai="canUseAI"
        @upload="upload(file)"
        @generate="processFileAiDescription(file)"
        @close="closeFile(file.id)"
      />
    </div>
  </div>
</template>
