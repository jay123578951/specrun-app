<script setup lang="ts">
import type { Step } from '../api/ask/types'
import { computed } from 'vue'

const props = defineProps<{ steps: Step[], recent?: number }>()

const KINDS: Record<Step['kind'], { icon: string, verb: string }> = {
  read: { icon: 'i-lucide-file-text', verb: 'Read' },
  search: { icon: 'i-lucide-search', verb: 'Searched' },
  other: { icon: 'i-lucide-square-terminal', verb: 'Ran' },
}

const shown = computed(() => props.steps
  .map((step, index) => ({ ...step, ...KINDS[step.kind], index }))
  .slice(props.recent ? -props.recent : 0))
</script>

<template>
  <ol class="grid gap-[5px]" data-test="steps">
    <li
      v-for="step in shown"
      :key="step.index"
      class="min-w-0 flex items-center gap-[8px] transition-opacity duration-200"
      :class="recent && step.index < steps.length - 1 ? 'opacity-80' : ''"
    >
      <span class="h-[14px] w-[14px] shrink-0 text-ring-muted" :class="step.icon" aria-hidden="true" />
      <span class="shrink-0">{{ step.verb }}</span>
      <span v-if="step.project" class="max-w-1/3 shrink-0 truncate text-text-2 font-medium" :title="step.project">{{ step.project }}</span>
      <span
        class="min-w-0 truncate"
        :class="{ 'text-text': recent && step.index === steps.length - 1, 'font-mono': step.kind === 'other' }"
        :title="step.label"
      >{{ step.label }}</span>
    </li>
  </ol>
</template>
