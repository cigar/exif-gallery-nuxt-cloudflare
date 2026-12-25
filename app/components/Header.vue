<script setup lang="ts">
const {
  showAdmin = false,
  showLogout = false,
} = defineProps<{
  links: { icon: string, to: string, tooltip: string }[]
  showAdmin?: boolean
  showLogout?: boolean
}>()

const config = useRuntimeConfig()
const { path } = toRefs(useRoute())
const localePath = useLocalePath()

const disconnect = ref(false)
const { loggedIn, clear } = useUserSession()

async function clearSession() {
  disconnect.value = true
  await clear().finally(() => disconnect.value = false)
  navigateTo(localePath('/admin/login'))
}

const route = useRoute()

const idle = useState('p-idle', () => true)
const showSortButton = ref(false)
const showSearchButton = ref(false)
const fullscreen = ref(false)
watch(() => route.name, (routeName) => {
  const name = String(routeName).split('_')[0]
  showSortButton.value = !!name && ['index', 'grid', 'admin'].includes(name)
  showSearchButton.value = !!name && ['index', 'grid'].includes(name)
  fullscreen.value = !!name && ['p-id'].includes(name)
}, { immediate: true })
</script>

<template>
  <header
    class="px-3 border-b border-border/40 bg-background/85 flex h-12 w-full transition-transform duration-300 items-center top-0 justify-between z-50 backdrop-blur-md sm:px-4"
    :class="fullscreen ? (idle ? 'fixed -translate-y-full op-0 pointer-events-none' : 'fixed translate-y-0 op-100') : 'sticky'"
  >
    <!-- 左侧：Logo + 标题 + 搜索 -->
    <nav class="flex gap-1.5 min-w-0 items-center md:flex-1 sm:gap-2">
      <NuxtLinkLocale to="/" class="font-medium flex shrink-0 items-center">
        <Logo class="text-primary op-80 size-6" />
      </NuxtLinkLocale>
      <NuxtLinkLocale to="/" class="font-medium max-w-36 min-w-0 truncate lt-sm:text-sm sm:max-w-none">
        {{ config.public.title || $t('title') }}
      </NuxtLinkLocale>
      <HeaderSearchButton v-if="showSearchButton" />
    </nav>

    <!-- 中间：桌面端导航链接（移动端移至底部 Bottom Tab Bar，避免顶栏挤压） -->
    <nav class="flex-1 gap-1 min-w-0 hidden items-center justify-center md:flex">
      <TooltipIconButton
        v-for="link in links"
        :key="link.to"
        :label="link.tooltip"
      >
        <NuxtLink
          :to="link.to"
          class="text-sm font-medium px-3.5 text-center rounded-md flex h-8 transition-colors items-center justify-center data-[active=true]:text-primary hover:text-primary data-[active=true]:bg-muted"
          :data-active="path === link.to"
        >
          <div :class="link.icon" />
        </NuxtLink>
      </TooltipIconButton>
    </nav>

    <!-- 右侧：操作区 -->
    <nav class="flex shrink-0 gap-0.5 items-center md:flex-1 sm:gap-1 md:justify-end">
      <a href="/rss.xml" target="_blank" rel="noopener noreferrer" class="hidden sm:inline-flex">
        <TooltipIconButton :label="$t('header.rss')" icon="i-lucide-rss op-50" variant="ghost" size="icon" />
      </a>
      <a href="https://github.com/cigar/exif-gallery-nuxt-cloudflare" target="_blank" rel="noopener noreferrer" class="hidden sm:inline-flex">
        <TooltipIconButton :label="$t('header.github')" icon="i-lucide-github op-50" variant="ghost" size="icon" />
      </a>
      <NuxtLinkLocale v-if="showAdmin" to="/admin">
        <TooltipIconButton :label="$t('header.admin')" icon="i-lucide-layout-dashboard op-50" variant="ghost" size="icon" />
      </NuxtLinkLocale>
      <TooltipIconButton
        v-if="showLogout && loggedIn"
        :loading="disconnect"
        :label="$t('header.logout')"
        icon="i-lucide-log-out text-destructive"
        variant="ghost"
        size="icon"
        @click="clearSession()"
      />
      <HeaderSortMenu v-if="showSortButton" />
      <ThemePopover class="flex-shrink-0" />
    </nav>
  </header>

  <!-- 移动端原生风格底部固定导航栏（带激活胶囊高亮 + iPhone 安全区） -->
  <nav
    v-if="!fullscreen && links.length > 0"
    class="pb-[env(safe-area-inset-bottom)] border-t border-border/50 bg-background/90 flex w-full inset-x-0 bottom-0 fixed z-50 backdrop-blur-md md:hidden"
  >
    <NuxtLink
      v-for="link in links"
      :key="`mobile-${link.to}`"
      :to="link.to"
      class="group text-muted-foreground px-1 py-1.5 flex flex-1 flex-col gap-0.5 min-w-0 transition-colors items-center justify-center touch-manipulation data-[active=true]:text-primary"
      :data-active="path === link.to"
    >
      <span
        class="px-3.5 py-1 rounded-full flex transition-colors items-center justify-center"
        :class="path === link.to ? 'bg-primary/12 text-primary' : ''"
      >
        <div :class="link.icon" class="size-4.5" />
      </span>
      <span class="text-[10px] leading-tight font-medium max-w-full truncate">
        {{ link.tooltip }}
      </span>
    </NuxtLink>
  </nav>
</template>
