<script setup lang="ts">
import type { SerializeObject } from 'nitropack'

definePageMeta({
  layout: 'admin',
  middleware: 'auth',
})

interface AdminAlbumItem {
  id: string
  slug: string
  title: string
  subhead: string | null
  description: string | null
  location: string | null
  photoCount: number
  sortOrder: number
  isPublic: boolean
  coverPhotoId: string | null
  cover: { id: string, url: string } | null
}

type AlbumFilterMode = 'all' | 'public' | 'private' | 'empty'
type PhotosDialogTab = 'in_album' | 'add_photos'

const { t } = useI18n()
const localePath = useLocalePath()

const albums = ref<AdminAlbumItem[]>([])
const loading = ref(false)
const searchQuery = ref('')
const filterMode = ref<AlbumFilterMode>('all')
const togglingSlug = ref<string | null>(null)
const reorderingSlug = ref<string | null>(null)

// 新建 / 编辑相册弹窗
const formOpen = ref(false)
const editingAlbum = ref<AdminAlbumItem | null>(null)
const saving = ref(false)
const initialFormSnapshot = ref('')
const form = ref({
  title: '',
  slug: '',
  subhead: '',
  description: '',
  locationName: '',
  sortOrder: 0,
  isPublic: true,
})

// 删除相册确认
const deleteOpen = ref(false)
const deleteTarget = ref<AdminAlbumItem | null>(null)
const deleting = ref(false)

// 管理相册照片弹窗（支持相册内管理 + 从图库直接挑图添加）
const photosDialogOpen = ref(false)
const photosDialogTab = ref<PhotosDialogTab>('in_album')
const activeAlbum = ref<AdminAlbumItem | null>(null)
const albumPhotos = ref<IPhoto[]>([])
const loadingAlbumPhotos = ref(false)
const selectedRemoveIds = ref<Set<string>>(new Set())
const removingBatch = ref(false)

// 图库选图器状态
const libraryPhotos = ref<IPhoto[]>([])
const librarySearch = ref('')
const libraryLoading = ref(false)
const libraryHasMore = ref(false)
const libraryOffset = ref(0)
const selectedAddIds = ref<Set<string>>(new Set())
const addingPhotos = ref(false)
const LIBRARY_PAGE_SIZE = 40

const publicCount = computed(() => albums.value.filter(a => a.isPublic).length)
const privateCount = computed(() => albums.value.filter(a => !a.isPublic).length)
const emptyCount = computed(() => albums.value.filter(a => a.photoCount === 0).length)

const isEditing = computed(() => Boolean(editingAlbum.value))

const hasUnsavedFormChanges = computed(() => {
  if (!formOpen.value)
    return false
  return JSON.stringify(form.value) !== initialFormSnapshot.value
})

const filteredAlbums = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return albums.value.filter((album) => {
    if (filterMode.value === 'public' && !album.isPublic)
      return false
    if (filterMode.value === 'private' && album.isPublic)
      return false
    if (filterMode.value === 'empty' && album.photoCount > 0)
      return false
    if (!q)
      return true
    return [album.title, album.subhead, album.description, album.location, album.slug]
      .filter(Boolean)
      .some(field => field!.toLowerCase().includes(q))
  })
})

const inAlbumPhotoIdSet = computed(() => new Set(albumPhotos.value.map(p => p.id)))

const slugPreview = computed(() => {
  const raw = (form.value.slug.trim() || form.value.title.trim())
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return raw || t('albums.slug_auto_hint')
})

async function fetchAlbums() {
  loading.value = true
  try {
    const res = await $fetch<{ data: AdminAlbumItem[] }>('/api/albums', {
      params: { includeAll: 'true' },
    })
    albums.value = res.data || []
    if (activeAlbum.value) {
      const updated = albums.value.find(a => a.slug === activeAlbum.value?.slug)
      if (updated) {
        activeAlbum.value = updated
      }
    }
    if (editingAlbum.value) {
      const updated = albums.value.find(a => a.slug === editingAlbum.value?.slug)
      if (updated) {
        editingAlbum.value = updated
      }
    }
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('albums.load_failed'))
  }
  finally {
    loading.value = false
  }
}

onMounted(fetchAlbums)

function openCreateDialog() {
  editingAlbum.value = null
  form.value = {
    title: '',
    slug: '',
    subhead: '',
    description: '',
    locationName: '',
    sortOrder: albums.value.length,
    isPublic: true,
  }
  initialFormSnapshot.value = JSON.stringify(form.value)
  formOpen.value = true
}

function openEditDialog(album: AdminAlbumItem) {
  editingAlbum.value = album
  form.value = {
    title: album.title,
    slug: album.slug,
    subhead: album.subhead || '',
    description: album.description || '',
    locationName: album.location || '',
    sortOrder: album.sortOrder,
    isPublic: album.isPublic,
  }
  initialFormSnapshot.value = JSON.stringify(form.value)
  formOpen.value = true
}

async function saveAlbum(openPickerAfterCreate = false) {
  if (!form.value.title.trim() || saving.value)
    return

  saving.value = true
  try {
    if (editingAlbum.value) {
      await $fetch(`/api/albums/${editingAlbum.value.slug}`, {
        method: 'PUT',
        body: {
          title: form.value.title.trim(),
          subhead: form.value.subhead.trim() || null,
          description: form.value.description.trim() || null,
          locationName: form.value.locationName.trim() || null,
          sortOrder: Number(form.value.sortOrder) || 0,
          isPublic: form.value.isPublic,
        },
      })
      toast.success(t('albums.update_success'))
      formOpen.value = false
      await fetchAlbums()
    }
    else {
      const created = await $fetch<{ success: boolean, data?: { slug: string } }>('/api/albums', {
        method: 'POST',
        body: {
          title: form.value.title.trim(),
          slug: form.value.slug.trim() || undefined,
          subhead: form.value.subhead.trim() || undefined,
          description: form.value.description.trim() || undefined,
          locationName: form.value.locationName.trim() || undefined,
          sortOrder: Number(form.value.sortOrder) || 0,
          isPublic: form.value.isPublic,
        },
      })
      toast.success(t('albums.create_success'))
      formOpen.value = false
      await fetchAlbums()

      // 创建并直接进入挑图闭环
      if (openPickerAfterCreate && created.data?.slug) {
        const newAlbum = albums.value.find(a => a.slug === created.data?.slug)
        if (newAlbum) {
          await openPhotosDialog(newAlbum, 'add_photos')
        }
      }
    }
  }
  catch (error: unknown) {
    console.error(error)
    const message = error instanceof Error ? error.message : t('edit_photo.update_failed')
    toast.error(t('edit_photo.update_failed'), { description: message })
  }
  finally {
    saving.value = false
  }
}

// 编辑相册弹窗支持 Cmd/Ctrl + S 快捷保存
useEventListener('keydown', (e: KeyboardEvent) => {
  if (!formOpen.value)
    return
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    saveAlbum(false)
  }
})

async function jumpToManagePhotosFromEdit() {
  if (!editingAlbum.value)
    return
  const target = editingAlbum.value
  formOpen.value = false
  await openPhotosDialog(target)
}

function jumpToEditFromPhotos() {
  if (!activeAlbum.value)
    return
  const target = activeAlbum.value
  photosDialogOpen.value = false
  openEditDialog(target)
}

async function toggleVisibility(album: AdminAlbumItem) {
  if (togglingSlug.value)
    return
  togglingSlug.value = album.slug
  const nextPublic = !album.isPublic
  try {
    await $fetch(`/api/albums/${album.slug}`, {
      method: 'PUT',
      body: { isPublic: nextPublic },
    })
    album.isPublic = nextPublic
    toast.success(nextPublic ? t('albums.toggle_public_success') : t('albums.toggle_private_success'))
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('edit_photo.update_failed'))
  }
  finally {
    togglingSlug.value = null
  }
}

async function moveAlbum(album: AdminAlbumItem, direction: 'up' | 'down') {
  if (reorderingSlug.value)
    return
  const currentIndex = albums.value.findIndex(a => a.id === album.id)
  if (currentIndex === -1)
    return
  const swapIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1
  if (swapIndex < 0 || swapIndex >= albums.value.length)
    return

  const targetAlbum = albums.value[swapIndex]
  if (!targetAlbum)
    return

  reorderingSlug.value = album.slug
  try {
    await Promise.all([
      $fetch(`/api/albums/${album.slug}`, {
        method: 'PUT',
        body: { sortOrder: swapIndex },
      }),
      $fetch(`/api/albums/${targetAlbum.slug}`, {
        method: 'PUT',
        body: { sortOrder: currentIndex },
      }),
    ])
    toast.success(t('albums.reorder_success'))
    await fetchAlbums()
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('edit_photo.update_failed'))
  }
  finally {
    reorderingSlug.value = null
  }
}

function requestDelete(album: AdminAlbumItem) {
  deleteTarget.value = album
  deleteOpen.value = true
}

async function confirmDelete() {
  if (!deleteTarget.value || deleting.value)
    return
  deleting.value = true
  try {
    await $fetch(`/api/albums/${deleteTarget.value.slug}`, { method: 'DELETE' })
    toast.success(t('albums.delete_success'))
    deleteOpen.value = false
    await fetchAlbums()
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('toast.delete_failed'))
  }
  finally {
    deleting.value = false
  }
}

async function loadAlbumPhotos(slug: string) {
  loadingAlbumPhotos.value = true
  try {
    const res = await $fetch<{ photos: SerializeObject<APIDataPhoto>[] }>(`/api/albums/${slug}`)
    albumPhotos.value = (res.photos || []).map(deserializePhoto)
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('albums.load_failed'))
  }
  finally {
    loadingAlbumPhotos.value = false
  }
}

async function fetchLibraryPhotos(reset = false) {
  if (libraryLoading.value)
    return
  libraryLoading.value = true
  try {
    const offset = reset ? 0 : libraryOffset.value
    const res = await $fetch<{ data: SerializeObject<APIDataPhoto>[], hasMore?: boolean }>('/api/photos', {
      params: {
        limit: LIBRARY_PAGE_SIZE,
        offset,
        hidden: 'all',
        search: librarySearch.value.trim() || undefined,
      },
    })
    const items = (res.data || []).map(deserializePhoto)
    if (reset) {
      libraryPhotos.value = items
      libraryOffset.value = items.length
    }
    else {
      libraryPhotos.value = [...libraryPhotos.value, ...items]
      libraryOffset.value += items.length
    }
    libraryHasMore.value = Boolean(res.hasMore)
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('albums.load_failed'))
  }
  finally {
    libraryLoading.value = false
  }
}

const debouncedLibrarySearch = useDebounceFn(() => {
  fetchLibraryPhotos(true)
}, 300)

watch(librarySearch, () => {
  if (photosDialogOpen.value && photosDialogTab.value === 'add_photos') {
    debouncedLibrarySearch()
  }
})

async function openPhotosDialog(album: AdminAlbumItem, initialTab?: PhotosDialogTab) {
  activeAlbum.value = album
  selectedRemoveIds.value = new Set()
  selectedAddIds.value = new Set()
  librarySearch.value = ''
  photosDialogTab.value = initialTab || (album.photoCount === 0 ? 'add_photos' : 'in_album')
  photosDialogOpen.value = true

  await loadAlbumPhotos(album.slug)
  if (photosDialogTab.value === 'add_photos') {
    await fetchLibraryPhotos(true)
  }
}

async function switchPhotosTab(tab: PhotosDialogTab) {
  photosDialogTab.value = tab
  if (tab === 'add_photos' && libraryPhotos.value.length === 0) {
    await fetchLibraryPhotos(true)
  }
}

function toggleAddSelection(photoId: string) {
  if (inAlbumPhotoIdSet.value.has(photoId))
    return
  const next = new Set(selectedAddIds.value)
  if (next.has(photoId)) {
    next.delete(photoId)
  }
  else {
    next.add(photoId)
  }
  selectedAddIds.value = next
}

function selectAllVisibleForAdd() {
  const next = new Set(selectedAddIds.value)
  for (const photo of libraryPhotos.value) {
    if (!inAlbumPhotoIdSet.value.has(photo.id)) {
      next.add(photo.id)
    }
  }
  selectedAddIds.value = next
}

function clearAddSelection() {
  selectedAddIds.value = new Set()
}

async function confirmAddSelectedPhotos() {
  if (!activeAlbum.value || selectedAddIds.value.size === 0 || addingPhotos.value)
    return
  addingPhotos.value = true
  try {
    const ids = Array.from(selectedAddIds.value)
    await $fetch(`/api/albums/${activeAlbum.value.slug}/photos`, {
      method: 'POST',
      body: { photoIds: ids },
    })
    toast.success(t('albums.picker_add_success', { count: ids.length }))
    selectedAddIds.value = new Set()
    await Promise.all([
      loadAlbumPhotos(activeAlbum.value.slug),
      fetchAlbums(),
    ])
    photosDialogTab.value = 'in_album'
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('edit_photo.update_failed'))
  }
  finally {
    addingPhotos.value = false
  }
}

function toggleRemoveSelection(photoId: string) {
  const next = new Set(selectedRemoveIds.value)
  if (next.has(photoId)) {
    next.delete(photoId)
  }
  else {
    next.add(photoId)
  }
  selectedRemoveIds.value = next
}

async function setAlbumCover(photoId: string) {
  if (!activeAlbum.value)
    return
  try {
    await $fetch(`/api/albums/${activeAlbum.value.slug}`, {
      method: 'PUT',
      body: { coverPhotoId: photoId },
    })
    activeAlbum.value.coverPhotoId = photoId
    toast.success(t('albums.cover_updated'))
    await fetchAlbums()
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('edit_photo.update_failed'))
  }
}

async function removePhotoFromAlbum(photoId: string) {
  if (!activeAlbum.value)
    return
  try {
    await $fetch(`/api/albums/${activeAlbum.value.slug}/photos`, {
      method: 'DELETE',
      body: { photoIds: [photoId] },
    })
    albumPhotos.value = albumPhotos.value.filter(p => p.id !== photoId)
    selectedRemoveIds.value.delete(photoId)
    toast.success(t('albums.photo_removed'))
    await fetchAlbums()
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('toast.delete_failed'))
  }
}

async function removeSelectedPhotosFromAlbum() {
  if (!activeAlbum.value || selectedRemoveIds.value.size === 0 || removingBatch.value)
    return
  removingBatch.value = true
  try {
    const ids = Array.from(selectedRemoveIds.value)
    await $fetch(`/api/albums/${activeAlbum.value.slug}/photos`, {
      method: 'DELETE',
      body: { photoIds: ids },
    })
    const removedSet = new Set(ids)
    albumPhotos.value = albumPhotos.value.filter(p => !removedSet.has(p.id))
    selectedRemoveIds.value = new Set()
    toast.success(t('albums.batch_remove_success', { count: ids.length }))
    await fetchAlbums()
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('toast.delete_failed'))
  }
  finally {
    removingBatch.value = false
  }
}

function resetFilters() {
  searchQuery.value = ''
  filterMode.value = 'all'
}

function getThumb(photo: IPhoto): string {
  return photo.thumbnail || photo.webp || photo.jpeg || photo.avif || ''
}
</script>

<template>
  <div class="mx-auto p-3 flex flex-col gap-3 max-w-7xl w-full sm:p-4 sm:gap-4">
    <!-- 顶部管理聚合工具栏 -->
    <div class="p-3.5 border rounded-xl bg-card flex flex-col gap-3 sm:p-4">
      <div class="flex flex-wrap gap-3 items-center justify-between">
        <div class="min-w-0">
          <h1 class="text-lg font-semibold">
            {{ $t('albums.admin_title') }}
          </h1>
          <p class="text-xs text-muted-foreground mt-0.5">
            {{ $t('albums.stats_summary', { total: albums.length, public: publicCount, private: privateCount }) }}
          </p>
        </div>
        <div class="flex shrink-0 gap-2 items-center">
          <TooltipIconButton
            icon="i-lucide-refresh-cw"
            :label="$t('admin.refresh')"
            variant="outline"
            size="icon"
            class="h-9 w-9 sm:h-8 sm:w-8"
            :loading="loading"
            @click="fetchAlbums"
          />
          <Button size="sm" class="h-9 sm:h-8" @click="openCreateDialog">
            <div class="i-lucide-folder-plus mr-1.5" />
            <span>{{ $t('albums.create') }}</span>
          </Button>
        </div>
      </div>

      <!-- 搜索 + 状态筛选 -->
      <div class="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex-1 relative sm:max-w-md">
          <div class="i-lucide-search text-muted-foreground size-4 pointer-events-none left-3 top-1/2 absolute -translate-y-1/2" />
          <Input
            v-model="searchQuery"
            :placeholder="$t('albums.search_placeholder')"
            class="pl-9 pr-8 h-9"
          />
          <button
            v-if="searchQuery"
            type="button"
            class="text-muted-foreground right-2.5 top-1/2 absolute hover:text-foreground -translate-y-1/2"
            @click="searchQuery = ''"
          >
            <div class="i-lucide-x size-3.5" />
          </button>
        </div>

        <div class="pb-0.5 flex flex-nowrap gap-1.5 items-center overflow-x-auto -mb-0.5 sm:flex-wrap">
          <button
            type="button"
            class="text-xs px-3 py-1.5 rounded-full shrink-0 transition-colors touch-manipulation sm:px-2.5 sm:py-1"
            :class="filterMode === 'all' ? 'bg-primary text-primary-foreground font-medium' : 'bg-muted/60 text-muted-foreground hover:bg-muted'"
            @click="filterMode = 'all'"
          >
            {{ $t('albums.filter_all') }} ({{ albums.length }})
          </button>
          <button
            type="button"
            class="text-xs px-3 py-1.5 rounded-full shrink-0 transition-colors touch-manipulation sm:px-2.5 sm:py-1"
            :class="filterMode === 'public' ? 'bg-primary text-primary-foreground font-medium' : 'bg-muted/60 text-muted-foreground hover:bg-muted'"
            @click="filterMode = 'public'"
          >
            {{ $t('albums.filter_public') }} ({{ publicCount }})
          </button>
          <button
            type="button"
            class="text-xs px-3 py-1.5 rounded-full shrink-0 transition-colors touch-manipulation sm:px-2.5 sm:py-1"
            :class="filterMode === 'private' ? 'bg-primary text-primary-foreground font-medium' : 'bg-muted/60 text-muted-foreground hover:bg-muted'"
            @click="filterMode = 'private'"
          >
            {{ $t('albums.filter_private') }} ({{ privateCount }})
          </button>
          <button
            v-if="emptyCount > 0"
            type="button"
            class="text-xs px-3 py-1.5 rounded-full shrink-0 transition-colors touch-manipulation sm:px-2.5 sm:py-1"
            :class="filterMode === 'empty' ? 'bg-primary text-primary-foreground font-medium' : 'bg-muted/60 text-muted-foreground hover:bg-muted'"
            @click="filterMode = 'empty'"
          >
            {{ $t('albums.filter_empty') }} ({{ emptyCount }})
          </button>
        </div>
      </div>
    </div>

    <!-- 骨架屏 -->
    <div v-if="loading && albums.length === 0" class="gap-4 grid grid-cols-1 lg:grid-cols-3 sm:grid-cols-2">
      <div v-for="i in 6" :key="i" class="border rounded-xl bg-card overflow-hidden">
        <Skeleton class="w-full aspect-[16/10]" />
        <div class="p-3.5 flex flex-col gap-2">
          <Skeleton class="h-5 w-1/2" />
          <Skeleton class="h-3.5 w-3/4" />
          <Skeleton class="mt-2 h-9 w-full" />
        </div>
      </div>
    </div>

    <!-- 视觉封面相册卡片网格 -->
    <div v-else-if="filteredAlbums.length > 0" class="gap-4 grid grid-cols-1 lg:grid-cols-3 sm:grid-cols-2">
      <article
        v-for="(album, idx) in filteredAlbums"
        :key="album.id"
        class="group border rounded-xl bg-card flex flex-col transition-all overflow-hidden hover:border-primary/40 hover:shadow-md"
      >
        <!-- 16:10 封面区 -->
        <div class="bg-muted w-full aspect-[16/10] relative overflow-hidden">
          <button
            type="button"
            class="flex h-full w-full cursor-pointer items-center justify-center touch-manipulation"
            @click="openPhotosDialog(album)"
          >
            <img
              v-if="album.cover?.url"
              :src="album.cover.url"
              class="h-full w-full transition-transform duration-300 object-cover group-hover:scale-[1.03]"
              :alt="album.title"
              loading="lazy"
            >
            <div v-else class="text-muted-foreground/80 px-4 flex flex-col gap-2 items-center">
              <div class="i-lucide-image-plus size-8" />
              <span class="text-xs">{{ $t('albums.no_cover_hint') }}</span>
            </div>
          </button>

          <!-- 底部微渐变增强角标可读性 -->
          <div class="pointer-events-none inset-0 absolute from-black/45 to-transparent via-transparent bg-gradient-to-t" />

          <!-- 左上角：公开 / 私密一键切换 -->
          <button
            type="button"
            class="text-[11px] font-medium px-2.5 py-1 rounded-full flex gap-1 transition-colors items-center left-2.5 top-2.5 absolute backdrop-blur-md touch-manipulation sm:px-2 sm:py-0.5"
            :class="album.isPublic ? 'bg-black/55 text-white hover:bg-black/75' : 'bg-amber-500/90 text-white hover:bg-amber-500'"
            :disabled="togglingSlug === album.slug"
            @click.stop="toggleVisibility(album)"
          >
            <div
              :class="togglingSlug === album.slug ? 'i-lucide-loader-2 animate-spin' : (album.isPublic ? 'i-lucide-globe' : 'i-lucide-lock')"
              class="size-3"
            />
            <span>{{ album.isPublic ? $t('albums.public_badge') : $t('albums.private_badge') }}</span>
          </button>

          <!-- 右上角：打开前台页面 -->
          <NuxtLink
            :to="localePath(`/albums/${album.slug}`)"
            :title="$t('albums.view_public')"
            class="text-white rounded-full bg-black/50 flex h-8 w-8 transition-colors items-center right-2.5 top-2.5 justify-center absolute backdrop-blur-md touch-manipulation hover:bg-black/75 sm:h-7 sm:w-7"
          >
            <div class="i-lucide-external-link size-3.5" />
          </NuxtLink>

          <!-- 左下角：照片数量 -->
          <span class="text-[11px] text-white font-medium px-2 py-0.5 rounded-full bg-black/55 flex gap-1 pointer-events-none items-center bottom-2.5 left-2.5 absolute backdrop-blur-md">
            <div class="i-lucide-images size-3" />
            <span>{{ $t('albums.photo_count', { count: album.photoCount }) }}</span>
          </span>
        </div>

        <!-- 卡片信息区 -->
        <div class="p-3.5 flex flex-1 flex-col gap-1.5">
          <div class="flex gap-2 items-start justify-between">
            <NuxtLink
              :to="localePath(`/albums/${album.slug}`)"
              class="text-base leading-snug font-semibold line-clamp-1 hover:text-primary"
            >
              {{ album.title }}
            </NuxtLink>
            <span class="text-[11px] text-muted-foreground font-mono px-1.5 py-0.5 rounded bg-muted shrink-0">
              /{{ album.slug }}
            </span>
          </div>

          <p v-if="album.subhead || album.description" class="text-xs text-muted-foreground leading-relaxed line-clamp-2">
            {{ album.subhead || album.description }}
          </p>

          <div v-if="album.location" class="text-xs text-muted-foreground mt-auto pt-1 flex gap-1 items-center">
            <div class="i-lucide-map-pin shrink-0 size-3" />
            <span class="truncate">{{ album.location }}</span>
          </div>
        </div>

        <!-- 卡片底部操作栏：高频双按钮 + 更多操作菜单，全端零挤压、防误触删除 -->
        <div class="px-3 py-2.5 border-t bg-muted/20 flex gap-2 items-center">
          <Button
            :variant="album.photoCount === 0 ? 'default' : 'outline'"
            size="sm"
            class="text-xs flex-1 h-9 touch-manipulation sm:h-8"
            @click="openPhotosDialog(album, album.photoCount === 0 ? 'add_photos' : 'in_album')"
          >
            <div :class="album.photoCount === 0 ? 'i-lucide-image-plus' : 'i-lucide-images'" class="mr-1.5 shrink-0 size-3.5" />
            <span class="truncate">{{ album.photoCount === 0 ? $t('albums.add_photos') : $t('albums.manage_photos') }}</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            class="text-xs shrink-0 h-9 touch-manipulation sm:h-8"
            @click="openEditDialog(album)"
          >
            <div class="i-lucide-pencil mr-1.5 size-3.5" />
            <span>{{ $t('ai_config.edit') }}</span>
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <Button
                variant="ghost"
                size="icon"
                class="shrink-0 h-9 w-9 touch-manipulation sm:h-8 sm:w-8"
                :aria-label="$t('albums.more_actions')"
              >
                <div class="i-lucide-ellipsis-vertical size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" class="w-44">
              <DropdownMenuItem @click="toggleVisibility(album)">
                <div :class="album.isPublic ? 'i-lucide-lock' : 'i-lucide-globe'" class="mr-2 size-4" />
                <span>{{ album.isPublic ? $t('albums.make_private') : $t('albums.make_public') }}</span>
              </DropdownMenuItem>
              <DropdownMenuItem as-child>
                <NuxtLink :to="localePath(`/albums/${album.slug}`)">
                  <div class="i-lucide-external-link mr-2 size-4" />
                  <span>{{ $t('albums.view_public') }}</span>
                </NuxtLink>
              </DropdownMenuItem>
              <template v-if="filterMode === 'all' && !searchQuery.trim()">
                <DropdownMenuSeparator />
                <DropdownMenuItem :disabled="idx === 0 || Boolean(reorderingSlug)" @click="moveAlbum(album, 'up')">
                  <div class="i-lucide-arrow-up mr-2 size-4" />
                  <span>{{ $t('albums.move_up') }}</span>
                </DropdownMenuItem>
                <DropdownMenuItem :disabled="idx === filteredAlbums.length - 1 || Boolean(reorderingSlug)" @click="moveAlbum(album, 'down')">
                  <div class="i-lucide-arrow-down mr-2 size-4" />
                  <span>{{ $t('albums.move_down') }}</span>
                </DropdownMenuItem>
              </template>
              <DropdownMenuSeparator />
              <DropdownMenuItem class="text-destructive focus:text-destructive" @click="requestDelete(album)">
                <div class="i-lucide-trash-2 mr-2 size-4" />
                <span>{{ $t('ai_config.delete') }}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </article>
    </div>

    <!-- 筛选无结果态 -->
    <div v-else-if="albums.length > 0" class="p-12 text-center border rounded-lg border-dashed flex flex-col gap-3 items-center">
      <div class="i-lucide-search-x text-muted-foreground size-9" />
      <p class="text-sm text-muted-foreground">
        {{ $t('albums.no_match_filter') }}
      </p>
      <Button variant="outline" size="sm" @click="resetFilters">
        {{ $t('admin.clear_filters') }}
      </Button>
    </div>

    <!-- 空库态 -->
    <div v-else class="p-12 text-center border rounded-lg border-dashed flex flex-col gap-3 items-center">
      <div class="i-lucide-folder-open text-muted-foreground size-10" />
      <p class="text-sm text-muted-foreground">
        {{ $t('albums.empty_admin') }}
      </p>
      <Button size="sm" @click="openCreateDialog">
        <div class="i-lucide-folder-plus mr-1.5" />
        <span>{{ $t('albums.create') }}</span>
      </Button>
    </div>

    <!-- 新建 / 编辑相册弹窗（实时预览 + 与照片管理互通 + Cmd/Ctrl+S 快捷保存） -->
    <Dialog v-model:open="formOpen">
      <DialogContent class="p-0 rounded-none flex flex-col gap-0 h-[100dvh] max-h-[100dvh] max-w-none w-screen overflow-hidden sm:rounded-lg sm:h-auto sm:max-h-[90dvh] sm:max-w-xl">
        <DialogHeader class="px-4 py-3 border-b shrink-0 sm:px-5">
          <div class="pr-8 flex gap-2 items-center">
            <DialogTitle class="text-base">
              {{ isEditing ? $t('albums.edit') : $t('albums.create') }}
            </DialogTitle>
            <Badge v-if="hasUnsavedFormChanges" variant="secondary" class="text-[10px] px-1.5 py-0">
              {{ $t('edit_photo.unsaved') }}
            </Badge>
          </div>
        </DialogHeader>

        <form class="flex flex-1 flex-col min-h-0" @submit.prevent="saveAlbum(false)">
          <div class="p-4 flex flex-1 flex-col gap-4 overflow-y-auto sm:p-5">
            <!-- 实时相册封面预览卡（编辑模式支持一键直达封面/照片管理） -->
            <div class="p-3 border rounded-xl bg-muted/25 flex gap-3 items-center">
              <div class="rounded-lg bg-muted flex shrink-0 h-16 w-24 items-center justify-center relative overflow-hidden">
                <img
                  v-if="editingAlbum?.cover?.url"
                  :src="editingAlbum.cover.url"
                  class="h-full w-full object-cover"
                  :alt="form.title || editingAlbum.title"
                >
                <div v-else class="i-lucide-images text-muted-foreground size-6" />
              </div>
              <div class="flex-1 min-w-0">
                <div class="flex gap-1.5 items-center">
                  <p class="text-sm font-semibold truncate">
                    {{ form.title.trim() || $t('albums.field_title_placeholder') }}
                  </p>
                  <Badge :variant="form.isPublic ? 'secondary' : 'outline'" class="text-[10px] px-1.5 py-0 shrink-0">
                    {{ form.isPublic ? $t('albums.public_badge') : $t('albums.private_badge') }}
                  </Badge>
                </div>
                <p class="text-xs text-muted-foreground mt-0.5 truncate">
                  {{ form.subhead.trim() || form.description.trim() || `/albums/${isEditing ? editingAlbum?.slug : slugPreview}` }}
                </p>
                <div v-if="editingAlbum" class="mt-1.5 flex items-center">
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    class="text-xs p-0 h-auto"
                    @click="jumpToManagePhotosFromEdit"
                  >
                    <div class="i-lucide-images mr-1 size-3" />
                    <span>{{ $t('albums.change_cover') }} ({{ editingAlbum.photoCount }})</span>
                  </Button>
                </div>
              </div>
            </div>

            <div class="flex flex-col gap-1.5">
              <Label class="text-xs text-muted-foreground font-medium">{{ $t('albums.field_title') }}</Label>
              <Input v-model="form.title" :placeholder="$t('albums.field_title_placeholder')" autofocus />
            </div>

            <div v-if="!isEditing" class="flex flex-col gap-1.5">
              <Label class="text-xs text-muted-foreground font-medium">{{ $t('albums.field_slug') }}</Label>
              <Input v-model="form.slug" :placeholder="$t('albums.field_slug_placeholder')" />
              <p class="text-[11px] text-muted-foreground font-mono">
                {{ $t('albums.url_preview') }}: /albums/{{ slugPreview }}
              </p>
            </div>

            <div class="flex flex-col gap-1.5">
              <Label class="text-xs text-muted-foreground font-medium">{{ $t('albums.field_subhead') }}</Label>
              <Input v-model="form.subhead" />
            </div>

            <div class="gap-3 grid grid-cols-1 sm:grid-cols-2">
              <div class="flex flex-col gap-1.5">
                <Label class="text-xs text-muted-foreground font-medium">{{ $t('albums.field_location') }}</Label>
                <Input v-model="form.locationName" />
              </div>
              <div class="flex flex-col gap-1.5">
                <Label class="text-xs text-muted-foreground font-medium">{{ $t('albums.field_sort_order') }}</Label>
                <Input v-model.number="form.sortOrder" type="number" />
              </div>
            </div>

            <div class="flex flex-col gap-1.5">
              <Label class="text-xs text-muted-foreground font-medium">{{ $t('albums.field_description') }}</Label>
              <Textarea v-model="form.description" class="min-h-20 resize-y" />
            </div>

            <label class="p-3 border rounded-lg bg-muted/30 flex gap-2.5 cursor-pointer select-none items-center">
              <Checkbox v-model="form.isPublic" />
              <span class="text-sm">{{ $t('albums.field_public') }}</span>
            </label>
          </div>

          <!-- 底部操作栏：移动端等宽大按钮，桌面端紧凑右对齐 + 快捷键提示 -->
          <DialogFooter class="px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t bg-muted/20 flex shrink-0 flex-col gap-2 sm:px-5 sm:pb-3 sm:flex-row sm:items-center sm:justify-between">
            <span class="text-[11px] text-muted-foreground font-mono hidden sm:inline">
              ⌘/Ctrl + S
            </span>

            <!-- 编辑模式底部按钮 -->
            <div v-if="isEditing" class="flex gap-2 w-full sm:w-auto">
              <Button type="button" variant="outline" class="flex-1 h-10 sm:flex-none sm:h-9" :disabled="saving" @click="formOpen = false">
                {{ $t('edit_photo.cancel') }}
              </Button>
              <ProButton type="submit" class="flex-1 h-10 sm:flex-none sm:h-9" :loading="saving" :disabled="!form.title.trim()">
                {{ $t('ai_config.save') }}
              </ProButton>
            </div>

            <!-- 新建模式底部按钮：支持「仅创建」与「创建并选图」一步闭环 -->
            <div v-else class="flex flex-col-reverse gap-2 w-full sm:flex-row sm:w-auto">
              <div class="flex gap-2">
                <Button type="button" variant="outline" class="flex-1 h-10 sm:flex-none sm:h-9" :disabled="saving" @click="formOpen = false">
                  {{ $t('edit_photo.cancel') }}
                </Button>
                <Button type="button" variant="secondary" class="flex-1 h-10 sm:flex-none sm:h-9" :disabled="saving || !form.title.trim()" @click="saveAlbum(false)">
                  {{ $t('albums.create_only') }}
                </Button>
              </div>
              <ProButton type="button" class="h-10 w-full sm:h-9 sm:w-auto" :loading="saving" :disabled="!form.title.trim()" @click="saveAlbum(true)">
                <div class="i-lucide-image-plus mr-1.5 size-4" />
                <span>{{ $t('albums.create_and_add') }}</span>
              </ProButton>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>

    <!-- 管理相册照片弹窗（支持相册内管理 + 从图库直接多选添加 + 全响应式按钮） -->
    <Dialog v-model:open="photosDialogOpen">
      <DialogContent class="p-0 rounded-none flex flex-col gap-0 h-[100dvh] max-h-[100dvh] max-w-none w-screen overflow-hidden sm:rounded-lg sm:h-[88dvh] sm:max-h-[88dvh] sm:max-w-4xl">
        <DialogHeader class="px-4 py-3 border-b shrink-0 sm:px-5">
          <div class="pr-8 flex gap-2 items-start justify-between">
            <div class="min-w-0">
              <DialogTitle class="text-base truncate">
                {{ activeAlbum?.title }}
              </DialogTitle>
              <DialogDescription class="text-xs mt-0.5 line-clamp-1">
                {{ $t('albums.manage_photos_desc') }}
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              class="text-xs shrink-0 h-8"
              @click="jumpToEditFromPhotos"
            >
              <div class="i-lucide-pencil mr-1 size-3" />
              <span>{{ $t('albums.edit_info') }}</span>
            </Button>
          </div>

          <!-- 双标签切换：移动端 50/50 等宽分段控件，桌面端紧凑自适应 -->
          <div class="mt-3 p-1 rounded-lg bg-muted/70 gap-1 grid grid-cols-2 w-full sm:inline-flex sm:w-auto">
            <button
              type="button"
              class="text-xs font-medium px-3 py-1.5 rounded-md flex gap-1.5 transition-all items-center justify-center touch-manipulation"
              :class="photosDialogTab === 'in_album' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
              @click="switchPhotosTab('in_album')"
            >
              <div class="i-lucide-images shrink-0 size-3.5" />
              <span class="truncate">{{ $t('albums.tab_in_album', { count: albumPhotos.length }) }}</span>
            </button>
            <button
              type="button"
              class="text-xs font-medium px-3 py-1.5 rounded-md flex gap-1.5 transition-all items-center justify-center touch-manipulation"
              :class="photosDialogTab === 'add_photos' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
              @click="switchPhotosTab('add_photos')"
            >
              <div class="i-lucide-image-plus shrink-0 size-3.5" />
              <span class="truncate">{{ $t('albums.tab_add_photos') }}</span>
              <Badge v-if="selectedAddIds.size > 0" variant="default" class="text-[10px] px-1.5 py-0 shrink-0 h-4">
                {{ selectedAddIds.size }}
              </Badge>
            </button>
          </div>
        </DialogHeader>

        <!-- Tab 1: 相册内照片 -->
        <div v-if="photosDialogTab === 'in_album'" class="p-3.5 flex-1 overflow-y-auto sm:p-5">
          <div v-if="loadingAlbumPhotos" class="gap-2.5 grid grid-cols-2 md:grid-cols-4 sm:grid-cols-3">
            <Skeleton v-for="i in 8" :key="i" class="rounded-lg aspect-[4/3]" />
          </div>

          <div v-else-if="albumPhotos.length > 0" class="gap-2.5 grid grid-cols-2 md:grid-cols-4 sm:grid-cols-3">
            <div
              v-for="photo in albumPhotos"
              :key="photo.id"
              class="group p-1.5 border rounded-lg bg-card flex flex-col gap-1.5 transition-all relative"
              :class="{
                'border-primary ring-1 ring-primary': activeAlbum?.coverPhotoId === photo.id,
                'bg-destructive/5 border-destructive/50': selectedRemoveIds.has(photo.id),
              }"
            >
              <div
                class="rounded-md bg-muted w-full aspect-[4/3] cursor-pointer relative overflow-hidden touch-manipulation"
                @click="toggleRemoveSelection(photo.id)"
              >
                <img
                  v-if="getThumb(photo)"
                  :src="`/photos/${getThumb(photo)}`"
                  class="h-full w-full object-cover"
                  :alt="photo.title || photo.fileName"
                  loading="lazy"
                >
                <!-- 封面标记 -->
                <span
                  v-if="activeAlbum?.coverPhotoId === photo.id"
                  class="text-[10px] text-primary-foreground font-medium px-1.5 py-0.5 rounded bg-primary flex gap-0.5 items-center left-1.5 top-1.5 absolute"
                >
                  <div class="i-lucide-star size-2.5" />
                  <span>{{ $t('albums.is_cover') }}</span>
                </span>
                <!-- 多选勾选 -->
                <span
                  class="border rounded-full flex h-5 w-5 transition-all items-center right-1.5 top-1.5 justify-center absolute"
                  :class="selectedRemoveIds.has(photo.id) ? 'bg-destructive border-destructive text-destructive-foreground' : 'bg-black/40 border-white/70 text-transparent group-hover:text-white/60'"
                >
                  <div class="i-lucide-check size-3" />
                </span>
              </div>

              <div class="text-xs px-0.5 truncate">
                {{ photo.title || $t('upload_photo.untitled') }}
              </div>

              <div class="flex gap-1 justify-between">
                <Button
                  size="sm"
                  variant="outline"
                  class="text-[11px] px-2 flex-1 h-8 touch-manipulation sm:h-7"
                  :disabled="activeAlbum?.coverPhotoId === photo.id"
                  @click="setAlbumCover(photo.id)"
                >
                  {{ activeAlbum?.coverPhotoId === photo.id ? $t('albums.is_cover') : $t('albums.set_cover') }}
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  class="text-destructive shrink-0 h-8 w-8 touch-manipulation sm:h-7 sm:w-7"
                  :title="$t('albums.remove_photo')"
                  @click="removePhotoFromAlbum(photo.id)"
                >
                  <div class="i-lucide-x size-3.5" />
                </Button>
              </div>
            </div>
          </div>

          <div v-else class="py-12 text-center flex flex-col gap-3 items-center">
            <div class="i-lucide-images text-muted-foreground size-10" />
            <p class="text-sm text-muted-foreground max-w-md">
              {{ $t('albums.no_photos_in_album') }}
            </p>
            <Button size="sm" @click="switchPhotosTab('add_photos')">
              <div class="i-lucide-image-plus mr-1.5 size-4" />
              <span>{{ $t('albums.tab_add_photos') }}</span>
            </Button>
          </div>
        </div>

        <!-- Tab 2: 从图库直接挑选照片添加到相册 -->
        <div v-else class="flex flex-1 flex-col min-h-0">
          <!-- 图库搜索栏：移动端两行规整排布，桌面端单行对齐 -->
          <div class="px-4 py-2.5 border-b bg-muted/20 flex shrink-0 flex-col gap-2 sm:px-5 sm:flex-row sm:items-center sm:justify-between">
            <div class="w-full relative sm:flex-1">
              <div class="i-lucide-search text-muted-foreground size-4 pointer-events-none left-3 top-1/2 absolute -translate-y-1/2" />
              <Input
                v-model="librarySearch"
                :placeholder="$t('albums.picker_search_placeholder')"
                class="pl-9 pr-8 h-9 sm:h-8"
              />
              <button
                v-if="librarySearch"
                type="button"
                class="text-muted-foreground right-2.5 top-1/2 absolute hover:text-foreground -translate-y-1/2"
                @click="librarySearch = ''"
              >
                <div class="i-lucide-x size-3.5" />
              </button>
            </div>
            <div class="flex gap-1.5 items-center justify-between sm:shrink-0 sm:justify-end">
              <Button variant="outline" size="sm" class="text-xs flex-1 h-8 sm:flex-none" @click="selectAllVisibleForAdd">
                {{ $t('albums.picker_select_all_visible') }}
              </Button>
              <Button
                v-if="selectedAddIds.size > 0"
                variant="ghost"
                size="sm"
                class="text-xs shrink-0 h-8"
                @click="clearAddSelection"
              >
                {{ $t('albums.picker_clear_selection') }}
              </Button>
            </div>
          </div>

          <!-- 图库照片多选网格 -->
          <div class="p-3.5 flex-1 overflow-y-auto sm:p-5">
            <div v-if="libraryLoading && libraryPhotos.length === 0" class="gap-2 grid grid-cols-3 md:grid-cols-5 sm:grid-cols-4">
              <Skeleton v-for="i in 15" :key="i" class="rounded-md aspect-square" />
            </div>

            <template v-else-if="libraryPhotos.length > 0">
              <div class="gap-2 grid grid-cols-3 md:grid-cols-5 sm:grid-cols-4">
                <button
                  v-for="photo in libraryPhotos"
                  :key="photo.id"
                  type="button"
                  class="group rounded-lg bg-muted aspect-square transition-all relative overflow-hidden touch-manipulation"
                  :class="{
                    'opacity-60 cursor-default': inAlbumPhotoIdSet.has(photo.id),
                    'ring-2 ring-primary ring-offset-1': selectedAddIds.has(photo.id),
                    'hover:opacity-90 cursor-pointer': !inAlbumPhotoIdSet.has(photo.id),
                  }"
                  :disabled="inAlbumPhotoIdSet.has(photo.id)"
                  @click="toggleAddSelection(photo.id)"
                >
                  <img
                    v-if="getThumb(photo)"
                    :src="`/photos/${getThumb(photo)}`"
                    class="h-full w-full object-cover"
                    :alt="photo.title || photo.fileName"
                    loading="lazy"
                  >
                  <!-- 已在相册标记 -->
                  <span
                    v-if="inAlbumPhotoIdSet.has(photo.id)"
                    class="text-[10px] text-white font-medium px-1.5 py-0.5 rounded bg-emerald-600/90 flex gap-0.5 items-center left-1.5 top-1.5 absolute"
                  >
                    <div class="i-lucide-check size-2.5" />
                    <span>{{ $t('albums.picker_already_in') }}</span>
                  </span>
                  <!-- 选中勾 -->
                  <span
                    v-else
                    class="border rounded-full flex h-5 w-5 transition-all items-center right-1.5 top-1.5 justify-center absolute"
                    :class="selectedAddIds.has(photo.id) ? 'bg-primary border-primary text-primary-foreground scale-105' : 'bg-black/35 border-white/80 text-transparent'"
                  >
                    <div class="i-lucide-check size-3" />
                  </span>
                  <!-- 底部标题微条 -->
                  <div class="text-[10px] text-white px-1.5 py-1 text-left truncate inset-x-0 bottom-0 absolute from-black/65 to-transparent bg-gradient-to-t">
                    {{ photo.title || photo.fileName }}
                  </div>
                </button>
              </div>

              <div v-if="libraryHasMore" class="mt-4 flex justify-center">
                <ProButton
                  variant="outline"
                  size="sm"
                  :loading="libraryLoading"
                  @click="fetchLibraryPhotos(false)"
                >
                  {{ $t('albums.picker_load_more') }}
                </ProButton>
              </div>
            </template>

            <p v-else class="text-sm text-muted-foreground py-12 text-center">
              {{ $t('albums.picker_empty') }}
            </p>
          </div>
        </div>

        <!-- 弹窗底部操作栏：移动端等宽大按钮不挤压，桌面端左右分布 -->
        <DialogFooter class="px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t bg-muted/20 flex shrink-0 flex-col gap-2 sm:px-5 sm:pb-3 sm:flex-row sm:items-center sm:justify-between">
          <template v-if="photosDialogTab === 'in_album'">
            <span class="text-xs text-muted-foreground hidden sm:inline">
              {{ selectedRemoveIds.size > 0 ? $t('albums.picker_selected_count', { count: selectedRemoveIds.size }) : $t('albums.photo_count', { count: albumPhotos.length }) }}
            </span>
            <div class="flex gap-2 w-full sm:w-auto">
              <ProButton
                v-if="selectedRemoveIds.size > 0"
                variant="destructive"
                size="sm"
                class="flex-1 h-10 sm:flex-none sm:h-9"
                :loading="removingBatch"
                @click="removeSelectedPhotosFromAlbum"
              >
                <div class="i-lucide-trash-2 mr-1 size-3.5" />
                <span>{{ $t('albums.batch_remove_selected', { count: selectedRemoveIds.size }) }}</span>
              </ProButton>
              <Button variant="outline" size="sm" class="flex-1 h-10 sm:flex-none sm:h-9" @click="photosDialogOpen = false">
                {{ $t('admin.exit_batch') }}
              </Button>
            </div>
          </template>

          <template v-else>
            <span class="text-xs text-muted-foreground hidden sm:inline">
              {{ $t('albums.picker_selected_count', { count: selectedAddIds.size }) }}
            </span>
            <div class="flex gap-2 w-full sm:w-auto">
              <Button variant="outline" size="sm" class="flex-1 h-10 sm:flex-none sm:h-9" @click="photosDialogOpen = false">
                {{ $t('edit_photo.cancel') }}
              </Button>
              <ProButton
                size="sm"
                class="flex-1 h-10 sm:flex-none sm:h-9"
                :loading="addingPhotos"
                :disabled="selectedAddIds.size === 0"
                @click="confirmAddSelectedPhotos"
              >
                <div class="i-lucide-check mr-1 size-3.5" />
                <span>{{ $t('albums.picker_add_action', { count: selectedAddIds.size }) }}</span>
              </ProButton>
            </div>
          </template>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- 删除相册确认弹窗（移动端安全边距 + 等宽按钮） -->
    <Dialog v-model:open="deleteOpen">
      <DialogContent class="rounded-xl max-w-[calc(100vw-2rem)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ $t('albums.delete_confirm_title') }}</DialogTitle>
          <DialogDescription>
            {{ $t('albums.delete_confirm_desc', { title: deleteTarget?.title || '' }) }}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter class="flex flex-row gap-2 sm:justify-end">
          <Button variant="outline" class="flex-1 h-10 sm:flex-none sm:h-9" :disabled="deleting" @click="deleteOpen = false">
            {{ $t('edit_photo.cancel') }}
          </Button>
          <ProButton variant="destructive" class="flex-1 h-10 sm:flex-none sm:h-9" :loading="deleting" @click="confirmDelete">
            {{ $t('admin.delete_confirm_action') }}
          </ProButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
