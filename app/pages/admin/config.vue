<script setup lang="ts">
definePageMeta({
  layout: 'admin',
  middleware: 'auth',
})

interface AdminSystemStatus {
  counts: {
    totalPhotos: number
    publicPhotos: number
    hiddenPhotos: number
    favoritePhotos: number
    missingMetaPhotos: number
    totalTags: number
    totalAlbums: number
  }
  ai: {
    configured: boolean
    providers: Array<{ provider: string, model: string }>
  }
  storage: {
    database: string
    blob: string
  }
}

const { t } = useI18n()
const pStore = usePhotosStore()

const status = ref<AdminSystemStatus | null>(null)
const loading = ref(false)
const clearingCache = ref(false)
const backfillOpen = ref(false)

async function fetchStatus() {
  loading.value = true
  try {
    status.value = await $fetch<AdminSystemStatus>('/api/admin/status')
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('admin.config_load_failed'))
  }
  finally {
    loading.value = false
  }
}

onMounted(fetchStatus)

async function clearCache() {
  if (clearingCache.value)
    return
  clearingCache.value = true
  try {
    await $fetch('/api/admin/cache-clear', { method: 'POST' })
    pStore.photosStore.clear()
    toast.success(t('admin.cache_cleared'))
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('admin.cache_clear_failed'))
  }
  finally {
    clearingCache.value = false
  }
}

function formatProviderName(provider: string): string {
  if (provider === 'openai')
    return 'OpenAI / Ollama'
  if (provider === 'gemini')
    return 'Google Gemini'
  if (provider === 'workers-ai')
    return 'Cloudflare Workers AI'
  return provider
}
</script>

<template>
  <div class="mx-auto p-3 flex flex-col gap-3 max-w-7xl w-full sm:p-4 sm:gap-4">
    <!-- 标准管理页头 -->
    <div class="p-3.5 border rounded-xl bg-card flex flex-wrap gap-3 items-center justify-between sm:p-4">
      <div class="min-w-0">
        <h1 class="text-lg font-semibold">
          {{ $t('admin.config_title') }}
        </h1>
        <p class="text-xs text-muted-foreground mt-0.5">
          {{ $t('admin.config_desc') }}
        </p>
      </div>
      <div class="flex shrink-0 gap-2 items-center">
        <ProButton variant="outline" size="sm" class="h-9 touch-manipulation sm:h-8" :loading="clearingCache" @click="clearCache">
          <div class="i-lucide-eraser mr-1.5 size-3.5" />
          <span>{{ $t('admin.clear_cache') }}</span>
        </ProButton>
        <TooltipIconButton
          icon="i-lucide-refresh-cw"
          :label="$t('admin.refresh')"
          variant="outline"
          size="icon"
          class="h-9 w-9 touch-manipulation sm:h-8 sm:w-8"
          :loading="loading"
          @click="fetchStatus"
        />
      </div>
    </div>

    <!-- 骨架屏 -->
    <div v-if="loading && !status" class="gap-3 grid grid-cols-2 sm:gap-4 md:grid-cols-4">
      <Skeleton v-for="i in 4" :key="i" class="rounded-xl h-28 w-full" />
    </div>

    <template v-else-if="status">
      <!-- 图库概览（移动端 2 列纵向堆栈，数字与按钮绝不撞车） -->
      <div class="gap-3 grid grid-cols-2 sm:gap-4 lg:grid-cols-4">
        <Card class="p-3.5 rounded-xl flex flex-col gap-1.5 justify-between sm:p-4">
          <div class="text-xs text-muted-foreground">
            {{ $t('admin.stat_total_photos') }}
          </div>
          <div class="text-2xl font-mono font-semibold">
            {{ status.counts.totalPhotos }}
          </div>
          <div class="text-xs text-muted-foreground">
            {{ $t('admin.stat_public_hidden', { public: status.counts.publicPhotos, hidden: status.counts.hiddenPhotos }) }}
          </div>
        </Card>

        <Card class="p-3.5 rounded-xl flex flex-col gap-1.5 justify-between sm:p-4">
          <div class="text-xs text-muted-foreground">
            {{ $t('admin.stat_favorites') }}
          </div>
          <div class="text-2xl font-mono font-semibold flex gap-1.5 items-center">
            <div class="i-lucide-star text-amber-500 size-5" />
            <span>{{ status.counts.favoritePhotos }}</span>
          </div>
          <div class="text-xs text-muted-foreground">
            &nbsp;
          </div>
        </Card>

        <Card class="p-3.5 rounded-xl flex flex-col gap-2 justify-between sm:p-4">
          <div class="text-xs text-muted-foreground">
            {{ $t('admin.stat_missing_meta') }}
          </div>
          <div class="text-2xl font-mono font-semibold">
            {{ status.counts.missingMetaPhotos }}
          </div>
          <Button
            v-if="status.counts.missingMetaPhotos > 0"
            variant="outline"
            size="sm"
            class="text-xs px-2.5 h-8 w-full touch-manipulation sm:w-fit"
            @click="backfillOpen = true"
          >
            <div class="i-lucide-sparkles mr-1 shrink-0 size-3.5" />
            <span class="truncate">{{ $t('admin.backfill_button') }}</span>
          </Button>
          <div v-else class="text-xs text-muted-foreground">
            &nbsp;
          </div>
        </Card>

        <Card class="p-3.5 rounded-xl flex flex-col gap-1.5 justify-between sm:p-4">
          <div class="text-xs text-muted-foreground">
            {{ $t('admin.stat_tags_albums') }}
          </div>
          <div class="text-2xl font-mono font-semibold">
            {{ status.counts.totalTags }} / {{ status.counts.totalAlbums }}
          </div>
          <div class="text-xs text-muted-foreground">
            &nbsp;
          </div>
        </Card>
      </div>

      <!-- AI 链路与存储检查 -->
      <div class="gap-3 grid grid-cols-1 sm:gap-4 md:grid-cols-2">
        <Card class="p-3.5 rounded-xl flex flex-col gap-3 sm:p-4">
          <div class="flex gap-2 items-center justify-between">
            <h2 class="text-sm font-semibold flex gap-1.5 items-center">
              <div class="i-lucide-sparkles text-primary shrink-0 size-4" />
              <span>{{ $t('admin.ai_chain_title') }}</span>
            </h2>
            <Badge :variant="status.ai.configured ? 'default' : 'secondary'" class="shrink-0">
              {{ status.ai.configured ? $t('admin.status_ready') : $t('admin.status_unconfigured') }}
            </Badge>
          </div>

          <div v-if="status.ai.providers.length > 0" class="flex flex-col gap-2">
            <div
              v-for="(item, index) in status.ai.providers"
              :key="`${item.provider}-${index}`"
              class="text-xs p-3 border rounded-lg flex gap-2 items-center justify-between"
            >
              <div class="flex shrink-0 gap-2 items-center">
                <Badge variant="outline" class="text-[10px] font-mono">
                  #{{ index + 1 }}
                </Badge>
                <span class="font-medium">{{ formatProviderName(item.provider) }}</span>
              </div>
              <span class="text-muted-foreground font-mono min-w-0 truncate">{{ item.model }}</span>
            </div>
          </div>
          <p v-else class="text-xs text-muted-foreground">
            {{ $t('admin.ai_chain_empty') }}
          </p>
        </Card>

        <Card class="p-3.5 rounded-xl flex flex-col gap-3 sm:p-4">
          <h2 class="text-sm font-semibold flex gap-1.5 items-center">
            <div class="i-lucide-hard-drive text-primary shrink-0 size-4" />
            <span>{{ $t('admin.storage_title') }}</span>
          </h2>
          <div class="text-xs flex flex-col gap-2">
            <div class="p-3 border rounded-lg flex gap-2 items-center justify-between">
              <span class="text-muted-foreground shrink-0">Database</span>
              <span class="font-mono truncate">{{ status.storage.database }}</span>
            </div>
            <div class="p-3 border rounded-lg flex gap-2 items-center justify-between">
              <span class="text-muted-foreground shrink-0">Object Storage</span>
              <span class="font-mono truncate">{{ status.storage.blob }}</span>
            </div>
          </div>
        </Card>
      </div>
    </template>

    <AdminAIBackfillDialog
      v-model:open="backfillOpen"
      @completed="fetchStatus"
    />
  </div>
</template>
