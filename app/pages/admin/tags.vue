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

const { t } = useI18n()
const localePath = useLocalePath()
const pStore = usePhotosStore()

const tags = ref<AdminTagItem[]>([])
const loading = ref(false)
const filterText = ref('')

const renameDialogOpen = ref(false)
const editingTag = ref<AdminTagItem | null>(null)
const newTagName = ref('')
const savingRename = ref(false)

const deleteDialogOpen = ref(false)
const deletingTag = ref<AdminTagItem | null>(null)
const savingDelete = ref(false)

const filteredTags = computed(() => {
  const kw = filterText.value.trim().toLowerCase()
  if (!kw)
    return tags.value
  return tags.value.filter(tag => tag.name.toLowerCase().includes(kw))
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
</script>

<template>
  <div class="mx-auto p-3 flex flex-col gap-4 max-w-7xl w-full sm:p-4">
    <div class="p-4 border rounded-lg bg-card flex flex-wrap gap-3 items-center justify-between">
      <div>
        <h1 class="text-lg font-semibold">
          {{ $t('admin.tags_title') }}
        </h1>
        <p class="text-xs text-muted-foreground mt-0.5">
          {{ $t('admin.tags_desc', { count: tags.length }) }}
        </p>
      </div>
      <div class="flex gap-2 w-full items-center sm:w-auto">
        <div class="flex-1 relative sm:w-56">
          <div class="i-lucide-search text-muted-foreground pointer-events-none left-2.5 top-1/2 absolute -translate-y-1/2" />
          <Input
            v-model="filterText"
            :placeholder="$t('admin.tags_search_placeholder')"
            class="pl-8 h-8"
          />
        </div>
        <TooltipIconButton
          icon="i-lucide-refresh-cw"
          :label="$t('admin.refresh')"
          variant="outline"
          size="icon"
          class="h-8 w-8"
          :loading="loading"
          @click="fetchTags"
        />
      </div>
    </div>

    <div v-if="loading && tags.length === 0" class="flex flex-col gap-2">
      <Skeleton v-for="i in 8" :key="i" class="rounded-lg h-12 w-full" />
    </div>

    <div v-else-if="filteredTags.length > 0" class="border rounded-lg bg-card overflow-hidden divide-y">
      <div
        v-for="tag in filteredTags"
        :key="tag.id"
        class="px-4 py-3 flex gap-3 transition-colors items-center justify-between hover:bg-muted/40"
      >
        <div class="flex gap-3 min-w-0 items-center">
          <NuxtLink
            :to="`${localePath('/tag')}/${encodeURIComponent(tag.name)}`"
            class="font-medium truncate hover:text-primary"
          >
            # {{ tag.name }}
          </NuxtLink>
          <Badge variant="secondary" class="text-xs font-mono">
            {{ tag.photoCount }}
          </Badge>
        </div>

        <div class="flex shrink-0 gap-1 items-center">
          <Button variant="ghost" size="sm" class="text-xs px-2 h-8 sm:px-3" @click="openRenameDialog(tag)">
            <div class="i-lucide-pencil size-3.5 sm:mr-1.5" />
            <span class="hidden sm:inline">{{ $t('admin.tag_rename_merge') }}</span>
          </Button>
          <TooltipIconButton
            icon="i-lucide-trash-2 text-destructive"
            :label="$t('ai_config.delete')"
            variant="ghost"
            size="icon"
            class="h-8 w-8"
            @click="openDeleteDialog(tag)"
          />
        </div>
      </div>
    </div>

    <div v-else class="p-12 text-center border rounded-lg border-dashed flex flex-col gap-2 items-center">
      <div class="i-lucide-tags text-muted-foreground size-8" />
      <p class="text-sm text-muted-foreground">
        {{ $t('admin.tags_empty') }}
      </p>
    </div>

    <!-- 重命名 / 合并弹窗 -->
    <Dialog v-model:open="renameDialogOpen">
      <DialogContent class="sm:max-w-md">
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
            @keydown.enter="confirmRename"
          />
          <p v-if="willMergeTarget" class="text-xs text-amber-600 dark:text-amber-400">
            {{ $t('admin.tag_merge_hint', { from: editingTag?.name, to: willMergeTarget.name }) }}
          </p>
        </div>
        <DialogFooter class="gap-2">
          <Button variant="outline" :disabled="savingRename" @click="renameDialogOpen = false">
            {{ $t('edit_photo.cancel') }}
          </Button>
          <ProButton
            :loading="savingRename"
            :disabled="!newTagName.trim() || newTagName.trim() === editingTag?.name"
            @click="confirmRename"
          >
            {{ willMergeTarget ? $t('admin.tag_merge_action') : $t('ai_config.save') }}
          </ProButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- 删除标签确认弹窗 -->
    <Dialog v-model:open="deleteDialogOpen">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ $t('admin.tag_delete_confirm_title') }}</DialogTitle>
          <DialogDescription>
            {{ $t('admin.tag_delete_confirm_desc', { name: deletingTag?.name || '', count: deletingTag?.photoCount ?? 0 }) }}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter class="gap-2">
          <Button variant="outline" :disabled="savingDelete" @click="deleteDialogOpen = false">
            {{ $t('edit_photo.cancel') }}
          </Button>
          <ProButton variant="destructive" :loading="savingDelete" @click="confirmDelete">
            {{ $t('admin.delete_confirm_action') }}
          </ProButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
