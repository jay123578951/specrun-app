<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, useTemplateRef } from 'vue'
import { lastTurn } from '../api/ask/records'
import { useAiToolsStore } from '../stores/ai-tools'
import { useAskStore } from '../stores/ask'
import { useFocusFallback } from '../utils/focus-fallback'
import AskComposer from './AskComposer.vue'
import AskHistory from './AskHistory.vue'
import AskThread from './AskThread.vue'

const ask = useAskStore()
const aiTools = useAiToolsStore()
const pane = useTemplateRef<HTMLElement>('pane')
const composer = useTemplateRef('composer')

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
})
onUnmounted(() => {
  ask.leave()
  window.removeEventListener('focus', onFocus)
})

useFocusFallback(pane, [() => ask.openId, () => ask.opened && lastTurn(ask.opened).status, () => ask.listsTools])
</script>

<template>
  <div class="flex gap-[8px]" data-tauri-drag-region>
    <AskHistory class="w-[min(320px,40%)] shrink-0" @new="startNew" />

    <main ref="pane" class="min-w-0 flex flex-1 flex-col overflow-hidden rounded-lg bg-panel outline-none" tabindex="-1">
      <div class="h-[48px] shrink-0" data-tauri-drag-region />
      <AskThread v-if="ask.opened" :key="ask.opened.id" :record="ask.opened" class="min-h-0 flex-1" />
      <AskComposer ref="composer" :follow-up="ask.opened !== null" />
    </main>
  </div>
</template>
