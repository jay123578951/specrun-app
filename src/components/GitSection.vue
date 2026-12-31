<script setup lang="ts">
import type { GitAction, GitMergeRequest, GitPushRequest } from '../api/git/types'
import type { CommitPhase } from '../stores/commit'
import type { GitStoreFailure } from '../stores/git'
import type ErrorDetailsComponent from './ErrorDetails.vue'
import { computed, onUnmounted, ref, shallowRef, useId, useTemplateRef } from 'vue'
import { describeGitPanel } from '../api/git/rules'
import { useCommitStore } from '../stores/commit'
import { failedOtherBranch, failureTitle, useGitStore } from '../stores/git'
import { useProjectsStore } from '../stores/projects'
import { useViewStore } from '../stores/view'
import { askClaudeText, askGitBlockedText, askGitDivergedText, askGitFailureText } from '../utils/ask-claude'
import { useCopied } from '../utils/copied'
import { useFocusFallback } from '../utils/focus-fallback'
import ErrorDetails from './ErrorDetails.vue'
import GitCommitDialog from './GitCommitDialog.vue'
import GitMergeDialog from './GitMergeDialog.vue'
import GitPushDialog from './GitPushDialog.vue'
import GitUncommittedDialog from './GitUncommittedDialog.vue'

const props = defineProps<{ path: string }>()

const RUNNING_LABELS: Record<GitAction, string> = { commit: 'Committing…', merge: 'Merging…', push: 'Pushing…' }
const COMMIT_LABELS: Record<CommitPhase, string> = { idle: 'Commit', writing: 'Writing…', review: 'Review' }
const ACTIONS = {
  commit: { label: 'Commit', icon: 'i-lucide-git-commit-horizontal' },
  merge: { label: 'Merge', icon: 'i-lucide-git-merge' },
  push: { label: 'Push', icon: 'i-lucide-arrow-up' },
} satisfies Record<GitAction, object>
const SPINNER = 'i-lucide-loader-circle animate-spin motion-reduce:animate-none'

const git = useGitStore()
const commit = useCommitStore()
const projects = useProjectsStore()
const viewStore = useViewStore()

const headingId = useId()
const root = useTemplateRef<HTMLElement>('root')

const projectName = computed(() => projects.projects.find(each => each.path === props.path)?.name)
const result = computed(() => git.stateOf(props.path))
const running = computed(() => git.runningOf(props.path))
const failure = computed(() => git.failureOf(props.path))
const shownFailure = computed(() => git.shownFailureOf(props.path))
const view = computed(() => result.value && describeGitPanel(result.value))
const repo = computed(() => result.value?.kind === 'ready' ? result.value.state : null)
const branch = computed(() => repo.value?.branch ?? repo.value?.operationBranch ?? null)
const actions = computed(() => git.runningActionsOf(props.path) ?? view.value?.actions ?? [])
const blocked = computed(() => !running.value && !!view.value?.blocked)

const { copiedText, copy } = useCopied()
const opening = ref<GitAction | 'uncommitted' | null>(null)

const blockedText = computed(() => {
  const state = repo.value
  return blocked.value && state
    ? askGitBlockedText({ projectPath: props.path, branch: branch.value, operation: state.operation, conflicts: state.conflicts })
    : null
})

function failureText(failed: GitStoreFailure): string {
  const { cause, destination: to } = failed
  return cause === 'remote-ahead' && to
    ? askGitDivergedText({ projectPath: props.path, branch: failed.branch, remote: to.remote, remoteBranch: to.branch, current: failedOtherBranch(failed, result.value) ? branch.value ?? undefined : undefined })
    : askGitFailureText({ projectPath: props.path, branch: failed.branch, failure: failed })
}

const shownFailureText = computed(() => shownFailure.value && failureText(shownFailure.value))

const buttons = computed(() => actions.value.map((action) => {
  const acting = running.value === action
  const busy = acting || opening.value === action
  return {
    action,
    busy,
    label: acting ? RUNNING_LABELS[action] : action === 'commit' ? COMMIT_LABELS[commit.phaseOf(props.path)] : ACTIONS[action].label,
    icon: busy ? SPINNER : ACTIONS[action].icon,
  }
}))

const buttonPadding = computed(() => {
  const tight = running.value && buttons.value.length === 3
  if (viewStore.gitCentered)
    return tight ? '!px-[8px]' : '!pl-[10px] !pr-[12px]'
  return ['!pl-[10px] !pr-[12px]', tight ? 'max-[1180px]:!px-[8px]' : 'max-[1180px]:!px-[11px]']
})

// WebKit 按按鈕不會把焦點移過去；彈窗關閉要回到打開它的按鈕，所以先記下來
let opener: HTMLElement | null = null

function focused(event: Event): HTMLElement {
  const element = event.currentTarget as HTMLElement
  element.focus()
  return element
}

function press(event: Event, action: GitAction): void {
  opener = focused(event)
  void openDialog(action)
}

function pressUncommitted(event: Event): void {
  opener = focused(event)
  void openUncommitted()
}

const committing = ref(false)
const merging = ref<string | null>(null)
const pushing = ref(false)
const listing = ref(false)
let gone = false

async function openAfter(target: NonNullable<typeof opening.value>, read: () => Promise<void>): Promise<boolean> {
  opening.value = target
  await read()
  if (gone || opening.value !== target)
    return false
  opening.value = null
  return true
}

async function readFor(action: GitAction): Promise<void> {
  await git.readForDialog(props.path, action)
  if (action === 'commit' && opening.value === action)
    await commit.prepare(props.path)
}

async function openDialog(action: GitAction): Promise<void> {
  if (opening.value === action || running.value)
    return
  if (!await openAfter(action, () => readFor(action)))
    return
  if (running.value || !view.value?.actions.includes(action))
    git.closeDialog(props.path)
  else if (action === 'commit')
    openCommit()
  else if (action === 'merge')
    merging.value = repo.value!.branch
  else
    pushing.value = true
}

function openCommit(): void {
  commit.open(props.path)
  committing.value = true
}

async function openUncommitted(): Promise<void> {
  if (opening.value === 'uncommitted')
    return
  git.closeDialog(props.path)
  if (await openAfter('uncommitted', () => git.refresh(props.path)))
    listing.value = view.value?.uncommittedLine != null
}

function closeDialog(): void {
  committing.value = false
  merging.value = null
  pushing.value = false
  listing.value = false
  commit.close(props.path)
  git.closeDialog(props.path)
  restoreFocus(opener)
}

function restoreFocus(element: HTMLElement | null): void {
  if (element?.isConnected)
    element.focus()
  else
    root.value?.focus({ preventScroll: true })
}

function merge(request: GitMergeRequest): void {
  void git.merge(props.path, request)
}

function push(request: GitPushRequest): void {
  void git.push(props.path, request)
}

const details = shallowRef<InstanceType<typeof ErrorDetailsComponent>['$props']>()

let detailsOpener: HTMLElement | null = null

function showFailure(event: Event): void {
  const failed = failure.value!
  detailsOpener = focused(event)
  details.value = {
    title: failureTitle(failed, result.value),
    reason: failed.reason,
    detail: failed.output,
    project: projects.currentProject?.name,
    branch: failed.branch,
    copyText: failureText(failed),
  }
}

function showReadFailure(event: Event, output: string): void {
  const message = 'Could not read git.'
  detailsOpener = focused(event)
  details.value = {
    title: message,
    detail: output,
    project: projects.currentProject?.name,
    copyText: askClaudeText({ message, detail: output, projectPath: props.path }),
  }
}

function closeDetails(): void {
  details.value = undefined
  restoreFocus(detailsOpener)
}

const hasCommits = computed(() => !!repo.value && (repo.value.head !== null || repo.value.branches.length > 0))
const historyOpen = computed(() => viewStore.historyPath === props.path)

function toggleHistory(event: Event): void {
  focused(event)
  viewStore.historyPath = historyOpen.value ? null : props.path
}

useFocusFallback(root, [() => actions.value.join(), () => view.value?.uncommittedLine, blocked, () => shownFailure.value === null, hasCommits])

onUnmounted(() => {
  gone = true
  commit.close(props.path)
  git.closeDialog(props.path)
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
    <div class="min-h-[22px] flex items-center justify-between gap-[8px]" :class="hasCommits ? 'mb-[12px]' : 'mb-[16px]'">
      <h2 :id="headingId" class="min-w-0 flex items-center gap-[8px] text-ui-count text-text font-semibold">
        <span class="i-lucide-folder h-[15px] w-[15px] shrink-0 text-text-3" aria-hidden="true" />
        <span class="min-w-0 truncate" :title="projectName">{{ projectName }}</span>
      </h2>
      <button
        v-if="hasCommits"
        type="button"
        class="btn relative shrink-0 !h-[26px] !px-[8px] -mr-[8px] before:absolute before:content-[''] before:-inset-[4px]"
        :class="historyOpen ? '!bg-control-hover !text-text !shadow-none' : 'btn-ghost'"
        :aria-expanded="historyOpen"
        data-test="history"
        data-history-button
        @click="toggleHistory($event)"
      >
        History
      </button>
    </div>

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
          class="relative ml-auto h-[22px] w-[24px] flex shrink-0 items-center justify-center rounded-[6px] kbd-focus before:absolute before:content-[''] before:-inset-[6px] hover:bg-control-hover active:bg-control-active"
          :class="copiedText === branch ? 'text-done' : 'text-text-3'"
          aria-label="Copy branch name"
          :title="copiedText === branch ? 'Copied' : 'Copy name'"
          @click="copy(branch)"
        >
          <span class="h-[13px] w-[13px]" :class="copiedText === branch ? 'i-lucide-check' : 'i-lucide-copy'" aria-hidden="true" />
        </button>
      </div>

      <div :class="view.title ? 'mt-[4px] text-ui-note text-text-3 leading-[1.5]' : ''" role="status" data-test="status">
        <p v-for="(line, index) in view.statusLines" :key="index === view.uncommittedLine ? 'uncommitted' : line">
          <button
            v-if="index === view.uncommittedLine"
            type="button"
            class="relative rounded text-left underline decoration-line underline-offset-[3px] kbd-focus before:absolute before:content-[''] before:-inset-x-[6px] before:-inset-y-[4px] hover:text-text active:decoration-current"
            :aria-busy="opening === 'uncommitted' ? true : undefined"
            data-test="uncommitted"
            @click="pressUncommitted($event)"
          >
            {{ line }}
          </button>
          <template v-else>
            {{ line }}
          </template>
        </p>
      </div>

      <button
        v-if="result?.kind === 'read-failed'"
        type="button"
        class="relative mt-[2px] text-ui-note text-text-3 underline decoration-line underline-offset-[3px] kbd-focus before:absolute before:content-[''] before:-inset-x-[6px] before:-inset-y-[8px] hover:text-text active:decoration-current"
        data-test="read-details"
        @click="showReadFailure($event, result.output)"
      >
        Show details
      </button>

      <div v-if="shownFailure" class="mt-[12px] flex items-start gap-[9px] leading-[1.45]" :class="viewStore.gitCentered ? '' : 'max-[1180px]:gap-[8px]'" data-test="failure">
        <span class="i-lucide-triangle-alert mt-[3px] h-[14px] w-[14px] shrink-0 text-error" aria-hidden="true" />
        <div class="min-w-0 flex-1">
          <div role="alert">
            <p class="font-semibold">
              {{ failureTitle(shownFailure, result) }}
            </p>
            <p class="mt-[2px] text-ui-note text-text-2 leading-[1.5] [overflow-wrap:anywhere]">
              {{ shownFailure.reason }}
            </p>
          </div>
          <p class="mt-[2px] flex gap-[14px] text-ui-note leading-[1.5]">
            <button
              type="button"
              class="relative text-text-3 underline decoration-line underline-offset-[3px] kbd-focus before:absolute before:content-[''] before:-inset-x-[6px] before:-inset-y-[8px] hover:text-text active:decoration-current"
              data-test="details"
              @click="showFailure($event)"
            >
              Show details
            </button>
            <button
              type="button"
              class="relative flex items-center gap-[4px] text-text-3 underline decoration-line underline-offset-[3px] kbd-focus before:absolute before:content-[''] before:-inset-x-[6px] before:-inset-y-[8px] hover:text-text active:decoration-current"
              data-test="failure-copy"
              @click="focused($event); copy(shownFailureText!)"
            >
              <span v-if="copiedText === shownFailureText" class="i-lucide-check h-[13px] w-[13px] shrink-0" aria-hidden="true" />
              {{ copiedText === shownFailureText ? 'Copied' : 'Copy' }}
            </button>
          </p>
        </div>
        <button
          type="button"
          class="relative h-[22px] w-[24px] flex shrink-0 items-center justify-center rounded-[6px] text-text-3 kbd-focus before:absolute before:content-[''] before:-inset-[6px] hover:bg-control-hover hover:text-text active:bg-control-active"
          aria-label="Dismiss"
          title="Dismiss"
          @click="git.dismiss(path)"
        >
          <span class="i-lucide-x h-[14px] w-[14px]" aria-hidden="true" />
        </button>
      </div>

      <div v-if="buttons.length > 0 || blocked" class="mt-[12px] flex items-center gap-[6px]" :class="viewStore.gitCentered ? '' : 'max-[1180px]:gap-[4px]'" data-test="actions">
        <!-- 動作進行中用 aria-disabled：原生 disabled 會讓焦點掉到 body -->
        <button
          v-for="button in buttons"
          :key="button.action"
          type="button"
          class="btn shrink-0 !h-[30px]"
          :class="[running ? '!cursor-not-allowed opacity-55 active:!scale-100' : '', buttonPadding]"
          :aria-disabled="running ? true : undefined"
          :aria-busy="button.busy ? true : undefined"
          :data-test="button.action"
          @click="press($event, button.action)"
        >
          <span class="h-[14px] w-[14px] shrink-0" :class="[button.icon, button.busy || viewStore.gitCentered ? '' : 'max-[1180px]:!hidden']" aria-hidden="true" />
          {{ button.label }}
        </button>
        <button
          v-if="blockedText"
          type="button"
          class="btn btn-primary shrink-0 !h-[30px] !pl-[10px] !pr-[12px]"
          :class="viewStore.gitCentered ? '' : 'max-[1180px]:!px-[11px]'"
          title="Copy a request for help with this"
          data-test="blocked-copy"
          @click="focused($event); copy(blockedText)"
        >
          <span class="h-[14px] w-[14px] shrink-0" :class="[copiedText === blockedText ? 'i-lucide-check' : 'i-lucide-copy', viewStore.gitCentered ? '' : 'max-[1180px]:!hidden']" aria-hidden="true" />
          {{ copiedText === blockedText ? 'Copied' : 'Copy' }}
        </button>
      </div>
      <span class="sr-only" role="status">{{ copiedText !== null && copiedText !== branch ? 'Copied' : '' }}</span>
    </template>

    <Teleport to="body">
      <GitCommitDialog v-if="committing" :path="path" @commit="commit.submit(path)" @close="closeDialog" />
      <GitMergeDialog v-if="merging" :path="path" :branch="merging" @merge="merge" @close="closeDialog" />
      <GitPushDialog v-if="pushing" :path="path" @push="push" @close="closeDialog" />
      <GitUncommittedDialog v-if="listing" :path="path" @close="closeDialog" />
      <ErrorDetails v-if="details" v-bind="details" @close="closeDetails" />
    </Teleport>
  </section>
</template>
