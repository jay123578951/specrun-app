<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, useTemplateRef, watch } from 'vue'
import { lastTurn } from '../api/ask/records'
import { useAskStore } from '../stores/ask'
import AiToolList from './AiToolList.vue'
import AskProjectPicker from './AskProjectPicker.vue'

const props = defineProps<{ followUp: boolean }>()

const MAX_HEIGHT_PX = 200
const AFTER_COMPOSITION_MS = 80

const ask = useAskStore()
const root = useTemplateRef<HTMLElement>('root')
const button = useTemplateRef<HTMLElement>('button')
const input = useTemplateRef<HTMLTextAreaElement>('input')
const tools = useTemplateRef<HTMLElement>('tools')
const running = computed(() => ask.opened !== null && lastTurn(ask.opened).status === 'running')
const canSend = computed(() => ask.draft.trim() !== '' && !ask.sending && !running.value)
const buttonLabel = computed(() => {
  if (running.value)
    return 'Stop'
  return ask.sending ? 'Checking your AI tools' : 'Ask'
})
const buttonIcon = computed(() => {
  if (running.value)
    return 'i-lucide-square'
  return ask.sending ? 'i-lucide-loader-circle animate-spin' : 'i-lucide-arrow-up'
})

let composedAt = -Infinity
let observer: ResizeObserver | undefined

function focus(): void {
  input.value?.focus({ preventScroll: true })
}

function onCompositionEnd(): void {
  composedAt = Date.now()
}

function onEnter(event: KeyboardEvent): void {
  if (event.shiftKey)
    return
  // 選字時按 Enter，WebKit 先送出 `compositionend` 再送出 `keydown`，那時 `isComposing` 已經是 false、`keyCode` 仍是 229
  if (event.isComposing || event.keyCode === 229 || Date.now() - composedAt < AFTER_COMPOSITION_MS)
    return
  event.preventDefault()
  send()
}

function send(): void {
  if (!canSend.value)
    return
  focus()
  void ask.submit()
}

function onButtonClick(event: MouseEvent): void {
  if (!running.value)
    return
  // 事件處理中改掉按鈕的 `type`，瀏覽器會在送出預設動作前就套用，變成又送出表單
  event.preventDefault()
  ask.stop(ask.opened!.id)
  focus()
}

function fitHeight(): void {
  const element = input.value
  if (!element)
    return
  element.style.height = 'auto'
  element.style.height = `${Math.min(element.scrollHeight, MAX_HEIGHT_PX)}px`
}

watch([() => ask.draft, () => props.followUp], async () => {
  await nextTick()
  fitHeight()
})

watch(() => props.followUp, (followUp) => {
  if (!followUp)
    focus()
}, { flush: 'post' })

watch(running, (isRunning) => {
  if (!isRunning && document.activeElement === button.value)
    focus()
})

watch(() => ask.listsTools, (shown) => {
  if (!shown && tools.value?.contains(document.activeElement))
    focus()
})

onMounted(() => {
  fitHeight()
  focus()
  // jsdom 沒有 ResizeObserver
  if (typeof ResizeObserver === 'undefined')
    return
  observer = new ResizeObserver(() => ask.composerHeight = root.value!.offsetHeight)
  observer.observe(root.value!)
})

onUnmounted(() => observer?.disconnect())

defineExpose({ focus })
</script>

<template>
  <div
    ref="root"
    :class="followUp ? 'shrink-0' : 'min-h-0 flex-1 overflow-y-auto [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin]'"
  >
    <div
      class="mx-auto max-w-[740px] px-[30px]"
      :class="followUp ? 'pb-[18px] pt-[6px]' : 'min-h-full flex flex-col justify-center pb-[calc(8vh+18px)]'"
    >
      <div v-if="!followUp" class="pb-[32px] text-center">
        <h2 class="text-ui-detail text-text font-medium tracking-[-0.01em]">
          Ask about any project
        </h2>
        <p class="mt-[6px] text-pretty text-ui-side text-text-3">
          AI reads the specs, roadmap and code, then answers.
        </p>
      </div>

      <div ref="tools" class="px-[2px]" :class="ask.listsTools ? 'pb-[14px]' : ''" data-test="tools">
        <p class="text-ui-count text-text" role="status">
          {{ ask.listsTools ? 'Log in or choose the AI tool to use, then send your question again.' : '' }}
        </p>
        <AiToolList v-if="ask.listsTools" class="mt-[4px]" />
      </div>

      <form
        class="relative rounded-composer bg-composer pb-[10px] pl-[16px] pr-[12px] pt-[13px] shadow-[var(--sr-shadow-composer)] focus-within:shadow-[var(--sr-shadow-composer-focus)]"
        @submit.prevent="send"
      >
        <textarea
          ref="input"
          v-model="ask.draft"
          class="block max-h-[200px] w-full resize-none bg-transparent text-ui-base text-text outline-none placeholder:text-placeholder [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin]"
          :class="followUp ? '' : 'min-h-[52px]'"
          rows="1"
          aria-label="Your question"
          :placeholder="followUp ? 'Ask a follow-up' : 'How is a feature in one of your projects designed?'"
          :readonly="ask.sending"
          @keydown.enter="onEnter"
          @compositionend="onCompositionEnd"
        />
        <div class="mt-[8px] flex items-center gap-[4px] -ml-[8px]">
          <AskProjectPicker />
          <button
            ref="button"
            :type="running ? 'button' : 'submit'"
            class="icon-btn ml-auto !h-[34px] !w-[34px]"
            :disabled="!running && !canSend"
            :aria-busy="ask.sending"
            :aria-label="buttonLabel"
            :title="buttonLabel"
            :data-test="running ? 'stop' : 'send'"
            @click="onButtonClick"
          >
            <span class="h-[17px] w-[17px]" :class="buttonIcon" aria-hidden="true" />
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
