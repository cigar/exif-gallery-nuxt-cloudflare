<script setup lang="ts">
import type { SerializeObject } from 'nitropack'
import type { ImageAnalysisResult } from '~~/shared/utils/ai-analysis'
import type { AIOutputLanguage } from '~/composables/useAIConfig'

const emit = defineEmits<{
  completed: []
}>()

const open = defineModel<boolean>('open', { default: false })

const { t } = useI18n()
const { loggedIn } = useUserSession()
const { config: aiConfig, serverAIStatus, fetchServerAIStatus } = useAIConfig()
const pStore = usePhotosStore()

interface MissingResponse {
  totalCount: number
  missingCount: number
  photos: SerializeObject<APIDataPhoto>[]
}

type BackfillMode = 'missingOnly' | 'overwriteAll'

const mode = ref<BackfillMode>('missingOnly')
const autoAssignAlbum = ref(false)
const outputLanguage = computed<AIOutputLanguage>({
  get: () => aiConfig.value.outputLanguage || 'auto',
  set: (val) => {
    aiConfig.value.outputLanguage = val
  },
})
const loadingList = ref(false)
const totalCount = ref(0)
const missingCount = ref(0)
const candidatePhotos = ref<IPhoto[]>([])

const running = ref(false)
const paused = ref(false)
const stopRequested = ref(false)

const processedCount = ref(0)
const successCount = ref(0)
const failedPhotos = ref<Array<{ photo: IPhoto, reason: string }>>([])
const currentPhoto = ref<IPhoto | null>(null)
const lastResult = ref<(ImageAnalysisResult & { photoId: string }) | null>(null)

const targetCount = computed(() => candidatePhotos.value.length)
const progressPercent = computed(() => {
  if (targetCount.value === 0)
    return 0
  return Math.round((processedCount.value / targetCount.value) * 100)
})

async function loadCandidates() {
  if (!loggedIn.value)
    return
  loadingList.value = true
  try {
    const res = await $fetch<MissingResponse>('/api/ai/missing', {
      params: {
        includeComplete: mode.value === 'overwriteAll' ? 'true' : 'false',
      },
    })
    totalCount.value = res.totalCount
    missingCount.value = res.missingCount
    candidatePhotos.value = res.photos.map(deserializePhoto)
  }
  catch (error: unknown) {
    console.error('Failed to load missing photos:', error)
    toast.error(t('admin.backfill_load_failed'))
  }
  finally {
    loadingList.value = false
  }
}

watch(open, (isOpen) => {
  if (isOpen) {
    fetchServerAIStatus()
    loadCandidates()
  }
})

watch(mode, () => {
  if (open.value && !running.value) {
    loadCandidates()
  }
})

function getPhotoThumbnailPath(photo: IPhoto): string {
  return photo.thumbnail || photo.webp || photo.jpeg || photo.avif || ''
}

function waitWhilePaused(): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      if (!paused.value || stopRequested.value) {
        resolve()
        return
      }
      setTimeout(check, 200)
    }
    check()
  })
}

async function runQueue(queue: IPhoto[]) {
  if (!loggedIn.value || queue.length === 0 || running.value)
    return

  if (!aiConfig.value.enabled && serverAIStatus.value.configured) {
    aiConfig.value.enabled = true
  }

  running.value = true
  paused.value = false
  stopRequested.value = false
  processedCount.value = 0
  successCount.value = 0
  failedPhotos.value = []
  lastResult.value = null

  try {
    for (const photo of queue) {
      if (stopRequested.value)
        break
      if (paused.value) {
        await waitWhilePaused()
        if (stopRequested.value)
          break
      }

      currentPhoto.value = photo
      const thumbPath = getPhotoThumbnailPath(photo)
      if (!thumbPath) {
        failedPhotos.value.push({ photo, reason: 'No image file' })
        processedCount.value++
        continue
      }

      try {
        const aiData = await getAiImageAnalysisFromUrl(`/photos/${thumbPath}`, !photo.thumbnail, {
          exif: {
            make: photo.make,
            model: photo.model,
            lensModel: photo.lensModel,
            focalLength: photo.focalLength,
            focalLengthIn35mmFormat: photo.focalLengthIn35mmFormat,
            fNumber: photo.fNumber,
            iso: photo.iso,
            exposureTime: photo.exposureTime,
            locationName: photo.locationName,
            takenAt: photo.takenAt,
          },
          useLibraryHints: true,
        })

        const onlyMissing = mode.value === 'missingOnly'
        const nextTitle = onlyMissing && photo.title?.trim() ? photo.title : aiData.title
        const nextCaption = onlyMissing && photo.caption?.trim() ? photo.caption : aiData.caption
        const nextSemantic = onlyMissing && photo.semanticDescription?.trim()
          ? photo.semanticDescription
          : aiData.semanticDescription
        const nextTags = onlyMissing && photo.tags?.trim()
          ? photo.tags
          : aiData.tags.join(',')

        const updated = await $fetch<SerializeObject<APIDataPhoto>>(`/api/photos/${photo.id}`, {
          method: 'PUT',
          body: {
            title: nextTitle,
            caption: nextCaption,
            tags: nextTags,
            semanticDescription: nextSemantic,
          },
        })

        pStore.updatePhoto(deserializePhoto(updated))

        if (autoAssignAlbum.value && aiData.suggestedAlbumSlug) {
          await $fetch(`/api/albums/${aiData.suggestedAlbumSlug}/photos`, {
            method: 'POST',
            body: { photoIds: [photo.id] },
          }).catch(() => {
            // 相册归类失败不阻断主流程
          })
        }

        lastResult.value = { ...aiData, photoId: photo.id }
        successCount.value++
      }
      catch (error: unknown) {
        const reason = error instanceof Error ? error.message : 'Unknown error'
        console.error('Backfill failed for photo:', photo.id, reason)
        failedPhotos.value.push({ photo, reason })
      }
      finally {
        processedCount.value++
      }
    }

    if (successCount.value > 0) {
      emit('completed')
      toast.success(t('admin.batch_ai_success', { count: successCount.value }))
    }
    await loadCandidates()
  }
  finally {
    running.value = false
    paused.value = false
    currentPhoto.value = null
  }
}

function startBackfill() {
  runQueue([...candidatePhotos.value])
}

function retryFailed() {
  const retryList = failedPhotos.value.map(item => item.photo)
  if (retryList.length > 0) {
    runQueue(retryList)
  }
}

function stopBackfill() {
  stopRequested.value = true
  paused.value = false
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="p-4 max-w-[calc(100vw-1.5rem)] w-[calc(100vw-1.5rem)] sm:p-6 sm:max-w-xl">
      <DialogHeader>
        <DialogTitle class="flex gap-2 items-center">
          <div class="i-lucide-sparkles text-primary" />
          <span>{{ $t('admin.backfill_title') }}</span>
        </DialogTitle>
        <DialogDescription>
          {{ $t('admin.backfill_desc', { total: totalCount, missing: missingCount }) }}
        </DialogDescription>
      </DialogHeader>

      <div class="py-2 flex flex-col gap-4">
        <!-- 模式选择 -->
        <div class="gap-2 grid grid-cols-1 sm:grid-cols-2">
          <button
            type="button"
            class="p-3 text-left border rounded-lg transition-colors"
            :class="mode === 'missingOnly' ? 'border-primary bg-primary/5' : 'hover:bg-muted/40'"
            :disabled="running"
            @click="mode = 'missingOnly'"
          >
            <div class="text-sm font-medium">
              {{ $t('admin.backfill_mode_missing') }}
            </div>
            <div class="text-xs text-muted-foreground mt-0.5">
              {{ $t('admin.backfill_mode_missing_desc', { count: missingCount }) }}
            </div>
          </button>
          <button
            type="button"
            class="p-3 text-left border rounded-lg transition-colors"
            :class="mode === 'overwriteAll' ? 'border-primary bg-primary/5' : 'hover:bg-muted/40'"
            :disabled="running"
            @click="mode = 'overwriteAll'"
          >
            <div class="text-sm font-medium">
              {{ $t('admin.backfill_mode_all') }}
            </div>
            <div class="text-xs text-muted-foreground mt-0.5">
              {{ $t('admin.backfill_mode_all_desc', { count: totalCount }) }}
            </div>
          </button>
        </div>

        <!-- AI 输出语言 + 自动相册归类 -->
        <div class="flex flex-wrap gap-3 items-center justify-between">
          <label class="text-sm flex gap-2 cursor-pointer select-none items-center">
            <Checkbox v-model="autoAssignAlbum" :disabled="running" />
            <span>{{ $t('admin.backfill_auto_album') }}</span>
          </label>
          <div class="flex gap-2 items-center">
            <Label class="text-xs text-muted-foreground shrink-0">
              {{ $t('ai_config.output_language') }}
            </Label>
            <Select v-model="outputLanguage" :disabled="running">
              <SelectTrigger class="text-xs h-8 w-36">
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
          </div>
        </div>

        <!-- 进度与实时预览 -->
        <div v-if="running || processedCount > 0" class="p-3 border rounded-lg bg-muted/30 flex flex-col gap-3">
          <div class="text-sm flex items-center justify-between">
            <span>
              {{ $t('admin.backfill_progress', { done: processedCount, total: targetCount, success: successCount, failed: failedPhotos.length }) }}
            </span>
            <span class="text-xs text-muted-foreground font-mono">{{ progressPercent }}%</span>
          </div>
          <div class="rounded-full bg-muted h-2 w-full overflow-hidden">
            <div class="bg-primary h-full transition-all duration-300" :style="{ width: `${progressPercent}%` }" />
          </div>

          <div v-if="currentPhoto" class="flex gap-3 items-center">
            <img
              v-if="getPhotoThumbnailPath(currentPhoto)"
              :src="`/photos/${getPhotoThumbnailPath(currentPhoto)}`"
              class="rounded shrink-0 h-12 w-16 object-cover"
              :alt="currentPhoto.title || currentPhoto.fileName"
            >
            <div class="text-xs flex-1 min-w-0">
              <div class="font-medium truncate">
                {{ $t('admin.backfill_processing') }}: {{ currentPhoto.title || currentPhoto.fileName }}
              </div>
              <div class="text-muted-foreground truncate">
                {{ formatCameraText(currentPhoto) }}
              </div>
            </div>
          </div>

          <div v-if="lastResult" class="text-xs text-muted-foreground pt-2 border-t flex flex-col gap-1">
            <div class="flex flex-wrap gap-1.5 items-center">
              <span class="text-foreground font-medium">{{ lastResult.title || $t('upload_photo.untitled') }}</span>
              <Badge v-if="lastResult.colorTone" variant="outline" class="text-[10px] px-1.5 py-0">
                {{ $t(`color_tone.${lastResult.colorTone}`) }}
              </Badge>
              <Badge v-if="lastResult.mood" variant="secondary" class="text-[10px] px-1.5 py-0">
                {{ lastResult.mood }}
              </Badge>
            </div>
            <p v-if="lastResult.caption" class="truncate">
              {{ lastResult.caption }}
            </p>
          </div>
        </div>

        <!-- 失败列表提示 -->
        <div v-if="!running && failedPhotos.length > 0" class="text-xs text-destructive p-2.5 border border-destructive/30 rounded-lg bg-destructive/5 flex items-center justify-between">
          <span>{{ $t('admin.backfill_failed_summary', { count: failedPhotos.length }) }}</span>
          <Button variant="outline" size="sm" class="text-xs h-7" @click="retryFailed">
            {{ $t('admin.backfill_retry_failed') }}
          </Button>
        </div>
      </div>

      <DialogFooter class="flex flex-wrap gap-2">
        <template v-if="running">
          <Button variant="outline" @click="paused = !paused">
            <div :class="paused ? 'i-lucide-play' : 'i-lucide-pause'" class="mr-1.5" />
            <span>{{ paused ? $t('admin.backfill_resume') : $t('admin.backfill_pause') }}</span>
          </Button>
          <Button variant="destructive" @click="stopBackfill">
            <div class="i-lucide-square mr-1.5" />
            <span>{{ $t('admin.backfill_stop') }}</span>
          </Button>
        </template>
        <template v-else>
          <Button variant="outline" @click="open = false">
            {{ $t('edit_photo.cancel') }}
          </Button>
          <ProButton
            :loading="loadingList"
            :disabled="!loggedIn || targetCount === 0"
            @click="startBackfill"
          >
            <div class="i-lucide-sparkles mr-1.5" />
            <span>{{ $t('admin.backfill_start', { count: targetCount }) }}</span>
          </ProButton>
        </template>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
