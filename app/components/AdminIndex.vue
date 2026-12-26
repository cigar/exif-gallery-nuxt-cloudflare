<script setup lang="ts">
import type { SerializeObject } from 'nitropack'

const props = defineProps<{
  demo?: boolean
}>()

const { t } = useI18n()
const { loggedIn } = useUserSession()
const { orderBy, order } = usePhotoSort()
const { config: aiConfig, serverAIStatus, fetchServerAIStatus } = useAIConfig()
const pStore = usePhotosStore()

type FilterMode = 'all' | 'public' | 'hidden' | 'favorite' | 'missingMeta'
type ViewMode = 'list' | 'grid'

const searchInput = ref('')
const debouncedSearch = refDebounced(searchInput, 300)
const filterMode = ref<FilterMode>('all')
const viewMode = useLocalStorage<ViewMode>('admin-view-mode', 'list')

const LIMIT = 36
const params = computed(() => {
  const base: {
    orderBy: string
    order: string
    search?: string
    includeHidden?: boolean
    hidden?: boolean
    favorite?: boolean
    missingMeta?: boolean
  } = {
    orderBy: orderBy.value,
    order: order.value,
  }

  const keyword = debouncedSearch.value.trim()
  if (keyword) {
    base.search = keyword
  }

  if (loggedIn.value && !props.demo) {
    if (filterMode.value === 'all') {
      base.includeHidden = true
    }
    else if (filterMode.value === 'hidden') {
      base.hidden = true
    }
    else if (filterMode.value === 'public') {
      base.hidden = false
    }
    else if (filterMode.value === 'favorite') {
      base.includeHidden = true
      base.favorite = true
    }
    else if (filterMode.value === 'missingMeta') {
      base.includeHidden = true
      base.missingMeta = true
    }
  }

  return base
})

const { photos, hasMore, loadMore, refresh, loading } = usePhotosInfinite(params, LIMIT)

useInfiniteScroll(window, loadMore, { distance: 320, canLoadMore: () => hasMore.value })

onMounted(() => {
  if (loggedIn.value && !props.demo) {
    fetchServerAIStatus()
  }
  if (photos.value.length === 0) {
    loadMore()
  }
})

watch(loggedIn, (isLoggedIn) => {
  if (isLoggedIn && !props.demo) {
    fetchServerAIStatus()
  }
})

function getPhotoThumbnail(photo: IPhoto): string {
  const path = photo.thumbnail || photo.jpeg || photo.webp || photo.avif
  if (!path)
    return ''
  return path
}

// 单个共享编辑弹窗（支持上一张/下一张连续编辑）
const selectedPhoto = ref<IPhoto>()
const editDialogOpen = ref(false)

const selectedEditIndex = computed(() => {
  if (!selectedPhoto.value)
    return -1
  return photos.value.findIndex(p => p.id === selectedPhoto.value?.id)
})

const canEditPrev = computed(() => selectedEditIndex.value > 0)
const canEditNext = computed(() => selectedEditIndex.value >= 0 && selectedEditIndex.value < photos.value.length - 1)
const editPositionLabel = computed(() => {
  if (selectedEditIndex.value < 0)
    return ''
  return `${selectedEditIndex.value + 1} / ${photos.value.length}`
})

function openEditDialog(photo: IPhoto) {
  selectedPhoto.value = photo
  editDialogOpen.value = true
}

function editPrevPhoto() {
  if (canEditPrev.value) {
    selectedPhoto.value = photos.value[selectedEditIndex.value - 1]
  }
}

function editNextPhoto() {
  if (canEditNext.value) {
    selectedPhoto.value = photos.value[selectedEditIndex.value + 1]
  }
}

function isPhotoFavorite(photo: IPhoto): boolean {
  return Boolean(photo.priorityOrder && photo.priorityOrder > 0)
}

// 单张切换精选星标
const togglingFavoriteId = ref<string>()
async function toggleFavorite(photo: IPhoto) {
  if (!loggedIn.value || togglingFavoriteId.value)
    return

  const nextPriority = isPhotoFavorite(photo) ? 0 : 1
  togglingFavoriteId.value = photo.id
  try {
    const updated = await $fetch<SerializeObject<APIDataPhoto>>(`/api/photos/${photo.id}`, {
      method: 'PUT',
      body: { priorityOrder: nextPriority },
    })
    pStore.updatePhoto(deserializePhoto(updated))
    toast.success(nextPriority > 0 ? t('admin.toast_favorited') : t('admin.toast_unfavorited'))
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('edit_photo.update_failed'))
  }
  finally {
    togglingFavoriteId.value = undefined
  }
}

// 单张切换公开/隐藏
const togglingVisibilityId = ref<string>()
async function toggleVisibility(photo: IPhoto) {
  if (!loggedIn.value || togglingVisibilityId.value)
    return

  const nextHidden = !photo.hidden
  togglingVisibilityId.value = photo.id
  try {
    const updated = await $fetch<SerializeObject<APIDataPhoto>>(`/api/photos/${photo.id}`, {
      method: 'PUT',
      body: { hidden: nextHidden },
    })
    pStore.updatePhoto(deserializePhoto(updated))
    toast.success(nextHidden ? t('admin.toast_hidden') : t('admin.toast_visible'))
  }
  catch (error: unknown) {
    console.error(error)
    const message = error instanceof Error ? error.message : t('upload_photo.ai_error_retry')
    toast.error(t('edit_photo.update_failed'), { description: message })
  }
  finally {
    togglingVisibilityId.value = undefined
  }
}

// 批量选择状态（借鉴 exif-photo-blog Batch edit，支持 Shift 范围连选）
const batchMode = ref(false)
const selectedIds = ref<Set<string>>(new Set())
const lastSelectedIndex = ref<number | null>(null)

const selectedCount = computed(() => selectedIds.value.size)
const selectedPhotos = computed(() => photos.value.filter(p => selectedIds.value.has(p.id)))
const allLoadedSelected = computed(() =>
  photos.value.length > 0 && photos.value.every(p => selectedIds.value.has(p.id)),
)

function toggleBatchMode() {
  batchMode.value = !batchMode.value
  if (!batchMode.value) {
    selectedIds.value = new Set()
    lastSelectedIndex.value = null
  }
}

function toggleSelectPhoto(id: string, event?: MouseEvent) {
  const index = photos.value.findIndex(p => p.id === id)
  const next = new Set(selectedIds.value)

  if (event?.shiftKey && lastSelectedIndex.value !== null && index !== -1) {
    const start = Math.min(lastSelectedIndex.value, index)
    const end = Math.max(lastSelectedIndex.value, index)
    const shouldSelect = !next.has(id)
    for (let i = start; i <= end; i++) {
      const target = photos.value[i]
      if (!target)
        continue
      if (shouldSelect)
        next.add(target.id)
      else
        next.delete(target.id)
    }
  }
  else {
    if (next.has(id)) {
      next.delete(id)
    }
    else {
      next.add(id)
    }
  }

  lastSelectedIndex.value = index !== -1 ? index : null
  selectedIds.value = next
}

function handleAdminKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && batchMode.value && !editDialogOpen.value) {
    toggleBatchMode()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleAdminKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleAdminKeydown)
})

function toggleSelectAll() {
  if (allLoadedSelected.value) {
    selectedIds.value = new Set()
  }
  else {
    selectedIds.value = new Set(photos.value.map(p => p.id))
  }
}

// 切换筛选或搜索时清空已选，避免误操作不可见项
watch([debouncedSearch, filterMode], () => {
  selectedIds.value = new Set()
})

// 删除二次确认（支持单张 & 批量）
const { deletingPhoto, deletePhoto: _deletePhoto } = useDeletePhoto()
const deleteConfirmOpen = ref(false)
const deleteTargets = ref<IPhoto[]>([])
const isBatchDeleting = ref(false)

function requestDeleteSingle(photo: IPhoto) {
  deleteTargets.value = [photo]
  deleteConfirmOpen.value = true
}

function requestDeleteBatch() {
  if (selectedPhotos.value.length === 0)
    return
  deleteTargets.value = [...selectedPhotos.value]
  deleteConfirmOpen.value = true
}

async function confirmDelete() {
  if (!loggedIn.value || deleteTargets.value.length === 0)
    return

  isBatchDeleting.value = true
  let successCount = 0
  let failCount = 0
  const isSingle = deleteTargets.value.length === 1

  try {
    for (const target of deleteTargets.value) {
      const ok = await _deletePhoto(target.id, { silent: !isSingle })
      if (ok) {
        successCount++
        const next = new Set(selectedIds.value)
        next.delete(target.id)
        selectedIds.value = next
      }
      else {
        failCount++
      }
    }

    if (!isSingle) {
      if (failCount === 0) {
        toast.success(t('admin.batch_delete_success', { count: successCount }))
      }
      else {
        toast.warning(t('admin.batch_partial_result', { success: successCount, failed: failCount }))
      }
    }
  }
  finally {
    isBatchDeleting.value = false
    deleteConfirmOpen.value = false
    deleteTargets.value = []
  }
}

// 批量公开/隐藏
const batchActionLoading = ref(false)
async function batchSetVisibility(hidden: boolean) {
  if (!loggedIn.value || selectedPhotos.value.length === 0 || batchActionLoading.value)
    return

  batchActionLoading.value = true
  let successCount = 0
  let failCount = 0

  try {
    for (const photo of selectedPhotos.value) {
      try {
        const updated = await $fetch<SerializeObject<APIDataPhoto>>(`/api/photos/${photo.id}`, {
          method: 'PUT',
          body: { hidden },
        })
        pStore.updatePhoto(deserializePhoto(updated))
        successCount++
      }
      catch (error) {
        console.error(error)
        failCount++
      }
    }

    if (failCount === 0) {
      toast.success(t(hidden ? 'admin.batch_hide_success' : 'admin.batch_show_success', { count: successCount }))
    }
    else {
      toast.warning(t('admin.batch_partial_result', { success: successCount, failed: failCount }))
    }
  }
  finally {
    batchActionLoading.value = false
  }
}

// 批量设为精选/取消精选
async function batchSetFavorite(favorite: boolean) {
  if (!loggedIn.value || selectedPhotos.value.length === 0 || batchActionLoading.value)
    return

  batchActionLoading.value = true
  let successCount = 0
  let failCount = 0

  try {
    for (const photo of selectedPhotos.value) {
      try {
        const updated = await $fetch<SerializeObject<APIDataPhoto>>(`/api/photos/${photo.id}`, {
          method: 'PUT',
          body: { priorityOrder: favorite ? 1 : 0 },
        })
        pStore.updatePhoto(deserializePhoto(updated))
        successCount++
      }
      catch (error) {
        console.error(error)
        failCount++
      }
    }

    if (failCount === 0) {
      toast.success(t(favorite ? 'admin.batch_fav_success' : 'admin.batch_unfav_success', { count: successCount }))
    }
    else {
      toast.warning(t('admin.batch_partial_result', { success: successCount, failed: failCount }))
    }
  }
  finally {
    batchActionLoading.value = false
  }
}

// 批量移入相册
const batchAlbumDialogOpen = ref(false)
const availableAlbums = ref<Array<{ slug: string, title: string }>>([])
const selectedAlbumSlug = ref('')

async function openBatchAlbumDialog() {
  batchAlbumDialogOpen.value = true
  try {
    const res = await $fetch<{ data?: Array<{ slug: string, title: string }> }>('/api/albums')
    availableAlbums.value = res.data || []
    if (availableAlbums.value.length > 0 && !selectedAlbumSlug.value) {
      selectedAlbumSlug.value = availableAlbums.value[0]!.slug
    }
  }
  catch (error) {
    console.error(error)
  }
}

async function confirmBatchAddAlbum() {
  if (!loggedIn.value || !selectedAlbumSlug.value || selectedPhotos.value.length === 0)
    return

  batchActionLoading.value = true
  try {
    await $fetch(`/api/albums/${selectedAlbumSlug.value}/photos`, {
      method: 'POST',
      body: { photoIds: selectedPhotos.value.map(p => p.id) },
    })
    toast.success(t('admin.batch_album_success', { count: selectedPhotos.value.length }))
    batchAlbumDialogOpen.value = false
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('edit_photo.update_failed'))
  }
  finally {
    batchActionLoading.value = false
  }
}

// 批量追加标签
const batchTagDialogOpen = ref(false)
const batchTagInput = ref('')

async function confirmBatchAddTags() {
  const newTags = batchTagInput.value
    .split(/[,，]/)
    .map(s => s.trim())
    .filter(Boolean)

  if (!loggedIn.value || newTags.length === 0 || selectedPhotos.value.length === 0)
    return

  batchActionLoading.value = true
  let successCount = 0
  let failCount = 0

  try {
    for (const photo of selectedPhotos.value) {
      const existing = photo.tags
        ? photo.tags.split(',').map(s => s.trim()).filter(Boolean)
        : []
      const merged = Array.from(new Set([...existing, ...newTags])).join(',')

      try {
        const updated = await $fetch<SerializeObject<APIDataPhoto>>(`/api/photos/${photo.id}`, {
          method: 'PUT',
          body: { tags: merged },
        })
        pStore.updatePhoto(deserializePhoto(updated))
        successCount++
      }
      catch (error) {
        console.error(error)
        failCount++
      }
    }

    if (failCount === 0) {
      toast.success(t('admin.batch_tag_success', { count: successCount }))
    }
    else {
      toast.warning(t('admin.batch_partial_result', { success: successCount, failed: failCount }))
    }
    batchTagInput.value = ''
    batchTagDialogOpen.value = false
  }
  finally {
    batchActionLoading.value = false
  }
}

// 批量 AI 识图补全 & 全库一键补全弹窗
const canUseAI = computed(() => Boolean(aiConfig.value.enabled || serverAIStatus.value.configured))
const batchAIProgress = ref<{ current: number, total: number } | null>(null)
const backfillDialogOpen = ref(false)

async function batchGenerateAI() {
  if (!loggedIn.value || selectedPhotos.value.length === 0 || batchAIProgress.value)
    return

  if (!aiConfig.value.enabled && serverAIStatus.value.configured) {
    aiConfig.value.enabled = true
  }

  const targets = [...selectedPhotos.value]
  batchAIProgress.value = { current: 0, total: targets.length }
  let successCount = 0
  let failCount = 0

  try {
    for (const photo of targets) {
      batchAIProgress.value = {
        current: batchAIProgress.value.current + 1,
        total: targets.length,
      }
      const thumbPath = photo.thumbnail || photo.webp || photo.jpeg || photo.avif
      if (!thumbPath) {
        failCount++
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
        const updated = await $fetch<SerializeObject<APIDataPhoto>>(`/api/photos/${photo.id}`, {
          method: 'PUT',
          body: {
            title: aiData.title,
            caption: aiData.caption,
            tags: aiData.tags.join(','),
            semanticDescription: aiData.semanticDescription,
          },
        })
        pStore.updatePhoto(deserializePhoto(updated))
        successCount++
      }
      catch (error) {
        console.error('Batch AI fill failed for photo:', photo.id, error)
        failCount++
      }
    }

    if (failCount === 0) {
      toast.success(t('admin.batch_ai_success', { count: successCount }))
    }
    else {
      toast.warning(t('admin.batch_partial_result', { success: successCount, failed: failCount }))
    }
  }
  finally {
    batchAIProgress.value = null
  }
}

function resetFilters() {
  searchInput.value = ''
  filterMode.value = 'all'
}
</script>

<template>
  <div
    class="mx-auto p-3 flex flex-col gap-3 max-w-7xl w-full sm:p-4 sm:gap-4"
    :class="{ 'pb-32 sm:pb-4': batchMode }"
  >
    <!-- 紧凑管理顶部工具栏 -->
    <div class="p-3.5 border rounded-xl bg-card flex flex-col gap-3 sm:p-4">
      <div class="flex flex-col gap-2 justify-between sm:flex-row sm:flex-wrap sm:items-center">
        <!-- 搜索框 -->
        <div class="w-full relative sm:flex-1 sm:max-w-md sm:min-w-52">
          <div class="i-lucide-search text-muted-foreground pointer-events-none left-3 top-1/2 absolute -translate-y-1/2" />
          <Input
            v-model="searchInput"
            :placeholder="$t('search.placeholder')"
            class="pl-9 pr-8 h-9"
          />
          <button
            v-if="searchInput"
            type="button"
            class="text-muted-foreground right-2.5 top-1/2 absolute hover:text-foreground -translate-y-1/2"
            @click="searchInput = ''"
          >
            <div class="i-lucide-x size-4" />
          </button>
        </div>

        <!-- 右侧动作组 -->
        <div class="flex flex-wrap gap-2 items-center">
          <Button
            v-if="canUseAI && !demo"
            variant="outline"
            size="sm"
            :disabled="!loggedIn"
            @click="backfillDialogOpen = true"
          >
            <div class="i-lucide-sparkles text-primary mr-1.5" />
            <span>{{ $t('admin.backfill_button') }}</span>
          </Button>

          <Button
            :variant="batchMode ? 'secondary' : 'outline'"
            size="sm"
            :disabled="!loggedIn || photos.length === 0"
            @click="toggleBatchMode"
          >
            <div class="i-lucide-check-square mr-1.5" />
            <span>{{ batchMode ? $t('admin.exit_batch') : $t('admin.batch_edit') }}</span>
          </Button>

          <!-- 视图切换 -->
          <div class="p-0.5 border rounded-md bg-muted/40 flex items-center">
            <TooltipIconButton
              icon="i-lucide-list"
              :label="$t('admin.view_list')"
              size="icon"
              class="h-7 w-7"
              :variant="viewMode === 'list' ? 'secondary' : 'ghost'"
              @click="viewMode = 'list'"
            />
            <TooltipIconButton
              icon="i-lucide-layout-grid"
              :label="$t('admin.view_grid')"
              size="icon"
              class="h-7 w-7"
              :variant="viewMode === 'grid' ? 'secondary' : 'ghost'"
              @click="viewMode = 'grid'"
            />
          </div>

          <TooltipIconButton
            icon="i-lucide-refresh-cw"
            :label="$t('admin.refresh')"
            variant="outline"
            size="icon"
            class="h-8 w-8"
            :loading="loading"
            @click="refresh()"
          />

          <NuxtLinkLocale :to="demo ? '/admin/demo/upload' : '/admin/upload'">
            <Button size="sm">
              <div class="i-lucide-upload mr-1.5" />
              <span>{{ $t('go_to_upload') }}</span>
            </Button>
          </NuxtLinkLocale>
        </div>
      </div>

      <!-- 筛选标签栏 + 数量概览 -->
      <div class="flex gap-2 items-center justify-between">
        <div class="pb-0.5 flex flex-nowrap gap-1.5 items-center overflow-x-auto -mb-0.5">
          <Button
            v-for="tab in ([
              { key: 'all', label: $t('admin.filter_all') },
              { key: 'public', label: $t('admin.filter_public') },
              { key: 'favorite', label: $t('admin.filter_favorite') },
              { key: 'hidden', label: $t('admin.filter_hidden') },
              { key: 'missingMeta', label: $t('admin.filter_missing_meta') },
            ] as const)"
            :key="tab.key"
            size="sm"
            class="text-xs px-2.5 shrink-0 h-7"
            :variant="filterMode === tab.key ? 'default' : 'ghost'"
            @click="filterMode = tab.key"
          >
            {{ tab.label }}
          </Button>
        </div>
        <span class="text-xs text-muted-foreground shrink-0">
          {{ $t('admin.loaded_count', { count: photos.length }) }}
        </span>
      </div>
    </div>

    <!-- 批量操作工具栏：移动端悬浮在底部拇指区（Bottom Tab Bar 上方），桌面端吸顶 -->
    <div
      v-if="batchMode"
      class="p-2.5 border border-primary/40 rounded-xl bg-background/95 flex flex-col gap-2 shadow-lg inset-x-2 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] justify-between fixed z-45 backdrop-blur-md touch-manipulation sm:p-3 sm:rounded-lg sm:flex-row sm:flex-wrap sm:shadow-sm sm:items-center sm:inset-x-auto sm:bottom-auto sm:top-14 sm:sticky sm:z-40"
    >
      <div class="flex flex-wrap gap-2 items-center justify-between sm:justify-start">
        <div class="flex gap-2 items-center">
          <Button variant="outline" size="sm" @click="toggleSelectAll">
            {{ allLoadedSelected ? $t('admin.deselect_all') : $t('admin.select_all') }}
          </Button>
          <span class="text-xs text-muted-foreground sm:text-sm">
            {{ $t('admin.selected_count', { count: selectedCount }) }}
          </span>
        </div>
        <Badge v-if="batchAIProgress" variant="secondary">
          <div class="i-lucide-loader-2 mr-1 animate-spin" />
          {{ $t('admin.batch_ai_progress', batchAIProgress) }}
        </Badge>
      </div>

      <div class="pb-0.5 flex flex-nowrap gap-1.5 items-center overflow-x-auto -mb-0.5 sm:flex-wrap sm:gap-2">
        <Button
          variant="outline"
          size="sm"
          :disabled="selectedCount === 0 || batchActionLoading || Boolean(batchAIProgress)"
          @click="batchTagDialogOpen = true"
        >
          <div class="i-lucide-tag mr-1" />
          <span>{{ $t('admin.batch_add_tags') }}</span>
        </Button>

        <Button
          variant="outline"
          size="sm"
          :disabled="selectedCount === 0 || batchActionLoading || Boolean(batchAIProgress)"
          @click="openBatchAlbumDialog"
        >
          <div class="i-lucide-folder-plus mr-1" />
          <span>{{ $t('admin.batch_add_album') }}</span>
        </Button>

        <Button
          variant="outline"
          size="sm"
          :disabled="selectedCount === 0 || batchActionLoading || Boolean(batchAIProgress)"
          @click="batchSetFavorite(true)"
        >
          <div class="i-lucide-star text-amber-500 mr-1" />
          <span>{{ $t('admin.batch_fav') }}</span>
        </Button>

        <Button
          v-if="canUseAI"
          variant="outline"
          size="sm"
          :disabled="selectedCount === 0 || batchActionLoading || Boolean(batchAIProgress)"
          @click="batchGenerateAI"
        >
          <div class="i-lucide-sparkles mr-1" />
          <span>{{ $t('admin.batch_ai_fill') }}</span>
        </Button>

        <Button
          variant="outline"
          size="sm"
          :disabled="selectedCount === 0 || batchActionLoading || Boolean(batchAIProgress)"
          @click="batchSetVisibility(true)"
        >
          <div class="i-lucide-eye-off mr-1" />
          <span>{{ $t('admin.batch_hide') }}</span>
        </Button>

        <Button
          variant="outline"
          size="sm"
          :disabled="selectedCount === 0 || batchActionLoading || Boolean(batchAIProgress)"
          @click="batchSetVisibility(false)"
        >
          <div class="i-lucide-eye mr-1" />
          <span>{{ $t('admin.batch_show') }}</span>
        </Button>

        <Button
          variant="destructive"
          size="sm"
          :disabled="selectedCount === 0 || batchActionLoading || Boolean(batchAIProgress)"
          @click="requestDeleteBatch"
        >
          <div class="i-lucide-trash-2 mr-1" />
          <span>{{ $t('admin.batch_delete') }}</span>
        </Button>
      </div>
    </div>

    <!-- 列表视图（桌面端紧凑单行，移动端上下两段不挤占标题） -->
    <div v-if="photos.length && viewMode === 'list'" class="border rounded-xl bg-card overflow-hidden divide-y">
      <div
        v-for="photo in photos"
        :key="photo.id"
        class="p-3 flex flex-col gap-2.5 transition-colors hover:bg-muted/40 sm:flex-row sm:gap-3 sm:items-center"
        :class="{ 'bg-primary/5': batchMode && selectedIds.has(photo.id) }"
      >
        <div class="flex flex-1 gap-3 min-w-0 items-center">
          <Checkbox
            v-if="batchMode"
            :model-value="selectedIds.has(photo.id)"
            class="shrink-0"
            @update:model-value="toggleSelectPhoto(photo.id)"
          />

          <!-- 缩略图 -->
          <button
            type="button"
            class="rounded-md bg-muted flex shrink-0 h-14 w-20 cursor-pointer items-center justify-center relative overflow-hidden"
            @click="batchMode ? toggleSelectPhoto(photo.id, $event) : openEditDialog(photo)"
          >
            <img
              v-if="getPhotoThumbnail(photo)"
              :src="`/photos/${getPhotoThumbnail(photo)}`"
              class="h-full w-full object-cover"
              :class="{ 'opacity-50': photo.hidden }"
              :alt="photo.semanticDescription || photo.caption || photo.title"
              loading="lazy"
            >
            <span
              v-if="photo.hidden"
              class="text-[10px] text-white px-1 py-0.5 rounded bg-black/70 right-1 top-1 absolute"
            >
              <div class="i-lucide-eye-off size-3" />
            </span>
          </button>

          <!-- 文本信息 -->
          <div
            class="flex-1 min-w-0 cursor-pointer"
            @click="batchMode ? toggleSelectPhoto(photo.id, $event) : openEditDialog(photo)"
          >
            <div class="flex flex-wrap gap-1.5 items-center sm:gap-2">
              <span class="text-sm font-medium truncate sm:text-base">
                {{ photo.title || $t('upload_photo.untitled') }}
              </span>
              <Badge v-if="isPhotoFavorite(photo)" variant="outline" class="text-[11px] text-amber-500 px-1.5 py-0 border-amber-500/40">
                <div class="i-lucide-star mr-0.5 size-3" />
                {{ $t('admin.favorite_badge') }}
              </Badge>
              <Badge v-if="photo.hidden" variant="secondary" class="text-[11px] px-1.5 py-0">
                {{ $t('admin.hidden_badge') }}
              </Badge>
              <Badge v-if="!photo.title && !photo.tags" variant="outline" class="text-[11px] text-muted-foreground px-1.5 py-0">
                {{ $t('admin.missing_meta_badge') }}
              </Badge>
            </div>
            <p v-if="photo.caption" class="text-xs text-muted-foreground mt-0.5 truncate">
              {{ photo.caption }}
            </p>
            <div class="text-xs text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-1 items-center">
              <span class="font-mono">{{ formatCameraText(photo) }}</span>
              <span v-if="photo.takenAt" class="font-mono hidden sm:inline">{{ formatDate(photo.takenAt) }}</span>
              <div v-if="photo.tags" class="flex flex-wrap gap-1">
                <Tag
                  v-for="tag in photo.tags.split(',').filter(Boolean)"
                  :key="tag"
                  :label="tag"
                  class="text-xs"
                />
              </div>
            </div>
          </div>
        </div>

        <!-- 快捷操作按钮（移动端独立底栏右对齐，桌面端行尾对齐） -->
        <div class="pt-1.5 border-t flex shrink-0 gap-1 items-center justify-end sm:pt-0 sm:border-t-0">
          <TooltipIconButton
            :icon="isPhotoFavorite(photo) ? 'i-lucide-star text-amber-500' : 'i-lucide-star'"
            :label="isPhotoFavorite(photo) ? $t('admin.action_unfav') : $t('admin.action_fav')"
            variant="ghost"
            size="icon"
            class="h-8 w-8"
            :loading="togglingFavoriteId === photo.id"
            :disabled="!loggedIn"
            @click="toggleFavorite(photo)"
          />
          <TooltipIconButton
            :icon="photo.hidden ? 'i-lucide-eye' : 'i-lucide-eye-off'"
            :label="photo.hidden ? $t('admin.action_show') : $t('admin.action_hide')"
            variant="ghost"
            size="icon"
            class="h-8 w-8"
            :loading="togglingVisibilityId === photo.id"
            :disabled="!loggedIn"
            @click="toggleVisibility(photo)"
          />
          <TooltipIconButton
            icon="i-lucide-pencil"
            :label="$t('ai_config.edit')"
            variant="ghost"
            size="icon"
            class="h-8 w-8"
            @click="openEditDialog(photo)"
          />
          <TooltipIconButton
            icon="i-lucide-trash-2 text-destructive"
            :label="$t('ai_config.delete')"
            variant="ghost"
            size="icon"
            class="h-8 w-8"
            :loading="deletingPhoto === photo.id"
            :disabled="!loggedIn"
            @click="requestDeleteSingle(photo)"
          />
        </div>
      </div>
    </div>

    <!-- 网格视图 -->
    <div
      v-else-if="photos.length && viewMode === 'grid'"
      class="gap-3 grid grid-cols-2 2xl:grid-cols-6 lg:grid-cols-4 sm:grid-cols-3 xl:grid-cols-5"
    >
      <div
        v-for="photo in photos"
        :key="photo.id"
        class="group p-2 border rounded-lg bg-card flex flex-col gap-2 transition-colors relative hover:bg-muted/40"
        :class="{ 'border-primary ring-1 ring-primary': batchMode && selectedIds.has(photo.id) }"
      >
        <div class="rounded-md bg-muted/50 flex w-full aspect-[4/3] items-center justify-center relative overflow-hidden">
          <!-- 批量勾选框 -->
          <div v-if="batchMode" class="left-2 top-2 absolute z-20" @click.stop>
            <Checkbox
              :model-value="selectedIds.has(photo.id)"
              class="bg-background/90"
              @update:model-value="toggleSelectPhoto(photo.id)"
            />
          </div>

          <!-- 隐藏标记 -->
          <Badge
            v-if="photo.hidden"
            variant="secondary"
            class="text-[11px] px-1.5 py-0 bottom-2 left-2 absolute z-10"
          >
            <div class="i-lucide-eye-off mr-1 size-3" />
            {{ $t('admin.hidden_badge') }}
          </Badge>

          <!-- 操作按钮：移动端常显，桌面端悬停增强 -->
          <div class="flex gap-1 transition-opacity right-1.5 top-1.5 absolute z-20 md:opacity-0 md:group-hover:opacity-100">
            <Button
              size="icon"
              variant="secondary"
              class="h-7 w-7 shadow-sm"
              :disabled="!loggedIn || togglingFavoriteId === photo.id"
              :title="isPhotoFavorite(photo) ? $t('admin.action_unfav') : $t('admin.action_fav')"
              @click.stop="toggleFavorite(photo)"
            >
              <div class="i-lucide-star size-3.5" :class="{ 'text-amber-500': isPhotoFavorite(photo) }" />
            </Button>
            <Button
              size="icon"
              variant="secondary"
              class="h-7 w-7 shadow-sm"
              :disabled="!loggedIn || togglingVisibilityId === photo.id"
              :title="photo.hidden ? $t('admin.action_show') : $t('admin.action_hide')"
              @click.stop="toggleVisibility(photo)"
            >
              <div :class="photo.hidden ? 'i-lucide-eye' : 'i-lucide-eye-off'" class="size-3.5" />
            </Button>
            <Button
              size="icon"
              class="h-7 w-7 shadow-sm"
              :title="$t('ai_config.edit')"
              @click.stop="openEditDialog(photo)"
            >
              <div class="i-lucide-pencil size-3.5" />
            </Button>
            <ProButton
              :loading="deletingPhoto === photo.id"
              :disabled="!loggedIn"
              variant="destructive"
              size="icon"
              class="h-7 w-7 shadow-sm"
              :title="$t('ai_config.delete')"
              @click.stop="loggedIn && requestDeleteSingle(photo)"
            >
              <div class="i-lucide-trash-2 size-3.5" />
            </ProButton>
          </div>

          <img
            v-if="getPhotoThumbnail(photo)"
            :src="`/photos/${getPhotoThumbnail(photo)}`"
            class="m-auto rounded-md cursor-pointer object-cover"
            :class="[
              photo.aspectRatio ? (photo.aspectRatio > (4 / 3) ? 'w-full h-auto' : 'h-full w-auto') : 'h-full w-full',
              { 'opacity-50': photo.hidden },
            ]"
            :alt="photo.semanticDescription || photo.caption || photo.title"
            loading="lazy"
            @click="batchMode ? toggleSelectPhoto(photo.id, $event) : openEditDialog(photo)"
          >
        </div>

        <div class="px-1 text-center flex flex-col gap-0.5">
          <span class="text-sm font-medium truncate">
            {{ photo.title || $t('upload_photo.untitled') }}
          </span>
          <span v-if="photo.caption" class="text-xs text-muted-foreground truncate">
            {{ photo.caption }}
          </span>
          <div v-if="photo.tags" class="mt-0.5 flex flex-wrap gap-1 justify-center">
            <Tag
              v-for="tag in photo.tags.split(',').filter(Boolean)"
              :key="tag"
              :label="tag"
              class="text-xs text-muted-foreground"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- 加载骨架屏 -->
    <div
      v-if="loading"
      class="gap-3 grid grid-cols-2 2xl:grid-cols-6 lg:grid-cols-4 sm:grid-cols-3 xl:grid-cols-5"
    >
      <Skeleton v-for="i in 12" :key="i" class="rounded-lg w-full aspect-[4/3]" />
    </div>

    <!-- 空状态 -->
    <div
      v-else-if="photos.length === 0"
      class="p-12 text-center border rounded-lg border-dashed flex flex-col gap-3 items-center justify-center"
    >
      <div class="i-lucide-image-off text-muted-foreground size-10" />
      <p class="text-sm text-muted-foreground">
        {{ searchInput || filterMode !== 'all' ? $t('search.no_results') : $t('admin.empty_photos') }}
      </p>
      <div class="flex gap-2">
        <Button v-if="searchInput || filterMode !== 'all'" variant="outline" size="sm" @click="resetFilters">
          {{ $t('admin.clear_filters') }}
        </Button>
        <NuxtLinkLocale :to="demo ? '/admin/demo/upload' : '/admin/upload'">
          <Button size="sm">
            <div class="i-lucide-upload mr-1.5" />
            <span>{{ $t('go_to_upload') }}</span>
          </Button>
        </NuxtLinkLocale>
      </div>
    </div>

    <!-- 页面级单个共享编辑弹窗（支持连续编辑） -->
    <EditPhotoDialog
      v-model:open="editDialogOpen"
      :photo="selectedPhoto"
      :can-prev="canEditPrev"
      :can-next="canEditNext"
      :position-label="editPositionLabel"
      @prev="editPrevPhoto"
      @next="editNextPhoto"
    />

    <!-- 批量加入相册弹窗 -->
    <Dialog v-model:open="batchAlbumDialogOpen">
      <DialogContent class="rounded-xl max-w-[calc(100vw-2rem)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ $t('admin.batch_add_album') }}</DialogTitle>
          <DialogDescription>
            {{ $t('admin.batch_add_album_desc', { count: selectedCount }) }}
          </DialogDescription>
        </DialogHeader>
        <div class="py-2">
          <Select v-if="availableAlbums.length > 0" v-model="selectedAlbumSlug">
            <SelectTrigger class="h-9">
              <SelectValue :placeholder="$t('admin.select_album_placeholder')" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="album in availableAlbums" :key="album.slug" :value="album.slug">
                {{ album.title }}
              </SelectItem>
            </SelectContent>
          </Select>
          <p v-else class="text-sm text-muted-foreground">
            {{ $t('admin.no_albums_available') }}
          </p>
        </div>
        <DialogFooter class="flex flex-row gap-2 sm:justify-end">
          <Button variant="outline" class="flex-1 h-10 sm:flex-none sm:h-9" :disabled="batchActionLoading" @click="batchAlbumDialogOpen = false">
            {{ $t('edit_photo.cancel') }}
          </Button>
          <ProButton
            class="flex-1 h-10 sm:flex-none sm:h-9"
            :loading="batchActionLoading"
            :disabled="!selectedAlbumSlug || availableAlbums.length === 0"
            @click="confirmBatchAddAlbum"
          >
            {{ $t('ai_config.save') }}
          </ProButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- 全库历史照片一键 AI 补全弹窗 -->
    <AdminAIBackfillDialog
      v-model:open="backfillDialogOpen"
      @completed="refresh()"
    />

    <!-- 删除二次确认弹窗 -->
    <Dialog v-model:open="deleteConfirmOpen">
      <DialogContent class="rounded-xl max-w-[calc(100vw-2rem)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ $t('admin.delete_confirm_title') }}</DialogTitle>
          <DialogDescription>
            {{
              deleteTargets.length === 1
                ? $t('admin.delete_confirm_single', { title: deleteTargets[0]?.title || $t('upload_photo.untitled') })
                : $t('admin.delete_confirm_batch', { count: deleteTargets.length })
            }}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter class="flex flex-row gap-2 sm:justify-end">
          <Button variant="outline" class="flex-1 h-10 sm:flex-none sm:h-9" :disabled="isBatchDeleting" @click="deleteConfirmOpen = false">
            {{ $t('edit_photo.cancel') }}
          </Button>
          <ProButton variant="destructive" class="flex-1 h-10 sm:flex-none sm:h-9" :loading="isBatchDeleting" @click="confirmDelete">
            {{ $t('admin.delete_confirm_action') }}
          </ProButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- 批量添加标签弹窗 -->
    <Dialog v-model:open="batchTagDialogOpen">
      <DialogContent class="rounded-xl max-w-[calc(100vw-2rem)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ $t('admin.batch_add_tags') }}</DialogTitle>
          <DialogDescription>
            {{ $t('admin.batch_add_tags_desc', { count: selectedCount }) }}
          </DialogDescription>
        </DialogHeader>
        <div class="py-2">
          <Input
            v-model="batchTagInput"
            :placeholder="$t('admin.batch_add_tags_placeholder')"
            class="h-9"
            @keydown.enter="confirmBatchAddTags"
          />
        </div>
        <DialogFooter class="flex flex-row gap-2 sm:justify-end">
          <Button variant="outline" class="flex-1 h-10 sm:flex-none sm:h-9" :disabled="batchActionLoading" @click="batchTagDialogOpen = false">
            {{ $t('edit_photo.cancel') }}
          </Button>
          <ProButton
            class="flex-1 h-10 sm:flex-none sm:h-9"
            :loading="batchActionLoading"
            :disabled="!batchTagInput.trim()"
            @click="confirmBatchAddTags"
          >
            {{ $t('ai_config.save') }}
          </ProButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
