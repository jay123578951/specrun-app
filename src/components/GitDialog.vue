<script setup lang="ts">
import { onMounted, ref, useId } from 'vue'

defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()

const dialog = ref<HTMLDialogElement>()
const titleId = useId()

onMounted(() => dialog.value?.showModal())

function close(): void {
  dialog.value?.close()
}

defineExpose({ close })
</script>

<template>
  <dialog
    ref="dialog"
    class="app-dialog pointer-events-auto m-auto max-h-[min(760px,calc(100vh-64px))] max-w-none w-[min(640px,calc(100vw-48px))] border-0 rounded-dialog bg-dialog p-0 text-text shadow-[var(--sr-shadow-dialog)]"
    :aria-labelledby="titleId"
    @keydown.stop
    @pointerdown.self.prevent="close"
    @close="emit('close')"
  >
    <div class="min-h-0 min-w-0 flex flex-1 flex-col px-[20px] pt-[18px] outline-none" :class="$slots.footer ? '' : 'pb-[18px]'" tabindex="-1">
      <header class="mb-[12px] flex shrink-0 items-center justify-between">
        <h2 :id="titleId" class="text-ui-dialog font-semibold">
          {{ title }}
        </h2>
        <button type="button" class="icon-btn !h-[28px] !w-[28px] before:!-inset-[8px]" aria-label="Close" title="Close" autofocus @click="close">
          <span class="i-lucide-x h-[14px] w-[14px]" aria-hidden="true" />
        </button>
      </header>

      <div class="min-h-0 overflow-y-auto -m-[4px] p-[4px] scroll-py-[4px] [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin]">
        <slot />
      </div>

      <footer v-if="$slots.footer" class="mt-[12px] flex shrink-0 justify-end gap-[8px] pb-[18px] pt-[14px]">
        <slot name="footer" />
      </footer>
    </div>
  </dialog>
</template>
