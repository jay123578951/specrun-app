<script setup lang="ts">
import { computed, nextTick, onMounted, useTemplateRef, watch } from 'vue'
import { useAskStore } from '../stores/ask'
import AiToolList from './AiToolList.vue'
import AskProjectPicker from './AskProjectPicker.vue'

const MAX_HEIGHT_PX = 200
const AFTER_COMPOSITION_MS = 80

const ask = useAskStore()
const input = useTemplateRef<HTMLTextAreaElement>('input')
const tools = useTemplateRef<HTMLElement>('tools')
const canSend = computed(() => ask.draft.trim() !== '' && !ask.sending)

let composedAt = -Infinity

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
  if (canSend.value)
    void ask.submit()
}

function fitHeight(): void {
  const element = input.value
  if (!element)
    return
  element.style.height = 'auto'
  element.style.height = `${Math.min(element.scrollHeight, MAX_HEIGHT_PX)}px`
}

watch(() => ask.draft, async () => {
  await nextTick()
  fitHeight()
})

watch(() => ask.listsTools, (shown) => {
  if (!shown && tools.value?.contains(document.activeElement))
    focus()
})

onMounted(() => {
  fitHeight()
  focus()
})

defineExpose({ focus })
</script>

<template>
  <div class="overflow-y-auto [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin]">
    <div class="mx-auto min-h-full max-w-[740px] flex flex-col justify-center px-[30px] pb-[calc(8vh+18px)]">
      <div class="pb-[32px] text-center">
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
          class="block max-h-[200px] min-h-[52px] w-full resize-none bg-transparent text-ui-base text-text outline-none placeholder:text-placeholder [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin]"
          rows="1"
          aria-label="Your question"
          placeholder="How is a feature in one of your projects designed?"
          :readonly="ask.sending"
          @keydown.enter="onEnter"
          @compositionend="onCompositionEnd"
        />
        <div class="mt-[8px] flex items-center gap-[4px] -ml-[8px]">
          <AskProjectPicker />
          <button
            type="submit"
            class="icon-btn ml-auto !h-[34px] !w-[34px]"
            :disabled="!canSend"
            :aria-busy="ask.sending"
            :aria-label="ask.sending ? 'Checking your AI tools' : 'Ask'"
            :title="ask.sending ? 'Checking your AI tools' : 'Ask'"
            data-test="send"
          >
            <span class="h-[17px] w-[17px]" :class="ask.sending ? 'i-lucide-loader-circle animate-spin' : 'i-lucide-arrow-up'" aria-hidden="true" />
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
