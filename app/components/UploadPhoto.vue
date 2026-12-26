<script setup lang="ts">
import Viewer from 'viewerjs'
import 'viewerjs/dist/viewer.css'

const props = defineProps<{
  id: number
  file: File
  compressFile?: compressFiles
  aiLoading?: boolean
  uploadLoading?: boolean
  canUseAi?: boolean
}>()

const emit = defineEmits<{
  upload: []
  generate: []
  close: []
}>()

const { config: uploadConfig } = useUploadConfig()
const { loggedIn } = useUserSession()

const photo = defineModel<IPhotoForm>({ required: true })
const activeId = defineModel<number>('activeId')
const isOpen = computed({
  get: () => activeId.value === props.id,
  set: value => value ? activeId.value = props.id : activeId.value = undefined,
})

const compressLoading = computed(() =>
  props.compressFile?.jpeg === 'loading'
  || props.compressFile?.webp === 'loading'
  || props.compressFile?.avif === 'loading'
  || props.compressFile?.thumbnail === 'loading',
)

const previewUrl = ref('')
watch(() => props.file, (file) => {
  if (previewUrl.value) {
    URL.revokeObjectURL(previewUrl.value)
  }
  previewUrl.value = file ? URL.createObjectURL(file) : ''
}, { immediate: true })

onBeforeUnmount(() => {
  if (previewUrl.value) {
    URL.revokeObjectURL(previewUrl.value)
  }
})

let viewer: Viewer | undefined
const viewerRef = ref<HTMLElement>()

onMounted(() => {
  if (!viewerRef.value)
    return
  viewer = new Viewer(viewerRef.value, {
    transition: false,
    navbar: false,
    toolbar: {
      zoomIn: 1,
      oneToOne: 1,
      reset: 1,
      zoomOut: 1,
    },
  })
})

watch(previewUrl, async () => {
  await nextTick()
  viewer?.update()
})

onUnmounted(() => {
  viewer?.destroy()
})

function formatBytes(bytes: number): string {
  if (bytes < 1024)
    return `${bytes} B`
  if (bytes < 1024 * 1024)
    return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

interface FormatChip {
  label: string
  loading: boolean
  size?: string
}

const formatChips = computed<FormatChip[]>(() => {
  const chips: FormatChip[] = [
    { label: 'Original', loading: false, size: formatBytes(props.file.size) },
  ]
  if (uploadConfig.value.enableCompression) {
    const entries: Array<[string, File | 'loading' | undefined, boolean]> = [
      ['JPEG', props.compressFile?.jpeg, uploadConfig.value.formats.jpeg],
      ['WebP', props.compressFile?.webp, uploadConfig.value.formats.webp],
      ['AVIF', props.compressFile?.avif, uploadConfig.value.formats.avif],
    ]
    for (const [label, item, enabled] of entries) {
      if (!enabled || !item)
        continue
      chips.push({
        label,
        loading: item === 'loading',
        size: item instanceof File ? formatBytes(item.size) : undefined,
      })
    }
  }
  if (uploadConfig.value.formats.thumbnail && props.compressFile?.thumbnail) {
    const thumb = props.compressFile.thumbnail
    chips.push({
      label: 'Thumb',
      loading: thumb === 'loading',
      size: thumb instanceof File ? formatBytes(thumb.size) : undefined,
    })
  }
  return chips
})

const bestCompressedSize = computed(() => {
  const candidates = [props.compressFile?.webp, props.compressFile?.avif, props.compressFile?.jpeg]
  for (const c of candidates) {
    if (c instanceof File)
      return formatBytes(c.size)
  }
  return null
})

const exifLine = computed(() => {
  const parts: string[] = []
  const camera = formatCameraText(photo.value)
  if (camera && camera !== '--')
    parts.push(camera)
  const exposure = formatExposure(photo.value).filter(Boolean)
  if (exposure.length)
    parts.push(exposure.join(' · '))
  if (photo.value.focalLength)
    parts.push(`${toFixed(photo.value.focalLength, 1)}mm`)
  if (photo.value.takenAt)
    parts.push(formatDate(photo.value.takenAt))
  return parts.join(' • ')
})

const tagList = computed(() =>
  photo.value.tags ? photo.value.tags.split(',').map(s => s.trim()).filter(Boolean) : [],
)
</script>

<template>
  <article
    class="border rounded-xl bg-card transition-all overflow-hidden"
    :class="{
      'border-primary/40 shadow-sm': isOpen,
      'opacity-80': uploadLoading,
    }"
  >
    <div class="p-3 flex flex-col gap-3 sm:p-4 sm:flex-row sm:gap-4">
      <!-- 左侧：高清 4:3 预览图 + 状态徽章 + 体积对比 -->
      <div
        ref="viewerRef"
        class="rounded-lg bg-muted shrink-0 w-full aspect-[16/10] relative overflow-hidden sm:w-48 sm:aspect-[4/3]"
      >
        <img
          v-if="previewUrl"
          :src="previewUrl"
          :alt="photo.title || file.name"
          class="h-full w-full cursor-zoom-in object-cover"
        >

        <!-- 左上角处理状态徽章 -->
        <div class="left-2 top-2 absolute">
          <span
            v-if="uploadLoading"
            class="text-[11px] text-white font-medium px-2 py-0.5 rounded-full bg-primary/90 flex gap-1 items-center backdrop-blur-sm"
          >
            <div class="i-lucide-loader-2 size-3 animate-spin" />
            <span>{{ $t('upload_photo.status_uploading') }}</span>
          </span>
          <span
            v-else-if="aiLoading"
            class="text-[11px] text-white font-medium px-2 py-0.5 rounded-full bg-violet-600/90 flex gap-1 items-center backdrop-blur-sm"
          >
            <div class="i-lucide-sparkles size-3 animate-pulse" />
            <span>{{ $t('upload_photo.status_ai') }}</span>
          </span>
          <span
            v-else-if="compressLoading"
            class="text-[11px] text-white font-medium px-2 py-0.5 rounded-full bg-amber-600/90 flex gap-1 items-center backdrop-blur-sm"
          >
            <div class="i-lucide-loader-2 size-3 animate-spin" />
            <span>{{ $t('upload_photo.status_compressing') }}</span>
          </span>
          <span
            v-else
            class="text-[11px] text-white font-medium px-2 py-0.5 rounded-full bg-emerald-600/85 flex gap-1 items-center backdrop-blur-sm"
          >
            <div class="i-lucide-check size-3" />
            <span>{{ $t('upload_photo.status_ready') }}</span>
          </span>
        </div>

        <!-- 左下角体积对比胶囊 -->
        <div class="text-[10px] text-white font-mono px-2 py-0.5 rounded-full bg-black/60 bottom-2 left-2 absolute backdrop-blur-sm">
          {{ formatBytes(file.size) }}
          <template v-if="bestCompressedSize">
            → {{ bestCompressedSize }}
          </template>
        </div>

        <!-- 右上角移除按钮（移动端便捷关闭） -->
        <button
          type="button"
          class="text-white rounded-full bg-black/55 flex h-7 w-7 transition-colors items-center right-2 top-2 justify-center absolute backdrop-blur-sm hover:bg-black/75 sm:hidden"
          :disabled="uploadLoading"
          :aria-label="$t('upload_photo.remove_item')"
          @click="emit('close')"
        >
          <div class="i-lucide-x size-3.5" />
        </button>
      </div>

      <!-- 中间：内联快速编辑区（标题、配文、EXIF 摘要、标签、格式明细） -->
      <div class="flex flex-1 flex-col gap-2.5 min-w-0">
        <!-- 文件名 + 桌面端移除按钮 -->
        <div class="flex gap-2 items-center justify-between">
          <div class="flex flex-1 gap-2 min-w-0 items-center">
            <span class="text-xs text-muted-foreground font-mono truncate">{{ file.name }}</span>
          </div>
          <button
            type="button"
            class="text-muted-foreground p-1 rounded-md hidden transition-colors hover:text-destructive hover:bg-muted disabled:opacity-40 sm:inline-flex"
            :disabled="uploadLoading"
            :title="$t('upload_photo.remove_item')"
            @click="emit('close')"
          >
            <div class="i-lucide-x size-4" />
          </button>
        </div>

        <!-- 内联标题与配文输入框（各自独占一行，无需展开大表单即可微调） -->
        <div class="flex flex-col gap-2">
          <Input
            v-model="photo.title"
            :placeholder="$t('upload_photo.title_placeholder')"
            class="text-sm font-medium h-9"
          />
          <Input
            v-model="photo.caption"
            :placeholder="$t('upload_photo.caption_placeholder')"
            class="text-xs h-8"
          />
        </div>

        <!-- EXIF 精炼行 + 标签胶囊 -->
        <div class="flex flex-col gap-1.5">
          <p v-if="exifLine" class="text-[11px] text-muted-foreground font-mono truncate">
            {{ exifLine }}
          </p>
          <div v-if="tagList.length > 0" class="flex flex-wrap gap-1 items-center">
            <Badge
              v-for="tag in tagList"
              :key="tag"
              variant="secondary"
              class="text-[11px] font-normal px-2 py-0"
            >
              #{{ tag }}
            </Badge>
          </div>
        </div>

        <!-- 格式体积精简胶囊 + 操作按钮栏 -->
        <div class="mt-auto pt-1 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div class="flex flex-wrap gap-1.5 items-center">
            <span
              v-for="chip in formatChips"
              :key="chip.label"
              class="text-[10px] text-muted-foreground font-mono px-1.5 py-0.5 rounded bg-muted/70 inline-flex gap-1 items-center"
            >
              <span>{{ chip.label }}</span>
              <span v-if="chip.loading" class="i-lucide-loader-2 size-2.5 animate-spin" />
              <span v-else-if="chip.size">{{ chip.size }}</span>
            </span>
          </div>

          <div class="flex gap-1.5 w-full items-center sm:w-auto">
            <Button
              variant="ghost"
              size="sm"
              class="text-xs px-2.5 h-9 touch-manipulation sm:h-8"
              @click="isOpen = !isOpen"
            >
              <div :class="isOpen ? 'i-lucide-chevron-up' : 'i-lucide-sliders-horizontal'" class="mr-1 size-3.5" />
              <span>{{ isOpen ? $t('upload_photo.hide_details') : $t('upload_photo.more_details') }}</span>
            </Button>

            <ProButton
              v-if="canUseAi"
              variant="outline"
              size="sm"
              class="text-xs flex-1 h-9 touch-manipulation sm:flex-none sm:h-8"
              :loading="aiLoading"
              :disabled="uploadLoading"
              @click="emit('generate')"
            >
              <div class="i-lucide-sparkles mr-1 size-3.5" />
              <span>{{ $t('upload_photo.ai_button') }}</span>
            </ProButton>

            <ProButton
              size="sm"
              class="text-xs flex-1 h-9 touch-manipulation sm:flex-none sm:h-8"
              :disabled="aiLoading || compressLoading || !loggedIn"
              :loading="uploadLoading"
              @click="loggedIn && emit('upload')"
            >
              <div class="i-lucide-upload mr-1 size-3.5" />
              <span>{{ $t('upload_photo.upload_button') }}</span>
            </ProButton>
          </div>
        </div>
      </div>
    </div>

    <!-- 展开的详细元数据编辑区（标签、时间地点、折叠语义描述与 EXIF） -->
    <Collapsible v-model:open="isOpen">
      <CollapsibleContent>
        <div class="p-3.5 border-t bg-muted/15 sm:p-4">
          <UploadPhotoForm v-model="photo" />
        </div>
      </CollapsibleContent>
    </Collapsible>
  </article>
</template>
