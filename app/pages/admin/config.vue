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
  <div class="mx-auto p-3 flex flex-col gap-4 max-w-7xl w-full sm:p-4">
    <div class="p-4 border rounded-lg bg-card flex flex-wrap gap-3 items-center justify-between">
      <div>
        <h1 class="text-lg font-semibold">
          {{ $t('admin.config_title') }}
        </h1>
        <p class="text-xs text-muted-foreground mt-0.5">
          {{ $t('admin.config_desc') }}
        </p>
      </div>
      <div class="flex flex-wrap gap-2 items-center">
        <ProButton variant="outline" size="sm" :loading="clearingCache" @click="clearCache">
          <div class="i-lucide-eraser mr-1.5" />
          <span>{{ $t('admin.clear_cache') }}</span>
        </ProButton>
        <TooltipIconButton
          icon="i-lucide-refresh-cw"
          :label="$t('admin.refresh')"
          variant="outline"
          size="icon"
          class="h-8 w-8"
          :loading="loading"
          @click="fetchStatus"
        />
      </div>
    </div>

    <div v-if="loading && !status" class="gap-3 grid grid-cols-2 md:grid-cols-4">
      <Skeleton v-for="i in 4" :key="i" class="rounded-lg h-24 w-full" />
    </div>

    <template v-else-if="status">
      <!-- 图库概览 -->
      <div class="gap-3 grid grid-cols-2 lg:grid-cols-4 sm:grid-cols-3">
        <Card class="p-4">
          <div class="text-xs text-muted-foreground">
            {{ $t('admin.stat_total_photos') }}
          </div>
          <div class="text-2xl font-mono font-semibold mt-1">
            {{ status.counts.totalPhotos }}
          </div>
          <div class="text-xs text-muted-foreground mt-1">
            {{ $t('admin.stat_public_hidden', { public: status.counts.publicPhotos, hidden: status.counts.hiddenPhotos }) }}
          </div>
        </Card>

        <Card class="p-4">
          <div class="text-xs text-muted-foreground">
            {{ $t('admin.stat_favorites') }}
          </div>
          <div class="text-2xl font-mono font-semibold mt-1 flex gap-1.5 items-center">
            <div class="i-lucide-star text-amber-500 size-5" />
            <span>{{ status.counts.favoritePhotos }}</span>
          </div>
        </Card>

        <Card class="p-4">
          <div class="text-xs text-muted-foreground">
            {{ $t('admin.stat_missing_meta') }}
          </div>
          <div class="mt-1 flex items-center justify-between">
            <span class="text-2xl font-mono font-semibold">{{ status.counts.missingMetaPhotos }}</span>
            <Button
              v-if="status.counts.missingMetaPhotos > 0"
              variant="outline"
              size="sm"
              class="text-xs h-7"
              @click="backfillOpen = true"
            >
              <div class="i-lucide-sparkles mr-1" />
              {{ $t('admin.backfill_button') }}
            </Button>
          </div>
        </Card>

        <Card class="p-4">
          <div class="text-xs text-muted-foreground">
            {{ $t('admin.stat_tags_albums') }}
          </div>
          <div class="text-2xl font-mono font-semibold mt-1">
            {{ status.counts.totalTags }} / {{ status.counts.totalAlbums }}
          </div>
        </Card>
      </div>

      <!-- AI 链路与存储检查 -->
      <div class="gap-4 grid grid-cols-1 md:grid-cols-2">
        <Card class="p-4 flex flex-col gap-3">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-semibold flex gap-1.5 items-center">
              <div class="i-lucide-sparkles text-primary" />
              <span>{{ $t('admin.ai_chain_title') }}</span>
            </h2>
            <Badge :variant="status.ai.configured ? 'default' : 'secondary'">
              {{ status.ai.configured ? $t('admin.status_ready') : $t('admin.status_unconfigured') }}
            </Badge>
          </div>

          <div v-if="status.ai.providers.length > 0" class="flex flex-col gap-2">
            <div
              v-for="(item, index) in status.ai.providers"
              :key="`${item.provider}-${index}`"
              class="text-xs p-2.5 border rounded-md flex items-center justify-between"
            >
              <div class="flex gap-2 items-center">
                <Badge variant="outline" class="text-[10px] font-mono">
                  #{{ index + 1 }}
                </Badge>
                <span class="font-medium">{{ formatProviderName(item.provider) }}</span>
              </div>
              <span class="text-muted-foreground font-mono max-w-52 truncate">{{ item.model }}</span>
            </div>
          </div>
          <p v-else class="text-xs text-muted-foreground">
            {{ $t('admin.ai_chain_empty') }}
          </p>
        </Card>

        <Card class="p-4 flex flex-col gap-3">
          <h2 class="text-sm font-semibold flex gap-1.5 items-center">
            <div class="i-lucide-hard-drive text-primary" />
            <span>{{ $t('admin.storage_title') }}</span>
          </h2>
          <div class="text-xs flex flex-col gap-2">
            <div class="p-2.5 border rounded-md flex items-center justify-between">
              <span class="text-muted-foreground">Database</span>
              <span class="font-mono">{{ status.storage.database }}</span>
            </div>
            <div class="p-2.5 border rounded-md flex items-center justify-between">
              <span class="text-muted-foreground">Object Storage</span>
              <span class="font-mono">{{ status.storage.blob }}</span>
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
