<script setup lang="ts">
const { theme } = useTheme(true)
const colorMode = useColorMode()
const isDark = computed(() => colorMode.value === 'dark')
const themeColor = computed(() => baseColors.find(c => c.name === theme.value)?.[isDark.value ? 'primaryDark' : 'primary'] || theme.value)

onPrehydrate(() => {
  const value = localStorage.getItem('shadcn-theme')
  const oldClass = Array.from(document.body.classList).filter(className => className.startsWith('theme-'))
  if (oldClass.length)
    document.body.classList.remove(...oldClass)
  document.body.classList.add(`theme-${value || 'blue'}`)
})

const config = useRuntimeConfig()
const { t, locale } = useI18n()
const title = config.public.title || t('title')
const description = config.public.description || t('description')

useHead({
  title,
  meta: [
    { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
    { key: 'theme-color', name: 'theme-color', content: themeColor.value },
    { name: 'description', content: description },
    { name: 'apple-mobile-web-app-capable', content: 'yes' },
    { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' },
    { name: 'apple-mobile-web-app-title', content: title },
    { name: 'mobile-web-app-capable', content: 'yes' },
  ],
  link: [
    { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
    { rel: 'apple-touch-icon', href: '/favicon.svg' },
    { rel: 'manifest', href: '/manifest.webmanifest' },
    { rel: 'alternate', type: 'application/rss+xml', title: `${title} RSS`, href: '/rss.xml' },
  ],
  htmlAttrs: {
    lang: () => locale.value,
  },
  bodyAttrs: {
    class: 'font-sans',
  },
})

useSeoMeta({
  title,
  ogTitle: title,
  description,
  ogDescription: description,
  ogSiteName: title,
  twitterCard: 'summary_large_image',
})
</script>

<template>
  <NuxtLoadingIndicator color="oklch(var(--primary))" />
  <div class="min-h-[100dvh] relative overflow-x-clip">
    <Sonner :visible-toasts="20" position="top-right" />
    <KeyboardShortcutsDialog />
    <TooltipProvider :delay-duration="0" disable-closing-trigger>
      <NuxtLayout>
        <NuxtPage />
      </NuxtLayout>
    </TooltipProvider>
  </div>
</template>
