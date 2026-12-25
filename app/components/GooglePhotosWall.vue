<script setup lang="ts">
const props = defineProps<{
  photos: IPhoto[]
  loading?: boolean
  hasMore?: boolean
  showFilterBar?: boolean
}>()

const route = useRoute()
const router = useRouter()
const { locale } = useI18n()
const currentPhoto = useState<string>('currentPhoto', () => '')

// 记录已加载完成的图片，实现平滑淡入且不重复闪烁
const loadedIds = ref<Set<string>>(new Set())
function markLoaded(id: string) {
  if (!loadedIds.value.has(id)) {
    const next = new Set(loadedIds.value)
    next.add(id)
    loadedIds.value = next
  }
}

// 响应式目标行高（手机紧凑、桌面舒展）
const { width: windowWidth } = useWindowSize()
const { y: scrollY } = useWindowScroll()
const mobileCompactGrid = useLocalStorage('gp-mobile-compact-grid', false)

const showBackToTop = computed(() => scrollY.value > 700)
function scrollToTop() {
  if (import.meta.client) {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
}

const targetRowHeight = computed(() => {
  if (!import.meta.client)
    return 220
  if (windowWidth.value < 640)
    return 145
  if (windowWidth.value < 1024)
    return 185
  return 235
})

function clampRatio(aspectRatio?: number): number {
  if (!aspectRatio || !Number.isFinite(aspectRatio) || aspectRatio <= 0)
    return 1.5
  return Math.min(2.35, Math.max(0.65, aspectRatio))
}

function getPhotoTileStyle(photo: IPhoto) {
  const ratio = clampRatio(photo.aspectRatio)
  const basis = Math.round(ratio * targetRowHeight.value)
  return {
    flexGrow: ratio,
    flexBasis: `${basis}px`,
  }
}

function getPhotoPaddingStyle(photo: IPhoto) {
  const ratio = clampRatio(photo.aspectRatio)
  return {
    paddingBottom: `${(1 / ratio) * 100}%`,
  }
}

function getPhotoSrc(photo: IPhoto): string {
  const path = photo.thumbnail || photo.webp || photo.jpeg || photo.avif
  return path ? `/photos/${path}` : ''
}

function formatMonthLabel(year: number, month: number): string {
  const date = new Date(year, month, 1)
  if (String(locale.value).startsWith('zh')) {
    return `${year}年${month + 1}月`
  }
  return new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'long' }).format(date)
}

function formatShortDay(date?: Date): string {
  if (!date || Number.isNaN(date.getTime()))
    return ''
  return `${date.getMonth() + 1}/${date.getDate()}`
}

interface TimelineGroup {
  key: string
  label: string
  photos: IPhoto[]
}

const groupedPhotos = computed<TimelineGroup[]>(() => {
  const groups: TimelineGroup[] = []
  const groupMap = new Map<string, TimelineGroup>()

  for (const photo of props.photos) {
    const dt = photo.takenAt instanceof Date && !Number.isNaN(photo.takenAt.getTime())
      ? photo.takenAt
      : null

    const key = dt ? `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}` : 'undated'
    let group = groupMap.get(key)
    if (!group) {
      group = {
        key,
        label: dt ? formatMonthLabel(dt.getFullYear(), dt.getMonth()) : (String(locale.value).startsWith('zh') ? '更早' : 'Earlier'),
        photos: [],
      }
      groupMap.set(key, group)
      groups.push(group)
    }
    group.photos.push(photo)
  }

  return groups
})

// 顶部极简快捷标签条
const topTags = ref<Array<{ name: string, photoCount: number }>>([])
const activeTag = computed(() => typeof route.query.tag === 'string' ? route.query.tag : '')
const favoriteOnly = computed(() => route.query.favorite === '1' || route.query.favorite === 'true')

onMounted(async () => {
  if (!props.showFilterBar)
    return
  try {
    const res = await $fetch<{ data?: Array<{ name: string, photoCount: number }> }>('/api/tags', {
      params: { limit: 18 },
    })
    topTags.value = (res.data || []).filter(t => t.photoCount > 0)
  }
  catch {
    // 忽略筛选条加载失败
  }
})

function setQuickFilter(next: { tag?: string, favorite?: boolean }) {
  const query = { ...route.query }
  if (next.tag !== undefined) {
    if (next.tag)
      query.tag = next.tag
    else
      delete query.tag
  }
  if (next.favorite !== undefined) {
    if (next.favorite)
      query.favorite = '1'
    else
      delete query.favorite
  }
  router.push({ query })
}
</script>

<template>
  <div class="w-full">
    <!-- 顶部极简横向胶囊筛选条（Google Photos 风格，轻盈不占位） -->
    <div
      v-if="showFilterBar"
      class="px-2 pb-1 pt-2 flex gap-2 items-center justify-between sm:px-4"
    >
      <div class="no-scrollbar flex flex-1 flex-nowrap gap-1.5 min-w-0 items-center overflow-x-auto">
        <button
          type="button"
          class="text-xs px-3 py-1.5 rounded-full shrink-0 transition-colors touch-manipulation sm:py-1"
          :class="!activeTag && !favoriteOnly ? 'bg-foreground text-background font-medium' : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'"
          @click="setQuickFilter({ tag: '', favorite: false })"
        >
          {{ $t('admin.filter_all') }}
        </button>
        <button
          type="button"
          class="text-xs px-3 py-1.5 rounded-full flex shrink-0 gap-1 transition-colors items-center touch-manipulation sm:py-1"
          :class="favoriteOnly ? 'bg-foreground text-background font-medium' : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'"
          @click="setQuickFilter({ favorite: !favoriteOnly })"
        >
          <div class="i-lucide-star size-3" :class="favoriteOnly ? 'text-amber-400' : 'text-amber-500'" />
          <span>{{ $t('admin.filter_favorite') }}</span>
        </button>
        <button
          v-for="tag in topTags"
          :key="tag.name"
          type="button"
          class="text-xs px-3 py-1.5 rounded-full shrink-0 transition-colors touch-manipulation sm:py-1"
          :class="activeTag === tag.name ? 'bg-foreground text-background font-medium' : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'"
          @click="setQuickFilter({ tag: activeTag === tag.name ? '' : tag.name })"
        >
          {{ tag.name }}
        </button>
      </div>

      <!-- 手机端网格密度切换（等高舒展图墙 vs 3列紧凑方格） -->
      <button
        type="button"
        class="text-muted-foreground p-1.5 rounded-full bg-muted/70 flex shrink-0 transition-transform items-center justify-center touch-manipulation sm:hidden active:scale-95"
        :title="mobileCompactGrid ? $t('mobile.density_justified') : $t('mobile.density_compact')"
        @click="mobileCompactGrid = !mobileCompactGrid"
      >
        <div :class="mobileCompactGrid ? 'i-lucide-rows-2' : 'i-lucide-grid-3x3'" class="size-4" />
      </button>
    </div>

    <!-- 按月份分组的等高无缝照片墙 -->
    <div class="px-1 pb-8 flex flex-col gap-5 sm:px-3">
      <section v-for="group in groupedPhotos" :key="group.key" class="flex flex-col">
        <!-- 吸顶月份标题 -->
        <div class="px-1.5 py-2 bg-background/85 flex gap-2 items-baseline top-12 sticky z-20 backdrop-blur-md">
          <h2 class="text-sm tracking-tight font-medium sm:text-base">
            {{ group.label }}
          </h2>
          <span class="text-[11px] text-muted-foreground font-mono">
            {{ group.photos.length }}
          </span>
        </div>

        <!-- 手机端 3 列紧凑方格模式（快速找图） -->
        <div v-if="mobileCompactGrid" class="gap-[2px] grid grid-cols-3 sm:hidden">
          <NuxtLinkLocale
            v-for="photo in group.photos"
            :key="`compact-${photo.id}`"
            :to="`/p/${photo.id}`"
            class="bg-muted/60 aspect-square block relative overflow-hidden touch-manipulation active:opacity-80"
            @click="currentPhoto = photo.id"
          >
            <img
              v-if="getPhotoSrc(photo)"
              :src="getPhotoSrc(photo)"
              :alt="photo.semanticDescription || photo.caption || photo.title || photo.fileName"
              loading="lazy"
              decoding="async"
              class="h-full w-full transition-opacity duration-300 object-cover"
              :class="loadedIds.has(photo.id) ? 'opacity-100' : 'opacity-0'"
              @load="markLoaded(photo.id)"
            >
            <div
              v-if="photo.priorityOrder && photo.priorityOrder > 0"
              class="text-amber-400 pointer-events-none right-1 top-1 absolute drop-shadow"
            >
              <div class="i-lucide-star size-3 fill-current" />
            </div>
          </NuxtLinkLocale>
        </div>

        <!-- 等高自适应无缝行（Justified Grid） -->
        <div
          class="gp-justified-row flex flex-wrap gap-[3px] sm:gap-1"
          :class="{ 'hidden sm:flex': mobileCompactGrid }"
        >
          <NuxtLinkLocale
            v-for="photo in group.photos"
            :key="photo.id"
            :to="`/p/${photo.id}`"
            :style="getPhotoTileStyle(photo)"
            class="group rounded-[2px] bg-muted/60 block transition-transform duration-150 relative overflow-hidden touch-manipulation sm:rounded-[3px] active:scale-[0.985]"
            @click="currentPhoto = photo.id"
          >
            <!-- 真实宽高比占位，彻底消除加载抖动 (CLS = 0) -->
            <i class="w-full block" :style="getPhotoPaddingStyle(photo)" />

            <img
              v-if="getPhotoSrc(photo)"
              :src="getPhotoSrc(photo)"
              :alt="photo.semanticDescription || photo.caption || photo.title || photo.fileName"
              loading="lazy"
              decoding="async"
              class="h-full w-full transition-all duration-500 ease-out inset-0 absolute object-cover group-hover:scale-[1.025]"
              :class="[
                loadedIds.has(photo.id) ? 'opacity-100' : 'opacity-0',
                { 'current-image': currentPhoto === photo.id },
              ]"
              @load="markLoaded(photo.id)"
            >

            <!-- 精选星标微弱标识 -->
            <div
              v-if="photo.priorityOrder && photo.priorityOrder > 0"
              class="text-amber-400 pointer-events-none right-1.5 top-1.5 absolute drop-shadow"
            >
              <div class="i-lucide-star size-3.5 fill-current" />
            </div>

            <!-- 悬停极简信息浮层（平时完全隐身，零干扰） -->
            <div class="text-white px-2.5 pb-2 pt-8 opacity-0 flex gap-2 pointer-events-none transition-opacity duration-200 items-end inset-x-0 bottom-0 justify-between absolute from-black/65 to-transparent via-black/20 bg-gradient-to-t group-hover:opacity-100">
              <span class="text-xs font-medium truncate">
                {{ photo.title || '' }}
              </span>
              <span v-if="photo.takenAt" class="text-[10px] font-mono opacity-80 shrink-0">
                {{ formatShortDay(photo.takenAt) }}
              </span>
            </div>
          </NuxtLinkLocale>
        </div>
      </section>

      <!-- 加载骨架屏 -->
      <div v-if="loading" class="gap-1 grid grid-cols-2 md:grid-cols-4 sm:grid-cols-3">
        <Skeleton v-for="i in 8" :key="i" class="rounded-[3px] w-full aspect-[4/3]" />
      </div>
    </div>

    <!-- 优雅浮动回到顶部按钮（适配底部 Tab Bar 安全距离） -->
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0 translate-y-2 scale-90"
      enter-to-class="opacity-100 translate-y-0 scale-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="opacity-100 translate-y-0 scale-100"
      leave-to-class="opacity-0 translate-y-2 scale-90"
    >
      <button
        v-if="showBackToTop"
        type="button"
        class="text-foreground p-2.5 border rounded-full bg-background/90 shadow-lg transition-transform bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 fixed z-40 backdrop-blur-md touch-manipulation hover:bg-muted active:scale-90 md:bottom-6"
        :title="$t('mobile.back_to_top')"
        @click="scrollToTop"
      >
        <div class="i-lucide-arrow-up size-4" />
      </button>
    </Transition>
  </div>
</template>

<style scoped>
.gp-justified-row::after {
  content: '';
  flex-grow: 10;
}

.no-scrollbar::-webkit-scrollbar {
  display: none;
}
.no-scrollbar {
  -ms-overflow-style: none;
  scrollbar-width: none;
}

.current-image {
  view-transition-name: selected-photo;
}
</style>
