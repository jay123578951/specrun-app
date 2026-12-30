<script setup lang="ts">
import type { AskRecord, Turn } from '../api/ask/types'
import { computed, ref, watch } from 'vue'
import { toolOf } from '../api/ai-tools'
import { secondsSince } from '../utils/ask-turn'
import AskAnswer from './AskAnswer.vue'
import AskSteps from './AskSteps.vue'

const props = defineProps<{ turn: Turn, record: AskRecord, turnIndex: number }>()
defineEmits<{ rendered: [] }>()

const RECENT_STEPS = 5

const toolName = computed(() => toolOf(props.turn.tool).name)

const seconds = ref(0)
watch(() => props.turn.status === 'running' ? props.turn.askedAt : null, (askedAt, _, onCleanup) => {
  if (askedAt === null)
    return
  const tick = () => seconds.value = secondsSince(askedAt)
  tick()
  const timer = setInterval(tick, 500)
  onCleanup(() => clearInterval(timer))
}, { immediate: true })

const progress = computed(() => props.turn.steps.length === 0 && props.turn.scope === 'auto' ? 'Finding the right project' : 'Looking things up')
const summary = computed(() => {
  const { status, steps } = props.turn
  if (status === 'stopped') {
    return props.turn.seconds === null
      ? `Stopped before ${toolName.value} answered`
      : `Stopped after ${props.turn.seconds}s with ${toolName.value}`
  }
  if (status === 'running' || (status === 'failed' && steps.length === 0))
    return null
  return `Looked up ${steps.length} ${steps.length === 1 ? 'place' : 'places'} in ${props.turn.seconds}s with ${toolName.value}`
})

const toggled = ref<boolean | null>(null)
const showsSteps = computed(() => toggled.value ?? props.turn.status === 'stopped')
watch(() => props.turn.status, () => toggled.value = null)

const announcement = computed(() => {
  const { status } = props.turn
  if (status === 'running')
    return progress.value
  if (status === 'stopped')
    return 'Stopped'
  return status === 'done' ? `${toolName.value} answered` : `No answer from ${toolName.value}`
})
</script>

<template>
  <article class="mx-auto w-full max-w-[740px] px-[30px] pb-[8px] pt-[26px]">
    <h2 class="ml-auto w-fit max-w-[80%] whitespace-pre-wrap rounded-dialog bg-question px-[16px] py-[10px] text-ui-base text-text font-normal !leading-[1.65] [overflow-wrap:anywhere]" data-test="asked">
      {{ turn.question }}
    </h2>
    <p class="sr-only" role="status">
      {{ announcement }}
    </p>

    <div class="mb-[14px] mt-[20px] text-ui-note text-text-3" data-test="work">
      <div v-if="turn.status === 'running'" class="flex items-center gap-[9px] text-text-2">
        <span class="i-lucide-loader-circle h-[14px] w-[14px] shrink-0 animate-spin" aria-hidden="true" />
        <span>{{ progress }}</span>
        <span class="text-text-3 tabular-nums" data-test="seconds">{{ seconds }}s</span>
      </div>
      <button
        v-else-if="summary && turn.steps.length > 0"
        type="button"
        class="relative inline-flex items-center gap-[5px] rounded text-left tabular-nums kbd-focus before:absolute before:content-[''] before:-inset-[6px] hover:text-text"
        :aria-expanded="showsSteps"
        data-test="work-toggle"
        @click="toggled = !showsSteps"
      >
        {{ summary }}
        <span
          class="i-lucide-chevron-right h-[14px] w-[14px] shrink-0 transition-transform duration-150 ease-[var(--sr-ease-out)] motion-reduce:transition-none"
          :class="showsSteps ? 'rotate-90' : ''"
          aria-hidden="true"
        />
      </button>
      <p v-else-if="summary" class="tabular-nums">
        {{ summary }}
      </p>

      <AskSteps v-if="turn.status === 'running'" class="mt-[12px]" :steps="turn.steps" :recent="RECENT_STEPS" />
      <AskSteps v-else-if="showsSteps" class="mt-[12px]" :steps="turn.steps" />
    </div>

    <div v-if="turn.status === 'failed'" class="flex items-start gap-[12px] rounded-lg bg-error/9 px-[16px] py-[14px]">
      <span class="i-lucide-triangle-alert mt-[4px] h-[14px] w-[14px] shrink-0 text-error" aria-hidden="true" />
      <div class="min-w-0 flex-1" data-test="failure">
        <p class="text-ui-count text-text">
          No answer from {{ toolName }}
        </p>
        <p class="mt-[4px] text-ui-menu text-text-3 font-mono [overflow-wrap:anywhere]">
          {{ turn.reason }}
        </p>
      </div>
    </div>

    <AskAnswer v-if="turn.status === 'done'" :answer="turn.answer" :answered-at="turn.askedAt + turn.seconds * 1000" :record="record" :turn-index="turnIndex" @rendered="$emit('rendered')" />
  </article>
</template>
