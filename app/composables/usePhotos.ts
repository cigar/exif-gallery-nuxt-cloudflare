import type { SerializeObject } from 'nitropack'

export function usePhotosInfinite(params?: MaybeRef<{
  orderBy?: string
  order?: string
  tag?: string | string[]
  camera?: string
  lens?: string
  search?: string
  color?: string
  favorite?: boolean
  semantic?: boolean
  includeHidden?: boolean
  hidden?: boolean
  missingMeta?: boolean
}>, limit = 12): {
  photos: Ref<IPhoto[]>
  hasMore: Ref<boolean>
  loadMore: () => Promise<void>
  refresh: () => Promise<void>
  loading: Ref<boolean>
} {
  const pStore = usePhotosStore()
  const photosStore = pStore.photosStore
  const paramsValue = computed(() => toValue(params))
  const key = computed(() => JSON.stringify(paramsValue.value))

  function getOrCreateState(k: string): InfiniteState {
    if (!photosStore.has(k)) {
      photosStore.set(k, {
        photos: ref([]),
        hasMore: ref(true),
      })
    }
    return photosStore.get(k)!
  }

  // 当前 state，使用 shallowRef 避免深度响应
  const state = shallowRef<InfiniteState>(getOrCreateState(key.value))

  // loading 不在 store 中，避免 SSR 状态污染
  const loading = ref(false)
  const error = ref()

  const loadMore = async () => {
    if (loading.value || !state.value.hasMore.value)
      return

    error.value = undefined

    try {
      loading.value = true
      const currentParams = paramsValue.value
      if (currentParams?.semantic && currentParams?.search?.trim()) {
        const response = await $fetch<{
          data: SerializeObject<APIDataPhoto>[]
          mode: string
        }>('/api/ai/search', {
          method: 'POST',
          body: {
            query: currentParams.search.trim(),
            limit: Math.max(limit, 24),
          },
        })
        state.value.hasMore.value = false
        state.value.photos.value = response.data.map(deserializePhoto)
      }
      else {
        const response = await $fetch('/api/photos', {
          params: {
            ...currentParams,
            limit,
            offset: state.value.photos.value.length,
          },
        })

        state.value.hasMore.value = response.hasMore
        state.value.photos.value.push(...response.data.map(deserializePhoto))
      }
    }
    catch (err: unknown) {
      console.error(err)
      const message = err instanceof Error ? err.message : 'Failed to get photos'
      toast.error('An error occurred', { description: message })
    }
    finally {
      loading.value = false
    }
  }

  const refresh = async () => {
    if (loading.value)
      return

    error.value = undefined
    try {
      loading.value = true
      const currentParams = paramsValue.value
      if (currentParams?.semantic && currentParams?.search?.trim()) {
        const response = await $fetch<{
          data: SerializeObject<APIDataPhoto>[]
          mode: string
        }>('/api/ai/search', {
          method: 'POST',
          body: {
            query: currentParams.search.trim(),
            limit: Math.max(limit, 24),
          },
        })
        state.value.hasMore.value = false
        state.value.photos.value = response.data.map(deserializePhoto)
      }
      else {
        const response = await $fetch('/api/photos', {
          params: {
            ...currentParams,
            limit,
            offset: 0,
          },
        })
        state.value.hasMore.value = response.hasMore
        state.value.photos.value = response.data.map(deserializePhoto)
      }
    }
    catch (err: unknown) {
      console.error(err)
      const message = err instanceof Error ? err.message : 'Failed to refresh photos'
      toast.error('An error occurred', { description: message })
    }
    finally {
      loading.value = false
    }
  }

  // 监听 key 变化（排序或筛选变化），切换 state 并加载数据
  watch(key, (newKey) => {
    state.value = getOrCreateState(newKey)
    if (state.value.photos.value.length === 0)
      loadMore()
  })

  return {
    photos: computed({
      get: () => state.value.photos.value,
      set: (v) => { state.value.photos.value = v },
    }),
    hasMore: computed({
      get: () => state.value.hasMore.value,
      set: (v) => { state.value.hasMore.value = v },
    }),
    loadMore,
    refresh,
    loading,
  }
}

export function usePhoto(id: MaybeRef<string>) {
  const photo = ref<IPhoto | null>(null)
  const loading = ref(false)

  async function fetchPhoto() {
    if (loading.value || !toValue(id))
      return
    try {
      loading.value = true
      const response = await $fetch(`/api/photos/${toValue(id) as ':id'}`, {
        method: 'get',
      })
      photo.value = deserializePhoto(response)
    }
    catch (err: unknown) {
      console.error(err)
      const message = err instanceof Error ? err.message : 'Failed to get photo'
      toast.error('An error occurred', { description: message })
    }
    finally {
      loading.value = false
    }
  }

  watch(() => toValue(id), () => {
    fetchPhoto()
  }, { immediate: true })

  return {
    photo,
    loading,
    refresh: fetchPhoto,
  }
}

export function useDeletePhoto() {
  const { t } = useI18n()
  const pStore = usePhotosStore()
  const deletingPhoto = ref<string>()
  async function deletePhoto(id: string, options?: { silent?: boolean }): Promise<boolean> {
    deletingPhoto.value = id
    try {
      await $fetch(`/api/photos/${id}`, { method: 'DELETE' })
      pStore.removePhoto(id)
      if (!options?.silent) {
        toast.success(t('toast.delete_success'))
      }
      return true
    }
    catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Please try again'
      if (!options?.silent) {
        toast.error(t('toast.delete_failed'), { description: message })
      }
      return false
    }
    finally {
      deletingPhoto.value = ''
    }
  }
  return { deletingPhoto, deletePhoto }
}
