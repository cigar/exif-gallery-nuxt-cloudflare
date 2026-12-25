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

const { t } = useI18n()
const localePath = useLocalePath()

const albums = ref<AdminAlbumItem[]>([])
const loading = ref(false)

const formOpen = ref(false)
const editingSlug = ref<string | null>(null)
const saving = ref(false)
const form = ref({
  title: '',
  slug: '',
  subhead: '',
  description: '',
  locationName: '',
  sortOrder: 0,
  isPublic: true,
})

const deleteOpen = ref(false)
const deleteTarget = ref<AdminAlbumItem | null>(null)
const deleting = ref(false)

// 管理相册内照片弹窗
const photosDialogOpen = ref(false)
const activeAlbum = ref<AdminAlbumItem | null>(null)
const albumPhotos = ref<IPhoto[]>([])
const loadingAlbumPhotos = ref(false)

async function fetchAlbums() {
  loading.value = true
  try {
    const res = await $fetch<{ data: AdminAlbumItem[] }>('/api/albums', {
      params: { includeAll: 'true' },
    })
    albums.value = res.data || []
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
  editingSlug.value = null
  form.value = {
    title: '',
    slug: '',
    subhead: '',
    description: '',
    locationName: '',
    sortOrder: albums.value.length,
    isPublic: true,
  }
  formOpen.value = true
}

function openEditDialog(album: AdminAlbumItem) {
  editingSlug.value = album.slug
  form.value = {
    title: album.title,
    slug: album.slug,
    subhead: album.subhead || '',
    description: album.description || '',
    locationName: album.location || '',
    sortOrder: album.sortOrder,
    isPublic: album.isPublic,
  }
  formOpen.value = true
}

async function saveAlbum() {
  if (!form.value.title.trim() || saving.value)
    return

  saving.value = true
  try {
    if (editingSlug.value) {
      await $fetch(`/api/albums/${editingSlug.value}`, {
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
    }
    else {
      await $fetch('/api/albums', {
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
    }
    formOpen.value = false
    await fetchAlbums()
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

async function openPhotosDialog(album: AdminAlbumItem) {
  activeAlbum.value = album
  photosDialogOpen.value = true
  loadingAlbumPhotos.value = true
  try {
    const res = await $fetch<{ photos: SerializeObject<APIDataPhoto>[] }>(`/api/albums/${album.slug}`)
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
    toast.success(t('albums.photo_removed'))
    await fetchAlbums()
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('toast.delete_failed'))
  }
}

function getThumb(photo: IPhoto): string {
  return photo.thumbnail || photo.webp || photo.jpeg || photo.avif || ''
}
</script>

<template>
  <div class="mx-auto p-4 flex flex-col gap-4 max-w-5xl">
    <div class="p-4 border rounded-lg bg-card flex flex-wrap gap-3 items-center justify-between">
      <div>
        <h1 class="text-lg font-semibold">
          {{ $t('albums.admin_title') }}
        </h1>
        <p class="text-xs text-muted-foreground mt-0.5">
          {{ $t('albums.admin_desc', { count: albums.length }) }}
        </p>
      </div>
      <div class="flex gap-2 items-center">
        <TooltipIconButton
          icon="i-lucide-refresh-cw"
          :label="$t('admin.refresh')"
          variant="outline"
          size="icon"
          class="h-8 w-8"
          :loading="loading"
          @click="fetchAlbums"
        />
        <Button size="sm" @click="openCreateDialog">
          <div class="i-lucide-folder-plus mr-1.5" />
          <span>{{ $t('albums.create') }}</span>
        </Button>
      </div>
    </div>

    <div v-if="loading && albums.length === 0" class="gap-3 grid grid-cols-1 md:grid-cols-2">
      <Skeleton v-for="i in 4" :key="i" class="rounded-lg h-32 w-full" />
    </div>

    <div v-else-if="albums.length > 0" class="gap-3 grid grid-cols-1 md:grid-cols-2">
      <Card v-for="album in albums" :key="album.id" class="p-3 flex gap-3 items-center">
        <NuxtLink
          :to="localePath(`/albums/${album.slug}`)"
          class="rounded-md bg-muted flex shrink-0 h-20 w-28 items-center justify-center overflow-hidden"
        >
          <img
            v-if="album.cover?.url"
            :src="album.cover.url"
            class="h-full w-full object-cover"
            :alt="album.title"
          >
          <div v-else class="i-lucide-images text-muted-foreground size-6" />
        </NuxtLink>

        <div class="flex-1 min-w-0">
          <div class="flex flex-wrap gap-1.5 items-center">
            <NuxtLink
              :to="localePath(`/albums/${album.slug}`)"
              class="font-medium truncate hover:text-primary"
            >
              {{ album.title }}
            </NuxtLink>
            <Badge v-if="!album.isPublic" variant="secondary" class="text-[10px] px-1.5 py-0">
              {{ $t('albums.private_badge') }}
            </Badge>
          </div>
          <p v-if="album.subhead || album.description" class="text-xs text-muted-foreground mt-0.5 truncate">
            {{ album.subhead || album.description }}
          </p>
          <div class="text-xs text-muted-foreground mt-1 flex flex-wrap gap-2 items-center">
            <span class="font-mono">{{ album.slug }}</span>
            <span>•</span>
            <span>{{ $t('albums.photo_count', { count: album.photoCount }) }}</span>
            <span v-if="album.location">• {{ album.location }}</span>
          </div>
        </div>

        <div class="flex shrink-0 flex-col gap-1">
          <TooltipIconButton
            icon="i-lucide-images"
            :label="$t('albums.manage_photos')"
            variant="ghost"
            size="icon"
            class="h-7 w-7"
            @click="openPhotosDialog(album)"
          />
          <TooltipIconButton
            icon="i-lucide-pencil"
            :label="$t('ai_config.edit')"
            variant="ghost"
            size="icon"
            class="h-7 w-7"
            @click="openEditDialog(album)"
          />
          <TooltipIconButton
            icon="i-lucide-trash-2 text-destructive"
            :label="$t('ai_config.delete')"
            variant="ghost"
            size="icon"
            class="h-7 w-7"
            @click="requestDelete(album)"
          />
        </div>
      </Card>
    </div>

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

    <!-- 新建 / 编辑相册弹窗 -->
    <Dialog v-model:open="formOpen">
      <DialogContent class="max-w-[calc(100vw-1.5rem)] w-[calc(100vw-1.5rem)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ editingSlug ? $t('albums.edit') : $t('albums.create') }}</DialogTitle>
        </DialogHeader>
        <div class="py-2 flex flex-col gap-3">
          <div>
            <Label class="text-xs">{{ $t('albums.field_title') }}</Label>
            <Input v-model="form.title" :placeholder="$t('albums.field_title_placeholder')" />
          </div>
          <div v-if="!editingSlug">
            <Label class="text-xs">{{ $t('albums.field_slug') }}</Label>
            <Input v-model="form.slug" :placeholder="$t('albums.field_slug_placeholder')" />
          </div>
          <div>
            <Label class="text-xs">{{ $t('albums.field_subhead') }}</Label>
            <Input v-model="form.subhead" />
          </div>
          <div>
            <Label class="text-xs">{{ $t('albums.field_location') }}</Label>
            <Input v-model="form.locationName" />
          </div>
          <div>
            <Label class="text-xs">{{ $t('albums.field_description') }}</Label>
            <Textarea v-model="form.description" class="min-h-16" />
          </div>
          <label class="text-sm flex gap-2 cursor-pointer select-none items-center">
            <Checkbox v-model="form.isPublic" />
            <span>{{ $t('albums.field_public') }}</span>
          </label>
        </div>
        <DialogFooter class="gap-2">
          <Button variant="outline" :disabled="saving" @click="formOpen = false">
            {{ $t('edit_photo.cancel') }}
          </Button>
          <ProButton :loading="saving" :disabled="!form.title.trim()" @click="saveAlbum">
            {{ $t('ai_config.save') }}
          </ProButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- 管理相册内照片弹窗 -->
    <Dialog v-model:open="photosDialogOpen">
      <DialogContent class="flex flex-col max-h-[85dvh] max-w-[calc(100vw-1.5rem)] w-[calc(100vw-1.5rem)] sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{{ activeAlbum?.title }} — {{ $t('albums.manage_photos') }}</DialogTitle>
          <DialogDescription>
            {{ $t('albums.manage_photos_desc') }}
          </DialogDescription>
        </DialogHeader>
        <div class="py-2 flex-1 overflow-y-auto">
          <div v-if="loadingAlbumPhotos" class="gap-2 grid grid-cols-3 sm:grid-cols-4">
            <Skeleton v-for="i in 8" :key="i" class="rounded-md aspect-[4/3]" />
          </div>
          <div v-else-if="albumPhotos.length > 0" class="gap-2 grid grid-cols-2 sm:grid-cols-4">
            <div
              v-for="photo in albumPhotos"
              :key="photo.id"
              class="p-1.5 border rounded-md flex flex-col gap-1.5 relative"
              :class="{ 'border-primary ring-1 ring-primary': activeAlbum?.coverPhotoId === photo.id }"
            >
              <img
                v-if="getThumb(photo)"
                :src="`/photos/${getThumb(photo)}`"
                class="rounded w-full aspect-[4/3] object-cover"
                :alt="photo.title || photo.fileName"
              >
              <div class="text-xs truncate">
                {{ photo.title || $t('upload_photo.untitled') }}
              </div>
              <div class="flex gap-1 justify-between">
                <Button
                  size="sm"
                  variant="outline"
                  class="text-[11px] px-2 flex-1 h-6"
                  :disabled="activeAlbum?.coverPhotoId === photo.id"
                  @click="setAlbumCover(photo.id)"
                >
                  {{ activeAlbum?.coverPhotoId === photo.id ? $t('albums.is_cover') : $t('albums.set_cover') }}
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  class="text-destructive h-6 w-6"
                  :title="$t('albums.remove_photo')"
                  @click="removePhotoFromAlbum(photo.id)"
                >
                  <div class="i-lucide-x size-3.5" />
                </Button>
              </div>
            </div>
          </div>
          <p v-else class="text-sm text-muted-foreground py-8 text-center">
            {{ $t('albums.no_photos_in_album') }}
          </p>
        </div>
      </DialogContent>
    </Dialog>

    <!-- 删除相册确认弹窗 -->
    <Dialog v-model:open="deleteOpen">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ $t('albums.delete_confirm_title') }}</DialogTitle>
          <DialogDescription>
            {{ $t('albums.delete_confirm_desc', { title: deleteTarget?.title || '' }) }}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter class="gap-2">
          <Button variant="outline" :disabled="deleting" @click="deleteOpen = false">
            {{ $t('edit_photo.cancel') }}
          </Button>
          <ProButton variant="destructive" :loading="deleting" @click="confirmDelete">
            {{ $t('admin.delete_confirm_action') }}
          </ProButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
