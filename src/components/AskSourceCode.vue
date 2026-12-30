<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { linesOf } from '../api/ask/cited-lines'

const props = defineProps<{ text: string, marked: { start: number, end: number } | null }>()
const emit = defineEmits<{ ready: [] }>()

// WKWebView 把 `line-height: 21.25px` 排成 21px，用算的位置要配整數行高
const LINE_PX = 21
const ABOVE_FIRST_PX = 4
const NUMBERS_PX = 56
const NUMBERS_GAP_PX = 16

const lines = computed(() => linesOf(props.text))
const numbers = computed(() => lines.value.map((_, index) => `${index + 1}\n`).join(''))
// 結尾補一個換行，`<pre>` 才畫得出最後的空行
const code = computed(() => lines.value.map(line => `${line}\n`).join(''))
const numbersWidth = computed(() => `max(${NUMBERS_PX}px, calc(${String(lines.value.length).length}ch + ${NUMBERS_GAP_PX}px))`)

function topOf(line: number): number {
  return ABOVE_FIRST_PX + (Math.min(line, lines.value.length + 1) - 1) * LINE_PX
}

onMounted(() => emit('ready'))

defineExpose({ topOf })
</script>

<template>
  <div class="relative min-w-max pb-[40vh] text-[12.5px] font-mono" :style="{ paddingTop: `${ABOVE_FIRST_PX}px`, lineHeight: `${LINE_PX}px` }">
    <div
      v-if="marked"
      class="absolute inset-x-0 bg-selected"
      :style="{ top: `${topOf(marked.start)}px`, height: `${(marked.end - marked.start + 1) * LINE_PX}px` }"
      data-test="cited"
    />
    <div class="relative">
      <!-- 選取的端點落在 `user-select: none` 的元素上時，Chrome 與 WKWebView 會把它移到旁邊 `<pre>` 的最前面，所以滑鼠事件要由內容接 -->
      <pre class="pointer-events-none absolute left-0 top-0 select-none text-right text-text-3" :style="{ width: numbersWidth, paddingRight: `${NUMBERS_GAP_PX}px` }" aria-hidden="true" data-test="line-numbers">{{ numbers }}</pre>
      <pre class="pr-[24px]" :style="{ paddingLeft: numbersWidth }" data-test="code">{{ code }}</pre>
    </div>
  </div>
</template>
