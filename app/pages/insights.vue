<script setup lang="ts">
definePageMeta({
  layout: 'home',
})

interface CountBucket {
  label: string
  count: number
}

interface LocationPoint {
  id: string
  title: string
  locationName: string
  latitude: number
  longitude: number
  thumbnail: string
  takenAt: string | null
}

interface InsightsResponse {
  summary: {
    totalPhotos: number
    geotaggedPhotos: number
    uniqueCameras: number
    uniqueLenses: number
  }
  cameras: CountBucket[]
  lenses: CountBucket[]
  apertures: CountBucket[]
  focalBuckets: {
    ultraWide: number
    wide: number
    standard: number
    portrait: number
    telephoto: number
  }
  timelineByYear: CountBucket[]
  recentMonths: CountBucket[]
  locations: LocationPoint[]
}

const { t } = useI18n()
const localePath = useLocalePath()

useSeoMeta({
  title: () => `${t('insights.title')} — ${t('title')}`,
  description: () => t('insights.desc'),
})

const { data, pending } = await useFetch<InsightsResponse>('/api/insights')

const activeLocation = ref<LocationPoint | null>(null)

watch(data, (val) => {
  if (val?.locations.length && !activeLocation.value) {
    activeLocation.value = val.locations[0] ?? null
  }
}, { immediate: true })

function maxCount(list: CountBucket[]): number {
  return Math.max(1, ...list.map(i => i.count))
}

const focalItems = computed(() => {
  const fb = data.value?.focalBuckets
  if (!fb)
    return []
  return [
    { key: 'ultraWide', label: '< 24mm', count: fb.ultraWide },
    { key: 'wide', label: '24–35mm', count: fb.wide },
    { key: 'standard', label: '36–60mm', count: fb.standard },
    { key: 'portrait', label: '61–135mm', count: fb.portrait },
    { key: 'telephoto', label: '> 135mm', count: fb.telephoto },
  ]
})

const maxFocal = computed(() => Math.max(1, ...focalItems.value.map(i => i.count)))

// 将经纬度等距投影到 720x360 SVG 地图坐标系 (x = (lng + 180) * 2, y = (90 - lat) * 2)
function projectPoint(lat: number, lng: number): { x: number, y: number } {
  const x = ((lng + 180) / 360) * 720
  const y = ((90 - lat) / 180) * 360
  return { x, y }
}

// 轻量 Equirectangular 世界大洲轮廓（与 projectPoint 1:1 坐标对齐）
const WORLD_LAND_PATHS = [
  // 北美洲
  'M 24 44 L 84 40 L 144 48 L 196 58 L 228 74 L 244 86 L 222 104 L 200 122 L 194 134 L 180 130 L 172 146 L 192 158 L 204 166 L 190 168 L 170 156 L 148 134 L 136 116 L 116 96 L 98 76 L 64 62 L 32 58 Z',
  // 格陵兰
  'M 232 24 L 288 18 L 324 28 L 306 54 L 274 62 L 244 50 Z',
  // 南美洲
  'M 206 164 L 236 160 L 266 174 L 292 192 L 282 222 L 260 250 L 240 282 L 224 294 L 214 274 L 216 238 L 200 202 L 198 178 Z',
  // 欧洲
  'M 342 86 L 356 76 L 372 72 L 384 56 L 408 42 L 434 44 L 444 62 L 430 78 L 418 90 L 402 98 L 388 94 L 374 102 L 358 102 L 344 98 Z',
  // 英国与爱尔兰
  'M 346 68 L 358 64 L 362 78 L 348 80 Z',
  // 非洲
  'M 338 112 L 374 108 L 414 114 L 436 130 L 456 154 L 462 174 L 444 204 L 424 238 L 400 250 L 386 236 L 378 206 L 362 182 L 340 164 L 326 142 Z',
  // 马达加斯加
  'M 452 206 L 462 204 L 458 228 L 448 224 Z',
  // 亚洲（含中东、南亚、中国、东亚、东南亚、西伯利亚）
  'M 432 48 L 496 36 L 568 38 L 640 46 L 700 54 L 692 72 L 664 78 L 642 94 L 626 110 L 604 128 L 584 142 L 568 158 L 562 172 L 552 162 L 544 144 L 526 138 L 514 162 L 502 152 L 492 134 L 474 130 L 456 148 L 436 136 L 424 114 L 432 94 L 442 74 Z',
  // 日本列岛
  'M 636 96 L 648 90 L 650 106 L 638 116 L 630 112 Z',
  // 东南亚群岛（苏门答腊/爪哇/婆罗洲/菲律宾）
  'M 556 176 L 582 188 L 596 196 L 574 196 L 552 184 Z',
  'M 594 170 L 614 168 L 616 186 L 598 188 Z',
  'M 604 144 L 614 146 L 612 162 L 604 158 Z',
  // 澳大利亚
  'M 588 220 L 626 210 L 662 224 L 668 250 L 646 266 L 610 260 L 586 246 Z',
  // 新西兰
  'M 696 254 L 706 250 L 702 272 L 690 270 Z',
]
</script>

<template>
  <section class="mx-auto px-3 py-4 flex flex-col gap-6 max-w-7xl w-full md:p-8 sm:px-4">
    <div>
      <h1 class="text-2xl tracking-tight font-semibold">
        {{ $t('insights.title') }}
      </h1>
      <p class="text-sm text-muted-foreground mt-1">
        {{ $t('insights.desc') }}
      </p>
    </div>

    <div v-if="pending" class="gap-4 grid grid-cols-2 md:grid-cols-4">
      <Skeleton v-for="i in 4" :key="i" class="rounded-xl h-24 w-full" />
    </div>

    <template v-else-if="data">
      <!-- 概览统计卡片 -->
      <div class="gap-4 grid grid-cols-2 md:grid-cols-4">
        <Card class="p-4">
          <div class="text-xs text-muted-foreground">
            {{ $t('insights.total_photos') }}
          </div>
          <div class="text-2xl font-mono font-semibold mt-1">
            {{ data.summary.totalPhotos }}
          </div>
        </Card>
        <Card class="p-4">
          <div class="text-xs text-muted-foreground">
            {{ $t('insights.geotagged_photos') }}
          </div>
          <div class="text-2xl font-mono font-semibold mt-1">
            {{ data.summary.geotaggedPhotos }}
          </div>
        </Card>
        <Card class="p-4">
          <div class="text-xs text-muted-foreground">
            {{ $t('insights.cameras_used') }}
          </div>
          <div class="text-2xl font-mono font-semibold mt-1">
            {{ data.summary.uniqueCameras }}
          </div>
        </Card>
        <Card class="p-4">
          <div class="text-xs text-muted-foreground">
            {{ $t('insights.lenses_used') }}
          </div>
          <div class="text-2xl font-mono font-semibold mt-1">
            {{ data.summary.uniqueLenses }}
          </div>
        </Card>
      </div>

      <!-- 拍摄足迹地图 -->
      <Card v-if="data.locations.length > 0" class="p-4 flex flex-col gap-4">
        <div class="flex flex-wrap gap-2 items-center justify-between">
          <h2 class="text-base font-semibold flex gap-2 items-center">
            <div class="i-lucide-map-pin text-primary" />
            <span>{{ $t('insights.footprint_map') }}</span>
          </h2>
          <span class="text-xs text-muted-foreground">
            {{ $t('insights.footprint_count', { count: data.locations.length }) }}
          </span>
        </div>

        <div class="gap-4 grid grid-cols-1 lg:grid-cols-3">
          <div class="border rounded-lg bg-muted/30 min-h-48 relative overflow-hidden lg:col-span-2">
            <svg viewBox="0 0 720 360" class="h-full w-full block select-none">
              <!-- 经纬网格线 -->
              <g stroke="currentColor" stroke-opacity="0.08" stroke-width="0.6">
                <line v-for="x in [120, 240, 360, 480, 600]" :key="`vx-${x}`" :x1="x" y1="0" :x2="x" y2="360" />
                <line v-for="y in [60, 120, 180, 240, 300]" :key="`hy-${y}`" x1="0" :y1="y" x2="720" :y2="y" />
              </g>
              <!-- 世界大洲轮廓底图 -->
              <g fill="currentColor" fill-opacity="0.11" stroke="currentColor" stroke-opacity="0.22" stroke-width="0.8" stroke-linejoin="round">
                <path v-for="(d, idx) in WORLD_LAND_PATHS" :key="`land-${idx}`" :d="d" />
              </g>
              <!-- 照片坐标点 -->
              <g>
                <circle
                  v-if="activeLocation"
                  :cx="projectPoint(activeLocation.latitude, activeLocation.longitude).x"
                  :cy="projectPoint(activeLocation.latitude, activeLocation.longitude).y"
                  r="14"
                  fill="oklch(var(--primary))"
                  fill-opacity="0.22"
                />
                <circle
                  v-for="loc in data.locations"
                  :key="loc.id"
                  :cx="projectPoint(loc.latitude, loc.longitude).x"
                  :cy="projectPoint(loc.latitude, loc.longitude).y"
                  :r="activeLocation?.id === loc.id ? 8.5 : 5.5"
                  class="cursor-pointer transition-all"
                  :fill="activeLocation?.id === loc.id ? 'oklch(var(--primary))' : 'currentColor'"
                  :fill-opacity="activeLocation?.id === loc.id ? 0.95 : 0.65"
                  stroke="oklch(var(--background))"
                  stroke-width="1.5"
                  @click="activeLocation = loc"
                >
                  <title>{{ loc.title }} ({{ loc.locationName }})</title>
                </circle>
              </g>
            </svg>
          </div>

          <!-- 选中足迹预览 -->
          <div v-if="activeLocation" class="p-3 border rounded-lg bg-background flex flex-col gap-3">
            <NuxtLink :to="localePath(`/p/${activeLocation.id}`)" class="rounded-md bg-muted w-full aspect-[4/3] overflow-hidden">
              <img
                v-if="activeLocation.thumbnail"
                :src="`/photos/${activeLocation.thumbnail}`"
                :alt="activeLocation.title"
                class="h-full w-full object-cover"
              >
            </NuxtLink>
            <div class="flex flex-col gap-1">
              <NuxtLink :to="localePath(`/p/${activeLocation.id}`)" class="font-medium truncate hover:text-primary">
                {{ activeLocation.title }}
              </NuxtLink>
              <div class="text-xs text-muted-foreground flex gap-1 items-center">
                <div class="i-lucide-map-pin shrink-0 size-3.5" />
                <span class="truncate">{{ activeLocation.locationName }}</span>
              </div>
              <div class="text-xs text-muted-foreground font-mono">
                {{ activeLocation.latitude.toFixed(4) }}, {{ activeLocation.longitude.toFixed(4) }}
              </div>
              <div class="mt-2 flex gap-2">
                <NuxtLink :to="localePath(`/p/${activeLocation.id}`)" class="flex-1">
                  <Button size="sm" variant="outline" class="text-xs h-7 w-full">
                    {{ $t('button.view_photo') }}
                  </Button>
                </NuxtLink>
                <a
                  :href="`https://www.openstreetmap.org/?mlat=${activeLocation.latitude}&mlon=${activeLocation.longitude}#map=12/${activeLocation.latitude}/${activeLocation.longitude}`"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Button size="sm" variant="ghost" class="text-xs h-7">
                    <div class="i-lucide-external-link size-3.5" />
                  </Button>
                </a>
              </div>
            </div>
          </div>
        </div>
      </Card>

      <!-- 器材统计：机身 + 镜头 -->
      <div class="gap-4 grid grid-cols-1 md:grid-cols-2">
        <Card class="p-4 flex flex-col gap-3">
          <h2 class="text-sm font-semibold flex gap-1.5 items-center">
            <div class="i-lucide-camera text-primary" />
            <span>{{ $t('insights.top_cameras') }}</span>
          </h2>
          <div v-if="data.cameras.length > 0" class="flex flex-col gap-2.5">
            <div v-for="item in data.cameras" :key="item.label" class="flex flex-col gap-1">
              <div class="text-xs flex items-center justify-between">
                <span class="font-medium truncate">{{ item.label }}</span>
                <span class="text-muted-foreground font-mono">{{ item.count }}</span>
              </div>
              <div class="rounded-full bg-muted h-1.5 w-full overflow-hidden">
                <div
                  class="rounded-full bg-primary h-full"
                  :style="{ width: `${Math.round((item.count / maxCount(data.cameras)) * 100)}%` }"
                />
              </div>
            </div>
          </div>
          <p v-else class="text-xs text-muted-foreground">
            {{ $t('insights.no_data') }}
          </p>
        </Card>

        <Card class="p-4 flex flex-col gap-3">
          <h2 class="text-sm font-semibold flex gap-1.5 items-center">
            <div class="i-lucide-aperture text-primary" />
            <span>{{ $t('insights.top_lenses') }}</span>
          </h2>
          <div v-if="data.lenses.length > 0" class="flex flex-col gap-2.5">
            <div v-for="item in data.lenses" :key="item.label" class="flex flex-col gap-1">
              <div class="text-xs flex items-center justify-between">
                <NuxtLink
                  :to="`${localePath('/lens')}/${encodeURIComponent(item.label)}`"
                  class="font-medium truncate hover:text-primary"
                >
                  {{ item.label }}
                </NuxtLink>
                <span class="text-muted-foreground font-mono">{{ item.count }}</span>
              </div>
              <div class="rounded-full bg-muted h-1.5 w-full overflow-hidden">
                <div
                  class="rounded-full bg-primary h-full"
                  :style="{ width: `${Math.round((item.count / maxCount(data.lenses)) * 100)}%` }"
                />
              </div>
            </div>
          </div>
          <p v-else class="text-xs text-muted-foreground">
            {{ $t('insights.no_data') }}
          </p>
        </Card>
      </div>

      <!-- 焦段分布 + 近 12 个月拍摄趋势 -->
      <div class="gap-4 grid grid-cols-1 md:grid-cols-2">
        <Card class="p-4 flex flex-col gap-3">
          <h2 class="text-sm font-semibold flex gap-1.5 items-center">
            <div class="i-lucide-focus text-primary" />
            <span>{{ $t('insights.focal_distribution') }}</span>
          </h2>
          <div class="flex flex-col gap-2.5">
            <div v-for="item in focalItems" :key="item.key" class="flex flex-col gap-1">
              <div class="text-xs flex items-center justify-between">
                <span class="font-mono">{{ item.label }}</span>
                <span class="text-muted-foreground font-mono">{{ item.count }}</span>
              </div>
              <div class="rounded-full bg-muted h-1.5 w-full overflow-hidden">
                <div
                  class="rounded-full bg-primary h-full"
                  :style="{ width: `${Math.round((item.count / maxFocal) * 100)}%` }"
                />
              </div>
            </div>
          </div>
        </Card>

        <Card class="p-4 flex flex-col gap-3">
          <h2 class="text-sm font-semibold flex gap-1.5 items-center">
            <div class="i-lucide-bar-chart-3 text-primary" />
            <span>{{ $t('insights.monthly_activity') }}</span>
          </h2>
          <div v-if="data.recentMonths.length > 0" class="pt-4 flex gap-1.5 h-40 items-end">
            <div
              v-for="m in data.recentMonths"
              :key="m.label"
              class="flex flex-1 flex-col gap-1 h-full items-center justify-end"
              :title="`${m.label}: ${m.count}`"
            >
              <span class="text-[10px] text-muted-foreground font-mono">{{ m.count }}</span>
              <div
                class="rounded-t bg-primary/80 w-full transition-all hover:bg-primary"
                :style="{ height: `${Math.max(8, Math.round((m.count / maxCount(data.recentMonths)) * 100))}%` }"
              />
              <span class="text-[10px] text-muted-foreground font-mono max-w-full truncate">
                {{ m.label.slice(5) }}
              </span>
            </div>
          </div>
          <p v-else class="text-xs text-muted-foreground">
            {{ $t('insights.no_data') }}
          </p>
        </Card>
      </div>
    </template>
  </section>
</template>
