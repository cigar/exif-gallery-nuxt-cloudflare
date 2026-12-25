<script setup lang="ts">
import { refDebounced } from '@vueuse/core'
import { PHOTO_COLOR_TONES } from '~~/shared/utils/ai-analysis'

const route = useRoute()
const router = useRouter()

const open = ref(false)

// 搜索输入（防抖）
const searchInput = ref('')
const debouncedSearch = refDebounced(searchInput, 350)
const semanticEnabled = ref(false)
const favoriteOnly = ref(false)
const activeColor = ref('')

// 监听 URL 变化同步到输入框和开关
watch(() => [route.query.search, route.query.semantic, route.query.color, route.query.favorite], ([search, semantic, color, favorite]) => {
  searchInput.value = typeof search === 'string' ? search : ''
  semanticEnabled.value = semantic === '1' || semantic === 'true'
  favoriteOnly.value = favorite === '1' || favorite === 'true'
  activeColor.value = typeof color === 'string' ? color : ''
}, { immediate: true })

function updateQuery(next: { search?: string, semantic?: boolean, color?: string, favorite?: boolean }) {
  const query = { ...route.query }

  const s = (next.search ?? searchInput.value).trim()
  if (s) {
    query.search = s
  }
  else {
    delete query.search
  }

  const sem = next.semantic ?? semanticEnabled.value
  if (sem && s) {
    query.semantic = '1'
  }
  else {
    delete query.semantic
  }

  const fav = next.favorite ?? favoriteOnly.value
  if (fav) {
    query.favorite = '1'
  }
  else {
    delete query.favorite
  }

  const col = next.color ?? activeColor.value
  if (col) {
    query.color = col
  }
  else {
    delete query.color
  }

  router.push({ query })
}

watch(debouncedSearch, (value) => {
  updateQuery({ search: value })
})

function toggleSemantic(checked: boolean | 'indeterminate') {
  const next = checked === true
  semanticEnabled.value = next
  updateQuery({ semantic: next })
}

function toggleFavoriteOnly(checked: boolean | 'indeterminate') {
  const next = checked === true
  favoriteOnly.value = next
  updateQuery({ favorite: next })
}

function toggleColor(tone: string) {
  const next = activeColor.value === tone ? '' : tone
  activeColor.value = next
  updateQuery({ color: next })
}

function clearSearch() {
  searchInput.value = ''
  activeColor.value = ''
  semanticEnabled.value = false
  favoriteOnly.value = false
  updateQuery({ search: '', semantic: false, color: '', favorite: false })
}

const hasActiveFilter = computed(() => Boolean(searchInput.value || activeColor.value || favoriteOnly.value))
</script>

<template>
  <Popover v-model:open="open">
    <PopoverTrigger as-child>
      <div class="relative">
        <TooltipIconButton
          :label="$t('header.search')"
          icon="i-lucide-search"
          variant="ghost"
          size="icon"
        />
        <span
          v-if="hasActiveFilter"
          class="rounded-full bg-primary h-2 w-2 pointer-events-none right-1.5 top-1.5 absolute"
        />
      </div>
    </PopoverTrigger>
    <PopoverContent class="w-[calc(100vw-1.5rem)] sm:w-96" align="start">
      <div class="space-y-3">
        <!-- 搜索框 -->
        <div class="flex gap-2 items-center">
          <Input
            v-model="searchInput"
            :placeholder="semanticEnabled ? $t('search.semantic_placeholder') : $t('search.placeholder')"
            class="flex-1"
          />
          <Button
            v-if="hasActiveFilter"
            variant="ghost"
            size="icon"
            @click="clearSearch"
          >
            <div class="i-lucide-x" />
          </Button>
        </div>

        <!-- AI 语义搜图 + 仅看精选开关 -->
        <div class="flex flex-wrap gap-4 items-center">
          <label class="text-xs flex gap-2 cursor-pointer select-none items-center">
            <Checkbox :model-value="semanticEnabled" @update:model-value="toggleSemantic" />
            <div class="i-lucide-sparkles text-primary size-3.5" />
            <span class="font-medium">{{ $t('search.semantic_toggle') }}</span>
          </label>
          <label class="text-xs flex gap-2 cursor-pointer select-none items-center">
            <Checkbox :model-value="favoriteOnly" @update:model-value="toggleFavoriteOnly" />
            <div class="i-lucide-star text-amber-500 size-3.5" />
            <span class="font-medium">{{ $t('search.favorite_only') }}</span>
          </label>
        </div>

        <!-- 按色系筛选 -->
        <div class="space-y-1.5">
          <div class="text-xs text-muted-foreground">
            {{ $t('search.color_filter') }}
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="tone in PHOTO_COLOR_TONES"
              :key="tone.value"
              type="button"
              class="text-xs px-2 py-1 border rounded-full flex gap-1.5 transition-colors items-center"
              :class="activeColor === tone.value ? 'border-primary bg-primary/10 text-primary font-medium' : 'hover:bg-muted'"
              @click="toggleColor(tone.value)"
            >
              <span class="rounded-full shrink-0 h-2.5 w-2.5" :style="{ backgroundColor: tone.swatch }" />
              <span>{{ $t(`color_tone.${tone.value}`) }}</span>
            </button>
          </div>
        </div>

        <!-- 搜索提示 -->
        <p class="text-xs text-muted-foreground">
          {{ semanticEnabled ? $t('search.semantic_hint') : $t('search.hint') }}
        </p>
      </div>
    </PopoverContent>
  </Popover>
</template>
