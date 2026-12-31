<script setup lang="ts">
import type { ProjectPage } from '../stores/view'
import { usePageCountsStore } from '../stores/page-counts'
import { useViewStore } from '../stores/view'

defineProps<{ belowConfirm?: boolean }>()

const PAGES: { value: ProjectPage, label: string }[] = [
  { value: 'changes', label: 'Changes' },
  { value: 'specs', label: 'Specs' },
  { value: 'archived', label: 'Archived' },
  { value: 'roadmap', label: 'Roadmap' },
]

const view = useViewStore()
const pageCounts = usePageCountsStore()
</script>

<template>
  <div role="group" aria-label="Pages" class="grid gap-[2px] pl-[30px]">
    <button
      v-for="(page, index) in PAGES"
      :key="page.value"
      type="button"
      class="group page-item before:pointer-events-none before:absolute before:left-[-12.5px] before:box-content before:w-[11.5px] before:border-b before:border-l before:border-side-branch before:rounded-bl before:content-[''] before:[-webkit-mask:linear-gradient(transparent,#000_55%)] before:[mask:linear-gradient(transparent,#000_55%)]"
      :class="[
        page.value === view.currentView
          ? 'bg-side-selected text-text'
          : 'text-text-3 hover:bg-side-hover hover:text-text active:bg-panel',
        index > 0
          ? 'before:top-[-18px] before:h-[35.5px]'
          : belowConfirm ? 'before:top-[-3px] before:h-[20.5px]' : 'before:top-[-11px] before:h-[28.5px]',
      ]"
      :aria-current="page.value === view.currentView ? 'page' : undefined"
      @click="view.show(page.value)"
    >
      <span class="flex-1">{{ page.label }}</span>
      <span
        class="text-ui-tag tabular-nums"
        :class="page.value === view.currentView ? 'text-text-2' : 'text-side-quiet group-hover:text-text-3'"
      >{{ pageCounts.counts[page.value] }}</span>
    </button>
  </div>
</template>
