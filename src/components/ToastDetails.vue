<script setup lang="ts">
import type { Toast } from '../stores/changes'
import { onMounted, onUnmounted, ref, useId } from 'vue'
import { useProjectsStore } from '../stores/projects'
import { askClaudeText } from '../utils/ask-claude'

const props = defineProps<{ toast: Toast }>()
const emit = defineEmits<{ close: [] }>()

const COPIED_MS = 2500

const { message, detail = '' } = props.toast
const project = useProjectsStore().currentProject

const dialog = ref<HTMLDialogElement>()
const titleId = useId()
const copied = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

onMounted(() => dialog.value?.showModal())
onUnmounted(() => clearTimeout(timer))

// 一律經由原生 close()：瀏覽器在這一步把焦點還給開啟前的元素
function close(): void {
  dialog.value?.close()
}

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(askClaudeText({ message, detail, projectPath: project?.path }))
  }
  catch {
    return
  }
  copied.value = true
  clearTimeout(timer)
  timer = setTimeout(() => {
    copied.value = false
  }, COPIED_MS)
}
</script>

<template>
  <dialog
    ref="dialog"
    class="toast-dialog pointer-events-auto m-auto max-h-[min(760px,calc(100vh-64px))] max-w-none w-[min(640px,calc(100vw-48px))] border-0 rounded-dialog bg-dialog p-0 text-text shadow-[var(--sr-shadow-dialog)]"
    :aria-labelledby="titleId"
    @keydown.stop
    @pointerdown.self.prevent="close"
    @close="emit('close')"
  >
    <!-- tabindex -1：點到沒有控制項的地方時焦點留在彈窗內，keydown 才攔得到 -->
    <div class="min-h-0 min-w-0 flex flex-1 flex-col px-[20px] pb-[16px] pt-[18px] outline-none" tabindex="-1">
      <header class="flex shrink-0 items-center gap-[10px]">
        <h2 :id="titleId" class="text-ui-dialog font-semibold">
          {{ message.replace(/\.$/, '') }}
        </h2>
        <span v-if="project" class="min-w-0 truncate text-ui-note text-text-3">{{ project.name }}</span>
        <button type="button" class="icon-btn ml-auto" aria-label="Close" title="Close" autofocus @click="close">
          <span class="i-lucide-x h-[15px] w-[15px]" aria-hidden="true" />
        </button>
      </header>

      <pre class="kbd-focus min-h-0 overflow-auto whitespace-pre-wrap rounded-row bg-reason px-[14px] py-[12px] text-ui-sm text-text-2 leading-[1.6] font-mono [overflow-wrap:anywhere]" tabindex="0">{{ detail }}</pre>

      <footer class="mt-[16px] flex shrink-0 justify-end gap-[6px]">
        <button type="button" class="btn" data-test="close" @click="close">
          Close
        </button>
        <button type="button" class="btn" data-test="copy" @click="copy">
          <span class="h-[14px] w-[14px]" :class="copied ? 'i-lucide-check' : 'i-lucide-copy'" aria-hidden="true" />
          {{ copied ? 'Copied' : 'Copy for Claude' }}
        </button>
        <span class="sr-only" role="status">{{ copied ? 'Copied' : '' }}</span>
      </footer>
    </div>
  </dialog>
</template>
