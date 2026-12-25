<script setup lang="ts">
import { cn } from '~/lib/utils'

definePageMeta({
  layout: 'home',
})

const currentPhoto = useState<string>('currentPhoto', () => ref(''))
const isDrawerOpen = ref(false)
const route = useRoute()
const { orderBy, order } = usePhotoSort()

const LIMIT = 36
const params = computed(() => ({
  orderBy: orderBy.value,
  order: order.value,
  search: route.query.search as string | undefined,
  color: route.query.color as string | undefined,
  favorite: route.query.favorite === '1' || route.query.favorite === 'true',
  semantic: route.query.semantic === '1' || route.query.semantic === 'true',
}))
const { photos, hasMore, loadMore, loading } = usePhotosInfinite(params, LIMIT)

// SSR 初始加载
const { data: initPhotos } = await useFetch('/api/photos', {
  params: {
    ...params.value,
    limit: LIMIT,
    offset: 0,
  },
})
if (initPhotos.value) {
  hasMore.value = initPhotos.value.hasMore
  photos.value = initPhotos.value.data.map(deserializePhoto)
}

useInfiniteScroll(window, loadMore, { distance: 240, canLoadMore: () => hasMore.value })

// 设置导航上下文
const { setupNavigation } = useNavigationSetup('grid', params.value, photos, hasMore, LIMIT)
setupNavigation()

function getPhotoThumbnail(photo: IPhoto) {
  const path = photo.thumbnail || photo.jpeg || photo.webp || photo.avif
  if (!path)
    throw new Error('Photo has no Image File')
  return path
}
</script>

<template>
  <section class="p-3 flex flex-col gap-3 relative sm:p-4 sm:gap-4">
    <div class="flex items-center justify-end md:hidden">
      <Button
        size="sm"
        variant="outline"
        class="gap-1.5 h-8"
        @click="isDrawerOpen = !isDrawerOpen"
      >
        <div class="i-lucide-tags size-4" />
        <span class="text-xs">{{ $t('basic_info.tags') }}</span>
      </Button>
    </div>
    <div
      v-if="isDrawerOpen"
      class="bg-black/40 inset-0 fixed z-30 backdrop-blur-[1px] md:hidden"
      @click="isDrawerOpen = false"
    />
    <div class="flex gap-4 md:gap-8">
      <div class="flex-auto gap-1.5 grid grid-cols-2 h-min z-0 sm:gap-2 2xl:grid-cols-8 lg:grid-cols-5 md:grid-cols-4 sm:grid-cols-3 xl:grid-cols-6">
        <PhotoItemCard
          v-for="photo in photos"
          :key="photo.id"
          :photo="photo"
          :translate-z="66"
          :image-class="{ 'current-image': currentPhoto === photo.id }"
        >
          <NuxtLinkLocale
            :to="`/p/${photo.id}`"
          >
            <img
              v-if="photo"
              :src="`/photos/${getPhotoThumbnail(photo)}`"
              :class="{ 'current-image': currentPhoto === photo.id }"
              class="rounded-lg w-full aspect-[4/3] object-cover"
              :alt="photo.semanticDescription || photo.caption || photo.title"
              @click="currentPhoto = photo.id"
            >
          </NuxtLinkLocale>
        </PhotoItemCard>
        <template v-if="loading">
          <Skeleton
            v-for="i in LIMIT"
            :key="i"
            class="rounded-lg w-full aspect-[4/3]"
          />
        </template>
      </div>
      <div class="flex-shrink-0 h-min right-3 top-16 fixed md:pointer-events-auto lt-md:pointer-events-none md:top-16 md:sticky lt-md:z-40">
        <ScrollAreaDynamic
          class="rounded-md bg-card flex max-h-[calc(100dvh-9rem)] max-w-[80vw] transition-transform duration-300 ease-in-out lt-md:p-4 md:bg-background md:max-h-[calc(100dvh-5rem)] md:max-w-none"
          :class="cn(
            'lt-md:translate-x-[calc(100%_+_4rem)] md:shadow-none',
            { 'lt-md:translate-x-0 lt-md:shadow-lg lt-md:border border-input lt-md:pointer-events-auto': isDrawerOpen },
          )"
        >
          <Tags />
        </ScrollAreaDynamic>
      </div>
    </div>
    <div v-if="!loading && !photos?.length" class="m-auto p4 flex flex-col gap4 h-66vh items-center justify-center">
      <template v-if="route.query.search">
        <h2>{{ $t('search.no_results') }}</h2>
        <p class="text-muted-foreground">
          {{ $t('search.try_other_keywords') }}
        </p>
      </template>
      <template v-else>
        <h2>{{ $t('no_photos') }}</h2>
        <NuxtLinkLocale to="/admin">
          <Button>{{ $t('go_to_admin') }}</Button>
        </NuxtLinkLocale>
      </template>
    </div>
  </section>
</template>

<style scoped>
.current-image {
  view-transition-name: vtn-image;
}
</style>
