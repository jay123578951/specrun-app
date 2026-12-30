<script setup lang="ts">
import { onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import MarkdownView from './MarkdownView.vue'

const props = defineProps<{ text: string, marked: { start: number, end: number } | null }>()
const emit = defineEmits<{ ready: [] }>()

const SPREAD_PX = 6

const root = useTemplateRef<HTMLElement>('root')
const block = ref<{ top: number, height: number } | null>(null)
let observer: ResizeObserver | undefined

function linedElements() {
  return [...root.value!.querySelectorAll<HTMLElement>('[data-lines]')].map((element) => {
    const [start, end] = element.dataset.lines!.split('-').map(Number) as [number, number]
    return { element, start, end }
  })
}

function markCited(cited: Set<Element>): void {
  for (const element of root.value!.querySelectorAll(':not(pre) > code, tr, hr'))
    element.toggleAttribute('data-on-cited', cited.has(element.closest('[data-lines]')!))
  for (const quote of root.value!.querySelectorAll('blockquote'))
    quote.toggleAttribute('data-on-cited', [...cited].some(element => quote.contains(element)))
}

function measure(): void {
  const range = props.marked
  const boxes = !range
    ? []
    : linedElements().flatMap(({ element, start, end }) => {
        if (start > range.end || end < range.start)
          return []
        const box = element.getBoundingClientRect()
        const child = element.querySelector<HTMLElement>('[data-lines]')
        if (!child)
          return [{ element, top: box.top, bottom: box.bottom }]
        const childStart = Number.parseInt(child.dataset.lines!)
        return childStart > start && range.start < childStart
          ? [{ element, top: box.top, bottom: child.getBoundingClientRect().top }]
          : []
      })
  markCited(new Set(boxes.map(box => box.element)))
  if (boxes.length === 0) {
    block.value = null
    return
  }
  const origin = root.value!.getBoundingClientRect().top
  const top = Math.min(...boxes.map(box => box.top))
  const bottom = Math.max(...boxes.map(box => box.bottom))
  block.value = { top: top - origin - SPREAD_PX, height: bottom - top + SPREAD_PX * 2 }
}

function topOf(line: number): number {
  const elements = linedElements()
  const found = elements.findLast(each => each.start <= line && line <= each.end) ?? elements.find(each => each.start > line)
  return found
    ? found.element.getBoundingClientRect().top - root.value!.getBoundingClientRect().top
    : Number.MAX_SAFE_INTEGER
}

function onRendered(): void {
  measure()
  emit('ready')
}

watch(() => props.marked, measure, { flush: 'post' })

onMounted(() => {
  // jsdom 沒有 ResizeObserver
  if (typeof ResizeObserver === 'undefined')
    return
  observer = new ResizeObserver(measure)
  observer.observe(root.value!)
})

onUnmounted(() => observer?.disconnect())

defineExpose({ topOf })
</script>

<template>
  <div ref="root" class="relative mx-auto max-w-[740px] px-[28px] py-[6px]">
    <div
      v-if="block"
      class="absolute left-[22px] right-[22px] rounded-row bg-selected"
      :style="{ top: `${block.top}px`, height: `${block.height}px` }"
      data-test="cited"
    />
    <MarkdownView class="ask-source relative" :source="text" offline source-lines @rendered="onRendered" />
  </div>
</template>
