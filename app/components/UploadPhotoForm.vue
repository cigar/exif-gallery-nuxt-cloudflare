<script setup lang="ts">
const photo = defineModel<IPhotoForm>({ required: true })

const semanticOpen = ref(false)
const gpsOpen = ref(false)
const exifOpen = ref(false)

const currentTagsList = computed<string[]>(() => {
  if (!photo.value.tags)
    return []
  return photo.value.tags.split(',').map(s => s.trim()).filter(Boolean)
})

const exifSummary = computed(() => {
  const parts: string[] = []
  const camera = formatCameraText(photo.value)
  if (camera && camera !== '--')
    parts.push(camera)
  if (photo.value.focalLength)
    parts.push(`${toFixed(photo.value.focalLength, 1)}mm`)
  if (photo.value.fNumber)
    parts.push(`f/${photo.value.fNumber}`)
  if (photo.value.iso)
    parts.push(`ISO ${photo.value.iso}`)
  return parts.join(' · ')
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- 1. 标签 -->
    <div class="flex flex-col gap-1.5">
      <Label class="text-xs text-muted-foreground font-medium">{{ $t('basic_info.tags') }}</Label>
      <TagsInputString v-model="photo.tags">
        <TagsInputItem v-for="tag in currentTagsList" :key="tag" :value="tag">
          <TagsInputItemText />
          <TagsInputItemDelete />
        </TagsInputItem>
        <TagsInputInput :placeholder="$t('basic_info.tags_placeholder')" />
      </TagsInputString>
    </div>

    <!-- 2. 拍摄时间与地点 -->
    <div class="gap-3 grid grid-cols-1 sm:grid-cols-2">
      <div class="flex flex-col gap-1.5">
        <Label class="text-xs text-muted-foreground font-medium">{{ $t('location.taken_at') }}</Label>
        <InputDatetime v-model="photo.takenAt" />
      </div>
      <div class="flex flex-col gap-1.5">
        <Label class="text-xs text-muted-foreground font-medium">{{ $t('location.location_name') }}</Label>
        <Input v-model="photo.locationName" />
      </div>
    </div>

    <!-- 3. 语义描述（默认折叠，供 SEO Alt 与 AI 搜图） -->
    <Collapsible v-model:open="semanticOpen" class="pt-3 border-t">
      <CollapsibleTrigger as-child>
        <button
          type="button"
          class="text-xs text-muted-foreground flex gap-1.5 w-full items-center hover:text-foreground"
        >
          <div :class="semanticOpen ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" class="shrink-0 size-3.5" />
          <span class="font-medium shrink-0">{{ $t('basic_info.semantic_description') }}</span>
          <span class="text-[11px] opacity-75 shrink-0">({{ $t('basic_info.semantic_description_hint') }})</span>
          <span v-if="!semanticOpen && photo.semanticDescription?.trim()" class="text-[11px] text-muted-foreground/80 ml-auto max-w-48 truncate">
            {{ photo.semanticDescription }}
          </span>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent class="pt-2.5">
        <Textarea v-model="photo.semanticDescription" class="min-h-20 resize-y" />
      </CollapsibleContent>
    </Collapsible>

    <!-- 4. 经纬度坐标（默认折叠） -->
    <Collapsible v-model:open="gpsOpen" class="pt-3 border-t">
      <CollapsibleTrigger as-child>
        <button
          type="button"
          class="text-xs text-muted-foreground flex gap-1.5 w-full items-center hover:text-foreground"
        >
          <div :class="gpsOpen ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" class="shrink-0 size-3.5" />
          <span class="font-medium">{{ $t('edit_photo.gps_coordinates') }}</span>
          <span v-if="photo.latitude && photo.longitude" class="text-[11px] font-mono opacity-75">
            ({{ photo.latitude.toFixed(4) }}, {{ photo.longitude.toFixed(4) }})
          </span>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent class="pt-2.5">
        <div class="gap-3 grid grid-cols-1 sm:grid-cols-2">
          <div class="flex flex-col gap-1">
            <Label class="text-xs text-muted-foreground">{{ $t('location.latitude') }}</Label>
            <NumberFieldFull v-model="photo.latitude" :step="0.000001" :format-options="{ minimumFractionDigits: 0, maximumFractionDigits: 6 }" />
          </div>
          <div class="flex flex-col gap-1">
            <Label class="text-xs text-muted-foreground">{{ $t('location.longitude') }}</Label>
            <NumberFieldFull v-model="photo.longitude" :step="0.000001" :format-options="{ minimumFractionDigits: 0, maximumFractionDigits: 6 }" />
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>

    <!-- 5. 相机与曝光 EXIF 参数（默认折叠） -->
    <Collapsible v-model:open="exifOpen" class="pt-3 border-t">
      <CollapsibleTrigger as-child>
        <button
          type="button"
          class="text-xs text-muted-foreground flex gap-1.5 w-full items-center hover:text-foreground"
        >
          <div :class="exifOpen ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" class="shrink-0 size-3.5" />
          <span class="font-medium shrink-0">{{ $t('edit_photo.exif_section') }}</span>
          <span v-if="!exifOpen && exifSummary" class="text-[11px] font-mono opacity-75 truncate">
            {{ exifSummary }}
          </span>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent class="pt-3 flex flex-col gap-3">
        <div class="gap-3 grid grid-cols-1 md:grid-cols-4 sm:grid-cols-2">
          <div class="flex flex-col gap-1">
            <Label class="text-xs text-muted-foreground">{{ $t('camera_lens.camera_make') }}</Label>
            <Input v-model="photo.make" />
          </div>
          <div class="flex flex-col gap-1">
            <Label class="text-xs text-muted-foreground">{{ $t('camera_lens.camera_model') }}</Label>
            <Input v-model="photo.model" />
          </div>
          <div class="flex flex-col gap-1">
            <Label class="text-xs text-muted-foreground">{{ $t('camera_lens.lens_make') }}</Label>
            <Input v-model="photo.lensMake" />
          </div>
          <div class="flex flex-col gap-1">
            <Label class="text-xs text-muted-foreground">{{ $t('camera_lens.lens_model') }}</Label>
            <Input v-model="photo.lensModel" />
          </div>
          <div class="flex flex-col gap-1">
            <Label class="text-xs text-muted-foreground">{{ $t('camera_lens.focal_length') }}</Label>
            <NumberFieldFull v-model="photo.focalLength" />
          </div>
          <div class="flex flex-col gap-1">
            <Label class="text-xs text-muted-foreground">{{ $t('camera_lens.focal_length_35mm') }}</Label>
            <NumberFieldFull v-model="photo.focalLengthIn35mmFormat" />
          </div>
          <div class="flex flex-col gap-1">
            <Label class="text-xs text-muted-foreground">{{ $t('exposure.aperture') }}</Label>
            <NumberFieldFull v-model="photo.fNumber" :step="0.1" :format-options="{ minimumFractionDigits: 1, maximumFractionDigits: 1 }" />
          </div>
          <div class="flex flex-col gap-1">
            <Label class="text-xs text-muted-foreground">{{ $t('exposure.iso') }}</Label>
            <NumberFieldFull v-model="photo.iso" />
          </div>
          <div class="flex flex-col gap-1">
            <Label class="text-xs text-muted-foreground">{{ $t('exposure.shutter_speed') }}</Label>
            <NumberFieldFull v-model="photo.exposureTime" :step="0.00001" :format-options="{ minimumFractionDigits: 0, maximumFractionDigits: 5 }" />
          </div>
          <div class="flex flex-col gap-1">
            <Label class="text-xs text-muted-foreground">{{ $t('exposure.exposure_compensation') }}</Label>
            <NumberFieldFull v-model="photo.exposureCompensation" :step="0.1" :format-options="{ minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'always' }" />
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  </div>
</template>
