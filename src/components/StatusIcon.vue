<script setup lang="ts">
import { computed } from 'vue'

type Shape = 'empty' | 'todo' | 'part' | 'done'
type Kind = 'active' | 'parked' | 'archived' | 'unpushed'

const props = defineProps<
  | { kind: 'blocked', completed?: undefined, total?: undefined }
  | { kind?: Kind, completed: number, total: number }
>()

const TONES: Record<Kind, Record<Shape, string>> = {
  active: { empty: 'text-ring', todo: 'text-ring', part: 'text-progress', done: 'text-done' },
  parked: { empty: 'text-ring', todo: 'text-ring', part: 'text-ring-muted', done: 'text-ring-done-old' },
  archived: { empty: 'text-ring', todo: 'text-attention', part: 'text-attention', done: 'text-ring-done-old' },
  unpushed: { empty: 'text-ring', todo: 'text-attention', part: 'text-attention', done: 'text-done' },
}

const PIE_RADIUS = 2.1
const PIE_LENGTH = 2 * Math.PI * PIE_RADIUS

function shapeOf(completed: number, total: number): Shape {
  if (total <= 0)
    return 'empty'
  if (completed >= total)
    return 'done'
  return completed > 0 ? 'part' : 'todo'
}

const icon = computed(() => {
  if (props.kind === 'blocked')
    return { shape: 'blocked' as const, tone: 'text-attention', filled: 0 }
  const shape = shapeOf(props.completed, props.total)
  return {
    shape,
    tone: TONES[props.kind ?? 'active'][shape],
    filled: shape === 'part' ? props.completed / props.total : 0,
  }
})
</script>

<template>
  <svg
    class="block shrink-0"
    :class="icon.tone"
    :data-shape="icon.shape"
    width="18"
    height="18"
    viewBox="0 0 18 18"
    fill="none"
    :role="icon.shape === 'blocked' ? 'img' : undefined"
    :aria-label="icon.shape === 'blocked' ? 'Blocked' : undefined"
    :aria-hidden="icon.shape === 'blocked' ? undefined : 'true'"
  >
    <template v-if="icon.shape === 'blocked'">
      <title>Blocked</title>
      <circle cx="9" cy="9" r="7.5" fill="currentColor" />
      <rect class="text-ring-bar" x="5" y="8" width="8" height="2" rx="1" fill="currentColor" />
    </template>

    <template v-else-if="icon.shape === 'done'">
      <circle cx="9" cy="9" r="7.25" fill="currentColor" />
      <path
        :class="icon.tone === 'text-done' ? 'text-ring-tick' : 'text-ring-tick-old'"
        d="M5.8 9.2l2.2 2.2 4.2-4.6"
        stroke="currentColor"
        stroke-width="2.1"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </template>

    <template v-else>
      <circle
        cx="9"
        cy="9"
        r="6.25"
        stroke="currentColor"
        stroke-width="1.6"
        :stroke-dasharray="icon.shape === 'empty' ? '2.2 2.71' : undefined"
      />
      <circle
        data-pie
        class="[transition-property:stroke-dasharray] duration-300 ease-[var(--sr-ease-out)] motion-reduce:transition-none"
        cx="9"
        cy="9"
        :r="PIE_RADIUS"
        stroke="currentColor"
        :stroke-width="PIE_RADIUS * 2"
        :stroke-dasharray="`${icon.filled * PIE_LENGTH} ${PIE_LENGTH}`"
        transform="rotate(-90 9 9)"
      />
    </template>
  </svg>
</template>
