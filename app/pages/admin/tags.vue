<script setup lang="ts">
definePageMeta({
  layout: 'admin',
  middleware: 'auth',
})

interface AdminTagItem {
  id: string
  name: string
  photoCount: number
}

type TagFilterMode = 'all' | 'unused'
type TagSortMode = 'count' | 'name'

const { t } = useI18n()
const localePath = useLocalePath()
const pStore = usePhotosStore()

const tags = ref<AdminTagItem[]>([])
const loading = ref(false)
const filterText = ref('')
const filterMode = ref<TagFilterMode>('all')
const sortMode = ref<TagSortMode>('count')

const renameDialogOpen = ref(false)
const editingTag = ref<AdminTagItem | null>(null)
const newTagName = ref('')
const savingRename = ref(false)

const deleteDialogOpen = ref(false)
const deletingTag = ref<AdminTagItem | null>(null)
const savingDelete = ref(false)

const cleanUnusedDialogOpen = ref(false)
const cleaningUnused = ref(false)

const unusedCount = computed(() => tags.value.filter(tag => tag.photoCount === 0).length)
const totalUsages = computed(() => tags.value.reduce((sum, tag) => sum + tag.photoCount, 0))

const filteredTags = computed(() => {
  const kw = filterText.value.trim().toLowerCase()
  const list = tags.value.filter((tag) => {
    if (filterMode.value === 'unused' && tag.photoCount > 0)
      return false
    if (kw && !tag.name.toLowerCase().includes(kw))
      return false
    return true
  })

  return [...list].sort((a, b) => {
    if (sortMode.value === 'name') {
      return a.name.localeCompare(b.name)
    }
    if (b.photoCount !== a.photoCount) {
      return b.photoCount - a.photoCount
    }
    return a.name.localeCompare(b.name)
  })
})

const willMergeTarget = computed(() => {
  const name = newTagName.value.trim()
  if (!name || !editingTag.value || name === editingTag.value.name)
    return null
  return tags.value.find(tag => tag.name === name) || null
})

async function fetchTags() {
  loading.value = true
  try {
    const res = await $fetch<{ data: AdminTagItem[] }>('/api/tags')
    tags.value = res.data || []
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('admin.tags_load_failed'))
  }
  finally {
    loading.value = false
  }
}

onMounted(fetchTags)

function openRenameDialog(tag: AdminTagItem) {
  editingTag.value = tag
  newTagName.value = tag.name
  renameDialogOpen.value = true
}

async function confirmRename() {
  if (!editingTag.value || !newTagName.value.trim() || savingRename.value)
    return

  savingRename.value = true
  try {
    const res = await $fetch<{ success: boolean, merged: boolean }>(`/api/tags/${editingTag.value.id}`, {
      method: 'PUT',
      body: { name: newTagName.value.trim() },
    })
    toast.success(res.merged ? t('admin.tag_merge_success') : t('admin.tag_rename_success'))
    pStore.photosStore.clear()
    renameDialogOpen.value = false
    await fetchTags()
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('edit_photo.update_failed'))
  }
  finally {
    savingRename.value = false
  }
}

function openDeleteDialog(tag: AdminTagItem) {
  deletingTag.value = tag
  deleteDialogOpen.value = true
}

async function confirmDelete() {
  if (!deletingTag.value || savingDelete.value)
    return

  savingDelete.value = true
  try {
    await $fetch(`/api/tags/${deletingTag.value.id}`, {
      method: 'DELETE',
    })
    toast.success(t('admin.tag_delete_success'))
    pStore.photosStore.clear()
    deleteDialogOpen.value = false
    await fetchTags()
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('toast.delete_failed'))
  }
  finally {
    savingDelete.value = false
  }
}

function resetFilters() {
  filterText.value = ''
  filterMode.value = 'all'
}

async function confirmCleanUnused() {
  if (unusedCount.value === 0 || cleaningUnused.value)
    return

  cleaningUnused.value = true
  try {
    const res = await $fetch<{ success: boolean, deletedCount: number }>('/api/tags/unused', {
      method: 'DELETE',
    })
    toast.success(t('admin.tags_clean_unused_success', { count: res.deletedCount }))
    pStore.photosStore.clear()
    cleanUnusedDialogOpen.value = false
    if (filterMode.value === 'unused') {
      filterMode.value = 'all'
    }
    await fetchTags()
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('toast.delete_failed'))
  }
  finally {
    cleaningUnused.value = false
  }
}
</script>

<template>
  <div class="mx-auto p-3 flex flex-col gap-3 max-w-7xl w-full sm:p-4 sm:gap-4">
    <!-- 标准两段式管理页头 -->
    <div class="p-3.5 border rounded-xl bg-card flex flex-col gap-3 sm:p-4">
      <div class="flex flex-wrap gap-3 items-center justify-between">
        <div class="min-w-0">
          <h1 class="text-lg font-semibold">
            {{ $t('admin.tags_title') }}
          </h1>
          <p class="text-xs text-muted-foreground mt-0.5">
            {{ $t('admin.tags_stats_summary', { total: tags.length, usages: totalUsages }) }}
          </p>
        </div>
        <div class="flex shrink-0 gap-2 items-center">
          <Button
            v-if="unusedCount > 0"
            variant="outline"
            size="sm"
            class="text-destructive border-destructive/40 h-9 touch-manipulation hover:text-destructive hover:bg-destructive/10 sm:h-8"
            @click="cleanUnusedDialogOpen = true"
          >
            <div class="i-lucide-trash-2 mr-1.5 size-3.5" />
            <span>{{ $t('admin.tags_clean_unused', { count: unusedCount }) }}</span>
          </Button>
          <TooltipIconButton
            icon="i-lucide-refresh-cw"
            :label="$t('admin.refresh')"
            variant="outline"
            size="icon"
            class="h-9 w-9 sm:h-8 sm:w-8"
            :loading="loading"
            @click="fetchTags"
          />
        </div>
      </div>

      <!-- 第二行：搜索框 + 筛选与排序胶囊 -->
      <div class="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex-1 relative sm:max-w-md">
          <div class="i-lucide-search text-muted-foreground size-4 pointer-events-none left-3 top-1/2 absolute -translate-y-1/2" />
          <Input
            v-model="filterText"
            :placeholder="$t('admin.tags_search_placeholder')"
            class="pl-9 pr-8 h-9"
          />
          <button
            v-if="filterText"
            type="button"
            class="text-muted-foreground right-2.5 top-1/2 absolute hover:text-foreground -translate-y-1/2"
            @click="filterText = ''"
          >
            <div class="i-lucide-x size-3.5" />
          </button>
        </div>

        <div class="pb-0.5 flex flex-nowrap gap-1.5 items-center overflow-x-auto -mb-0.5 sm:flex-wrap">
          <button
            type="button"
            class="text-xs px-3 py-1.5 rounded-full shrink-0 transition-colors touch-manipulation sm:px-2.5 sm:py-1"
            :class="filterMode === 'all' ? 'bg-primary text-primary-foreground font-medium' : 'bg-muted/60 text-muted-foreground hover:bg-muted'"
            @click="filterMode = 'all'"
          >
            {{ $t('admin.tags_filter_all') }} ({{ tags.length }})
          </button>
          <button
            v-if="unusedCount > 0"
            type="button"
            class="text-xs px-3 py-1.5 rounded-full shrink-0 transition-colors touch-manipulation sm:px-2.5 sm:py-1"
            :class="filterMode === 'unused' ? 'bg-primary text-primary-foreground font-medium' : 'bg-muted/60 text-muted-foreground hover:bg-muted'"
            @click="filterMode = 'unused'"
          >
            {{ $t('admin.tags_filter_unused') }} ({{ unusedCount }})
          </button>

          <div class="mx-1 bg-border shrink-0 h-4 w-px" />

          <button
            type="button"
            class="text-xs px-3 py-1.5 rounded-full flex shrink-0 gap-1 transition-colors items-center touch-manipulation sm:px-2.5 sm:py-1"
            :class="sortMode === 'count' ? 'bg-secondary text-foreground font-medium' : 'text-muted-foreground hover:bg-muted/60'"
            @click="sortMode = 'count'"
          >
            <div class="i-lucide-arrow-down-wide-narrow size-3.5" />
            <span>{{ $t('admin.tags_sort_count') }}</span>
          </button>
          <button
            type="button"
            class="text-xs px-3 py-1.5 rounded-full flex shrink-0 gap-1 transition-colors items-center touch-manipulation sm:px-2.5 sm:py-1"
            :class="sortMode === 'name' ? 'bg-secondary text-foreground font-medium' : 'text-muted-foreground hover:bg-muted/60'"
            @click="sortMode = 'name'"
          >
            <div class="i-lucide-arrow-down-a-z size-3.5" />
            <span>{{ $t('admin.tags_sort_name') }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- 骨架屏 -->
    <div v-if="loading && tags.length === 0" class="flex flex-col gap-2">
      <Skeleton v-for="i in 8" :key="i" class="rounded-xl h-14 w-full" />
    </div>

    <!-- 标签列表 -->
    <div v-else-if="filteredTags.length > 0" class="border rounded-xl bg-card overflow-hidden divide-y">
      <div
        v-for="tag in filteredTags"
        :key="tag.id"
        class="px-3.5 py-3 flex gap-3 transition-colors items-center justify-between sm:px-4 hover:bg-muted/40"
      >
        <div class="flex flex-1 gap-2.5 min-w-0 items-center">
          <NuxtLink
            :to="`${localePath('/tag')}/${encodeURIComponent(tag.name)}`"
            class="text-sm font-medium truncate sm:text-base hover:text-primary"
          >
            # {{ tag.name }}
          </NuxtLink>
          <Badge variant="secondary" class="text-xs font-mono shrink-0">
            {{ tag.photoCount }}
          </Badge>
        </div>

        <div class="flex shrink-0 gap-1 items-center">
          <Button
            variant="ghost"
            size="sm"
            class="text-xs px-2.5 h-9 touch-manipulation sm:px-3 sm:h-8"
            @click="openRenameDialog(tag)"
          >
            <div class="i-lucide-pencil size-3.5 sm:mr-1.5" />
            <span class="hidden sm:inline">{{ $t('admin.tag_rename_merge') }}</span>
          </Button>
          <TooltipIconButton
            icon="i-lucide-trash-2 text-destructive"
            :label="$t('ai_config.delete')"
            variant="ghost"
            size="icon"
            class="h-9 w-9 touch-manipulation sm:h-8 sm:w-8"
            @click="openDeleteDialog(tag)"
          />
        </div>
      </div>
    </div>

    <!-- 空状态 -->
    <div v-else class="p-12 text-center border rounded-xl border-dashed flex flex-col gap-3 items-center">
      <div class="i-lucide-tags text-muted-foreground size-9" />
      <p class="text-sm text-muted-foreground">
        {{ $t('admin.tags_empty') }}
      </p>
      <Button v-if="filterText || filterMode !== 'all'" variant="outline" size="sm" @click="resetFilters">
        {{ $t('admin.clear_filters') }}
      </Button>
    </div>

    <!-- 重命名 / 合并弹窗（统一轻量弹窗规范） -->
    <Dialog v-model:open="renameDialogOpen">
      <DialogContent class="rounded-xl max-w-[calc(100vw-2rem)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ $t('admin.tag_rename_merge') }}</DialogTitle>
          <DialogDescription>
            {{ $t('admin.tag_rename_desc', { name: editingTag?.name || '' }) }}
          </DialogDescription>
        </DialogHeader>
        <div class="py-2 flex flex-col gap-2">
          <Input
            v-model="newTagName"
            :placeholder="$t('admin.tag_new_name_placeholder')"
            class="h-9"
            @keydown.enter="confirmRename"
          />
          <p v-if="willMergeTarget" class="text-xs text-amber-600 dark:text-amber-400">
            {{ $t('admin.tag_merge_hint', { from: editingTag?.name, to: willMergeTarget.name }) }}
          </p>
        </div>
        <DialogFooter class="flex flex-row gap-2 sm:justify-end">
          <Button variant="outline" class="flex-1 h-10 sm:flex-none sm:h-9" :disabled="savingRename" @click="renameDialogOpen = false">
            {{ $t('edit_photo.cancel') }}
          </Button>
          <ProButton
            class="flex-1 h-10 sm:flex-none sm:h-9"
            :loading="savingRename"
            :disabled="!newTagName.trim() || newTagName.trim() === editingTag?.name"
            @click="confirmRename"
          >
            {{ willMergeTarget ? $t('admin.tag_merge_action') : $t('ai_config.save') }}
          </ProButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- 删除标签确认弹窗（统一轻量弹窗规范） -->
    <Dialog v-model:open="deleteDialogOpen">
      <DialogContent class="rounded-xl max-w-[calc(100vw-2rem)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ $t('admin.tag_delete_confirm_title') }}</DialogTitle>
          <DialogDescription>
            {{ $t('admin.tag_delete_confirm_desc', { name: deletingTag?.name || '', count: deletingTag?.photoCount ?? 0 }) }}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter class="flex flex-row gap-2 sm:justify-end">
          <Button variant="outline" class="flex-1 h-10 sm:flex-none sm:h-9" :disabled="savingDelete" @click="deleteDialogOpen = false">
            {{ $t('edit_photo.cancel') }}
          </Button>
          <ProButton variant="destructive" class="flex-1 h-10 sm:flex-none sm:h-9" :loading="savingDelete" @click="confirmDelete">
            {{ $t('admin.delete_confirm_action') }}
          </ProButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- 批量清理未使用标签确认弹窗 -->
    <Dialog v-model:open="cleanUnusedDialogOpen">
      <DialogContent class="rounded-xl max-w-[calc(100vw-2rem)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ $t('admin.tags_clean_unused_title') }}</DialogTitle>
          <DialogDescription>
            {{ $t('admin.tags_clean_unused_desc', { count: unusedCount }) }}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter class="flex flex-row gap-2 sm:justify-end">
          <Button variant="outline" class="flex-1 h-10 sm:flex-none sm:h-9" :disabled="cleaningUnused" @click="cleanUnusedDialogOpen = false">
            {{ $t('edit_photo.cancel') }}
          </Button>
          <ProButton variant="destructive" class="flex-1 h-10 sm:flex-none sm:h-9" :loading="cleaningUnused" @click="confirmCleanUnused">
            {{ $t('admin.delete_confirm_action') }}
          </ProButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
