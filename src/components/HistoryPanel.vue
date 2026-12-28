<script setup lang="ts">
import type { BranchScope } from '../utils/branch-tree'
import type ErrorDetailsComponent from './ErrorDetails.vue'
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, useTemplateRef } from 'vue'
import { useGitStore } from '../stores/git'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { askClaudeText } from '../utils/ask-claude'
import { othersWithNewCommits } from '../utils/branch-tree'
import { useFocusFallback } from '../utils/focus-fallback'
import { useNow } from '../utils/now'
import { formatAbsoluteTime, formatAge } from '../utils/time'
import BranchTree from './BranchTree.vue'
import CommitDetails from './CommitDetails.vue'
import ErrorDetails from './ErrorDetails.vue'

const props = defineProps<{ path: string }>()
const emit = defineEmits<{ close: [] }>()

const SCOPES: { value: BranchScope, label: string }[] = [{ value: 'mine', label: 'My branches' }, { value: 'all', label: 'All' }]
const LINK = 'rounded text-ui-sm text-text underline decoration-link-line underline-offset-[3px] kbd-focus hover:decoration-current'

const git = useGitStore()
const projects = useProjectsStore()
const settings = useSettingsStore()
const now = useNow()

const panel = useTemplateRef<HTMLElement>('panel')
const tree = useTemplateRef('tree')

const scope = ref<BranchScope>('mine')
const revealed = shallowRef<ReadonlySet<string>>(new Set())
const selected = ref<string | null>(null)

const history = computed(() => git.historyOf(props.path))
const graph = computed(() => history.value?.graph ?? null)
const fetching = computed(() => history.value?.fetching ?? false)
const fetchBlocked = computed(() => fetching.value || git.runningOf(props.path) !== null)
const failures = computed(() => history.value?.failures ?? [])
const others = computed(() => graph.value ? othersWithNewCommits(graph.value, now.value) : [])
const othersTitle = computed(() => others.value.map(each => `${each.name}: ${each.count} new ${each.count === 1 ? 'commit' : 'commits'}`).join('\n') || undefined)
const fetchedAt = computed(() => git.fetchedAtOf(props.path))
const failureTitle = computed(() => {
  const names = failures.value.flatMap(failure => failure.remote ?? []).join(', ')
  return names ? `Could not fetch ${names}` : 'Could not fetch'
})

function fetchNow(): void {
  if (!fetchBlocked.value)
    void git.fetchRemotes(props.path)
}

const details = shallowRef<InstanceType<typeof ErrorDetailsComponent>['$props']>()

function showFailure(): void {
  const list = failures.value
  const detail = list.map(failure => list.length > 1 && failure.remote ? `${failure.remote}\n${failure.output}` : failure.output).join('\n\n')
  details.value = {
    title: failureTitle.value,
    detail,
    project: projects.currentProject?.name,
    copyText: askClaudeText({ message: failureTitle.value, detail, projectPath: props.path }),
  }
}

function open(sha: string): void {
  selected.value = selected.value === sha ? null : sha
}

function reveal(shas: string[]): void {
  revealed.value = new Set([...revealed.value, ...shas])
}

async function goTo(sha: string): Promise<void> {
  selected.value = sha
  if (!graph.value?.commits.some(commit => commit.sha === sha))
    return
  if (!tree.value?.has(sha)) {
    reveal([sha])
    await nextTick()
  }
  if (!tree.value?.has(sha)) {
    scope.value = 'all'
    await nextTick()
  }
  tree.value?.scrollTo(sha)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || settings.isOpen || (event.target as Element).closest?.('dialog'))
    return
  event.preventDefault()
  event.stopPropagation()
  if (selected.value)
    selected.value = null
  else
    emit('close')
}

useFocusFallback(panel, [selected, revealed, fetching, () => failures.value.length, () => graph.value === null, () => history.value?.readError])

onMounted(() => {
  window.addEventListener('keydown', onKeydown, true)
  panel.value?.focus({ preventScroll: true })
  void git.openHistory(props.path)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown, true)
  git.closeHistory(props.path)
})
</script>

<template>
  <div
    ref="panel"
    class="z-panel fixed bottom-[8px] right-[8px] top-[8px] w-[min(860px,calc(100vw-260px))] flex flex-col rounded-lg bg-panel shadow-[var(--sr-shadow-panel)] outline-none"
    role="dialog"
    aria-label="History"
    tabindex="-1"
    @keydown.up.stop
    @keydown.down.stop
  >
    <header class="flex shrink-0 items-center justify-between pb-[10px] pl-[28px] pr-[20px] pt-[16px]">
      <h2 class="text-ui-title font-semibold">
        History
      </h2>
      <button type="button" class="icon-btn" aria-label="Close" title="Close" data-test="close" @click="emit('close')">
        <span class="i-lucide-x h-[15px] w-[15px]" aria-hidden="true" />
      </button>
    </header>

    <div class="min-h-0 flex flex-1">
      <div class="min-w-0 flex flex-1 flex-col">
        <p v-if="!graph && !history?.readError" class="px-[28px] text-text-3">
          Loading…
        </p>
        <p v-else-if="!graph" class="px-[28px] text-text-3" role="alert">
          Could not read git.
          <button type="button" :class="LINK" data-test="read-retry" @click="git.refresh(path)">
            Try again
          </button>
        </p>

        <template v-else>
          <div class="flex shrink-0 flex-wrap items-center gap-[12px] pb-[12px] pl-[28px] pr-[24px] pt-[4px]">
            <div class="flex rounded-full bg-bg p-[3px]" role="group" aria-label="Show">
              <button
                v-for="{ value, label } in SCOPES"
                :key="value"
                type="button"
                class="h-[26px] flex items-center gap-[7px] rounded-full px-[13px] text-ui-sm kbd-focus"
                :class="scope === value ? 'bg-tab-active text-text' : 'text-text-3 hover:text-text'"
                :aria-pressed="scope === value"
                :title="value === 'all' ? othersTitle : undefined"
                :data-test="`scope-${value}`"
                @click="scope = value"
              >
                {{ label }}
                <b
                  v-if="value === 'all' && others.length"
                  class="min-w-[18px] rounded-full bg-control px-[5px] text-center text-ui-tag text-text font-medium leading-[18px]"
                  :aria-label="`${others.length} with new commits`"
                >{{ others.length }}</b>
              </button>
            </div>

            <template v-if="graph.remotes.length">
              <span v-if="fetching" class="inline-flex items-center gap-[7px] whitespace-nowrap text-ui-sm text-text-3" role="status">
                <span class="i-lucide-loader-circle animate-spin motion-reduce:animate-none" aria-hidden="true" />
                Fetching…
              </span>
              <template v-else>
                <span v-if="failures.length" class="inline-flex flex-wrap items-center gap-[7px] text-ui-sm text-error" role="status" data-test="fetch-failure">
                  <span class="i-lucide-triangle-alert shrink-0" aria-hidden="true" />
                  {{ failureTitle }}
                  <button type="button" class="ml-[3px]" :class="LINK" data-test="fetch-details" @click="showFailure">
                    Show details
                  </button>
                  <button type="button" class="ml-[3px]" :class="LINK" data-test="fetch-retry" @click="fetchNow">
                    Try again
                  </button>
                </span>
                <span v-if="fetchedAt !== null" class="whitespace-nowrap text-ui-sm text-text-3" :title="formatAbsoluteTime(fetchedAt)" data-test="fetched">
                  Fetched {{ formatAge(fetchedAt, now) }}
                </span>
              </template>
              <!-- 用 aria-disabled：原生 disabled 會讓焦點掉到 body -->
              <button
                type="button"
                class="btn"
                :class="fetchBlocked ? '!cursor-not-allowed opacity-55 active:!scale-100' : ''"
                :aria-disabled="fetchBlocked ? true : undefined"
                title="Get the latest from the remote"
                data-test="fetch"
                @click="fetchNow"
              >
                <span class="i-lucide-refresh-cw h-[14px] w-[14px]" aria-hidden="true" />
                Fetch
              </button>
            </template>
          </div>

          <BranchTree
            ref="tree"
            :graph="graph"
            :scope="scope"
            :revealed="revealed"
            :selected="selected"
            @open="open"
            @reveal="reveal"
            @fold="revealed = new Set()"
          />
        </template>
      </div>

      <CommitDetails v-if="selected" :path="path" :sha="selected" @close="selected = null" @go="goTo" />
    </div>

    <Teleport to="body">
      <ErrorDetails v-if="details" v-bind="details" @close="details = undefined" />
    </Teleport>
  </div>
</template>
