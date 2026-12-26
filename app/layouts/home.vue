<script setup lang="ts">
const localePath = useLocalePath()
const { t } = useI18n()

const links = computed(() => [
  {
    icon: 'i-lucide-layout-grid',
    to: localePath('/'),
    tooltip: t('header.gallery_view'),
  },
  {
    icon: 'i-lucide-gallery-vertical',
    to: localePath('/grid'),
    tooltip: t('header.grid_view'),
  },
  {
    icon: 'i-lucide-book-image',
    to: localePath('/albums'),
    tooltip: t('header.albums'),
  },
  {
    icon: 'i-lucide-bar-chart-3',
    to: localePath('/insights'),
    tooltip: t('header.insights'),
  },
])
</script>

<template>
  <Header
    :links="links"
    :show-admin="true"
  />
  <div class="pb-16 max-w-full w-full overflow-x-clip md:pb-0">
    <slot />
  </div>
</template>
