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

// 将经纬度等距投影到 720x360 SVG 地图坐标系
function projectPoint(lat: number, lng: number): { x: number, y: number } {
  const x = ((lng + 180) / 360) * 720
  const y = ((90 - lat) / 180) * 360
  return { x, y }
}
</script>

<template>
  <section class="mx-auto p-4 flex flex-col gap-6 max-w-6xl md:p-8">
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
              <g stroke="currentColor" stroke-opacity="0.1" stroke-width="0.6">
                <line v-for="x in [120, 240, 360, 480, 600]" :key="`vx-${x}`" :x1="x" y1="0" :x2="x" y2="360" />
                <line v-for="y in [60, 120, 180, 240, 300]" :key="`hy-${y}`" x1="0" :y1="y" x2="720" :y2="y" />
              </g>
              <!-- 照片坐标点 -->
              <g>
                <circle
                  v-for="loc in data.locations"
                  :key="loc.id"
                  :cx="projectPoint(loc.latitude, loc.longitude).x"
                  :cy="projectPoint(loc.latitude, loc.longitude).y"
                  :r="activeLocation?.id === loc.id ? 8.5 : 6"
                  class="cursor-pointer transition-all"
                  :fill="activeLocation?.id === loc.id ? 'oklch(var(--primary))' : 'currentColor'"
                  :fill-opacity="activeLocation?.id === loc.id ? 0.95 : 0.55"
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
