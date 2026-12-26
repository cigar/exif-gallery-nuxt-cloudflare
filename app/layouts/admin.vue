<script setup lang="ts">
const localePath = useLocalePath()
const { t } = useI18n()

const links = computed(() => [{
  icon: 'i-lucide-layout-grid',
  to: localePath('/admin'),
  tooltip: t('header.admin_dashboard'),
}, {
  icon: 'i-lucide-tags',
  to: localePath('/admin/tags'),
  tooltip: t('header.admin_tags'),
}, {
  icon: 'i-lucide-book-image',
  to: localePath('/admin/albums'),
  tooltip: t('header.admin_albums'),
}, {
  icon: 'i-lucide-upload',
  to: localePath('/admin/upload'),
  tooltip: t('header.admin_upload'),
}, {
  icon: 'i-lucide-sliders-horizontal',
  to: localePath('/admin/config'),
  tooltip: t('header.admin_config'),
}])
</script>

<template>
  <Header
    :links="links"
    :show-logout="true"
  />
  <div class="pb-16 max-w-full w-full overflow-x-clip md:pb-0">
    <slot />
  </div>
</template>
