export interface InfiniteState {
  photos: Ref<IPhoto[]>
  hasMore: Ref<boolean>
}

export const usePhotosStore = defineStore('photos', () => {
  const photosStore = shallowRef<Map<string, InfiniteState>>(new Map())

  function updatePhoto(photo: IPhoto) {
    photosStore.value.forEach((state) => {
      const index = state.photos.value.findIndex(p => p.id === photo.id)
      if (index !== -1) {
        state.photos.value[index] = { ...state.photos.value[index], ...photo }
      }
    })
  }

  function removePhoto(id: string) {
    photosStore.value.forEach((state) => {
      state.photos.value = state.photos.value.filter(p => p.id !== id)
    })
  }

  return {
    photosStore,
    updatePhoto,
    removePhoto,
  }
})
