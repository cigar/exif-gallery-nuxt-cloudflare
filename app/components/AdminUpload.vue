<script setup lang="ts">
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

const { t } = useI18n()
const { loggedIn } = useUserSession()

let fileId = 0

const files = ref<FileEntry[]>([])
const uploadLoading = ref(false)
const batchAiRunning = ref(false)

const { config: uploadConfig } = useUploadConfig()
const { config: aiConfig, serverAIStatus, fetchServerAIStatus } = useAIConfig()

const canUseAI = computed(() => Boolean(aiConfig.value.enabled || serverAIStatus.value.configured))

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
  }
  window.addEventListener('beforeunload', handleBeforeUnload)
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', handleBeforeUnload)
})

watch(loggedIn, (isLoggedIn) => {
  if (isLoggedIn) {
    fetchServerAIStatus()
  }
})

function setFile(fileEntry: FileEntry) {
  const index = files.value.findIndex(f => f.id === fileEntry.id)
  if (index !== -1) {
    files.value[index] = { ...fileEntry }
  }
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
    // thumbnail only
    if (fileEntry.compressedFile?.thumbnail instanceof File) {
      formData.append('thumbnail', fileEntry.compressedFile.thumbnail)
    }
    // original file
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
    // Make variants from the original in the browser, never at request time.
    await derivativeLimit(() => appendGalleryDerivatives(formData, fileEntry.file)).catch(() => {
      // Unsupported encoders must not block a normal photo upload.
    })
    const response = await uploadLimit(() => $fetch<{
      success: boolean
      galleryDerivatives?: number[]
    }>('/api/photos/upload', {
      method: 'POST',
      body: formData,
    }))

    if (response.success) {
      toast.success(t('upload_photo.upload_success', { title: fileEntry.photo.title || '' }).trim(), { description: fileEntry.file.name })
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
      tags: aiData.tags.join(','),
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
  const fileEntries: FileEntry[] = rawFiles.map((file, index) => ({
    id: fileId + index,
    file,
    photo: {},
  }))
  files.value.push(...fileEntries)
  fileId += rawFiles.length
  Promise.allSettled(fileEntries.map(processFile))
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
  <div class="mx-auto mb-12 p-3 container flex flex-col gap-3 sm:p-4 sm:gap-4">
    <UploadConfig :disabled="files.length > 0" />

    <FileUpload
      class="border border-neutral-200 rounded-lg border-dashed dark:border-neutral-800"
      multiple
      accept="image/*"
      @change="processFiles"
    >
      <FileUploadGrid />
    </FileUpload>

    <!-- 队列状态与批量操作吸顶条 -->
    <div
      v-if="files.length"
      class="p-3 border rounded-lg bg-background/95 flex flex-col gap-2 shadow-sm top-14 sticky z-40 backdrop-blur"
    >
      <div class="flex flex-wrap gap-2 items-center justify-between">
        <div class="text-sm flex flex-wrap gap-2 items-center">
          <span class="font-medium">
            {{ $t('upload_photo.queue_summary', { total: files.length, ready: readyFiles.length, processing: processingCount }) }}
          </span>
          <Badge v-if="uploadingCount > 0" variant="secondary">
            <div class="i-lucide-loader-2 mr-1 animate-spin" />
            {{ $t('upload_photo.uploading_count', { count: uploadingCount }) }}
          </Badge>
        </div>
        <div class="flex flex-wrap gap-1.5 w-full items-center sm:gap-2 sm:w-auto">
          <ProButton
            v-if="canUseAI"
            variant="outline"
            size="sm"
            :loading="batchAiRunning"
            :disabled="uploadingCount > 0"
            @click="runAiForAll"
          >
            <div class="i-lucide-sparkles mr-1" />
            <span>{{ $t('upload_photo.ai_all_button') }}</span>
          </ProButton>
          <Button
            variant="outline"
            size="sm"
            :disabled="uploadingCount > 0"
            @click="clearQueue"
          >
            <div class="i-lucide-trash-2 mr-1" />
            <span>{{ $t('upload_photo.clear_queue') }}</span>
          </Button>
          <ProButton
            size="sm"
            :disabled="readyFiles.length === 0 || !loggedIn"
            :loading="uploadLoading"
            @click="loggedIn && uploadReady()"
          >
            <div class="i-lucide-upload mr-1" />
            <span>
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
      @upload="upload(file)"
      @generate="processFileAiDescription(file)"
      @close="closeFile(file.id)"
    />
  </div>
</template>

<style scoped>
</style>
