<script setup lang="ts">
import type { AskRecord } from '../api/ask/types'
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { firstTurn, lastTurn } from '../api/ask/records'
import { useAskStore } from '../stores/ask'
import { projectNamesOf } from '../utils/ask-turn'
import { useFocusFallback } from '../utils/focus-fallback'
import { useNow } from '../utils/now'
import { formatAbsoluteTime, formatAge } from '../utils/time'

const emit = defineEmits<{ new: [] }>()

const ask = useAskStore()
const now = useNow()
const list = useTemplateRef<HTMLElement>('list')
const confirming = ref<string | null>(null)

const rows = computed(() => ask.records.map((record) => {
  const turn = lastTurn(record)
  const [first, ...others] = projectNamesOf(turn)
  return {
    id: record.id,
    question: firstTurn(record).question,
    running: turn.status === 'running',
    projects: first && (others.length > 0 ? `${first} +${others.length}` : first),
    allProjects: [first, ...others].join(', '),
    age: ageOf(record),
    askedAt: turn.askedAt,
  }
}))

function ageOf(record: AskRecord): string {
  return formatAge(lastTurn(record).askedAt, now.value).replace(/ ago$|^just /, '')
}

async function askToDelete(id: string): Promise<void> {
  confirming.value = id
  await nextTick()
  buttonOf(id, 'cancel')?.focus()
}

async function cancel(id: string): Promise<void> {
  confirming.value = null
  await nextTick()
  buttonOf(id, 'delete')?.focus()
}

function buttonOf(id: string, name: string): HTMLElement | null | undefined {
  return list.value?.querySelector<HTMLElement>(`[data-record="${id}"] [data-test="${name}"]`)
}

function confirmDelete(id: string): void {
  confirming.value = null
  void ask.remove(id)
}

useFocusFallback(list, [confirming, () => ask.records.length, () => ask.history.kind])
</script>

<template>
  <section class="min-w-0 flex flex-col overflow-hidden rounded-lg bg-panel" aria-label="Questions">
    <header class="flex shrink-0 items-center gap-[12px] px-[16px] py-[14px]" data-tauri-drag-region>
      <h1 class="min-w-0 flex-1 pl-[6px] text-ui-page text-text font-medium">
        Ask AI
      </h1>
      <button type="button" class="icon-btn" aria-label="New question" title="New question" data-test="new-question" @click="emit('new')">
        <span class="i-lucide-square-pen h-[15px] w-[15px]" aria-hidden="true" />
      </button>
    </header>

    <div
      ref="list"
      class="min-h-0 flex-1 overflow-y-auto px-[10px] pb-[10px] outline-none [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin]"
      tabindex="-1"
    >
      <div v-if="ask.history.kind === 'failed'" class="px-[10px] py-[12px]" role="alert" data-test="history-failed">
        <p class="text-ui-count text-text">
          Could not read your earlier questions
        </p>
        <p class="mt-[4px] break-words text-ui-menu text-text-3 font-mono">
          {{ ask.history.reason }}
        </p>
        <button type="button" class="btn mt-[10px]" @click="ask.load()">
          Try again
        </button>
      </div>
      <p v-else-if="ask.history.kind === 'ready' && rows.length === 0" class="px-[10px] py-[12px] text-ui-count text-text-3" data-test="history-empty">
        Questions you ask will be listed here.
      </p>

      <ul>
        <li v-for="row in rows" :key="row.id" class="group relative" :data-record="row.id">
          <div
            v-if="confirming === row.id"
            class="my-[4px] border border-line rounded-row bg-surface px-[10px] py-[8px]"
            role="group"
            aria-label="Delete this question"
            data-test="confirm"
            @keydown.esc.stop="cancel(row.id)"
          >
            <p class="truncate text-ui-count text-text" :title="row.question">
              {{ row.question }}
            </p>
            <p class="mt-[2px] text-pretty text-ui-sm text-text-2">
              Delete this question and all its answers? This cannot be undone.
            </p>
            <div class="mt-[8px] flex gap-[6px]">
              <button type="button" class="btn-sm btn-danger flex-1" data-test="confirm-delete" @click="confirmDelete(row.id)">
                Delete
              </button>
              <button type="button" class="btn-sm flex-1" data-test="cancel" @click="cancel(row.id)">
                Cancel
              </button>
            </div>
          </div>

          <template v-else>
            <button
              type="button"
              class="block w-full rounded-row px-[10px] py-[8px] text-left kbd-focus !outline-offset-[-2px]"
              :class="row.id === ask.openId ? 'bg-selected' : 'group-hover:bg-row-hover'"
              :aria-current="row.id === ask.openId ? 'true' : undefined"
              data-test="question"
              @click="ask.open(row.id)"
            >
              <span class="flex items-center gap-[8px] text-ui-count text-text">
                <span class="min-w-0 flex-1 truncate" :title="row.question">{{ row.question }}</span>
                <span v-if="ask.unseen.has(row.id)" class="flex shrink-0" title="New result" data-test="unseen">
                  <span class="h-[8px] w-[8px] rounded-full bg-text-2" aria-hidden="true" />
                  <span class="sr-only">New result</span>
                </span>
              </span>
              <span class="flex items-center gap-[6px] text-ui-tag text-text-3">
                <span v-if="row.running" class="flex" title="Looking things up" data-test="running">
                  <span class="i-lucide-loader-circle h-[12px] w-[12px] animate-spin" aria-hidden="true" />
                  <span class="sr-only">Looking things up</span>
                </span>
                <span v-else-if="row.projects" class="min-w-0 truncate" :title="row.allProjects">{{ row.projects }}</span>
                <time
                  class="ml-auto shrink-0 tabular-nums group-hover:invisible group-has-[:focus-visible]:invisible"
                  :datetime="new Date(row.askedAt).toISOString()"
                  :title="formatAbsoluteTime(row.askedAt)"
                >{{ row.age }}</time>
              </span>
            </button>
            <button
              type="button"
              class="icon-btn icon-btn-row absolute bottom-[6px] right-[6px] opacity-0 !h-[24px] !w-[24px] group-has-[:focus-visible]:opacity-100 group-hover:opacity-100 before:!-inset-[4px]"
              :aria-label="`Delete ${row.question}`"
              title="Delete"
              data-test="delete"
              @click="askToDelete(row.id)"
            >
              <span class="i-lucide-trash-2 h-[12px] w-[12px]" aria-hidden="true" />
            </button>
          </template>
        </li>
      </ul>
    </div>
  </section>
</template>
