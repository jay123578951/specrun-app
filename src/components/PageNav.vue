<script setup lang="ts">
import type { ProjectPage } from '../stores/view'
import { usePageCountsStore } from '../stores/page-counts'
import { useViewStore } from '../stores/view'

const PAGES: { value: ProjectPage, label: string, icon: string }[] = [
  { value: 'changes', label: 'Changes', icon: 'i-lucide-git-pull-request-arrow' },
  { value: 'specs', label: 'Specs', icon: 'i-lucide-file-text' },
  { value: 'archived', label: 'Archived', icon: 'i-lucide-archive' },
  { value: 'roadmap', label: 'Roadmap', icon: 'i-lucide-route' },
]

const view = useViewStore()
const pageCounts = usePageCountsStore()
</script>

<template>
  <div role="group" aria-label="Pages" class="grid gap-[1px]">
    <button
      v-for="page in PAGES"
      :key="page.value"
      type="button"
      class="page-item"
      :class="page.value === view.currentView
        ? 'bg-side-selected text-text'
        : 'text-text-3 hover:bg-side-hover hover:text-text active:bg-panel'"
      :aria-current="page.value === view.currentView ? 'page' : undefined"
      @click="view.show(page.value)"
    >
      <span class="h-[15px] w-[15px] shrink-0" :class="page.icon" aria-hidden="true" />
      <span class="flex-1">{{ page.label }}</span>
      <span class="text-ui-tag tabular-nums">{{ pageCounts.counts[page.value] }}</span>
    </button>
  </div>
</template>
