<script setup lang="ts">
import { ref } from 'vue'
import { useContentFade } from '../utils/content-fade'
import CopyNameButton from './CopyNameButton.vue'

const props = defineProps<{
  collapseLabel: string
  identityKey: string
  contentKey: string
  name: string
  copyLabel: string
  stale?: boolean
}>()

defineEmits<{ collapse: [] }>()

defineSlots<{
  tabs?: () => unknown
  name?: () => unknown
  status?: () => unknown
  default?: () => unknown
}>()

const scroller = ref<HTMLElement>()

const fade = useContentFade(scroller, () => ({ identity: props.identityKey, content: props.contentKey }))
</script>

<template>
  <section class="flex flex-col overflow-hidden rounded-lg bg-panel" aria-label="Detail">
    <header class="flex shrink-0 items-center gap-[12px] px-[36px] pb-[10px] pt-[23px] max-[960px]:gap-[9px] max-[960px]:px-[20px]" data-tauri-drag-region>
      <button
        type="button"
        class="icon-btn"
        :aria-label="`Collapse ${collapseLabel} (Esc)`"
        title="Collapse (Esc)"
        @click="$emit('collapse')"
      >
        <span class="i-lucide-chevrons-right h-[16px] w-[16px]" aria-hidden="true" />
      </button>

      <slot name="tabs" />

      <div class="ml-auto flex shrink-0 items-center gap-[12px] max-[960px]:gap-[9px]" data-tauri-drag-region>
        <CopyNameButton :key="identityKey" :name="name" :label="copyLabel" class="[&>span]:h-[16px] [&>span]:w-[16px]" />
      </div>
    </header>

    <div
      ref="scroller"
      class="min-h-0 flex-1 overflow-y-auto px-[36px] pb-[72px] pt-[26px] [mask-image:linear-gradient(transparent,#000_18px)] [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin] max-[960px]:px-[24px] max-[960px]:pt-[20px]"
      :class="fade"
    >
      <div class="mx-auto max-w-[680px]">
        <h2 class="text-pretty text-ui-detail text-text font-semibold leading-[1.28] tracking-[-0.018em] [overflow-wrap:anywhere] max-[960px]:text-ui-detail-sm">
          <slot name="name">
            {{ name }}
          </slot>
        </h2>

        <div class="mb-[32px] mt-[11px] flex flex-wrap items-center gap-x-[18px] gap-y-[6px] text-ui-sm text-text-3 leading-[1.5] tabular-nums max-[960px]:mb-[24px]" data-status>
          <slot name="status" />
          <span v-if="stale" title="The last refresh did not complete. Showing the content loaded earlier.">Not refreshed</span>
        </div>

        <slot />
      </div>
    </div>
  </section>
</template>
