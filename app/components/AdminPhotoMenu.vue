<script setup lang="ts">
import type { SerializeObject } from 'nitropack'

const props = defineProps<{
  photo: IPhoto
  enableShortcuts?: boolean
}>()

const emit = defineEmits<{
  deleted: [id: string]
  updated: [photo: IPhoto]
}>()

const { t } = useI18n()
const localePath = useLocalePath()
const { loggedIn } = useUserSession()
const { config: aiConfig, serverAIStatus, fetchServerAIStatus } = useAIConfig()
const pStore = usePhotosStore()
const { deletePhoto: _deletePhoto } = useDeletePhoto()

const editOpen = ref(false)
const deleteOpen = ref(false)
const busyAction = ref<string | null>(null)

const isFavorite = computed(() => Boolean(props.photo.priorityOrder && props.photo.priorityOrder > 0))
const canUseAI = computed(() => Boolean(aiConfig.value.enabled || serverAIStatus.value.configured))

onMounted(() => {
  if (loggedIn.value) {
    fetchServerAIStatus()
  }
})

async function toggleFavorite() {
  if (!loggedIn.value || busyAction.value)
    return
  const nextPriority = isFavorite.value ? 0 : 1
  busyAction.value = 'fav'
  try {
    const updated = await $fetch<SerializeObject<APIDataPhoto>>(`/api/photos/${props.photo.id}`, {
      method: 'PUT',
      body: { priorityOrder: nextPriority },
    })
    const deserialized = deserializePhoto(updated)
    pStore.updatePhoto(deserialized)
    emit('updated', deserialized)
    toast.success(nextPriority > 0 ? t('admin.toast_favorited') : t('admin.toast_unfavorited'))
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('edit_photo.update_failed'))
  }
  finally {
    busyAction.value = null
  }
}

async function toggleHidden() {
  if (!loggedIn.value || busyAction.value)
    return
  const nextHidden = !props.photo.hidden
  busyAction.value = 'hidden'
  try {
    const updated = await $fetch<SerializeObject<APIDataPhoto>>(`/api/photos/${props.photo.id}`, {
      method: 'PUT',
      body: { hidden: nextHidden },
    })
    const deserialized = deserializePhoto(updated)
    pStore.updatePhoto(deserialized)
    emit('updated', deserialized)
    toast.success(nextHidden ? t('admin.toast_hidden') : t('admin.toast_visible'))
  }
  catch (error: unknown) {
    console.error(error)
    toast.error(t('edit_photo.update_failed'))
  }
  finally {
    busyAction.value = null
  }
}

async function runAiRefill() {
  if (!loggedIn.value || busyAction.value)
    return
  const thumbPath = props.photo.thumbnail || props.photo.webp || props.photo.jpeg || props.photo.avif
  if (!thumbPath)
    return

  if (!aiConfig.value.enabled && serverAIStatus.value.configured) {
    aiConfig.value.enabled = true
  }

  busyAction.value = 'ai'
  try {
    const aiData = await getAiImageAnalysisFromUrl(`/photos/${thumbPath}`, !props.photo.thumbnail, {
      exif: {
        make: props.photo.make,
        model: props.photo.model,
        lensModel: props.photo.lensModel,
        focalLength: props.photo.focalLength,
        focalLengthIn35mmFormat: props.photo.focalLengthIn35mmFormat,
        fNumber: props.photo.fNumber,
        iso: props.photo.iso,
        exposureTime: props.photo.exposureTime,
        locationName: props.photo.locationName,
        takenAt: props.photo.takenAt,
      },
      useLibraryHints: true,
    })

    const updated = await $fetch<SerializeObject<APIDataPhoto>>(`/api/photos/${props.photo.id}`, {
      method: 'PUT',
      body: {
        title: aiData.title,
        caption: aiData.caption,
        tags: aiData.tags.join(','),
        semanticDescription: aiData.semanticDescription,
      },
    })
    const deserialized = deserializePhoto(updated)
    pStore.updatePhoto(deserialized)
    emit('updated', deserialized)
    toast.success(t('edit_photo.ai_fill_success'))
  }
  catch (error: unknown) {
    console.error(error)
    const message = error instanceof Error ? error.message : t('upload_photo.ai_error_retry')
    toast.error(t('upload_photo.ai_error'), { description: message })
  }
  finally {
    busyAction.value = null
  }
}

async function copyShareLink() {
  if (!import.meta.client)
    return
  const url = `${window.location.origin}${localePath(`/p/${props.photo.id}`)}`
  try {
    await navigator.clipboard.writeText(url)
    toast.success(t('admin.copy_link_success'))
  }
  catch {
    toast.error(t('admin.copy_link_failed'))
  }
}

async function confirmDelete() {
  if (!loggedIn.value || busyAction.value)
    return
  busyAction.value = 'delete'
  try {
    const ok = await _deletePhoto(props.photo.id)
    if (ok) {
      deleteOpen.value = false
      emit('deleted', props.photo.id)
    }
  }
  finally {
    busyAction.value = null
  }
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement))
    return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

function handleShortcuts(event: KeyboardEvent) {
  if (!props.enableShortcuts || !loggedIn.value || editOpen.value || deleteOpen.value)
    return
  if (event.metaKey || event.ctrlKey || event.altKey || isEditableElement(event.target))
    return

  const key = event.key.toLowerCase()
  if (key === 'e') {
    event.preventDefault()
    editOpen.value = true
  }
  else if (key === 'f') {
    event.preventDefault()
    toggleFavorite()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleShortcuts)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleShortcuts)
})
</script>

<template>
  <template v-if="loggedIn">
    <DropdownMenu>
      <DropdownMenuTrigger as-child>
        <Button
          variant="ghost"
          size="icon"
          class="h-8 w-8"
          :disabled="Boolean(busyAction)"
          :title="$t('admin.photo_menu')"
        >
          <div
            :class="busyAction ? 'i-lucide-loader-2 animate-spin' : 'i-lucide-more-horizontal'"
            class="size-4"
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="w-48">
        <DropdownMenuItem @click="editOpen = true">
          <div class="i-lucide-pencil mr-2 size-4" />
          <span class="flex-1">{{ $t('button.edit') }}</span>
          <span v-if="enableShortcuts" class="text-xs text-muted-foreground font-mono">E</span>
        </DropdownMenuItem>
        <DropdownMenuItem @click="toggleFavorite">
          <div class="i-lucide-star mr-2 size-4" :class="{ 'text-amber-500': isFavorite }" />
          <span class="flex-1">{{ isFavorite ? $t('admin.action_unfav') : $t('admin.action_fav') }}</span>
          <span v-if="enableShortcuts" class="text-xs text-muted-foreground font-mono">F</span>
        </DropdownMenuItem>
        <DropdownMenuItem @click="toggleHidden">
          <div :class="photo.hidden ? 'i-lucide-eye' : 'i-lucide-eye-off'" class="mr-2 size-4" />
          <span>{{ photo.hidden ? $t('admin.action_show') : $t('admin.action_hide') }}</span>
        </DropdownMenuItem>
        <DropdownMenuItem v-if="canUseAI" @click="runAiRefill">
          <div class="i-lucide-sparkles text-primary mr-2 size-4" />
          <span>{{ $t('edit_photo.ai_fill') }}</span>
        </DropdownMenuItem>
        <DropdownMenuItem @click="copyShareLink">
          <div class="i-lucide-link mr-2 size-4" />
          <span>{{ $t('admin.copy_link') }}</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem class="text-destructive focus:text-destructive" @click="deleteOpen = true">
          <div class="i-lucide-trash-2 mr-2 size-4" />
          <span>{{ $t('ai_config.delete') }}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>

    <EditPhotoDialog
      v-model:open="editOpen"
      :photo="photo"
      @saved="emit('updated', $event)"
    />

    <Dialog v-model:open="deleteOpen">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ $t('admin.delete_confirm_title') }}</DialogTitle>
          <DialogDescription>
            {{ $t('admin.delete_confirm_single', { title: photo.title || $t('upload_photo.untitled') }) }}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter class="gap-2">
          <Button variant="outline" :disabled="busyAction === 'delete'" @click="deleteOpen = false">
            {{ $t('edit_photo.cancel') }}
          </Button>
          <ProButton variant="destructive" :loading="busyAction === 'delete'" @click="confirmDelete">
            {{ $t('admin.delete_confirm_action') }}
          </ProButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </template>
</template>
