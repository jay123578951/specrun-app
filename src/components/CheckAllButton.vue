<script setup lang="ts">
import { computed } from 'vue'
import { useDetailStore } from '../stores/detail'

const detail = useDetailStore()

const writing = computed(() => detail.pendingTaskLines.length > 0)
const disabled = computed(() => writing.value || !detail.hasUncheckedTasks)
const title = computed(() => {
  if (writing.value)
    return 'Waiting for the current task update'
  return detail.hasUncheckedTasks ? 'Mark every remaining task as done' : 'Every task is already checked'
})

function checkAll(): void {
  if (!disabled.value)
    void detail.checkAllTasks()
}
</script>

<template>
  <button
    type="button"
    class="btn-sm h-[32px] shrink-0 whitespace-nowrap max-[960px]:w-[32px] max-[960px]:px-0"
    :class="disabled ? 'cursor-not-allowed opacity-55 hover:bg-control hover:text-text-2 active:bg-control' : ''"
    :aria-disabled="disabled"
    :aria-busy="writing"
    aria-label="Check all"
    :title="title"
    @click="checkAll()"
  >
    <span class="i-lucide-list-checks h-[16px] w-[16px]" aria-hidden="true" />
    <span class="max-[960px]:hidden">Check all</span>
  </button>
</template>
