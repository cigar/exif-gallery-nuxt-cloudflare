<script setup lang="ts">
import type { SerializeObject } from 'nitropack'
import type { AIOutputLanguage } from '~/composables/useAIConfig'

const {
  photo,
  canPrev = false,
  canNext = false,
  positionLabel,
} = defineProps<{
  photo: IPhoto | undefined
  canPrev?: boolean
  canNext?: boolean
  positionLabel?: string
}>()

const emit = defineEmits<{
  prev: []
  next: []
  saved: [photo: IPhoto]
}>()

const open = defineModel<boolean>('open')

const slots = useSlots()
const { t } = useI18n()
const localePath = useLocalePath()
const { loggedIn } = useUserSession()
const { config: aiConfig, serverAIStatus, fetchServerAIStatus } = useAIConfig()
const pStore = usePhotosStore()

const editedPhoto = ref<IPhoto>()
const isSaving = ref(false)
const isGeneratingAI = ref(false)
const aiInsights = ref<{ colorTone?: string, mood?: string, suggestedAlbumSlug?: string } | null>(null)
const assigningAlbum = ref(false)

// 可折叠低频区块状态（默认折叠，消除低频输入框的视觉噪音）
const exifOpen = ref(false)
const gpsOpen = ref(false)
const semanticOpen = ref(false)

// 常用标签快速点选
const popularTags = ref<string[]>([])
async function loadPopularTags() {
  if (popularTags.value.length > 0)
    return
  try {
    const res = await $fetch<{ data?: Array<{ name: string, photoCount: number }> }>('/api/tags', {
      params: { limit: 16 },
    })
    popularTags.value = (res.data || []).map(item => item.name).filter(Boolean)
  }
  catch {
    // 忽略标签推荐加载失败
  }
}

const canUseAI = computed(() => {
  return Boolean(aiConfig.value.enabled || serverAIStatus.value.configured)
})

const outputLanguage = computed<AIOutputLanguage>({
  get: () => aiConfig.value.outputLanguage || 'auto',
  set: (val) => {
    aiConfig.value.outputLanguage = val
  },
})

const isFavorite = computed({
  get: () => Boolean(editedPhoto.value?.priorityOrder && editedPhoto.value.priorityOrder > 0),
  set: (val: boolean) => {
    if (editedPhoto.value) {
      editedPhoto.value.priorityOrder = val ? 1 : 0
    }
  },
})

const currentTagsList = computed<string[]>(() => {
  if (!editedPhoto.value?.tags)
    return []
  return editedPhoto.value.tags.split(',').map(s => s.trim()).filter(Boolean)
})

function toggleQuickTag(tagName: string) {
  if (!editedPhoto.value)
    return
  const list = [...currentTagsList.value]
  const idx = list.indexOf(tagName)
  if (idx !== -1) {
    list.splice(idx, 1)
  }
  else {
    list.push(tagName)
  }
  editedPhoto.value.tags = list.join(',')
}

// 脏状态检测（对比原始 photo 与当前编辑态）
function snapshotPhoto(target?: IPhoto): string {
  if (!target)
    return ''
  return JSON.stringify({
    title: target.title || '',
    caption: target.caption || '',
    semanticDescription: target.semanticDescription || '',
    tags: target.tags || '',
    make: target.make || '',
    model: target.model || '',
    lensMake: target.lensMake || '',
    lensModel: target.lensModel || '',
    focalLength: target.focalLength ?? null,
    focalLengthIn35mmFormat: target.focalLengthIn35mmFormat ?? null,
    fNumber: target.fNumber ?? null,
    iso: target.iso ?? null,
    exposureTime: target.exposureTime ?? null,
    exposureCompensation: target.exposureCompensation ?? null,
    locationName: target.locationName || '',
    latitude: target.latitude ?? null,
    longitude: target.longitude ?? null,
    priorityOrder: target.priorityOrder ?? 0,
    hidden: Boolean(target.hidden),
    takenAt: target.takenAt instanceof Date ? target.takenAt.toISOString() : (target.takenAt || ''),
  })
}

const isDirty = computed(() => snapshotPhoto(editedPhoto.value) !== snapshotPhoto(photo))

function resetChanges() {
  if (photo) {
    editedPhoto.value = { ...photo }
  }
}

const previewImageSrc = computed(() => {
  const target = editedPhoto.value
  if (!target)
    return ''
  const path = target.webp || target.jpeg || target.thumbnail || target.avif
  return path ? `/photos/${path}` : ''
})

const exifSummaryText = computed(() => {
  const p = editedPhoto.value
  if (!p)
    return ''
  const parts: string[] = []
  const camera = formatCameraText(p)
  if (camera && camera !== '--')
    parts.push(camera)
  if (p.focalLengthIn35mmFormat || p.focalLength)
    parts.push(`${Math.round(p.focalLengthIn35mmFormat || p.focalLength || 0)}mm`)
  if (p.fNumber)
    parts.push(`f/${Number(p.fNumber).toFixed(1).replace(/\.0$/, '')}`)
  if (p.iso)
    parts.push(`ISO ${p.iso}`)
  return parts.join(' · ')
})

function handleDialogKeydown(event: KeyboardEvent) {
  if (!open.value)
    return
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    if (loggedIn.value && !isSaving.value && !isGeneratingAI.value) {
      saveChanges(false)
    }
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleDialogKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleDialogKeydown)
})

watch(() => photo, (val) => {
  if (val) {
    editedPhoto.value = { ...val }
    aiInsights.value = null
  }
}, { immediate: true })

watch(open, (val) => {
  if (val && photo) {
    editedPhoto.value = { ...photo }
    aiInsights.value = null
    exifOpen.value = false
    gpsOpen.value = false
    if (loggedIn.value) {
      fetchServerAIStatus()
      loadPopularTags()
    }
  }
}, { immediate: true })

function getPhotoSourceForAI(target: IPhoto): { path: string, needsCompress: boolean } | null {
  if (target.thumbnail) {
    return { path: `/photos/${target.thumbnail}`, needsCompress: false }
  }
  const fallback = target.webp || target.jpeg || target.avif
  if (!fallback)
    return null
  return { path: `/photos/${fallback}`, needsCompress: true }
}

async function generateWithAI() {
  if (!editedPhoto.value || isGeneratingAI.value)
    return

  const source = getPhotoSourceForAI(editedPhoto.value)
  if (!source) {
    toast.error(t('upload_photo.ai_error'))
    return
  }

  if (!aiConfig.value.enabled && serverAIStatus.value.configured) {
    aiConfig.value.enabled = true
  }

  try {
    isGeneratingAI.value = true
    const aiData = await getAiImageAnalysisFromUrl(source.path, source.needsCompress, {
      exif: {
        make: editedPhoto.value.make,
        model: editedPhoto.value.model,
        lensModel: editedPhoto.value.lensModel,
        focalLength: editedPhoto.value.focalLength,
        focalLengthIn35mmFormat: editedPhoto.value.focalLengthIn35mmFormat,
        fNumber: editedPhoto.value.fNumber,
        iso: editedPhoto.value.iso,
        exposureTime: editedPhoto.value.exposureTime,
        locationName: editedPhoto.value.locationName,
        takenAt: editedPhoto.value.takenAt,
      },
      useLibraryHints: true,
    })
    editedPhoto.value = {
      ...editedPhoto.value,
      title: aiData.title,
      caption: aiData.caption,
      tags: aiData.tags.join(','),
      semanticDescription: aiData.semanticDescription,
    }
    aiInsights.value = {
      colorTone: aiData.colorTone,
      mood: aiData.mood,
      suggestedAlbumSlug: aiData.suggestedAlbumSlug,
    }
    toast.success(t('edit_photo.ai_fill_success'))
  }
  catch (error: unknown) {
    console.error(error)
    const message = error instanceof Error ? error.message : t('upload_photo.ai_error_retry')
    toast.error(t('upload_photo.ai_error'), { description: message })
  }
  finally {
    isGeneratingAI.value = false
  }
}

async function assignSuggestedAlbum() {
  const slug = aiInsights.value?.suggestedAlbumSlug
  if (!slug || !editedPhoto.value || assigningAlbum.value)
    return
  assigningAlbum.value = true
  try {
    await $fetch(`/api/albums/${slug}/photos`, {
      method: 'POST',
      body: { photoIds: [editedPhoto.value.id] },
    })
    toast.success(t('edit_photo.album_assign_success', { slug }))
    aiInsights.value = { ...aiInsights.value, suggestedAlbumSlug: undefined }
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('edit_photo.update_failed'))
  }
  finally {
    assigningAlbum.value = false
  }
}

function buildUpdatePayload(target: IPhoto) {
  const payload: Record<string, string | number | boolean> = {}

  const stringFields = [
    'title',
    'caption',
    'semanticDescription',
    'tags',
    'make',
    'model',
    'lensMake',
    'lensModel',
    'locationName',
  ] as const

  for (const field of stringFields) {
    const val = target[field]
    if (typeof val === 'string') {
      payload[field] = val
    }
    else if (val === undefined || val === null) {
      payload[field] = ''
    }
  }

  const numberFields = [
    'focalLength',
    'focalLengthIn35mmFormat',
    'fNumber',
    'iso',
    'exposureTime',
    'exposureCompensation',
    'latitude',
    'longitude',
    'priorityOrder',
  ] as const

  for (const field of numberFields) {
    const val = target[field]
    if (typeof val === 'number' && Number.isFinite(val)) {
      payload[field] = val
    }
  }

  if (target.takenAt instanceof Date && !Number.isNaN(target.takenAt.getTime())) {
    payload.takenAt = target.takenAt.toISOString()
  }
  else if (typeof target.takenAt === 'string' && target.takenAt) {
    payload.takenAt = target.takenAt
  }

  payload.hidden = Boolean(target.hidden)

  return payload
}

async function saveChanges(advanceNext = false) {
  if (!editedPhoto.value)
    return

  try {
    isSaving.value = true
    const updated = await $fetch<SerializeObject<APIDataPhoto>>(`/api/photos/${editedPhoto.value.id}`, {
      method: 'PUT',
      body: buildUpdatePayload(editedPhoto.value),
    })

    const deserialized = deserializePhoto(updated)
    pStore.updatePhoto(deserialized)
    emit('saved', deserialized)

    toast.success(t('edit_photo.update_success'))

    if (advanceNext && canNext) {
      emit('next')
    }
    else {
      open.value = false
    }
  }
  catch (error: unknown) {
    console.error(error)
    const message = error instanceof Error ? error.message : t('upload_photo.ai_error_retry')
    toast.error(t('edit_photo.update_failed'), {
      description: message,
    })
  }
  finally {
    isSaving.value = false
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogTrigger v-if="slots.default" as-child>
      <slot />
    </DialogTrigger>
    <DialogContent class="p-0 rounded-none flex flex-col gap-0 h-[100dvh] max-h-[100dvh] max-w-none w-screen overflow-hidden sm:rounded-lg lg:max-w-5xl sm:h-auto sm:max-h-[92dvh] sm:max-w-[92dvw] sm:w-[calc(100vw-1rem)]">
      <!-- 顶部极简标题栏 -->
      <DialogHeader class="px-4 py-3 pr-12 border-b flex flex-row flex-wrap gap-2 items-center justify-between sm:px-5">
        <div class="flex gap-2.5 items-center">
          <DialogTitle class="text-base font-semibold">
            {{ $t('edit_photo.title') }}
          </DialogTitle>
          <Badge v-if="isDirty" variant="secondary" class="text-[11px] text-amber-600 px-1.5 py-0 dark:text-amber-400">
            {{ $t('edit_photo.unsaved') }}
          </Badge>
          <div v-if="canPrev || canNext" class="ml-1 flex gap-1 items-center">
            <Button
              variant="outline"
              size="icon"
              class="h-7 w-7"
              :disabled="!canPrev || isSaving"
              :title="$t('edit_photo.prev_photo')"
              @click="emit('prev')"
            >
              <div class="i-lucide-chevron-left size-4" />
            </Button>
            <span v-if="positionLabel" class="text-xs text-muted-foreground font-mono px-1">
              {{ positionLabel }}
            </span>
            <Button
              variant="outline"
              size="icon"
              class="h-7 w-7"
              :disabled="!canNext || isSaving"
              :title="$t('edit_photo.next_photo')"
              @click="emit('next')"
            >
              <div class="i-lucide-chevron-right size-4" />
            </Button>
          </div>
        </div>
      </DialogHeader>

      <!-- 主体：黄金双栏摄影工作台（桌面左图右表单，移动上下堆叠） -->
      <div v-if="editedPhoto" class="flex-1 grid grid-cols-1 min-h-0 overflow-y-auto lg:grid-cols-[minmax(320px,42%)_1fr] lg:overflow-hidden">
        <!-- 左栏：暗房预览 + 实时元数据卡 + 策展快捷栏 -->
        <div class="p-4 border-b bg-muted/20 flex flex-col gap-3.5 sm:p-5 lg:border-r lg:border-b-0 lg:overflow-y-auto">
          <div class="rounded-lg bg-zinc-950/90 flex max-h-72 min-h-48 items-center justify-center relative overflow-hidden lg:max-h-80">
            <img
              v-if="previewImageSrc"
              :src="previewImageSrc"
              :alt="editedPhoto.title || editedPhoto.fileName"
              class="max-h-72 max-w-full object-contain lg:max-h-80"
            >
            <NuxtLink
              :to="localePath(`/p/${editedPhoto.id}`)"
              target="_blank"
              class="text-white/80 p-1.5 rounded-md bg-black/50 transition-colors right-2 top-2 absolute backdrop-blur hover:text-white hover:bg-black/75"
              :title="$t('button.view_photo')"
            >
              <div class="i-lucide-maximize-2 size-3.5" />
            </NuxtLink>
          </div>

          <!-- 实时同步的预览摘要 -->
          <div class="flex flex-col gap-1">
            <div class="text-sm font-semibold truncate">
              {{ editedPhoto.title || $t('upload_photo.untitled') }}
            </div>
            <p v-if="editedPhoto.caption" class="text-xs text-muted-foreground line-clamp-2">
              {{ editedPhoto.caption }}
            </p>
            <div class="text-[11px] text-muted-foreground font-mono mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
              <span v-if="editedPhoto.takenAt">{{ formatDate(editedPhoto.takenAt) }}</span>
              <span v-if="exifSummaryText">{{ exifSummaryText }}</span>
            </div>
          </div>

          <!-- 策展快捷操作组 -->
          <div class="pt-1 flex flex-wrap gap-2 items-center">
            <Button
              size="sm"
              class="text-xs flex-1 h-8"
              :variant="isFavorite ? 'default' : 'outline'"
              @click="isFavorite = !isFavorite"
            >
              <div class="i-lucide-star mr-1.5 size-3.5" :class="isFavorite ? 'text-amber-300' : 'text-amber-500'" />
              <span>{{ $t('edit_photo.favorite_photo') }}</span>
            </Button>
            <Button
              size="sm"
              class="text-xs flex-1 h-8"
              :variant="editedPhoto.hidden ? 'secondary' : 'outline'"
              @click="editedPhoto.hidden = !editedPhoto.hidden"
            >
              <div :class="editedPhoto.hidden ? 'i-lucide-eye-off' : 'i-lucide-eye'" class="mr-1.5 size-3.5" />
              <span>{{ editedPhoto.hidden ? $t('admin.hidden_badge') : $t('admin.filter_public') }}</span>
            </Button>
          </div>

          <!-- AI 识图补全 + 输出语言快捷切换 -->
          <div v-if="canUseAI" class="p-2.5 border rounded-lg bg-background flex flex-col gap-2">
            <div class="flex gap-2 items-center justify-between">
              <ProButton
                variant="outline"
                size="sm"
                class="text-xs flex-1 h-8"
                :loading="isGeneratingAI"
                :disabled="!loggedIn || isSaving"
                @click="loggedIn && generateWithAI()"
              >
                <div class="i-lucide-sparkles text-primary mr-1.5 size-3.5" />
                <span>{{ $t('edit_photo.ai_fill') }}</span>
              </ProButton>
              <Select v-model="outputLanguage" :disabled="isGeneratingAI">
                <SelectTrigger class="text-xs shrink-0 h-8 w-24">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">
                    {{ $t('ai_config.lang_auto') }}
                  </SelectItem>
                  <SelectItem value="en">
                    English
                  </SelectItem>
                  <SelectItem value="zh">
                    中文
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div
              v-if="aiInsights && (aiInsights.colorTone || aiInsights.mood || aiInsights.suggestedAlbumSlug)"
              class="pt-2 border-t flex flex-wrap gap-1.5 items-center justify-between"
            >
              <div class="flex flex-wrap gap-1 items-center">
                <Badge v-if="aiInsights.colorTone" variant="outline" class="text-[10px]">
                  {{ $t(`color_tone.${aiInsights.colorTone}`) }}
                </Badge>
                <Badge v-if="aiInsights.mood" variant="secondary" class="text-[10px]">
                  {{ aiInsights.mood }}
                </Badge>
              </div>
              <ProButton
                v-if="aiInsights.suggestedAlbumSlug"
                variant="ghost"
                size="sm"
                class="text-[11px] px-2 h-6"
                :loading="assigningAlbum"
                @click="assignSuggestedAlbum"
              >
                <div class="i-lucide-folder-plus mr-1 size-3" />
                <span>{{ $t('edit_photo.assign_album', { slug: aiInsights.suggestedAlbumSlug }) }}</span>
              </ProButton>
            </div>
          </div>
        </div>

        <!-- 右栏：聚焦核心字段 + 低频 EXIF 折叠 -->
        <div class="p-4 flex flex-col gap-5 sm:p-5 lg:overflow-y-auto">
          <!-- 1. 核心内容（始终展开） -->
          <div class="flex flex-col gap-3.5">
            <div class="flex flex-col gap-1.5">
              <Label class="text-xs text-muted-foreground font-medium">{{ $t('basic_info.photo_title') }}</Label>
              <Input v-model="editedPhoto.title" :placeholder="$t('upload_photo.untitled')" />
            </div>

            <div class="flex flex-col gap-1.5">
              <div class="flex gap-2 items-center justify-between">
                <Label class="text-xs text-muted-foreground font-medium">{{ $t('basic_info.description') }}</Label>
                <span class="text-[11px] text-muted-foreground/80">{{ $t('basic_info.description_hint') }}</span>
              </div>
              <Input v-model="editedPhoto.caption" :placeholder="$t('basic_info.description_hint')" />
            </div>

            <!-- 标签 + 常用标签一键点选 -->
            <div class="flex flex-col gap-1.5">
              <Label class="text-xs text-muted-foreground font-medium">{{ $t('basic_info.tags') }}</Label>
              <TagsInputString v-model="editedPhoto.tags">
                <TagsInputItem v-for="tag in currentTagsList" :key="tag" :value="tag">
                  <TagsInputItemText />
                  <TagsInputItemDelete />
                </TagsInputItem>
                <TagsInputInput :placeholder="$t('basic_info.tags_placeholder')" />
              </TagsInputString>
              <div v-if="popularTags.length > 0" class="mt-1 flex flex-wrap gap-1 items-center">
                <span class="text-[11px] text-muted-foreground mr-1">{{ $t('edit_photo.quick_tags') }}:</span>
                <button
                  v-for="tag in popularTags.slice(0, 10)"
                  :key="tag"
                  type="button"
                  class="text-[11px] px-2 py-0.5 border rounded-full transition-colors"
                  :class="currentTagsList.includes(tag) ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted'"
                  @click="toggleQuickTag(tag)"
                >
                  {{ currentTagsList.includes(tag) ? '✓ ' : '+ ' }}{{ tag }}
                </button>
              </div>
            </div>

            <!-- 语义描述（默认折叠，供 SEO Alt 与 AI 语义搜图使用） -->
            <Collapsible v-model:open="semanticOpen" class="pt-1">
              <CollapsibleTrigger as-child>
                <button
                  type="button"
                  class="text-xs text-muted-foreground flex gap-1.5 w-full items-center hover:text-foreground"
                >
                  <div :class="semanticOpen ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" class="shrink-0 size-3.5" />
                  <span class="font-medium shrink-0">{{ $t('basic_info.semantic_description') }}</span>
                  <span class="text-[11px] opacity-75 shrink-0">({{ $t('basic_info.semantic_description_hint') }})</span>
                  <span v-if="!semanticOpen && editedPhoto.semanticDescription?.trim()" class="text-[11px] text-muted-foreground/80 ml-auto max-w-48 truncate">
                    {{ editedPhoto.semanticDescription }}
                  </span>
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent class="pt-2">
                <Textarea v-model="editedPhoto.semanticDescription" class="min-h-20 resize-y" />
              </CollapsibleContent>
            </Collapsible>
          </div>

          <!-- 2. 时间与地点（常用直接可见，经纬度折叠） -->
          <div class="pt-4 border-t flex flex-col gap-3">
            <div class="gap-3 grid grid-cols-1 sm:grid-cols-2">
              <div class="flex flex-col gap-1.5">
                <Label class="text-xs text-muted-foreground font-medium">{{ $t('location.taken_at') }}</Label>
                <InputDatetime v-model="editedPhoto.takenAt" />
              </div>
              <div class="flex flex-col gap-1.5">
                <Label class="text-xs text-muted-foreground font-medium">{{ $t('location.location_name') }}</Label>
                <Input v-model="editedPhoto.locationName" />
              </div>
            </div>

            <Collapsible v-model:open="gpsOpen">
              <CollapsibleTrigger as-child>
                <button
                  type="button"
                  class="text-xs text-muted-foreground flex gap-1.5 items-center hover:text-foreground"
                >
                  <div :class="gpsOpen ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" class="size-3.5" />
                  <span>{{ $t('edit_photo.gps_coordinates') }}</span>
                  <span v-if="editedPhoto.latitude && editedPhoto.longitude" class="text-[11px] font-mono opacity-75">
                    ({{ editedPhoto.latitude.toFixed(4) }}, {{ editedPhoto.longitude.toFixed(4) }})
                  </span>
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent class="pt-2.5">
                <div class="gap-3 grid grid-cols-2">
                  <div class="flex flex-col gap-1">
                    <Label class="text-xs text-muted-foreground">{{ $t('location.latitude') }}</Label>
                    <NumberFieldFull v-model="editedPhoto.latitude" :step="0.000001" :format-options="{ minimumFractionDigits: 0, maximumFractionDigits: 6 }" />
                  </div>
                  <div class="flex flex-col gap-1">
                    <Label class="text-xs text-muted-foreground">{{ $t('location.longitude') }}</Label>
                    <NumberFieldFull v-model="editedPhoto.longitude" :step="0.000001" :format-options="{ minimumFractionDigits: 0, maximumFractionDigits: 6 }" />
                  </div>
                </div>
              </CollapsibleContent>
            </Collapsible>
          </div>

          <!-- 3. 相机与曝光参数（默认折叠，清爽无干扰） -->
          <div class="pt-4 border-t">
            <Collapsible v-model:open="exifOpen">
              <CollapsibleTrigger as-child>
                <button
                  type="button"
                  class="p-2.5 border rounded-lg bg-muted/30 flex w-full transition-colors items-center justify-between hover:bg-muted/60"
                >
                  <div class="flex gap-2 min-w-0 items-center">
                    <div class="i-lucide-camera text-muted-foreground shrink-0 size-4" />
                    <span class="text-xs font-medium">{{ $t('edit_photo.exif_section') }}</span>
                    <span class="text-[11px] text-muted-foreground font-mono truncate">
                      {{ exifSummaryText || $t('edit_photo.exif_empty') }}
                    </span>
                  </div>
                  <div :class="exifOpen ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="text-muted-foreground shrink-0 size-4" />
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent class="pt-3 flex flex-col gap-3">
                <div class="gap-3 grid grid-cols-1 sm:grid-cols-2">
                  <div class="flex flex-col gap-1">
                    <Label class="text-xs text-muted-foreground">{{ $t('camera_lens.camera_make') }}</Label>
                    <Input v-model="editedPhoto.make" />
                  </div>
                  <div class="flex flex-col gap-1">
                    <Label class="text-xs text-muted-foreground">{{ $t('camera_lens.camera_model') }}</Label>
                    <Input v-model="editedPhoto.model" />
                  </div>
                  <div class="flex flex-col gap-1">
                    <Label class="text-xs text-muted-foreground">{{ $t('camera_lens.lens_make') }}</Label>
                    <Input v-model="editedPhoto.lensMake" />
                  </div>
                  <div class="flex flex-col gap-1">
                    <Label class="text-xs text-muted-foreground">{{ $t('camera_lens.lens_model') }}</Label>
                    <Input v-model="editedPhoto.lensModel" />
                  </div>
                </div>
                <div class="gap-3 grid grid-cols-2 sm:grid-cols-3">
                  <div class="flex flex-col gap-1">
                    <Label class="text-xs text-muted-foreground">{{ $t('camera_lens.focal_length') }}</Label>
                    <NumberFieldFull v-model="editedPhoto.focalLength" />
                  </div>
                  <div class="flex flex-col gap-1">
                    <Label class="text-xs text-muted-foreground">{{ $t('camera_lens.focal_length_35mm') }}</Label>
                    <NumberFieldFull v-model="editedPhoto.focalLengthIn35mmFormat" />
                  </div>
                  <div class="flex flex-col gap-1">
                    <Label class="text-xs text-muted-foreground">{{ $t('exposure.aperture') }}</Label>
                    <NumberFieldFull v-model="editedPhoto.fNumber" :step="0.1" :format-options="{ minimumFractionDigits: 1, maximumFractionDigits: 1 }" />
                  </div>
                  <div class="flex flex-col gap-1">
                    <Label class="text-xs text-muted-foreground">{{ $t('exposure.iso') }}</Label>
                    <NumberFieldFull v-model="editedPhoto.iso" />
                  </div>
                  <div class="flex flex-col gap-1">
                    <Label class="text-xs text-muted-foreground">{{ $t('exposure.shutter_speed') }}</Label>
                    <NumberFieldFull v-model="editedPhoto.exposureTime" :step="0.00001" :format-options="{ minimumFractionDigits: 0, maximumFractionDigits: 5 }" />
                  </div>
                  <div class="flex flex-col gap-1">
                    <Label class="text-xs text-muted-foreground">{{ $t('exposure.exposure_compensation') }}</Label>
                    <NumberFieldFull v-model="editedPhoto.exposureCompensation" :step="0.1" :format-options="{ minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'always' }" />
                  </div>
                </div>
              </CollapsibleContent>
            </Collapsible>
          </div>
        </div>
      </div>

      <!-- 底部状态与操作栏（手机端适配 iPhone 安全区） -->
      <DialogFooter class="px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t bg-muted/15 flex flex-row flex-wrap gap-2 items-center justify-between sm:px-5 sm:pb-3">
        <div class="flex gap-2 items-center">
          <span class="text-xs text-muted-foreground font-mono hidden sm:inline">⌘/Ctrl + S</span>
          <Button
            v-if="isDirty"
            variant="ghost"
            size="sm"
            class="text-xs h-8"
            :disabled="isSaving"
            @click="resetChanges"
          >
            <div class="i-lucide-rotate-ccw mr-1 size-3.5" />
            <span>{{ $t('edit_photo.reset_changes') }}</span>
          </Button>
        </div>

        <div class="flex flex-wrap gap-2 items-center">
          <Button variant="outline" size="sm" :disabled="isSaving" @click="open = false">
            {{ $t('edit_photo.cancel') }}
          </Button>
          <ProButton
            size="sm"
            :variant="canNext ? 'outline' : 'default'"
            :loading="isSaving"
            :disabled="!loggedIn || isGeneratingAI"
            @click="loggedIn && saveChanges(false)"
          >
            {{ $t('edit_photo.save_changes') }}
          </ProButton>
          <ProButton
            v-if="canNext"
            size="sm"
            :loading="isSaving"
            :disabled="!loggedIn || isGeneratingAI"
            @click="loggedIn && saveChanges(true)"
          >
            <span>{{ $t('edit_photo.save_and_next') }}</span>
            <div class="i-lucide-arrow-right ml-1" />
          </ProButton>
        </div>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
