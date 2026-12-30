<script setup lang="ts">
import type { AskRecord } from '../api/ask/types'
import { onMounted, ref, useTemplateRef, watch } from 'vue'
import AskTurn from './AskTurn.vue'

const props = defineProps<{ record: AskRecord }>()

const ABOVE_QUESTION_PX = 20

const region = useTemplateRef<HTMLElement>('region')

const userTookOver = ref(false)

function scrollToLastQuestion(): void {
  const last = region.value!.lastElementChild as HTMLElement
  region.value!.scrollTop = last.offsetTop - ABOVE_QUESTION_PX
}

function onRendered(index: number): void {
  if (!userTookOver.value && index < props.record.turns.length - 1)
    scrollToLastQuestion()
}

onMounted(scrollToLastQuestion)
watch(() => props.record.turns.length, () => {
  userTookOver.value = false
  scrollToLastQuestion()
}, { flush: 'post' })
</script>

<template>
  <div
    ref="region"
    class="relative overflow-y-auto rounded-lg [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin] kbd-focus !outline-offset-[-2px]"
    role="region"
    aria-label="Question and answer"
    tabindex="0"
    @wheel.passive="userTookOver = true"
    @touchstart.passive="userTookOver = true"
    @pointerdown="userTookOver = true"
    @keydown="userTookOver = true"
  >
    <AskTurn
      v-for="(turn, index) in record.turns"
      :key="index"
      :turn="turn"
      :class="[index > 0 && 'mt-[18px]', index === record.turns.length - 1 && 'min-h-full']"
      @rendered="onRendered(index)"
    />
  </div>
</template>
