<script setup lang="ts">
definePageMeta({
  layout: 'home',
})

const currentPhoto = useState<string>('currentPhoto', () => '')

const route = useRoute()
const { loggedIn } = useUserSession()
const { orderBy, order } = usePhotoSort()

const LIMIT = 6
const params = computed(() => ({
  orderBy: orderBy.value,
  order: order.value,
  search: route.query.search as string | undefined,
  color: route.query.color as string | undefined,
  favorite: route.query.favorite === '1' || route.query.favorite === 'true',
  semantic: route.query.semantic === '1' || route.query.semantic === 'true',
}))

const { photos, hasMore, loadMore, loading } = usePhotosInfinite(params, LIMIT)

if (!params.value.semantic) {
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
}

onMounted(() => {
  if (params.value.semantic && photos.value.length === 0) {
    loadMore()
  }
})

useInfiniteScroll(window, loadMore, { distance: 320, canLoadMore: () => hasMore.value })

const { setupNavigation } = useNavigationSetup('grid', params.value, photos, hasMore, LIMIT)
setupNavigation()
</script>

<template>
  <section class="p-4 relative">
    <div class="flex flex-col gap-6 xl:px-20">
      <PhotoItem
        v-for="(photo, index) in photos"
        :key="photo.id"
        :photo="photo"
        :logged-in="loggedIn"
        :image-class="{ 'current-image': currentPhoto === photo.id }"
        :priority="index === 0"
        editable
        @deleted="photos = photos.filter(p => p.id !== $event)"
      >
        <template #action-button>
          <NuxtLinkLocale :to="`/p/${photo.id}`">
            <TooltipIconButton
              :label="$t('button.view_photo')"
              icon="i-lucide-image-upscale text-muted-foreground"
              variant="ghost"
              size="icon"
              @click="currentPhoto = photo.id"
            />
          </NuxtLinkLocale>
        </template>
      </PhotoItem>

      <template v-if="loading">
        <div v-for="i in LIMIT" :key="i" class="flex gap-1 lt-md:flex-col lg:gap-8 md:gap-4">
          <Skeleton class="rounded-lg w-full aspect-[4/3] md:flex-[2] xl:flex-[3]" />
          <div class="flex flex-col gap-2 md:flex-[1]">
            <Skeleton class="rounded h-6 w-1/2" />
            <Skeleton class="rounded h-4 w-3/4" />
          </div>
        </div>
      </template>
    </div>

    <div v-if="!loading && !photos?.length" class="m-auto p-6 text-center flex flex-col gap-3 h-[60dvh] items-center justify-center">
      <template v-if="route.query.search">
        <h2>{{ $t('search.no_results') }}</h2>
        <p class="text-sm text-muted-foreground">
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
  view-transition-name: selected-photo;
}
</style>
