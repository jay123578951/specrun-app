<script setup lang="ts">
import type { GitGraph } from '../api/git/types'
import type { BranchLabel, BranchScope, GapRow } from '../utils/branch-tree'
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { GIT_GRAPH_LIMIT } from '../api/git/args'
import { authorFits, branchRows, lanesThatFit, layoutRows, shortAuthor } from '../utils/branch-tree'
import { useCopied } from '../utils/copied'
import { useNow } from '../utils/now'
import { formatAge, formatDateTimeFull } from '../utils/time'

const props = defineProps<{
  graph: GitGraph
  scope: BranchScope
  revealed: ReadonlySet<string>
  selected: string | null
}>()
const emit = defineEmits<{ open: [sha: string], reveal: [shas: string[]], fold: [] }>()

const LABEL = 'group/label min-w-[34px] inline-flex items-center gap-[5px] rounded-[6px] px-[8px]'
const LABEL_TINTED = '[background:color-mix(in_srgb,var(--c)_20%,transparent)] [color:color-mix(in_srgb,var(--c)_55%,var(--sr-bright))]'
const LABEL_FAR = 'shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--c)_45%,transparent)] [color:color-mix(in_srgb,var(--c)_55%,var(--sr-bright))]'
const LABEL_CURRENT = 'shrink-[0.4] bg-[var(--c)] text-lane-ink font-semibold'

const now = useNow()
const { copiedText, copy } = useCopied()
const list = useTemplateRef<HTMLElement>('list')

const listWidth = ref<number>()
const rows = computed(() => branchRows(props.graph, { scope: props.scope, revealed: props.revealed }))
const layout = computed(() => layoutRows(rows.value, listWidth.value === undefined ? undefined : lanesThatFit(listWidth.value)))
const showsAuthor = computed(() => listWidth.value === undefined || authorFits(listWidth.value, layout.value.width))
const showsRevealed = computed(() => layout.value.rows.some(row => row.kind === 'commit' && !row.tip && props.revealed.has(row.key)))

function labelClass(label: BranchLabel): string {
  if (label.current)
    return LABEL_CURRENT
  return label.kind === 'remote' ? LABEL_FAR : LABEL_TINTED
}

function subjectParts(subject: string): { prefix: string, rest: string } {
  const [, prefix = '', rest = subject] = /^(\w+(?:\([^)]*\))?!?:)\s*(\S.*)$/.exec(subject) ?? []
  return { prefix, rest }
}

function gapLabel(row: GapRow): string {
  return `${row.count} ${row.end ? 'earlier ' : ''}${row.count === 1 ? 'commit' : 'commits'}`
}

function rowElement(sha: string): HTMLElement | null {
  return list.value?.querySelector<HTMLElement>(`[data-row="${sha}"]`) ?? null
}

function has(sha: string): boolean {
  return layout.value.rows.some(row => row.key === sha)
}

function scrollTo(sha: string): void {
  const row = rowElement(sha)
  const box = list.value
  if (row && box)
    box.scrollTop += row.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2
}

let observer: ResizeObserver | undefined

onMounted(() => {
  // jsdom 沒有 ResizeObserver
  if (typeof ResizeObserver === 'undefined')
    return
  observer = new ResizeObserver(() => {
    listWidth.value = list.value!.clientWidth
  })
  observer.observe(list.value!)
})

onUnmounted(() => observer?.disconnect())

watch(() => props.scope, () => {
  list.value!.scrollTop = 0
}, { flush: 'post' })

defineExpose({ has, scrollTo })
</script>

<template>
  <div ref="list" class="relative min-h-0 flex-1 overflow-y-auto pb-[40px] pl-[20px] pr-[12px] [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin]">
    <p v-if="!layout.rows.length" class="text-text-3">
      No commits yet.
    </p>

    <template v-for="row in layout.rows" :key="row.key">
      <div v-if="row.kind === 'gap'" class="flex items-center" data-test="gap">
        <svg class="shrink-0" :width="layout.width" :height="row.height" fill="none" aria-hidden="true">
          <path v-for="(segment, i) in row.segments" :key="i" :d="segment.d" :style="{ stroke: `var(--sr-lane-${segment.color})` }" stroke-width="2" :stroke-dasharray="segment.dashed ? '2 4' : undefined" />
        </svg>
        <button
          type="button"
          class="ml-[4px] h-[24px] inline-flex items-center gap-[7px] rounded-full pl-[8px] pr-[9px] text-ui-sm text-text-3 kbd-focus hover:bg-control hover:text-text active:bg-control-active"
          :title="`Show the latest ${Math.min(row.reveals.length, row.count)}`"
          @click="emit('reveal', row.reveals)"
        >
          <span class="i-lucide-unfold-vertical h-[12.5px] w-[12.5px]" aria-hidden="true" />
          {{ gapLabel(row) }}
        </button>
      </div>

      <div
        v-else
        class="group/row relative grid cursor-pointer items-center gap-x-[12px] rounded-[7px] pr-[12px] text-ui-count [content-visibility:auto]"
        :class="[showsAuthor ? 'grid-cols-[auto_minmax(0,1fr)_auto_62px]' : 'grid-cols-[auto_minmax(0,1fr)_62px]', selected === row.key ? 'bg-commit-selected' : 'hover:bg-row-hover', row.tip ? '[contain-intrinsic-size:auto_66px]' : '[contain-intrinsic-size:auto_32px]']"
        :style="{ height: `${row.height}px` }"
        :data-row="row.key"
        :data-selected="selected === row.key || undefined"
        @click="emit('open', row.key)"
      >
        <svg class="block overflow-visible" :width="layout.width" :height="row.height" fill="none" aria-hidden="true">
          <path v-for="(segment, i) in row.segments" :key="i" :d="segment.d" :style="{ stroke: `var(--sr-lane-${segment.color})` }" stroke-width="2" :stroke-dasharray="segment.dashed ? '2 4' : undefined" />
          <circle
            :cx="row.x"
            :cy="row.height / 2"
            :r="row.tip ? 5 : 3"
            :style="row.head ? { fill: 'var(--sr-bright)', stroke: `var(--sr-lane-${row.color})` } : { fill: `var(--sr-lane-${row.color})` }"
            stroke-width="2.4"
          />
        </svg>

        <div class="min-w-0">
          <div v-if="row.tip || row.tags.length" class="min-w-0 flex gap-[7px] overflow-hidden -m-[4px] p-[4px]" :class="row.tip ? '' : 'float-left mr-[3px]'">
            <button
              v-for="label in row.branches"
              :key="`${label.kind}:${label.name}`"
              type="button"
              class="h-[23px] max-w-[340px] text-ui-note leading-[23px] kbd-focus hover:brightness-125"
              :class="[LABEL, labelClass(label)]"
              :style="{ '--c': `var(--sr-lane-${row.color})` }"
              :aria-label="`Copy ${label.name}`"
              :title="copiedText === label.name ? 'Copied' : `Copy ${label.name}`"
              data-test="branch-label"
              @click.stop="copy(label.name)"
            >
              <span class="min-w-0 truncate">{{ label.name }}</span>
              <span
                class="h-[12px] w-[12px] shrink-0 opacity-80"
                :class="copiedText === label.name ? 'i-lucide-check' : 'i-lucide-copy hidden group-hover/label:inline-block group-focus-visible/label:inline-block'"
                aria-hidden="true"
              />
            </button>
            <span
              v-for="tag in row.tags"
              :key="tag"
              class="bg-[var(--sr-control-tag)] text-text-3"
              :class="[LABEL, row.tip ? 'h-[23px] max-w-[340px] text-ui-note leading-[23px]' : 'h-[21px] max-w-[230px] text-ui-menu leading-[21px]']"
              :title="tag"
              data-test="tag"
            >
              <span class="min-w-0 truncate">{{ tag }}</span>
            </span>
          </div>
          <p class="truncate" :class="row.tip ? 'mt-[4px] text-ui-note text-text-3' : 'text-ui-note text-text-2'">
            <button
              type="button"
              class="block w-full truncate rounded text-left kbd-focus focus-visible:outline-offset-[-2px]"
              :title="row.commit.subject"
              :aria-pressed="selected === row.key"
              data-test="subject"
              @click.stop="emit('open', row.key)"
            >
              <template v-if="!row.tip && subjectParts(row.commit.subject).prefix">
                <span class="text-text-3">{{ subjectParts(row.commit.subject).prefix }}</span> {{ subjectParts(row.commit.subject).rest }}
              </template>
              <template v-else>
                {{ row.commit.subject }}
              </template>
            </button>
          </p>
        </div>

        <button
          type="button"
          class="group/sha absolute right-[78px] h-[24px] flex items-center gap-[8px] rounded-[6px] bg-commit-sha px-[8px] text-ui-menu text-text-2 font-mono kbd-focus hover:bg-control-hover group-hover/row:opacity-100 [[data-row]:has(:focus-visible)_&]:opacity-100"
          :class="[row.tip ? 'top-[9px]' : '', selected === row.key || copiedText === row.key ? 'opacity-100' : 'opacity-0']"
          :aria-label="`Copy SHA ${row.key.slice(0, 7)}`"
          :title="copiedText === row.key ? 'Copied' : `Copy ${row.key}`"
          data-copy-sha
          @click.stop="copy(row.key)"
        >
          {{ row.key.slice(0, 7) }}
          <span
            class="h-[13px] w-[13px] group-hover/row:opacity-100 group-focus-visible/sha:opacity-100"
            :class="copiedText === row.key ? 'i-lucide-check text-done' : 'i-lucide-copy opacity-0'"
            aria-hidden="true"
          />
        </button>

        <span
          class="max-w-[110px] truncate text-right text-ui-sm text-text-3 group-hover/row:invisible [[data-row]:has(:focus-visible)_&]:invisible"
          :class="[selected === row.key ? 'invisible' : '', showsAuthor ? '' : 'hidden']"
          :title="row.author ?? undefined"
          data-test="author"
        >{{ shortAuthor(row.author ?? '') }}</span>
        <time class="truncate text-right text-ui-sm text-text-3 tabular-nums" :datetime="new Date(row.commit.committedAt).toISOString()" :title="formatDateTimeFull(row.commit.committedAt)">{{ formatAge(row.commit.committedAt, now) }}</time>
      </div>
    </template>

    <p v-if="graph.truncated" class="pt-[12px] text-ui-sm text-text-3" data-test="truncated">
      Only the latest {{ GIT_GRAPH_LIMIT.toLocaleString('en-US') }} commits are listed.
    </p>

    <button
      v-if="showsRevealed"
      type="button"
      class="btn sticky bottom-[-28px] z-popover ml-[12px] mt-[12px] [--sr-control:var(--sr-commit-fold)] [--sr-control-hover:var(--sr-control-solid-hover)] [--sr-control-active:var(--sr-control-solid-active)]"
      data-test="fold"
      @click="emit('fold')"
    >
      Fold commits
    </button>

    <span class="sr-only" role="status">{{ copiedText ? 'Copied' : '' }}</span>
  </div>
</template>
