<script setup lang="ts">
import type { Toast } from '../stores/changes'
import { computed, ref, shallowRef, watch } from 'vue'
import { useAskStore } from '../stores/ask'
import { useChangesStore } from '../stores/changes'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { useViewStore } from '../stores/view'
import { askClaudeText } from '../utils/ask-claude'
import ErrorDetails from './ErrorDetails.vue'

const TONE_ICONS: Record<Toast['tone'], string> = {
  error: 'i-lucide-triangle-alert text-error',
  info: 'i-lucide-info text-text-3',
  success: 'i-lucide-circle-check text-done',
}

const store = useChangesStore()
const settings = useSettingsStore()
const view = useViewStore()
const besideDetails = computed(() => view.asideVisible && !settings.isOpen)
const projects = useProjectsStore()
const ask = useAskStore()
const COMPOSER_GAP_PX = 16
const aboveComposer = computed(() => view.currentView === 'ask' && ask.openId !== null && ask.source?.tab !== 'source' && !settings.isOpen)
const bottom = computed(() => aboveComposer.value ? `${ask.composerHeight + COMPOSER_GAP_PX}px` : undefined)
const opened = shallowRef<InstanceType<typeof ErrorDetails>['$props']>()

function showDetails({ message, detail = '' }: Toast): void {
  const project = projects.currentProject
  opened.value = {
    title: message,
    detail,
    project: project?.name,
    copyText: askClaudeText({ message, detail, projectPath: project?.path }),
  }
}

const stack = ref<HTMLElement>()
let hovered = false
let focused = false

function syncHold(): void {
  if (hovered || focused)
    store.holdToasts()
  else
    store.releaseToasts()
}

function setHovered(value: boolean): void {
  hovered = value
  syncHold()
}

function setFocused(value: boolean): void {
  focused = value
  syncHold()
}

function onFocusOut(event: FocusEvent): void {
  setFocused(stack.value!.contains(event.relatedTarget as Node | null))
}

// 提示連同指標或焦點一起消失時，瀏覽器不保證送出離開事件
watch(() => store.toasts.map(toast => toast.id), (ids, previous) => {
  if (previous.every(id => ids.includes(id)))
    return

  // TransitionGroup 退場中的元素還在 DOM 裡
  const alive = [...stack.value!.querySelectorAll<HTMLElement>('[data-toast-id]')]
    .filter(el => ids.includes(Number(el.dataset.toastId)))
  hovered = alive.some(el => el.matches(':hover'))
  focused = alive.some(el => el.contains(document.activeElement))
  syncHold()
}, { flush: 'post' })
</script>

<template>
  <Teleport to="body">
    <!-- 左右界是主區：側欄寬 224px 與右邊距 8px 跟 App.vue 一致，改的時候一起改。
         右欄看得到時再讓開它：寬 320px（1180px 以下 270px）加右側留白 12px，跟 ChangeDetails.vue、ChangesPage.vue 一致。
         用 pointerover 而非 pointerenter：版面移動讓另一則滑到靜止的指標下時，容器未必算離開過 -->
    <div
      ref="stack"
      class="z-toast pointer-events-none fixed bottom-[28px] left-[224px] flex flex-col items-center gap-[8px] px-[24px]"
      :class="besideDetails ? 'right-[340px] max-[1180px]:right-[290px]' : 'right-[8px]'"
      :style="{ bottom }"
      data-test="toast-stack"
      @pointerover="setHovered(true)"
      @pointerleave="setHovered(false)"
      @focusin="setFocused(true)"
      @focusout="onFocusOut"
    >
      <TransitionGroup
        enter-active-class="transition-[opacity,transform] duration-200 ease-[var(--sr-ease-out)]"
        enter-from-class="opacity-0 translate-y-[8px]"
        leave-active-class="transition-opacity duration-150 ease-[ease] !pointer-events-none"
        leave-to-class="opacity-0"
      >
        <div
          v-for="toast in store.toasts"
          :key="toast.id"
          class="sr-motion pointer-events-auto min-h-[42px] max-w-[560px] min-w-0 flex items-center gap-[10px] rounded-toast bg-toast py-[9px] pl-[17px] pr-[9px] text-ui-count leading-[1.45] shadow-[var(--sr-shadow-toast)]"
          :role="toast.tone === 'error' ? 'alert' : 'status'"
          :data-toast-id="toast.id"
        >
          <!-- 告知型不掛警示圖示：驚嘆號用在沒出錯的事情上，久了整個 stack 都不再被當真 -->
          <span
            class="h-[15px] w-[15px] shrink-0"
            :class="TONE_ICONS[toast.tone]"
            aria-hidden="true"
          />
          <span class="min-w-0 text-text font-medium [overflow-wrap:anywhere]">{{ toast.message }}</span>
          <button
            v-if="toast.detail"
            type="button"
            class="kbd-focus relative ml-[6px] shrink-0 text-text-2 underline decoration-toast-underline underline-offset-[3px] before:absolute before:inset-x-0 before:content-[''] before:-inset-y-[12px] hover:text-text active:decoration-current"
            data-test="details"
            @click="showDetails(toast)"
          >
            Show details
          </button>
          <button
            type="button"
            class="kbd-focus relative h-[24px] w-[24px] flex shrink-0 items-center justify-center rounded-full text-text-3 before:absolute before:-inset-[10px] before:content-[''] hover:bg-control-hover hover:text-text active:bg-control-active"
            aria-label="Dismiss"
            title="Dismiss"
            @click="store.dismissToast(toast.id)"
          >
            <span class="i-lucide-x h-[14px] w-[14px]" aria-hidden="true" />
          </button>
        </div>
      </TransitionGroup>
    </div>

    <ErrorDetails v-if="opened" v-bind="opened" @close="opened = undefined" />
  </Teleport>
</template>
