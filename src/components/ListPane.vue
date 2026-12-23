<script setup lang="ts">
import { computed } from 'vue'
import { useProjectsStore } from '../stores/projects'

defineProps<{
  title: string
  count?: number
  busy: boolean
  narrow: boolean
}>()

defineEmits<{ refresh: [] }>()

const projects = useProjectsStore()
const noProject = computed(() => projects.loaded && !projects.hasProject)

const PADDING_MOTION = 'transition-[padding] duration-280 ease-[var(--sr-ease-drawer)] motion-reduce:transition-none'
</script>

<template>
  <main class="h-full flex flex-col overflow-hidden rounded-lg bg-panel" :data-narrow="narrow ? '' : undefined">
    <header
      v-if="!noProject"
      class="flex shrink-0 items-center justify-between gap-[12px] pb-[7px] pt-[23px]"
      :class="[PADDING_MOTION, narrow
        ? 'pl-[18px] pr-[24px] max-[960px]:pl-[14px] max-[960px]:pr-[20px]'
        : 'pl-[38px] pr-[44px] max-[960px]:pl-[26px] max-[960px]:pr-[32px]']"
      data-tauri-drag-region
    >
      <div class="min-w-0 flex items-baseline gap-[9px] pl-[6px]" data-tauri-drag-region>
        <h1 class="truncate text-ui-page text-text font-semibold leading-[32px]">
          {{ title }}
        </h1>
        <span v-if="count !== undefined" class="text-ui-count text-text-3 leading-[32px] tabular-nums">{{ count }}</span>
      </div>

      <button
        type="button"
        class="icon-btn disabled:!opacity-100"
        :disabled="busy"
        :aria-busy="busy"
        aria-label="Refresh"
        title="Refresh"
        @click="$emit('refresh')"
      >
        <span class="i-lucide-refresh-cw h-[16px] w-[16px]" :class="{ 'animate-spin': busy }" aria-hidden="true" />
      </button>
    </header>

    <div
      class="min-h-0 flex-1 overflow-y-auto pb-[44px] pt-[14px] [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin]"
      :class="[PADDING_MOTION, narrow ? 'px-[12px] max-[960px]:px-[8px]' : 'px-[32px] max-[960px]:px-[20px]']"
    >
      <slot />
    </div>
  </main>
</template>
