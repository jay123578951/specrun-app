<script setup lang="ts">
import { onMounted, ref, useId } from 'vue'
import { useCopied } from '../utils/copied'

const props = defineProps<{
  title: string
  detail: string
  reason?: string
  project?: string
  branch?: string
  copyText: string
}>()
const emit = defineEmits<{ close: [] }>()

const { title, detail, reason, project, branch, copyText } = { ...props }
const context = [project, branch].filter(Boolean).join(' · ')

const dialog = ref<HTMLDialogElement>()
const titleId = useId()
const { copied, copy } = useCopied()

onMounted(() => dialog.value?.showModal())

// 一律經由原生 close()：瀏覽器在這一步把焦點還給開啟前的元素
function close(): void {
  dialog.value?.close()
}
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
    <!-- tabindex -1：點到沒有控制項的地方時焦點留在彈窗內，keydown 才攔得到 -->
    <div class="min-h-0 min-w-0 flex flex-1 flex-col px-[20px] pb-[16px] pt-[18px] outline-none" tabindex="-1">
      <header class="flex shrink-0 items-center gap-[12px]">
        <h2 :id="titleId" class="text-ui-dialog font-semibold">
          {{ title.replace(/\.$/, '') }}
        </h2>
        <span v-if="context" class="min-w-0 truncate text-ui-note text-text-3">{{ context }}</span>
        <button type="button" class="icon-btn ml-auto" aria-label="Close" title="Close" autofocus @click="close">
          <span class="i-lucide-x h-[15px] w-[15px]" aria-hidden="true" />
        </button>
      </header>

      <p v-if="reason" class="mb-[12px] mt-[6px] shrink-0 text-ui-count text-text-2">
        {{ reason }}
      </p>

      <pre v-if="detail" class="kbd-focus min-h-0 overflow-auto whitespace-pre-wrap rounded-row bg-reason px-[14px] py-[12px] text-ui-sm text-text-2 leading-[1.6] font-mono [overflow-wrap:anywhere]" tabindex="0">{{ detail }}</pre>

      <footer class="btn-gap mt-[16px] flex shrink-0 justify-end">
        <button type="button" class="btn btn-ghost" data-test="close" @click="close">
          Close
        </button>
        <button type="button" class="btn" data-test="copy" @click="copy(copyText)">
          <span class="h-[14px] w-[14px]" :class="copied ? 'i-lucide-check text-done' : 'i-lucide-copy'" aria-hidden="true" />
          {{ copied ? 'Copied' : 'Copy' }}
        </button>
        <span class="sr-only" role="status">{{ copied ? 'Copied' : '' }}</span>
      </footer>
    </div>
  </dialog>
</template>
