// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2026-01-26',
  future: { compatibilityVersion: 4 },
  modules: [
    '@nuxthub/core',
    '@nuxtjs/color-mode',
    '@nuxt/fonts',
    '@nuxt/eslint',
    '@nuxtjs/i18n',
    '@pinia/nuxt',
    '@vueuse/nuxt',
    '@unocss/nuxt',
    '@nuxtjs/device',
    'nuxt-auth-utils',
  ],
  hub: {
    blob: {
      driver: 'cloudflare-r2',
      binding: 'BLOB',
    },
    db: {
      dialect: 'sqlite',
      driver: 'd1',
    },
  },
  nitro: {
    preset: 'cloudflare_module',
    cloudflare: {
      deployConfig: true,
      nodeCompat: true,
    },
    routeRules: {
      '/photos/**': {
        headers: {
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      },
    },
  },
  components: [
    {
      path: '~/components/ui',
      prefix: '',
      extensions: ['vue'],
    },
    {
      path: '~/components/inspira',
      prefix: '',
      extensions: ['vue'],
    },
    {
      path: '~/components/ui-pro',
      prefix: '',
      extensions: ['vue'],
    },
    '~/components',
  ],
  imports: {
    presets: [
      { from: 'vue-sonner', imports: ['toast'] },
    ],
  },
  css: [
    '@unocss/reset/tailwind.css',
    'vue-sonner/style.css',
  ],
  colorMode: {
    classSuffix: '',
  },
  experimental: {
    viewTransition: true,
  },
  runtimeConfig: {
    aiProvider: process.env.NUXT_AI_PROVIDER || process.env.AI_PROVIDER || '',
    openaiApiKey: process.env.NUXT_OPENAI_API_KEY || process.env.OPENAI_API_KEY || '',
    openaiBaseUrl: process.env.NUXT_OPENAI_BASE_URL || process.env.NUXT_OLLAMA_URL || process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
    openaiModel: process.env.NUXT_OPENAI_MODEL || process.env.OPENAI_MODEL || 'gpt-4o-mini',
    geminiApiKey: process.env.NUXT_GEMINI_API_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || '',
    geminiModel: process.env.NUXT_GEMINI_MODEL || process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    geminiBaseUrl: process.env.NUXT_GEMINI_BASE_URL || process.env.GEMINI_BASE_URL || '',
    workersAiModel: process.env.NUXT_WORKERS_AI_MODEL || process.env.WORKERS_AI_MODEL || '@cf/meta/llama-4-scout-17b-16e-instruct',
    public: {
      title: process.env.NUXT_PUBLIC_TITLE || 'Ciga photo gallery',
      description: process.env.NUXT_PUBLIC_DESCRIPTION,
      disable3DCardDefault: process.env.NUXT_PUBLIC_DISABLE_3D_CARD_DEFAULT,
    },
  },
  i18n: {
    locales: [
      { code: 'en', iso: 'en-US', file: 'en.yml' },
      { code: 'zh', iso: 'zh-CN', file: 'zh.yml' },
    ],
    defaultLocale: 'en',
  },
  devtools: { enabled: true },
  eslint: {
    config: {
      standalone: false,
      nuxt: {
        sortConfigKeys: true,
      },
    },
  },
  build: {
    transpile: [/@jsquash\//],
  },
  vite: {
    optimizeDeps: {
      exclude: ['@jsquash/avif', '@jsquash/jpeg', '@jsquash/png', '@jsquash/resize', '@jsquash/webp'],
      include: [
        '@lucide/vue',
        'clsx',
        'nuxt > @nuxt/devtools > @vue/devtools-core',
        'nuxt > @nuxt/devtools > @vue/devtools-kit',
        'nuxt > @nuxt/devtools > error-stack-parser-es',
        'nuxt > @nuxt/devtools > vite-plugin-vue-tracer/client/overlay',
        'reka-ui',
        'tailwind-merge',
        'vue-sonner',
      ],
    },
    worker: {
      format: 'es',
    },
    plugins: [
      {
        name: 'expose-theme',
        transform(src, id) {
          if (id.includes('unocss-preset-shadcn')) {
            return {
              code: `${src}\nexport { theme };\n`,
            }
          }
        },
      },
    ],
  },
})
