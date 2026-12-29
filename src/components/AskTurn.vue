<script setup lang="ts">
import type { AskRecord } from '../api/ask/types'
import { computed, ref, watch } from 'vue'
import { toolOf } from '../api/ai-tools'
import { useAskStore } from '../stores/ask'
import { secondsSince } from '../utils/ask-turn'
import AiToolList from './AiToolList.vue'
import AskAnswer from './AskAnswer.vue'
import AskSteps from './AskSteps.vue'

const props = defineProps<{ record: AskRecord }>()

const RECENT_STEPS = 5

const ask = useAskStore()

const turn = computed(() => props.record.turns[0])
const toolName = computed(() => toolOf(turn.value.tool).name)
const canAskAgain = computed(() => turn.value.status === 'failed' || turn.value.status === 'stopped')
const starting = computed(() => ask.starting.has(props.record.id))

const seconds = ref(0)
watch(() => turn.value.status === 'running' ? turn.value.askedAt : null, (askedAt, _, onCleanup) => {
  if (askedAt === null)
    return
  const tick = () => seconds.value = secondsSince(askedAt)
  tick()
  const timer = setInterval(tick, 500)
  onCleanup(() => clearInterval(timer))
}, { immediate: true })

const progress = computed(() => turn.value.steps.length === 0 && turn.value.scope === 'auto' ? 'Finding the right project' : 'Looking things up')
const summary = computed(() => {
  const { status, steps } = turn.value
  if (status === 'stopped') {
    return turn.value.seconds === null
      ? `Stopped before ${toolName.value} answered`
      : `Stopped after ${turn.value.seconds}s with ${toolName.value}`
  }
  if (status === 'running' || (status === 'failed' && steps.length === 0))
    return null
  return `Looked up ${steps.length} ${steps.length === 1 ? 'place' : 'places'} in ${turn.value.seconds}s with ${toolName.value}`
})

const toggled = ref<boolean | null>(null)
const showsSteps = computed(() => toggled.value ?? turn.value.status === 'stopped')
watch(() => turn.value.status, () => toggled.value = null)

const announcement = computed(() => {
  const { status } = turn.value
  if (status === 'running')
    return progress.value
  if (status === 'stopped')
    return 'Stopped'
  return status === 'done' ? `${toolName.value} answered` : `No answer from ${toolName.value}`
})
</script>

<template>
  <div
    class="overflow-y-auto rounded-lg [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin] kbd-focus !outline-offset-[-2px]"
    role="region"
    aria-label="Question and answer"
    tabindex="0"
  >
    <article class="mx-auto max-w-[740px] px-[30px] pb-[44px] pt-[26px]">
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
          <button type="button" class="btn ml-auto !h-[28px] !px-[12px]" data-test="stop" @click="ask.stop(record.id)">
            <span class="i-lucide-square h-[12px] w-[12px]" aria-hidden="true" />
            Stop
          </button>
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

      <div v-if="canAskAgain" class="flex items-start gap-[12px]" :class="turn.status === 'failed' ? 'rounded-lg bg-error/9 px-[16px] py-[14px]' : ''">
        <template v-if="turn.status === 'failed'">
          <span class="i-lucide-triangle-alert mt-[4px] h-[14px] w-[14px] shrink-0 text-error" aria-hidden="true" />
          <div class="min-w-0 flex-1" data-test="failure">
            <p class="text-ui-count text-text">
              No answer from {{ toolName }}
            </p>
            <p class="mt-[4px] text-ui-menu text-text-3 font-mono [overflow-wrap:anywhere]">
              {{ turn.reason }}
            </p>
          </div>
        </template>
        <button
          type="button"
          class="btn shrink-0 aria-busy:cursor-progress"
          :aria-busy="starting"
          data-test="ask-again"
          @click="ask.askAgain(record.id)"
        >
          <span v-if="starting" class="i-lucide-loader-circle h-[14px] w-[14px] animate-spin" aria-hidden="true" />
          Ask again
        </button>
      </div>

      <div v-if="ask.listsTools" class="mt-[16px] px-[2px]" data-test="tools">
        <p class="pb-[4px] text-ui-count text-text">
          Log in or choose the AI tool to use, then press Ask again.
        </p>
        <AiToolList />
      </div>

      <AskAnswer v-if="turn.status === 'done'" :answer="turn.answer" />
    </article>
  </div>
</template>
