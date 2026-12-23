<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'

const props = defineProps<{
  items: readonly { id: string, missing: boolean }[]
  current: string | null
  /** id／aria-controls 的前綴，兩個面板各一組（''／'archived-'） */
  idPrefix: string
}>()

const emit = defineEmits<{ select: [id: string] }>()

const tablist = ref<HTMLElement>()

function currentTab(): HTMLElement | null {
  return tablist.value?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ?? null
}

function reveal(): void {
  currentTab()?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

onMounted(reveal)
watch([() => props.items, () => props.current], reveal, { flush: 'post' })

async function step(offset: number): Promise<void> {
  const next = props.items[props.items.findIndex(item => item.id === props.current) + offset]
  if (!next)
    return
  emit('select', next.id)
  await nextTick()
  currentTab()?.focus()
}
</script>

<template>
  <div
    ref="tablist"
    role="tablist"
    aria-label="Artifacts"
    class="min-w-0 flex flex-1 gap-[6px] overflow-x-auto [scrollbar-width:none] -mx-[4px] -my-[6px] scroll-px-[24px] px-[4px] py-[6px] max-[960px]:gap-[4px]"
    data-tauri-drag-region
    @keydown.left.exact.prevent="step(-1)"
    @keydown.right.exact.prevent="step(1)"
  >
    <button
      v-for="item in items"
      :id="`${idPrefix}tab-${item.id}`"
      :key="item.id"
      type="button"
      role="tab"
      class="tab-item"
      :class="item.id === current ? 'tab-current' : (item.missing ? 'tab-missing' : 'tab-existing')"
      :tabindex="item.id === current ? 0 : -1"
      :aria-selected="item.id === current"
      :aria-controls="`${idPrefix}panel-${item.id}`"
      @click="$emit('select', item.id)"
    >
      {{ item.id }}
    </button>
  </div>
</template>
