<script setup lang="ts">
const props = defineProps<{
  photo: IPhoto
}>()

type FrameStyle = 'classic-white' | 'cinema-dark' | 'polaroid'

const { t } = useI18n()
const open = ref(false)
const style = ref<FrameStyle>('classic-white')
const showTitle = ref(true)
const showDateAndLocation = ref(true)
const rendering = ref(false)
const previewUrl = ref<string>('')
const canNativeShare = computed(() => import.meta.client && typeof navigator !== 'undefined' && typeof navigator.share === 'function')

let latestBlob: Blob | null = null

function getPhotoSourceUrl(photo: IPhoto): string {
  const path = photo.webp || photo.jpeg || photo.avif || photo.thumbnail
  return path ? `/photos/${path}` : ''
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Failed to load photo'))
    img.src = src
  })
}

function formatShutter(exposureTime?: number): string {
  if (!exposureTime || !Number.isFinite(exposureTime))
    return ''
  if (exposureTime >= 1)
    return `${exposureTime.toFixed(1).replace(/\.0$/, '')}s`
  return `1/${Math.round(1 / exposureTime)}s`
}

function buildExifLine(photo: IPhoto): string {
  const parts: string[] = []
  const focal = photo.focalLengthIn35mmFormat || photo.focalLength
  if (focal)
    parts.push(`${Math.round(focal)}mm`)
  if (photo.fNumber)
    parts.push(`f/${Number(photo.fNumber).toFixed(1).replace(/\.0$/, '')}`)
  const shutter = formatShutter(photo.exposureTime)
  if (shutter)
    parts.push(shutter)
  if (photo.iso)
    parts.push(`ISO ${photo.iso}`)
  return parts.join('  ·  ')
}

async function renderShareCard() {
  if (!open.value || !import.meta.client)
    return

  const src = getPhotoSourceUrl(props.photo)
  if (!src)
    return

  rendering.value = true
  try {
    const img = await loadImage(src)
    const maxEdge = 2200
    const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight))
    const photoW = Math.round(img.naturalWidth * scale)
    const photoH = Math.round(img.naturalHeight * scale)

    const isDark = style.value === 'cinema-dark'
    const isPolaroid = style.value === 'polaroid'

    const padX = Math.round(photoW * (isPolaroid ? 0.06 : 0.04))
    const padTop = Math.round(photoW * (isPolaroid ? 0.06 : 0.04))
    const footerH = Math.round(Math.max(photoW * (isPolaroid ? 0.16 : 0.125), 140))

    const canvasW = photoW + padX * 2
    const canvasH = photoH + padTop + footerH

    const canvas = document.createElement('canvas')
    canvas.width = canvasW
    canvas.height = canvasH
    const ctx = canvas.getContext('2d')
    if (!ctx)
      return

    // 背景
    ctx.fillStyle = isDark ? '#0b0b0d' : '#ffffff'
    ctx.fillRect(0, 0, canvasW, canvasH)

    // 绘制照片主体
    ctx.drawImage(img, padX, padTop, photoW, photoH)

    // 细微边框线
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)'
    ctx.lineWidth = Math.max(1, Math.round(photoW * 0.001))
    ctx.strokeRect(padX, padTop, photoW, photoH)

    const primaryText = isDark ? '#f4f4f5' : '#18181b'
    const secondaryText = isDark ? '#a1a1aa' : '#71717a'
    const dividerColor = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.12)'

    const cameraText = formatCameraText(props.photo)
    const lensText = props.photo.lensModel || ''
    const exifLine = buildExifLine(props.photo)
    const dateText = props.photo.takenAt ? formatDate(props.photo.takenAt) : ''
    const metaSub = [props.photo.locationName, dateText].filter(Boolean).join('  ·  ')
    const titleText = (showTitle.value && props.photo.title) ? props.photo.title : ''

    const baseFont = Math.round(Math.max(20, photoW * 0.021))
    const subFont = Math.round(Math.max(15, photoW * 0.0145))
    const footerCenterY = padTop + photoH + footerH / 2

    ctx.textBaseline = 'middle'

    if (isPolaroid) {
      // 拍立得居中排版
      ctx.textAlign = 'center'
      const centerX = canvasW / 2
      const topLine = titleText || (cameraText !== '--' ? cameraText : '')
      const midLine = exifLine || lensText
      const bottomLine = showDateAndLocation.value ? metaSub : ''

      if (topLine) {
        ctx.fillStyle = primaryText
        ctx.font = `600 ${Math.round(baseFont * 1.1)}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
        ctx.fillText(topLine, centerX, footerCenterY - subFont * 1.5, photoW)
      }
      if (midLine) {
        ctx.fillStyle = secondaryText
        ctx.font = `500 ${subFont}px ui-monospace, SFMono-Regular, Menlo, monospace`
        ctx.fillText(midLine, centerX, footerCenterY + subFont * 0.2, photoW)
      }
      if (bottomLine) {
        ctx.fillStyle = secondaryText
        ctx.font = `400 ${Math.round(subFont * 0.9)}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
        ctx.fillText(bottomLine, centerX, footerCenterY + subFont * 1.8, photoW)
      }
    }
    else {
      // 经典左右分栏（左：标题/地点日期 或 相机型号；右：拍摄参数）
      const leftX = padX
      const rightX = canvasW - padX

      ctx.textAlign = 'left'
      const leftMain = titleText || (cameraText !== '--' ? cameraText : 'EXIF Gallery')
      const leftSub = titleText
        ? (showDateAndLocation.value ? (metaSub || (cameraText !== '--' ? cameraText : '')) : (cameraText !== '--' ? cameraText : ''))
        : (showDateAndLocation.value ? (metaSub || lensText) : lensText)

      ctx.fillStyle = primaryText
      ctx.font = `600 ${baseFont}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
      ctx.fillText(leftMain, leftX, leftSub ? footerCenterY - subFont * 0.85 : footerCenterY, photoW * 0.48)

      if (leftSub) {
        ctx.fillStyle = secondaryText
        ctx.font = `400 ${subFont}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
        ctx.fillText(leftSub, leftX, footerCenterY + subFont * 0.95, photoW * 0.48)
      }

      // 右侧参数
      ctx.textAlign = 'right'
      const rightMain = exifLine || (cameraText !== '--' ? cameraText : '')
      const rightSub = titleText
        ? [cameraText !== '--' ? cameraText : '', lensText].filter(Boolean).join(' · ')
        : lensText

      if (rightMain) {
        ctx.fillStyle = primaryText
        ctx.font = `600 ${Math.round(baseFont * 0.92)}px ui-monospace, SFMono-Regular, Menlo, monospace`
        ctx.fillText(rightMain, rightX, rightSub ? footerCenterY - subFont * 0.85 : footerCenterY, photoW * 0.48)
      }
      if (rightSub) {
        ctx.fillStyle = secondaryText
        ctx.font = `400 ${subFont}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
        ctx.fillText(rightSub, rightX, footerCenterY + subFont * 0.95, photoW * 0.48)
      }

      // 中间极细分隔竖线
      if (leftMain && rightMain) {
        ctx.strokeStyle = dividerColor
        ctx.lineWidth = Math.max(1, Math.round(photoW * 0.0012))
        ctx.beginPath()
        ctx.moveTo(canvasW / 2, footerCenterY - baseFont * 0.9)
        ctx.lineTo(canvasW / 2, footerCenterY + baseFont * 0.9)
        ctx.stroke()
      }
    }

    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png', 0.96))
    if (blob) {
      if (previewUrl.value) {
        URL.revokeObjectURL(previewUrl.value)
      }
      latestBlob = blob
      previewUrl.value = URL.createObjectURL(blob)
    }
  }
  catch (error: unknown) {
    console.error('Failed to render EXIF share card:', error)
    toast.error(t('share_card.render_failed'))
  }
  finally {
    rendering.value = false
  }
}

watch([open, style, showTitle, showDateAndLocation], ([isOpen]) => {
  if (isOpen) {
    renderShareCard()
  }
})

onBeforeUnmount(() => {
  if (previewUrl.value) {
    URL.revokeObjectURL(previewUrl.value)
  }
})

function downloadCard() {
  if (!previewUrl.value)
    return
  const link = document.createElement('a')
  const baseName = (props.photo.title || props.photo.id).replace(/[^\w\u4E00-\u9FA5-]+/g, '_')
  link.href = previewUrl.value
  link.download = `${baseName}-exif-frame.png`
  link.click()
}

async function shareCard() {
  if (!latestBlob || !canNativeShare.value)
    return
  const file = new File([latestBlob], `${props.photo.id}-exif-frame.png`, { type: 'image/png' })
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        title: props.photo.title || 'Photo',
        files: [file],
      })
    }
    else {
      downloadCard()
    }
  }
  catch {
    // 用户取消分享忽略
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogTrigger as-child>
      <TooltipIconButton
        :label="$t('share_card.button')"
        icon="i-lucide-frame text-muted-foreground"
        variant="ghost"
        size="icon"
      />
    </DialogTrigger>
    <DialogContent class="p-4 flex flex-col max-h-[92dvh] max-w-[calc(100vw-1rem)] w-[calc(100vw-1rem)] sm:p-6 sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle class="flex gap-2 items-center">
          <div class="i-lucide-frame text-primary size-5" />
          <span>{{ $t('share_card.title') }}</span>
        </DialogTitle>
        <DialogDescription>
          {{ $t('share_card.desc') }}
        </DialogDescription>
      </DialogHeader>

      <!-- 风格与选项 -->
      <div class="flex flex-wrap gap-3 items-center justify-between">
        <div class="flex flex-wrap gap-1.5">
          <Button
            v-for="item in ([
              { key: 'classic-white', label: $t('share_card.style_white') },
              { key: 'cinema-dark', label: $t('share_card.style_dark') },
              { key: 'polaroid', label: $t('share_card.style_polaroid') },
            ] as const)"
            :key="item.key"
            size="sm"
            class="text-xs h-7"
            :variant="style === item.key ? 'default' : 'outline'"
            @click="style = item.key"
          >
            {{ item.label }}
          </Button>
        </div>
        <div class="text-xs flex flex-wrap gap-3 items-center">
          <label class="flex gap-1.5 cursor-pointer select-none items-center">
            <Checkbox v-model="showTitle" />
            <span>{{ $t('share_card.show_title') }}</span>
          </label>
          <label class="flex gap-1.5 cursor-pointer select-none items-center">
            <Checkbox v-model="showDateAndLocation" />
            <span>{{ $t('share_card.show_meta') }}</span>
          </label>
        </div>
      </div>

      <!-- 预览区 -->
      <div class="p-3 border rounded-lg bg-muted/40 flex flex-1 min-h-56 items-center justify-center overflow-auto">
        <div v-if="rendering" class="text-sm text-muted-foreground flex gap-2 items-center">
          <div class="i-lucide-loader-2 size-4 animate-spin" />
          <span>{{ $t('share_card.rendering') }}</span>
        </div>
        <img
          v-else-if="previewUrl"
          :src="previewUrl"
          :alt="photo.title || 'EXIF Share Card'"
          class="rounded max-h-[55dvh] max-w-full shadow-lg object-contain"
        >
      </div>

      <DialogFooter class="flex flex-row gap-2 justify-end">
        <Button v-if="canNativeShare" variant="outline" :disabled="rendering || !previewUrl" @click="shareCard">
          <div class="i-lucide-share-2 mr-1.5 size-4" />
          <span>{{ $t('share_card.share') }}</span>
        </Button>
        <Button :disabled="rendering || !previewUrl" @click="downloadCard">
          <div class="i-lucide-download mr-1.5 size-4" />
          <span>{{ $t('share_card.download') }}</span>
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
