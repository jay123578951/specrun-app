<script setup lang="ts">
import type { AskSourceView } from '../stores/ask'
import { computed, nextTick, onMounted, useId, useTemplateRef, watch } from 'vue'
import { findCitedLines } from '../api/ask/cited-lines'
import { useKeptScroll } from '../utils/kept-scroll'
import ArtifactSkeleton from './ArtifactSkeleton.vue'
import AskSourceCode from './AskSourceCode.vue'
import AskSourceMarkdown from './AskSourceMarkdown.vue'
import CopyNameButton from './CopyNameButton.vue'
import StateNotice from './StateNotice.vue'

const props = defineProps<{ view: AskSourceView }>()
defineEmits<{ close: [] }>()

const warningId = useId()
const region = useTemplateRef<HTMLElement>('region')
const body = useTemplateRef<{ topOf: (line: number) => number }>('body')

const shown = computed(() => props.view.content.kind === 'shown' ? props.view.content : null)
const path = computed(() => shown.value?.path ?? props.view.source.path)
const location = computed(() => `${props.view.source.project.name} / ${path.value}`)
const isMarkdown = computed(() => /\.md$/i.test(path.value))
const isCode = computed(() => shown.value !== null && !isMarkdown.value)
const cited = computed(() => shown.value && findCitedLines(shown.value.text, props.view.note ?? { text: '' }))
const marked = computed(() => cited.value?.kind === 'found' || cited.value?.kind === 'unknown'
  ? { start: cited.value.start, end: cited.value.end }
  : null)
const warning = computed(() => {
  const kind = cited.value?.kind
  if (kind === 'changed')
    return 'The cited lines have changed since this answer.'
  if ((kind === 'unknown' || kind === 'out-of-range') && shown.value!.modifiedAt > props.view.answeredAt)
    return 'This file changed after the answer. The marked lines may have moved.'
  return null
})

const isHidden = () => props.view.tab !== 'source'
useKeptScroll(region, isHidden)

let ready = false
let placed = false

function place(): void {
  if (!ready || placed || isHidden())
    return
  placed = true
  const line = cited.value?.kind === 'changed' ? cited.value.near : marked.value?.start
  if (line === undefined)
    return
  const element = region.value!
  element.scrollTop = Math.min(body.value!.topOf(line), element.scrollHeight) - element.clientHeight / 3
}

function onReady(): void {
  ready = true
  place()
}

watch(isHidden, async (hidden) => {
  if (hidden)
    return
  await nextTick()
  place()
})

onMounted(() => region.value!.focus({ preventScroll: true }))
</script>

<template>
  <div class="flex flex-col" role="tabpanel" aria-labelledby="ask-tab-source">
    <header class="flex shrink-0 items-center gap-[12px] px-[16px] py-[14px]">
      <button type="button" class="icon-btn" aria-label="Close source" title="Close" data-test="close-source" @click="$emit('close')">
        <span class="i-lucide-x h-[15px] w-[15px]" aria-hidden="true" />
      </button>
      <div class="min-w-0 flex-1">
        <h2 class="truncate text-ui-base text-text font-medium" :title="view.source.name">
          {{ view.source.name }}
        </h2>
        <p class="truncate text-left text-ui-tag text-text-3 [direction:rtl] [unicode-bidi:plaintext]" :title="shown?.fullPath ?? location" data-test="location">
          {{ location }}
        </p>
      </div>
      <CopyNameButton v-if="shown" :name="shown.fullPath" label="file path" />
    </header>

    <p v-if="warning" :id="warningId" class="mx-[16px] mb-[8px] flex shrink-0 items-start gap-[9px] rounded-lg bg-warning/10 px-[14px] py-[9px] text-ui-sm text-text" role="status" data-test="source-warning">
      <span class="i-lucide-triangle-alert mt-[3px] h-[14px] w-[14px] shrink-0 text-warning" aria-hidden="true" />
      {{ warning }}
    </p>

    <div
      ref="region"
      class="relative min-h-0 flex-1 overflow-auto rounded-b-lg [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin] kbd-focus !outline-offset-[-2px]"
      :class="{ 'bg-bg': isCode }"
      role="region"
      aria-label="Source file"
      :aria-describedby="warning ? warningId : undefined"
      tabindex="0"
    >
      <div v-if="view.content.kind === 'loading'" class="mx-auto max-w-[740px] px-[28px] py-[6px]" data-test="source-loading">
        <p class="sr-only" role="status">
          Reading the file
        </p>
        <ArtifactSkeleton />
      </div>
      <StateNotice
        v-else-if="view.content.kind === 'failed'"
        role="alert"
        icon="i-lucide-file-warning"
        tone="error"
        title="Could not open this file"
        :body="view.content.reason"
        :detail="location"
      />
      <AskSourceMarkdown v-else-if="isMarkdown" ref="body" :text="shown!.text" :marked="marked" @ready="onReady" />
      <AskSourceCode v-else ref="body" :text="shown!.text" :marked="marked" @ready="onReady" />
    </div>
  </div>
</template>
