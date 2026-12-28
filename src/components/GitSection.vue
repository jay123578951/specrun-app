<script setup lang="ts">
import type { GitAction, GitMergeRequest } from '../api/git/types'
import type ErrorDetailsComponent from './ErrorDetails.vue'
import { computed, onMounted, onUnmounted, ref, shallowRef, useId, useTemplateRef, watch } from 'vue'
import { canMerge, describeGitPanel, pushDestination, pushedUpstream } from '../api/git/rules'
import { FAILURE_TITLES, useGitStore } from '../stores/git'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { useViewStore } from '../stores/view'
import { askClaudeText, askGitBlockedText, askGitDivergedText, askGitFailureText } from '../utils/ask-claude'
import { useCopied } from '../utils/copied'
import { useFocusFallback } from '../utils/focus-fallback'
import ErrorDetails from './ErrorDetails.vue'
import GitMergeDialog from './GitMergeDialog.vue'

const props = defineProps<{ path: string, below?: boolean }>()

const RUNNING_LABELS: Record<GitAction, string> = { merge: 'Merging…', push: 'Pushing…' }
const ACTIONS = {
  merge: { label: 'Merge', icon: 'i-lucide-git-merge' },
  push: { label: 'Push', icon: 'i-lucide-arrow-up' },
} satisfies Record<GitAction, object>
const SPINNER = 'i-lucide-loader-circle animate-spin motion-reduce:animate-none'

const git = useGitStore()
const projects = useProjectsStore()
const settings = useSettingsStore()
const viewStore = useViewStore()

const headingId = useId()
const menuId = useId()
const root = useTemplateRef<HTMLElement>('root')
const more = useTemplateRef<HTMLElement>('more')
const moreButton = useTemplateRef<HTMLElement>('moreButton')

const projectName = computed(() => projects.projects.find(each => each.path === props.path)?.name)
const result = computed(() => git.stateOf(props.path))
const running = computed(() => git.runningOf(props.path))
const failure = computed(() => git.failureOf(props.path))
const shownFailure = computed(() => git.shownFailureOf(props.path))
const view = computed(() => result.value && describeGitPanel(result.value, failure.value?.action ?? null))
const repo = computed(() => result.value?.kind === 'ready' ? result.value.state : null)
const branch = computed(() => repo.value?.branch ?? repo.value?.operationBranch ?? null)
const menu = computed(() => running.value ? [] : view.value?.menu ?? [])
const destination = computed(() => {
  const to = repo.value && pushDestination(repo.value)
  return to ? `Push to ${to.remote}/${to.branch}` : undefined
})

const { copiedText, copy } = useCopied()
const reading = ref(false)

const requestText = computed(() => {
  const primary = view.value?.primary
  const state = repo.value
  if (primary?.kind !== 'copy' || !state)
    return null
  const projectPath = props.path
  if (primary.about === 'failure')
    return failure.value && askGitFailureText({ projectPath, branch: failure.value.branch, failure: failure.value })
  if (primary.about === 'blocked')
    return askGitBlockedText({ projectPath, branch: branch.value, operation: state.operation, conflicts: state.conflicts })
  const upstream = state.branch ? pushedUpstream(state, state.branch) : null
  return upstream && askGitDivergedText({ projectPath, branch: state.branch!, remote: upstream.remote, remoteBranch: upstream.branch })
})

const button = computed(() => {
  if (running.value)
    return { label: RUNNING_LABELS[running.value], icon: SPINNER }
  const primary = view.value?.primary
  switch (primary?.kind) {
    case 'merge':
      return { label: ACTIONS.merge.label, icon: reading.value ? SPINNER : ACTIONS.merge.icon, busy: reading.value, run: openMerge }
    case 'push':
      return { label: ACTIONS.push.label, icon: ACTIONS.push.icon, title: destination.value, run: () => git.push(props.path) }
    case 'copy': {
      const text = requestText.value
      if (!text)
        return null
      const copied = copiedText.value === text
      return {
        label: copied ? 'Copied' : 'Copy',
        icon: copied ? 'i-lucide-check' : 'i-lucide-copy',
        title: 'Copy a request for help with this',
        run: () => copy(text),
      }
    }
    default:
      return null
  }
})
const menuBusy = computed(() => reading.value && view.value?.primary?.kind !== 'merge')

// WebKit 按按鈕不會把焦點移過去；彈窗關閉要回到打開它的按鈕，所以先記下來
let opener: HTMLElement | null = null

function focused(event: Event): HTMLElement {
  const element = event.currentTarget as HTMLElement
  element.focus()
  return element
}

function press(event: Event, run?: () => unknown): void {
  opener = focused(event)
  void run?.()
}

const merging = ref<string | null>(null)
let gone = false

async function openMerge(): Promise<void> {
  if (reading.value || running.value)
    return
  reading.value = true
  await git.compareAll(props.path)
  reading.value = false
  if (gone)
    return
  const state = repo.value
  if (state && canMerge(state) && !running.value)
    merging.value = state.branch
  else
    git.stopComparing(props.path)
}

function closeMerge(): void {
  merging.value = null
  git.stopComparing(props.path)
  opener?.focus()
}

function merge(request: GitMergeRequest): void {
  void git.merge(props.path, request)
}

const details = shallowRef<InstanceType<typeof ErrorDetailsComponent>['$props']>()

function showFailure(event: Event): void {
  const failed = failure.value!
  focused(event)
  details.value = {
    title: FAILURE_TITLES[failed.action],
    reason: failed.reason,
    detail: failed.output,
    project: projects.currentProject?.name,
    branch: failed.branch,
    copyText: askGitFailureText({ projectPath: props.path, branch: failed.branch, failure: failed }),
  }
}

function showReadFailure(event: Event, output: string): void {
  const message = 'Could not read git.'
  focused(event)
  details.value = {
    title: message,
    detail: output,
    project: projects.currentProject?.name,
    copyText: askClaudeText({ message, detail: output, projectPath: props.path }),
  }
}

const menuOpen = ref(false)

function choose(action: GitAction): void {
  menuOpen.value = false
  opener = moreButton.value
  opener?.focus()
  if (action === 'push')
    void git.push(props.path)
  else
    void openMerge()
}

watch(menu, (items) => {
  if (items.length === 0)
    menuOpen.value = false
})

function onPointerDown(event: PointerEvent): void {
  if (menuOpen.value && !more.value?.contains(event.target as Node))
    menuOpen.value = false
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || !menuOpen.value || settings.isOpen)
    return
  event.preventDefault()
  event.stopPropagation()
  menuOpen.value = false
  moreButton.value?.focus()
}

const hasCommits = computed(() => !!repo.value && (repo.value.head !== null || repo.value.branches.length > 0))
const historyOpen = computed(() => viewStore.historyPath === props.path)

function toggleHistory(event: Event): void {
  focused(event)
  viewStore.historyPath = historyOpen.value ? null : props.path
}

useFocusFallback(root, [() => button.value === null, () => menu.value.length === 0, () => shownFailure.value === null, hasCommits])

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown)
  document.addEventListener('keydown', onKeydown)
})

onUnmounted(() => {
  gone = true
  git.stopComparing(props.path)
  document.removeEventListener('pointerdown', onPointerDown)
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <section
    ref="root"
    class="mt-[10px] shrink-0 rounded-lg bg-aside px-[20px] pb-[16px] pt-[14px] outline-none first:mt-0"
    :aria-labelledby="headingId"
    tabindex="-1"
    data-test="git-card"
  >
    <h2 :id="headingId" class="mb-[16px] flex items-center gap-[8px] text-ui-count text-text font-semibold">
      <span class="i-lucide-folder h-[15px] w-[15px] shrink-0 text-text-3" aria-hidden="true" />
      <span class="min-w-0 truncate" :title="projectName">{{ projectName }}</span>
    </h2>

    <p v-if="!view">
      Loading…
    </p>

    <template v-else>
      <div v-if="view.title" class="flex items-start gap-[8px] leading-[1.45]">
        <span class="i-lucide-git-branch mt-[3px] h-[14px] w-[14px] shrink-0 text-text-3" aria-hidden="true" />
        <span class="min-w-0 [overflow-wrap:anywhere]" data-test="branch">{{ view.title }}</span>
        <button
          v-if="branch"
          type="button"
          class="relative ml-auto h-[22px] w-[24px] flex shrink-0 items-center justify-center rounded kbd-focus before:absolute before:content-[''] before:-inset-[6px] hover:bg-control-hover active:bg-control-active"
          :class="copiedText === branch ? 'text-done' : 'text-text-3'"
          aria-label="Copy branch name"
          :title="copiedText === branch ? 'Copied' : 'Copy name'"
          @click="copy(branch)"
        >
          <span class="h-[13px] w-[13px]" :class="copiedText === branch ? 'i-lucide-check' : 'i-lucide-copy'" aria-hidden="true" />
        </button>
      </div>

      <p :class="view.title ? 'mt-[4px] text-ui-note text-text-3 leading-[1.5]' : ''" role="status">
        {{ view.statusLine }}
      </p>

      <button
        v-if="result?.kind === 'read-failed'"
        type="button"
        class="mt-[2px] rounded text-ui-note text-text-3 underline decoration-line underline-offset-[3px] kbd-focus hover:text-text active:decoration-current"
        data-test="read-details"
        @click="showReadFailure($event, result.output)"
      >
        Show details
      </button>

      <div v-if="shownFailure" class="mt-[12px] flex items-start gap-[8px] leading-[1.45]" role="alert" data-test="failure">
        <span class="i-lucide-triangle-alert mt-[3px] h-[14px] w-[14px] shrink-0 text-error" aria-hidden="true" />
        <div class="min-w-0 flex-1">
          <p class="font-semibold">
            {{ FAILURE_TITLES[shownFailure.action] }}
          </p>
          <p class="mt-[2px] text-ui-note text-text-2 leading-[1.5] [overflow-wrap:anywhere]">
            {{ shownFailure.reason }}
          </p>
          <p class="mt-[2px] text-ui-note leading-[1.5]">
            <button
              type="button"
              class="rounded text-text-3 underline decoration-line underline-offset-[3px] kbd-focus hover:text-text active:decoration-current"
              data-test="details"
              @click="showFailure($event)"
            >
              Show details
            </button>
          </p>
        </div>
        <button
          type="button"
          class="relative h-[22px] w-[24px] flex shrink-0 items-center justify-center rounded text-text-3 kbd-focus before:absolute before:content-[''] before:-inset-[6px] hover:bg-control-hover hover:text-text active:bg-control-active"
          aria-label="Dismiss"
          title="Dismiss"
          @click="git.dismiss(path)"
        >
          <span class="i-lucide-x h-[14px] w-[14px]" aria-hidden="true" />
        </button>
      </div>

      <div v-if="button || menu.length > 0 || hasCommits" class="mt-[12px] flex flex-wrap items-center gap-[4px] max-[1180px]:gap-[2px]">
        <!-- 動作進行中用 aria-disabled：原生 disabled 會讓焦點掉到 body -->
        <button
          v-if="button"
          type="button"
          class="btn btn-primary max-w-full !h-[30px] !px-[12px] max-[1180px]:!px-[10px]"
          :class="running ? '!cursor-not-allowed opacity-55 active:!scale-100' : ''"
          :title="button.title"
          :aria-disabled="running ? true : undefined"
          :aria-busy="running || button.busy ? true : undefined"
          data-test="primary"
          @click="press($event, button.run)"
        >
          <span class="h-[14px] w-[14px] shrink-0" :class="button.icon" aria-hidden="true" />
          <span class="truncate">{{ button.label }}</span>
        </button>
        <span class="sr-only" role="status">{{ button?.label === 'Copied' ? 'Copied' : '' }}</span>
        <span class="flex-1" />

        <button
          v-if="hasCommits"
          type="button"
          class="btn !h-[30px] !px-[8px] max-[1180px]:!px-[6px]"
          :class="historyOpen ? '!bg-control-hover !text-text !shadow-none' : 'btn-ghost'"
          :aria-expanded="historyOpen"
          data-test="history"
          data-history-button
          @click="toggleHistory($event)"
        >
          History
        </button>

        <div v-if="menu.length > 0" ref="more" class="relative">
          <button
            ref="moreButton"
            type="button"
            class="relative h-[30px] w-[30px] flex items-center justify-center rounded-full kbd-focus before:absolute before:content-[''] max-[1180px]:w-[26px] before:-inset-[6px] hover:bg-control-hover hover:text-text"
            :class="menuOpen ? 'bg-control-hover text-text' : 'text-text-3'"
            aria-label="More"
            title="More"
            :aria-busy="menuBusy ? true : undefined"
            :aria-expanded="menuOpen"
            :aria-controls="menuId"
            @click="focused($event); menuOpen = !menuOpen"
          >
            <span class="h-[15px] w-[15px]" :class="menuBusy ? SPINNER : 'i-lucide-ellipsis'" aria-hidden="true" />
          </button>
          <div
            v-if="menuOpen"
            :id="menuId"
            class="absolute right-0 z-popover w-[250px] rounded-modal bg-menu p-[6px] shadow-[var(--sr-shadow-menu)] transition-[opacity,scale] duration-160 ease-[var(--sr-ease-out)] sr-motion starting:scale-97 starting:opacity-0"
            :class="below ? 'bottom-[calc(100%+6px)] origin-bottom-right' : 'top-[calc(100%+6px)] origin-top-right'"
            role="group"
            aria-label="More actions"
          >
            <button
              v-for="{ action, again } in menu"
              :key="action"
              type="button"
              class="w-full flex items-center gap-[11px] rounded-row px-[10px] py-[8px] text-left text-ui-count text-text kbd-focus hover:bg-menu-hover"
              :title="action === 'push' ? destination : undefined"
              :data-test="`menu-${action}`"
              @click="choose(action)"
            >
              <span class="h-[14px] w-[14px] shrink-0 text-text-3" :class="ACTIONS[action].icon" aria-hidden="true" />
              {{ ACTIONS[action].label }}{{ again ? ' again' : '' }}
            </button>
          </div>
        </div>
      </div>
    </template>

    <Teleport to="body">
      <GitMergeDialog v-if="merging" :path="path" :branch="merging" @merge="merge" @close="closeMerge" />
      <ErrorDetails v-if="details" v-bind="details" @close="details = undefined" />
    </Teleport>
  </section>
</template>
