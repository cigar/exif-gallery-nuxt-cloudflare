<script setup lang="ts">
import { useLocalStorage, useWakeLock } from '@vueuse/core'
import { cn } from '@/lib/utils'

type SlideshowMode = 'loop' | 'sequential' | 'random'

definePageMeta({
  layout: 'home',
})

const route = useRoute()
const router = useRouter()
const localePath = useLocalePath()

const id = ref(route.params.id?.[0] || '')
if (!id.value) {
  navigateTo(localePath('/'))
  throw new Error('id is required')
}

watch(() => route.params.id, (params) => {
  const nextId = params?.[0]
  if (nextId)
    id.value = nextId
})

const { loggedIn } = useUserSession()

const { photo } = usePhoto(id)

const reqUrl = useRequestURL()
const photoOgImage = computed(() => {
  const p = photo.value
  if (!p)
    return undefined
  const path = p.webp || p.jpeg || p.thumbnail || p.avif
  return path ? `${reqUrl.origin}/photos/${path}` : undefined
})

useSeoMeta({
  title: () => photo.value?.title || photo.value?.fileName || 'Photo',
  ogTitle: () => photo.value?.title || photo.value?.fileName || 'Photo',
  description: () => photo.value?.caption || photo.value?.semanticDescription || '',
  ogDescription: () => photo.value?.caption || photo.value?.semanticDescription || '',
  ogImage: () => photoOgImage.value,
  twitterImage: () => photoOgImage.value,
  twitterCard: 'summary_large_image',
})

const pStore = usePhotosStore()
const photosStore = pStore.photosStore

function onDeleted() {
  photosStore.clear()
  navigateTo(localePath('/'))
}

const idleState = useState('p-idle', () => true)
const { idle } = useIdle(2000, { initialState: idleState.value })
watch(idle, val => idleState.value = val, { immediate: true })

// 照片翻页导航
const { hasContext, canGoPrev, canGoNext, loading, goPrev, goNext }
  = usePhotoNavigation(id)
const navStore = useNavigationStore()

const slideshowPlaying = useState('slideshow-playing', () => false)
const slideshowKeepAwake = useLocalStorage('slideshow-keep-screen-awake', false)
const { request: requestWakeLock, release: releaseWakeLock } = useWakeLock()
const slideshowInterval = useLocalStorage('slideshow-interval-seconds', 60)
const slideshowMode = useLocalStorage<SlideshowMode>('slideshow-playback-mode', 'loop')

const shouldKeepScreenAwake = computed(() => slideshowPlaying.value && slideshowKeepAwake.value)
watch(shouldKeepScreenAwake, (keepAwake) => {
  if (keepAwake)
    void requestWakeLock('screen').catch(() => {})
  else
    void releaseWakeLock().catch(() => {})
}, { immediate: true })

const cursorHidden = computed(() => slideshowPlaying.value && idle.value)
watch(cursorHidden, (hidden) => {
  if (import.meta.client)
    document.documentElement.classList.toggle('cursor-none', hidden)
}, { immediate: true })

const randomVisited = new Set<string>()
let preloadedForPhotoId: string | undefined
let preloadedNextPhotoId: string | undefined
let preloadToken = 0
let slideshowTimer: ReturnType<typeof setTimeout> | undefined
let slideshowTimerToken = 0
let advancing = false

function invalidatePreload() {
  preloadToken += 1
  preloadedForPhotoId = undefined
  preloadedNextPhotoId = undefined
}

async function getNextPhotoIdForPreload(): Promise<string | null> {
  const currentId = id.value
  if (!currentId || !navStore.hasValidContext(currentId))
    return null

  if (slideshowMode.value === 'random') {
    if (navStore.hasMore)
      await navStore.loadMorePhotos()

    const candidates = navStore.photoIds.filter(photoId => photoId !== currentId && !randomVisited.has(photoId))
    if (candidates.length > 0)
      return candidates[Math.floor(Math.random() * candidates.length)] ?? null

    const loopCandidates = navStore.photoIds.filter(photoId => photoId !== currentId)
    return loopCandidates[Math.floor(Math.random() * loopCandidates.length)] ?? null
  }

  const currentIndex = navStore.getCurrentIndex(currentId)
  if (currentIndex < 0)
    return null

  if (currentIndex >= navStore.photoIds.length - 1 && navStore.hasMore)
    await navStore.loadMorePhotos()

  const nextId = navStore.photoIds[currentIndex + 1]
  if (nextId)
    return nextId

  if (slideshowMode.value === 'loop')
    return navStore.photoIds.find(photoId => photoId !== currentId) ?? null

  return null
}

function preloadImage(photo: Pick<APIDataPhoto, 'avif' | 'webp' | 'jpeg'>) {
  if (!import.meta.client || !document.body)
    return

  const picture = document.createElement('picture')
  picture.style.position = 'fixed'
  picture.style.width = '1px'
  picture.style.height = '1px'
  picture.style.opacity = '0'
  picture.style.pointerEvents = 'none'
  picture.style.overflow = 'hidden'
  picture.setAttribute('aria-hidden', 'true')

  if (photo.avif) {
    const source = document.createElement('source')
    source.srcset = `/photos/${photo.avif}`
    source.type = 'image/avif'
    picture.appendChild(source)
  }
  if (photo.webp) {
    const source = document.createElement('source')
    source.srcset = `/photos/${photo.webp}`
    source.type = 'image/webp'
    picture.appendChild(source)
  }

  const image = document.createElement('img')
  const fallbackPath = photo.jpeg || photo.webp || photo.avif
  if (!fallbackPath) {
    picture.remove()
    return
  }

  image.alt = ''
  image.loading = 'eager'
  image.decoding = 'async'
  picture.appendChild(image)
  document.body.appendChild(picture)
  image.src = `/photos/${fallbackPath}`

  let cleanupTimer: ReturnType<typeof setTimeout> | undefined
  const cleanup = () => {
    if (cleanupTimer)
      clearTimeout(cleanupTimer)
    picture.remove()
  }
  image.addEventListener('load', cleanup, { once: true })
  image.addEventListener('error', cleanup, { once: true })
  cleanupTimer = setTimeout(cleanup, 30_000)
}

async function preloadNextPhoto() {
  invalidatePreload()
  if (!slideshowPlaying.value || !photo.value || !hasContext.value)
    return

  const currentToken = preloadToken
  const nextId = await getNextPhotoIdForPreload()
  if (!nextId || currentToken !== preloadToken)
    return

  try {
    const response = await $fetch<APIDataPhoto>(`/api/photos/${nextId}`, { method: 'get' })
    if (currentToken !== preloadToken)
      return

    preloadedForPhotoId = id.value
    preloadedNextPhotoId = nextId
    preloadImage(response)
  }
  catch (error) {
    if (currentToken === preloadToken)
      console.error('Failed to preload next photo:', error)
  }
}

function clearSlideshowTimer() {
  slideshowTimerToken += 1
  if (slideshowTimer) {
    clearTimeout(slideshowTimer)
    slideshowTimer = undefined
  }
}

async function goToPhoto(photoId: string) {
  await router.replace(localePath(`/p/${photoId}`))
}

async function goToFirstPhoto() {
  const firstId = navStore.photoIds[0]
  if (!firstId || firstId === id.value)
    return false

  await goToPhoto(firstId)
  return true
}

async function goToRandomPhoto() {
  if (navStore.hasMore)
    await navStore.loadMorePhotos()

  let nextId = preloadedForPhotoId === id.value ? preloadedNextPhotoId : undefined
  if (!nextId) {
    let candidates = navStore.photoIds.filter(photoId => photoId !== id.value && !randomVisited.has(photoId))
    if (candidates.length === 0) {
      randomVisited.clear()
      candidates = navStore.photoIds.filter(photoId => photoId !== id.value)
    }
    nextId = candidates[Math.floor(Math.random() * candidates.length)]
  }

  if (!nextId)
    return false

  randomVisited.add(id.value)
  randomVisited.add(nextId)
  await goToPhoto(nextId)
  return true
}

function scheduleSlideshow() {
  clearSlideshowTimer()
  if (!slideshowPlaying.value || !photo.value || !hasContext.value)
    return

  const timerToken = slideshowTimerToken
  slideshowTimer = setTimeout(() => {
    if (timerToken !== slideshowTimerToken)
      return

    slideshowTimer = undefined
    void advanceSlideshow(timerToken)
  }, slideshowInterval.value * 1000)
}

async function advanceSlideshow(timerToken: number) {
  if (timerToken !== slideshowTimerToken || !slideshowPlaying.value || advancing)
    return

  advancing = true
  let moved = false
  try {
    if (slideshowMode.value === 'random') {
      moved = await goToRandomPhoto()
    }
    else if (canGoNext.value) {
      await goNext()
      moved = true
    }
    else if (slideshowMode.value === 'loop') {
      moved = await goToFirstPhoto()
    }
  }
  finally {
    advancing = false
  }

  if (timerToken !== slideshowTimerToken || !slideshowPlaying.value)
    return

  if (moved)
    scheduleSlideshow()
  else
    slideshowPlaying.value = false
}

watch([slideshowPlaying, slideshowInterval, slideshowMode], () => {
  randomVisited.clear()
  scheduleSlideshow()
  void preloadNextPhoto()
})
watch([photo, hasContext, () => route.params.id], () => {
  scheduleSlideshow()
  void preloadNextPhoto()
}, { immediate: true })
onBeforeRouteLeave((to) => {
  if (to.name !== route.name) {
    slideshowPlaying.value = false
    invalidatePreload()
  }
})
onBeforeUnmount(() => {
  invalidatePreload()
  clearSlideshowTimer()
})

// 移动端滑动支持：左右切图 + 向下轻滑返回图墙
const imageContainerRef = ref<HTMLElement>()
const { isSwiping, direction } = useSwipe(imageContainerRef, {
  threshold: 50,
  onSwipeEnd: () => {
    if (direction.value === 'left' && canGoNext.value) {
      goNext()
    }
    else if (direction.value === 'right' && canGoPrev.value) {
      goPrev()
    }
    else if (direction.value === 'down') {
      if (import.meta.client && window.history.length > 1) {
        router.back()
      }
      else {
        navigateTo(localePath('/'))
      }
    }
  },
})

// 轻点屏幕空白/照片区域即时切换顶部导航与底部 EXIF 浮层显隐
function handleSurfaceTap(event: MouseEvent) {
  const target = event.target
  if (target instanceof HTMLElement && target.closest('button, a, [role="dialog"], [role="menu"]')) {
    return
  }
  idleState.value = !idleState.value
}
</script>

<template>
  <section
    v-if="photo"
    ref="imageContainerRef"
    class="bg-white relative overflow-hidden h-dvh dark:bg-black"
    @click="handleSurfaceTap"
  >
    <div
      v-if="hasContext"
      class="transition-all duration-300 right-4 top-14 absolute z-20"
      :class="idle
        ? '-translate-y-full opacity-0 pointer-events-none'
        : 'translate-y-0 opacity-100'"
    >
      <SlideshowControls
        v-model:playing="slideshowPlaying"
        v-model:keep-screen-awake="slideshowKeepAwake"
        v-model:interval="slideshowInterval"
        v-model:mode="slideshowMode"
      />
    </div>
    <div
      v-if="hasContext && canGoPrev"
      class="group cursor-pointer left-2 top-1/2 absolute z-10 -translate-y-1/2"
    >
      <Button
        variant="ghost"
        class="text-lg text-foreground/67 rounded-lg bg-background/40 size-10 shadow-lg transition-all duration-300 backdrop-blur sm:text-xl hover:bg-background/60 sm:size-16"
        :class="cn(
          (isSwiping ? direction === 'right' : !idle) ? 'translate-x-0 opacity-100' : '-translate-x-full opacity-0 pointer-events-none',
          'group-hover:translate-x-0 group-hover:opacity-100 group-hover:pointer-events-auto',
        )"
        @click="goPrev"
      >
        <div class="i-lucide-chevron-left" />
      </Button>
    </div>
    <div
      v-if="hasContext && canGoNext"
      class="group cursor-pointer right-2 top-1/2 absolute z-10 -translate-y-1/2"
    >
      <ProButton
        variant="ghost"
        class="text-lg text-foreground/67 rounded-lg bg-background/40 size-10 shadow-lg transition-all duration-300 backdrop-blur sm:text-xl hover:bg-background/60 sm:size-16"
        :class="cn(
          (isSwiping ? direction === 'left' : !idle) ? 'translate-x-0 opacity-100' : 'translate-x-full opacity-0 pointer-events-none',
          'group-hover:translate-x-0 group-hover:opacity-100 group-hover:pointer-events-auto',
        )"
        :loading="loading"
        @click="goNext"
      >
        <div class="i-lucide-chevron-right" />
      </ProButton>
    </div>

    <PhotoItem
      :photo="photo"
      :logged-in="loggedIn"
      image-class="current-image"
      :fullscreen="true"
      :idle="idle"
      editable
      @deleted="onDeleted()"
    />
  </section>
  <section v-else>
    <Skeleton class="w-full aspect-[4/3]" />
  </section>
</template>

<style scoped>
.current-image {
  view-transition-name: vtn-image;
}
</style>
