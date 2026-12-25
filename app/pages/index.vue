<script setup lang="ts">
definePageMeta({
  layout: 'home',
})

const route = useRoute()
const { orderBy, order } = usePhotoSort()

const LIMIT = 48
const params = computed(() => ({
  orderBy: orderBy.value,
  order: order.value,
  tag: route.query.tag as string | undefined,
  search: route.query.search as string | undefined,
  color: route.query.color as string | undefined,
  favorite: route.query.favorite === '1' || route.query.favorite === 'true',
  semantic: route.query.semantic === '1' || route.query.semantic === 'true',
}))

const { photos, hasMore, loadMore, loading } = usePhotosInfinite(params, LIMIT)

// SSR 初始加载（仅非语义搜索走 SSR GET，语义搜索由客户端 POST 触发）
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

useInfiniteScroll(window, loadMore, { distance: 400, canLoadMore: () => hasMore.value })

// 设置导航上下文（点进 /p/[id] 时支持左右丝滑切图与幻灯片）
const { setupNavigation } = useNavigationSetup('home', params.value, photos, hasMore, LIMIT)
setupNavigation()
</script>

<template>
  <section class="min-h-[calc(100dvh-3rem)] relative">
    <GooglePhotosWall
      :photos="photos"
      :loading="loading"
      :has-more="hasMore"
      show-filter-bar
    />

    <div v-if="!loading && !photos?.length" class="m-auto p-6 text-center flex flex-col gap-3 h-[60dvh] items-center justify-center">
      <template v-if="route.query.search || route.query.tag || route.query.color || route.query.favorite">
        <h2 class="font-medium">
          {{ $t('search.no_results') }}
        </h2>
        <p class="text-sm text-muted-foreground">
          {{ $t('search.try_other_keywords') }}
        </p>
      </template>
      <template v-else>
        <h2 class="font-medium">
          {{ $t('no_photos') }}
        </h2>
        <NuxtLinkLocale to="/admin">
          <Button size="sm">
            {{ $t('go_to_admin') }}
          </Button>
        </NuxtLinkLocale>
      </template>
    </div>
  </section>
</template>
