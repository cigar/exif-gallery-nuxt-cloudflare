<script setup lang="ts">
const open = ref(false)
const { loggedIn } = useUserSession()

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement))
    return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

function handleKeydown(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey || isEditableTarget(event.target))
    return

  if (event.key === '?' || (event.shiftKey && event.key === '/')) {
    event.preventDefault()
    open.value = !open.value
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle class="flex gap-2 items-center">
          <div class="i-lucide-keyboard size-5" />
          <span>{{ $t('shortcuts.title') }}</span>
        </DialogTitle>
        <DialogDescription>
          {{ $t('shortcuts.desc') }}
        </DialogDescription>
      </DialogHeader>
      <div class="text-sm py-2 flex flex-col gap-2">
        <div class="py-1 flex items-center justify-between">
          <span>{{ $t('shortcuts.nav_photos') }}</span>
          <kbd class="text-xs font-mono px-2 py-0.5 border rounded bg-muted">← / →</kbd>
        </div>
        <div class="py-1 flex items-center justify-between">
          <span>{{ $t('shortcuts.open_help') }}</span>
          <kbd class="text-xs font-mono px-2 py-0.5 border rounded bg-muted">?</kbd>
        </div>
        <template v-if="loggedIn">
          <div class="text-xs text-muted-foreground font-medium pt-2 border-t">
            {{ $t('shortcuts.admin_section') }}
          </div>
          <div class="py-1 flex items-center justify-between">
            <span>{{ $t('shortcuts.edit_current') }}</span>
            <kbd class="text-xs font-mono px-2 py-0.5 border rounded bg-muted">E</kbd>
          </div>
          <div class="py-1 flex items-center justify-between">
            <span>{{ $t('shortcuts.favorite_current') }}</span>
            <kbd class="text-xs font-mono px-2 py-0.5 border rounded bg-muted">F</kbd>
          </div>
          <div class="py-1 flex items-center justify-between">
            <span>{{ $t('shortcuts.save_edit') }}</span>
            <kbd class="text-xs font-mono px-2 py-0.5 border rounded bg-muted">⌘/Ctrl + S</kbd>
          </div>
          <div class="py-1 flex items-center justify-between">
            <span>{{ $t('shortcuts.shift_select') }}</span>
            <kbd class="text-xs font-mono px-2 py-0.5 border rounded bg-muted">Shift + Click</kbd>
          </div>
          <div class="py-1 flex items-center justify-between">
            <span>{{ $t('shortcuts.exit_batch') }}</span>
            <kbd class="text-xs font-mono px-2 py-0.5 border rounded bg-muted">Esc</kbd>
          </div>
        </template>
      </div>
    </DialogContent>
  </Dialog>
</template>
