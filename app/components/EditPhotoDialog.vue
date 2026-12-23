<script setup lang="ts">
import type { SerializeObject } from 'nitropack'

const { photo } = defineProps<{
  photo: IPhoto | undefined
}>()

const open = defineModel<boolean>('open')

const slots = useSlots()
const { t } = useI18n()
const { loggedIn } = useUserSession()
const { config: aiConfig, serverAIStatus, fetchServerAIStatus } = useAIConfig()
const pStore = usePhotosStore()

const editedPhoto = ref<IPhoto>()
const isSaving = ref(false)
const isGeneratingAI = ref(false)

const canUseAI = computed(() => {
  return Boolean(aiConfig.value.enabled || serverAIStatus.value.configured)
})

watch(() => photo, (val) => {
  if (val) {
    editedPhoto.value = { ...val }
  }
}, { immediate: true })

watch(open, (val) => {
  if (val && photo) {
    editedPhoto.value = { ...photo }
    if (loggedIn.value) {
      fetchServerAIStatus()
    }
  }
}, { immediate: true })

function getPhotoSourceForAI(target: IPhoto): { path: string, needsCompress: boolean } | null {
  if (target.thumbnail) {
    return { path: `/photos/${target.thumbnail}`, needsCompress: false }
  }
  const fallback = target.webp || target.jpeg || target.avif
  if (!fallback)
    return null
  return { path: `/photos/${fallback}`, needsCompress: true }
}

async function generateWithAI() {
  if (!editedPhoto.value || isGeneratingAI.value)
    return

  const source = getPhotoSourceForAI(editedPhoto.value)
  if (!source) {
    toast.error(t('upload_photo.ai_error'))
    return
  }

  // 如果用户尚未手动开启开关但服务端已配置，自动允许本次手动触发
  if (!aiConfig.value.enabled && serverAIStatus.value.configured) {
    aiConfig.value.enabled = true
  }

  try {
    isGeneratingAI.value = true
    const aiData = await getAiImageAnalysisFromUrl(source.path, source.needsCompress)
    editedPhoto.value = {
      ...editedPhoto.value,
      title: aiData.title,
      caption: aiData.caption,
      tags: aiData.tags.join(','),
      semanticDescription: aiData.semanticDescription,
    }
    toast.success(t('edit_photo.ai_fill_success'))
  }
  catch (error: unknown) {
    console.error(error)
    const message = error instanceof Error ? error.message : t('upload_photo.ai_error_retry')
    toast.error(t('upload_photo.ai_error'), { description: message })
  }
  finally {
    isGeneratingAI.value = false
  }
}

function buildUpdatePayload(target: IPhoto) {
  const payload: Record<string, string | number | boolean> = {}

  const stringFields = [
    'title',
    'caption',
    'semanticDescription',
    'tags',
    'make',
    'model',
    'lensMake',
    'lensModel',
    'locationName',
  ] as const

  for (const field of stringFields) {
    const val = target[field]
    if (typeof val === 'string') {
      payload[field] = val
    }
    else if (val === undefined || val === null) {
      payload[field] = ''
    }
  }

  const numberFields = [
    'focalLength',
    'focalLengthIn35mmFormat',
    'fNumber',
    'iso',
    'exposureTime',
    'exposureCompensation',
    'latitude',
    'longitude',
    'priorityOrder',
  ] as const

  for (const field of numberFields) {
    const val = target[field]
    if (typeof val === 'number' && Number.isFinite(val)) {
      payload[field] = val
    }
  }

  if (target.takenAt instanceof Date && !Number.isNaN(target.takenAt.getTime())) {
    payload.takenAt = target.takenAt.toISOString()
  }
  else if (typeof target.takenAt === 'string' && target.takenAt) {
    payload.takenAt = target.takenAt
  }

  payload.hidden = Boolean(target.hidden)

  return payload
}

async function saveChanges() {
  if (!editedPhoto.value)
    return

  try {
    isSaving.value = true
    const updated = await $fetch<SerializeObject<APIDataPhoto>>(`/api/photos/${editedPhoto.value.id}`, {
      method: 'PUT',
      body: buildUpdatePayload(editedPhoto.value),
    })

    pStore.updatePhoto(deserializePhoto(updated))

    toast.success(t('edit_photo.update_success'))

    open.value = false
  }
  catch (error: unknown) {
    console.error(error)
    const message = error instanceof Error ? error.message : t('upload_photo.ai_error_retry')
    toast.error(t('edit_photo.update_failed'), {
      description: message,
    })
  }
  finally {
    isSaving.value = false
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogTrigger v-if="slots.default" as-child>
      <slot />
    </DialogTrigger>
    <DialogContent class="grid-rows-[auto_minmax(0,1fr)_auto] max-h-[90dvh] max-w-[90dvw] sm:max-w-[90dvw] xl:max-w-300">
      <DialogHeader class="pr-8 flex flex-row gap-2 items-center justify-between">
        <DialogTitle>{{ $t('edit_photo.title') }}</DialogTitle>
        <div v-if="editedPhoto" class="flex flex-wrap gap-3 items-center">
          <label class="text-sm flex gap-2 cursor-pointer select-none items-center">
            <Checkbox v-model="editedPhoto.hidden" />
            <span>{{ $t('edit_photo.hide_photo') }}</span>
          </label>
          <ProButton
            v-if="canUseAI"
            variant="outline"
            size="sm"
            :loading="isGeneratingAI"
            :disabled="!loggedIn || isSaving"
            @click="loggedIn && generateWithAI()"
          >
            <div class="i-lucide-sparkles mr-1" />
            <span>{{ $t('edit_photo.ai_fill') }}</span>
          </ProButton>
        </div>
      </DialogHeader>
      <div class="mx--6 px-6 overflow-y-auto">
        <section class="mb-4 relative">
          <PhotoItem
            v-if="editedPhoto"
            class="min-h-60"
            :photo="editedPhoto"
            :logged-in="true"
            mini
            hide-action
          />
        </section>
        <Card v-if="editedPhoto" :key="editedPhoto.id" class="p-4">
          <UploadPhotoForm v-model="editedPhoto" />
        </Card>
      </div>
      <DialogFooter class="flex flex-row gap-4 items-center justify-center">
        <Button variant="outline" :disabled="isSaving" @click="open = false">
          {{ $t('edit_photo.cancel') }}
        </Button>
        <ProButton
          :loading="isSaving"
          :disabled="!loggedIn || isGeneratingAI"
          @click="loggedIn && saveChanges()"
        >
          {{ $t('edit_photo.save_changes') }}
        </ProButton>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
</style>
