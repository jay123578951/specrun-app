<script setup lang="ts">
import { computed } from 'vue'
import { useAppUpdateStore } from '../stores/app-update'

const appUpdate = useAppUpdateStore()

const row = computed(() => {
  switch (appUpdate.state.kind) {
    case 'available':
      return { label: `Update to ${appUpdate.state.version}`, icon: 'i-lucide-circle-arrow-up text-accent-bright' }
    case 'downloading':
      return { label: 'Downloading…', icon: 'i-lucide-loader-circle animate-spin' }
    case 'ready':
      return { label: 'Restart to update', icon: 'i-lucide-rotate-cw text-done' }
    case 'failed':
      return { label: 'Update failed', icon: 'i-lucide-triangle-alert text-error' }
    default:
      return null
  }
})

const downloading = computed(() => appUpdate.state.kind === 'downloading')

function activate(): void {
  if (appUpdate.state.kind === 'available')
    void appUpdate.update()
  else if (appUpdate.state.kind === 'ready')
    void appUpdate.restart()
  else if (appUpdate.state.kind === 'failed')
    void appUpdate.retry()
}
</script>

<template>
  <button
    v-if="row"
    type="button"
    class="side-action aria-disabled:cursor-default aria-disabled:active:bg-transparent aria-disabled:hover:bg-transparent aria-disabled:hover:text-text-3"
    :aria-disabled="downloading || undefined"
    :aria-describedby="appUpdate.downloadPercent === null ? undefined : 'app-update-percent'"
    @click="activate"
  >
    <span class="h-[16px] w-[16px] shrink-0" :class="row.icon" aria-hidden="true" />
    <span class="min-w-0 flex-1 truncate">{{ row.label }}</span>
    <span v-if="appUpdate.downloadPercent !== null" id="app-update-percent" class="shrink-0 tabular-nums" aria-hidden="true">{{ appUpdate.downloadPercent }}%</span>
    <span v-if="appUpdate.state.kind === 'failed'" class="shrink-0 text-text">Retry</span>
  </button>
</template>
