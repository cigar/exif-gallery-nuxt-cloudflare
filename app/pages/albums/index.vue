<script setup lang="ts">
definePageMeta({
  layout: 'home',
})

interface PublicAlbumItem {
  id: string
  slug: string
  title: string
  subhead: string | null
  description: string | null
  location: string | null
  photoCount: number
  cover: { id: string, url: string } | null
}

const { t } = useI18n()
const localePath = useLocalePath()

useSeoMeta({
  title: () => `${t('albums.public_title')} — ${t('title')}`,
  description: () => t('albums.public_desc'),
})

const { data, pending } = await useFetch<{ data: PublicAlbumItem[] }>('/api/albums')
const albums = computed(() => data.value?.data || [])
</script>

<template>
  <section class="mx-auto px-3 py-4 max-w-7xl w-full md:p-8 sm:px-4">
    <div class="mb-6">
      <h1 class="text-2xl tracking-tight font-semibold">
        {{ $t('albums.public_title') }}
      </h1>
      <p class="text-sm text-muted-foreground mt-1">
        {{ $t('albums.public_desc') }}
      </p>
    </div>

    <div v-if="pending" class="gap-6 grid grid-cols-1 lg:grid-cols-3 sm:grid-cols-2">
      <Skeleton v-for="i in 6" :key="i" class="rounded-xl w-full aspect-[4/3]" />
    </div>

    <div v-else-if="albums.length > 0" class="gap-6 grid grid-cols-1 lg:grid-cols-3 sm:grid-cols-2">
      <NuxtLink
        v-for="album in albums"
        :key="album.id"
        :to="localePath(`/albums/${album.slug}`)"
        class="group border rounded-xl bg-card flex flex-col transition-all overflow-hidden hover:border-primary/40 hover:shadow-lg"
      >
        <div class="bg-muted w-full aspect-[4/3] relative overflow-hidden">
          <img
            v-if="album.cover?.url"
            :src="album.cover.url"
            :alt="album.title"
            loading="lazy"
            class="h-full w-full transition-transform duration-500 object-cover group-hover:scale-105"
          >
          <div v-else class="flex h-full w-full items-center justify-center">
            <div class="i-lucide-images text-muted-foreground size-10" />
          </div>
          <Badge variant="secondary" class="text-xs bg-background/80 bottom-2.5 right-2.5 absolute backdrop-blur">
            {{ $t('albums.photo_count', { count: album.photoCount }) }}
          </Badge>
        </div>

        <div class="p-4 flex flex-col gap-1">
          <h2 class="font-semibold truncate group-hover:text-primary">
            {{ album.title }}
          </h2>
          <p v-if="album.subhead || album.description" class="text-xs text-muted-foreground line-clamp-2">
            {{ album.subhead || album.description }}
          </p>
          <div v-if="album.location" class="text-xs text-muted-foreground mt-1 flex gap-1 items-center">
            <div class="i-lucide-map-pin size-3.5" />
            <span class="truncate">{{ album.location }}</span>
          </div>
        </div>
      </NuxtLink>
    </div>

    <div v-else class="p-16 text-center border rounded-xl border-dashed flex flex-col gap-3 items-center">
      <div class="i-lucide-folder-open text-muted-foreground size-10" />
      <p class="text-sm text-muted-foreground">
        {{ $t('albums.empty_public') }}
      </p>
    </div>
  </section>
</template>
