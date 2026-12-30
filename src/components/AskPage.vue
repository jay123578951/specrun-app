<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { lastTurn } from '../api/ask/records'
import { useAiToolsStore } from '../stores/ai-tools'
import { useAskStore } from '../stores/ask'
import { useSettingsStore } from '../stores/settings'
import { useFocusFallback } from '../utils/focus-fallback'
import AskComposer from './AskComposer.vue'
import AskHistory from './AskHistory.vue'
import AskSource from './AskSource.vue'
import AskThread from './AskThread.vue'

const ask = useAskStore()
const aiTools = useAiToolsStore()
const settings = useSettingsStore()
const pane = useTemplateRef<HTMLElement>('pane')
const composer = useTemplateRef('composer')
const tablist = useTemplateRef<HTMLElement>('tablist')

const TABS = ['answer', 'source'] as const

const reading = computed(() => ask.source?.tab === 'source')

const openings = ref(0)
let opener: HTMLElement | null = null
watch(() => ask.source, (view) => {
  if (!view)
    return
  openings.value++
  opener = document.activeElement as HTMLElement | null
}, { flush: 'sync' })

async function closeSource(): Promise<void> {
  const back = opener
  ask.closeSource()
  await nextTick()
  back?.focus({ preventScroll: true })
}

async function switchTab(tab: typeof TABS[number]): Promise<void> {
  ask.showTab(tab)
  await nextTick()
  tablist.value?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || settings.isOpen || !reading.value)
    return
  if ((event.target as Element).closest?.('dialog'))
    return
  event.preventDefault()
  void closeSource()
}

async function startNew(): Promise<void> {
  ask.newQuestion()
  await nextTick()
  composer.value?.focus()
}

function onFocus(): void {
  if (ask.listsTools)
    void aiTools.check()
}

onMounted(() => {
  ask.enter()
  window.addEventListener('focus', onFocus)
  window.addEventListener('keydown', onKeydown)
})
onUnmounted(() => {
  ask.leave()
  window.removeEventListener('focus', onFocus)
  window.removeEventListener('keydown', onKeydown)
})

useFocusFallback(pane, [() => ask.openId, () => ask.opened && lastTurn(ask.opened).status, () => ask.listsTools, () => ask.source === null])
</script>

<template>
  <div class="flex gap-[8px]" data-tauri-drag-region>
    <AskHistory class="w-[min(320px,40%)] shrink-0" @new="startNew" />

    <main ref="pane" class="min-w-0 flex flex-1 flex-col overflow-hidden rounded-lg bg-panel outline-none" tabindex="-1">
      <div class="h-[48px] min-w-0 flex shrink-0 items-center px-[16px] pb-[4px] pt-[12px]" data-tauri-drag-region>
        <div
          v-if="ask.source"
          ref="tablist"
          role="tablist"
          aria-label="Answer and source"
          class="min-w-0 flex gap-[6px]"
          data-tauri-drag-region
          @keydown.left.exact.prevent="switchTab('answer')"
          @keydown.right.exact.prevent="switchTab('source')"
        >
          <button
            v-for="tab in TABS"
            :id="`ask-tab-${tab}`"
            :key="tab"
            type="button"
            role="tab"
            class="tab-item"
            :class="[ask.source.tab === tab ? 'tab-current' : 'tab-existing', tab === 'source' && '!shrink min-w-0 max-w-[260px]']"
            :tabindex="ask.source.tab === tab ? 0 : -1"
            :aria-selected="ask.source.tab === tab"
            :aria-controls="`ask-panel-${tab}`"
            :title="tab === 'source' ? ask.source.source.name : undefined"
            @click="ask.showTab(tab)"
          >
            <span class="block truncate">{{ tab === 'answer' ? 'Answer' : ask.source.source.name }}</span>
          </button>
        </div>
      </div>
      <AskThread v-if="ask.opened" v-show="!reading" id="ask-panel-answer" :key="ask.opened.id" :record="ask.opened" v-bind="ask.source ? { 'role': 'tabpanel', 'aria-labelledby': 'ask-tab-answer' } : {}" class="min-h-0 flex-1" />
      <AskComposer v-show="!reading" ref="composer" :follow-up="ask.opened !== null" />
      <AskSource v-if="ask.source" v-show="reading" id="ask-panel-source" :key="openings" :view="ask.source" class="min-h-0 flex-1" @close="closeSource" />
    </main>
  </div>
</template>
