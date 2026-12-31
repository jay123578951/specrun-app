<script setup lang="ts">
import { computed, useId } from 'vue'
import { version } from '../../package.json'
import { useAppUpdateStore } from '../stores/app-update'

const appUpdate = useAppUpdateStore()

const titleId = useId()
const descriptionId = useId()

const card = computed(() => {
  switch (appUpdate.state.kind) {
    case 'available':
      return { title: 'New version', description: `Specrun ${appUpdate.state.version} is available`, action: 'Update', icon: 'i-lucide-circle-arrow-up text-accent-bright' }
    case 'downloading':
      return { title: 'Downloading…', description: 'You can keep working', action: null, icon: 'i-lucide-loader-circle animate-spin text-text-3' }
    case 'ready':
      return { title: 'Update ready', description: `Restart to use ${appUpdate.state.version}`, action: 'Restart', icon: 'i-lucide-rotate-cw text-done' }
    case 'failed':
      return { title: 'Update failed', description: `You're still on ${version}`, action: 'Retry', icon: 'i-lucide-triangle-alert text-error' }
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
  <div
    v-if="card"
    class="mx-[-2px] mb-[10px] flex flex-col items-start rounded-modal bg-update-card p-[14px] shadow-[var(--sr-shadow-update-card)] media-short:flex-row media-short:items-center media-short:gap-[8px] media-short:rounded-lg media-short:py-[7px] media-short:pl-[12px] media-short:pr-[7px]"
  >
    <span class="mb-[10px] h-[32px] w-[32px] flex shrink-0 items-center justify-center rounded-[9px] bg-update-icon media-short:mb-0 media-short:h-[16px] media-short:w-[16px] media-short:bg-transparent" aria-hidden="true">
      <span class="h-[17px] w-[17px] media-short:h-[16px] media-short:w-[16px]" :class="card.icon" />
    </span>
    <p :id="titleId" class="text-ui-count text-text font-semibold leading-[1.45] media-short:flex-1 media-short:whitespace-nowrap media-short:text-ui-sm">
      {{ card.title }}
    </p>
    <p :id="descriptionId" class="text-ui-menu text-text-3 leading-[1.5] media-short:hidden">
      {{ card.description }}
    </p>
    <button
      type="button"
      class="relative mt-[12px] h-[32px] w-full shrink-0 overflow-hidden rounded-full text-center text-ui-sm font-semibold transition-[background-color,transform] duration-150 ease-[var(--sr-ease-out)] kbd-focus media-short:mt-0 media-short:h-[28px] media-short:w-auto media-short:min-w-[58px] media-short:px-[10px] media-short:text-ui-menu"
      :class="downloading ? 'cursor-default bg-update-progress text-text-2 tabular-nums' : 'bg-update-action text-text hover:bg-update-action-hover active:bg-update-action-active active:scale-[0.98]'"
      :aria-disabled="downloading || undefined"
      :aria-labelledby="downloading ? titleId : undefined"
      :aria-describedby="downloading ? descriptionId : `${titleId} ${descriptionId}`"
      @click="activate"
    >
      <template v-if="appUpdate.downloadPercent !== null">
        <span class="absolute inset-y-0 left-0 bg-update-progress-fill" :style="{ width: `${appUpdate.downloadPercent}%` }" data-fill aria-hidden="true" />
        <span class="relative" aria-hidden="true">{{ appUpdate.downloadPercent }}%</span>
      </template>
      <template v-else>
        {{ card.action }}
      </template>
    </button>
  </div>
</template>
