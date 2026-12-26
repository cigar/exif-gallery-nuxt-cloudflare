<script setup lang="ts">
import type { SerializeObject } from 'nitropack'

definePageMeta({
  layout: 'home',
})

interface AlbumDetailResponse {
  album: {
    id: string
    slug: string
    title: string
    subhead: string | null
    description: string | null
    locationName: string | null
  }
  photos: SerializeObject<APIDataPhoto>[]
}

const route = useRoute()
const localePath = useLocalePath()
const slug = computed(() => String(route.params.slug || ''))

const { data, pending, error } = await useFetch<AlbumDetailResponse>(() => `/api/albums/${slug.value}`)

const album = computed(() => data.value?.album)
const photos = computed(() => (data.value?.photos || []).map(deserializePhoto))

function getPhotoThumbnail(photo: IPhoto): string {
  return photo.thumbnail || photo.webp || photo.jpeg || photo.avif || ''
}

const coverImage = computed(() => {
  const first = photos.value[0]
  if (!first)
    return undefined
  const path = getPhotoThumbnail(first)
  return path ? `/photos/${path}` : undefined
})

useSeoMeta({
  title: () => album.value ? album.value.title : 'Album',
  ogTitle: () => album.value?.title,
  description: () => album.value?.description || album.value?.subhead || '',
  ogDescription: () => album.value?.description || album.value?.subhead || '',
  ogImage: () => coverImage.value,
})
</script>

<template>
  <section class="mx-auto px-3 py-4 max-w-7xl w-full md:p-8 sm:px-4">
    <div class="mb-6">
      <NuxtLink
        :to="localePath('/albums')"
        class="text-xs text-muted-foreground mb-3 inline-flex gap-1 items-center hover:text-foreground"
      >
        <div class="i-lucide-arrow-left size-3.5" />
        <span>{{ $t('albums.back_to_albums') }}</span>
      </NuxtLink>

      <template v-if="album">
        <h1 class="text-2xl tracking-tight font-semibold md:text-3xl">
          {{ album.title }}
        </h1>
        <p v-if="album.subhead" class="text-base text-muted-foreground mt-1">
          {{ album.subhead }}
        </p>
        <p v-if="album.description" class="text-sm text-muted-foreground mt-2 max-w-2xl">
          {{ album.description }}
        </p>
        <div class="text-xs text-muted-foreground mt-3 flex flex-wrap gap-3 items-center">
          <span>{{ $t('albums.photo_count', { count: photos.length }) }}</span>
          <span v-if="album.locationName" class="flex gap-1 items-center">
            <div class="i-lucide-map-pin size-3.5" />
            <span>{{ album.locationName }}</span>
          </span>
        </div>
      </template>
    </div>

    <div v-if="pending" class="gap-3 grid grid-cols-2 lg:grid-cols-4 sm:grid-cols-3">
      <Skeleton v-for="i in 8" :key="i" class="rounded-lg w-full aspect-[4/3]" />
    </div>

    <div v-else-if="error" class="text-sm text-muted-foreground p-12 text-center border rounded-xl border-dashed">
      {{ $t('albums.not_found') }}
    </div>

    <div v-else-if="photos.length > 0" class="gap-2 grid grid-cols-2 2xl:grid-cols-5 lg:grid-cols-4 sm:grid-cols-3">
      <NuxtLinkLocale
        v-for="photo in photos"
        :key="photo.id"
        :to="`/p/${photo.id}`"
        class="group rounded-lg bg-muted aspect-[4/3] relative overflow-hidden"
      >
        <img
          v-if="getPhotoThumbnail(photo)"
          :src="`/photos/${getPhotoThumbnail(photo)}`"
          :alt="photo.semanticDescription || photo.caption || photo.title"
          loading="lazy"
          class="h-full w-full transition-transform duration-300 object-cover group-hover:scale-105"
        >
        <div
          v-if="photo.title"
          class="text-xs text-white px-2.5 py-2 opacity-0 transition-opacity inset-x-0 bottom-0 absolute from-black/70 to-transparent bg-gradient-to-t group-hover:opacity-100"
        >
          <div class="truncate">
            {{ photo.title }}
          </div>
        </div>
      </NuxtLinkLocale>
    </div>

    <div v-else class="text-sm text-muted-foreground p-12 text-center border rounded-xl border-dashed">
      {{ $t('albums.no_photos_in_album') }}
    </div>
  </section>
</template>
