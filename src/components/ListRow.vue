<script setup lang="ts">
import { computed, useId, useSlots } from 'vue'
import { splitName } from '../utils/split-name'

const props = defineProps<{
  name: string
  current: boolean
  muted?: boolean
  summary?: string | null
  actionsPinned?: boolean
}>()

const emit = defineEmits<{ toggle: [] }>()

defineSlots<{
  icon?: () => unknown
  name?: () => unknown
  actions?: () => unknown
  tag?: () => unknown
  number?: () => unknown
  time?: () => unknown
}>()

const id = useId()
const parts = computed(() => splitName(props.name))
const slots = useSlots()
const describedBy = computed(() => [
  slots.icon && `${id}-icon`,
  `${id}-meta`,
  props.summary && `${id}-summary`,
].filter(Boolean).join(' '))
</script>

<template>
  <article
    class="group flex select-none items-start gap-[12px] rounded-row px-[12px] py-[11px] transition-[background-color] duration-120 kbd-focus"
    :class="current ? 'bg-selected' : 'hover:bg-row-hover'"
    role="button"
    tabindex="0"
    :aria-current="current ? 'true' : undefined"
    :aria-label="`${current ? 'Collapse' : 'Open'} ${name}`"
    :aria-describedby="describedBy"
    @click="emit('toggle')"
    @keydown.enter.self.prevent="emit('toggle')"
    @keydown.space.self.prevent="emit('toggle')"
  >
    <span v-if="$slots.icon" :id="`${id}-icon`" class="grid h-[24px] w-[18px] shrink-0 place-items-center">
      <slot name="icon" />
    </span>

    <div class="min-w-0 flex-1">
      <div class="h-[24px] flex items-center gap-[8px]">
        <h3
          class="min-w-0 flex overflow-hidden whitespace-nowrap text-ui-name font-medium"
          :class="muted ? 'text-text-2' : 'text-text'"
          :title="name"
        >
          <span class="truncate"><slot name="name">{{ parts.head }}</slot></span>
          <span v-if="!$slots.name && parts.tail" class="shrink-0">{{ parts.tail }}</span>
        </h3>

        <span
          v-if="$slots.actions"
          class="wide-only inline-flex shrink-0 gap-[5px] transition-opacity duration-150 ease-[var(--sr-ease-out)]"
          :class="actionsPinned ? 'opacity-100' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'"
          @click.stop
        >
          <slot name="actions" />
        </span>

        <span
          v-if="$slots.tag"
          class="[--sr-control:var(--sr-control-tag)] wide-only max-w-1/2 shrink-0 truncate rounded-full bg-control px-[9px] py-[1px] text-ui-tag text-text-2 leading-[1.5]"
        >
          <slot name="tag" />
        </span>
      </div>

      <p
        v-if="summary"
        :id="`${id}-summary`"
        class="mt-[1px] truncate text-ui-note leading-[1.5]"
        :class="current ? 'text-text-2' : 'text-text-3'"
      >
        {{ summary }}
      </p>
    </div>

    <span
      :id="`${id}-meta`"
      class="flex shrink-0 gap-[18px] whitespace-nowrap text-ui-sm leading-[24px] tabular-nums"
      :class="current ? 'text-text-2' : 'text-text-3'"
    >
      <span v-if="$slots.number"><slot name="number" /></span>
      <span v-if="$slots.time" class="wide-only min-w-[62px] text-right"><slot name="time" /></span>
    </span>
  </article>
</template>
