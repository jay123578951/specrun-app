import type { GitAction, GitActionResult, GitCommitRequest, GitCommitResult, GitFailedAction, GitFailure, GitFetchFailure, GitGraph, GitMergeCommits, GitMergePreview, GitMergeRequest, GitPushRequest, GitStateResult } from '../api/git/types'
import { defineStore } from 'pinia'
import { markRaw, ref } from 'vue'
import { gateway } from '../api'
import { describeGitPanel, GIT_ACTIONS, pushedUpstream } from '../api/git/rules'
import { useChangesStore } from './changes'
import { useProjectsStore } from './projects'

export const FAILURE_TITLES: Record<GitFailedAction, string> = { 'merge': 'Merge failed', 'push': 'Push failed', 'commit': 'Commit failed', 'delete-branch': 'Branch not deleted', 'update-files': 'Some files differ', 'refresh-index': 'Some files look changed' }

const SETTLED_BY: Record<GitAction, GitFailedAction[]> = {
  commit: ['commit', 'refresh-index'],
  merge: ['merge', 'delete-branch', 'update-files'],
  push: ['push'],
}

const MERGE_TARGET_KEY = 'specrun.merge-target.v1'
const AUTO_FETCH_AFTER_MS = 10 * 60_000

export interface GitStoreFailure extends GitFailure {
  branch: string
  seenAt: string | null
}

export interface ProjectGit {
  state: GitStateResult | null
  running: GitAction | null
  runningActions?: GitAction[]
  failure: GitStoreFailure | null
}

export interface GitHistory {
  graph: GitGraph | null
  readError: string | null
  fetching: boolean
  failures: GitFetchFailure[]
  fileFetchedAt: number | null
  succeededAt: number | null
}

interface Control {
  reading: Promise<void> | null
  queued: boolean
  acting: boolean
  dialog: GitAction | null
  historyOpen: boolean
  readingHistory: Promise<void> | null
  historyQueued: boolean
  attemptedAt: number | null
}

export const useGitStore = defineStore('git', () => {
  const entries = ref<Record<string, ProjectGit>>({})
  const histories = ref<Record<string, GitHistory>>({})
  const controls = new Map<string, Control>()
  const targets = new Map<string, string | null>()

  const stateOf = (path: string | null) => (path ? entries.value[path]?.state ?? null : null)
  const runningOf = (path: string | null) => (path ? entries.value[path]?.running ?? null : null)
  const runningActionsOf = (path: string | null) => (runningOf(path) ? entries.value[path!]!.runningActions ?? null : null)
  const failureOf = (path: string | null) => (path ? entries.value[path]?.failure ?? null : null)
  const shownFailureOf = (path: string | null) => (runningOf(path) ? null : failureOf(path))
  const historyOf = (path: string | null) => (path ? histories.value[path] ?? null : null)

  function fetchedAtOf(path: string | null): number | null {
    const history = historyOf(path)
    return Math.max(history?.fileFetchedAt ?? 0, history?.succeededAt ?? 0) || null
  }

  function open(path: string) {
    let control = controls.get(path)
    if (!control) {
      control = { reading: null, queued: false, acting: false, dialog: null, historyOpen: false, readingHistory: null, historyQueued: false, attemptedAt: null }
      controls.set(path, control)
      entries.value[path] = { state: null, running: null, failure: null }
      histories.value[path] = { graph: null, readError: null, fetching: false, failures: [], fileFetchedAt: null, succeededAt: null }
    }
    return { control, entry: entries.value[path]!, history: histories.value[path]! }
  }

  function rememberedTarget(path: string): string | null {
    if (!targets.has(path))
      targets.set(path, readTarget(path))
    return targets.get(path)!
  }

  function saveTarget(path: string, target: string): void {
    targets.set(path, target)
    try {
      localStorage.setItem(targetKey(path), target)
    }
    catch {}
  }

  async function rememberTarget(path: string, target: string): Promise<void> {
    saveTarget(path, target)
    await refresh(path)
  }

  function read(path: string, control: Control): Promise<void> {
    if (control.reading)
      control.queued = true
    else
      control.reading = readQueued(path, control)
    return control.reading
  }

  async function readQueued(path: string, control: Control): Promise<void> {
    try {
      do {
        control.queued = false
        const result = await gateway.getGitState(path, { compareAll: control.dialog === 'merge', ...(control.dialog === 'push' && { countAll: true }), rememberedTarget: rememberedTarget(path) })
        if (controls.get(path) !== control)
          return
        apply(entries.value[path]!, result)
      } while (control.queued && !control.acting)
    }
    finally {
      control.reading = null
    }
  }

  function readHistory(path: string, control: Control): Promise<void> {
    if (control.readingHistory)
      control.historyQueued = true
    else
      control.readingHistory = readHistoryQueued(path, control)
    return control.readingHistory
  }

  async function readHistoryQueued(path: string, control: Control): Promise<void> {
    try {
      do {
        control.historyQueued = false
        const result = await gateway.getGitHistory(path)
        if (controls.get(path) !== control)
          return
        const history = histories.value[path]!
        if (result.kind === 'read-failed') {
          history.readError = result.output
          continue
        }
        history.readError = null
        history.fileFetchedAt = result.fetchedAt
        if (JSON.stringify(history.graph) !== JSON.stringify(result.graph))
          history.graph = markRaw(result.graph)
      } while (control.historyQueued)
    }
    finally {
      control.readingHistory = null
    }
  }

  function apply(entry: ProjectGit, result: GitStateResult): void {
    entry.state = result
    if (!entry.failure)
      return
    const seen = seenAt(result, entry.failure)
    if (seen === null)
      return
    if (entry.failure.seenAt === null)
      entry.failure.seenAt = seen
    else if (entry.failure.seenAt !== seen)
      entry.failure = null
  }

  async function refresh(path: string | null): Promise<void> {
    if (!path)
      return
    const { control } = open(path)
    if (!control.acting)
      await Promise.all([read(path, control), control.historyOpen ? readHistory(path, control) : null])
  }

  async function openHistory(path: string): Promise<void> {
    const { control, history } = open(path)
    control.historyOpen = true
    await readHistory(path, control)
    const { graph, readError, fileFetchedAt } = history
    if (controls.get(path) !== control || !control.historyOpen || readError !== null || !graph?.remotes.length)
      return
    const latest = Math.max(fileFetchedAt ?? 0, control.attemptedAt ?? 0)
    if (Date.now() - latest > AUTO_FETCH_AFTER_MS)
      await fetchRemotes(path)
  }

  function closeHistory(path: string): void {
    const control = controls.get(path)
    if (control)
      control.historyOpen = false
  }

  async function fetchRemotes(path: string): Promise<void> {
    const { control, entry, history } = open(path)
    if (history.fetching || entry.running)
      return

    history.fetching = true
    control.attemptedAt = Date.now()
    const { failures } = await gateway.fetchRemotes(path)
    if (controls.get(path) !== control)
      return

    history.failures = failures
    if (failures.length === 0)
      history.succeededAt = Date.now()
    await refresh(path)
    history.fetching = false
  }

  function readCommit(path: string, sha: string): Promise<GitCommitResult> {
    return gateway.getGitCommit(path, sha)
  }

  async function readForDialog(path: string, action: GitAction): Promise<void> {
    open(path).control.dialog = action
    await refresh(path)
  }

  function closeDialog(path: string): void {
    const control = controls.get(path)
    if (control)
      control.dialog = null
  }

  async function act(path: string, action: GitAction, branch: string, done: string, call: () => Promise<GitActionResult>): Promise<GitActionResult | null> {
    const { control, entry } = open(path)
    if (entry.running)
      return null

    const shown = entry.state ? describeGitPanel(entry.state).actions : []
    entry.runningActions = GIT_ACTIONS.filter(each => each === action || shown.includes(each))
    entry.running = action
    control.acting = true
    const result = await call()
    control.acting = false
    if (controls.get(path) !== control)
      return result

    if (result.ok && useProjectsStore().currentPath === path)
      useChangesStore().notifySuccess(done, action)
    await read(path, control)
    if (control.historyOpen)
      void readHistory(path, control)
    entry.running = null
    if (!result.ok) {
      entry.failure = { ...result.failure, branch, seenAt: seenAt(entry.state, { action: result.failure.action, branch }) }
      if (useProjectsStore().currentPath === path) {
        const changes = useChangesStore()
        changes.resolveToasts(action)
        changes.notify(failureTitle(entry.failure, entry.state), undefined, action)
      }
    }
    else if (entry.failure && SETTLED_BY[action].includes(entry.failure.action)) {
      entry.failure = null
    }
    return result
  }

  function previewMerge(path: string, commits: GitMergeCommits): Promise<GitMergePreview> {
    return gateway.previewMerge(path, commits)
  }

  function commit(path: string, request: GitCommitRequest): Promise<GitActionResult | null> {
    return act(path, 'commit', request.branch, `Committed to ${request.branch}`, () => gateway.commitFiles(path, request))
  }

  async function merge(path: string, request: GitMergeRequest): Promise<void> {
    saveTarget(path, request.target)
    await act(path, 'merge', request.branch, `Merged into ${request.target}`, () => gateway.mergeBranch(path, request))
  }

  async function push(path: string, request: GitPushRequest): Promise<void> {
    const { remote, branch } = request.destination
    await act(path, 'push', request.branch, `Pushed to ${remote}/${branch}`, () => gateway.pushBranch(path, request))
  }

  function dismiss(path: string): void {
    const entry = entries.value[path]
    if (entry)
      entry.failure = null
  }

  function forget(path: string): void {
    controls.delete(path)
    delete entries.value[path]
    delete histories.value[path]
    targets.delete(path)
    try {
      localStorage.removeItem(targetKey(path))
    }
    catch {}
  }

  return { entries, stateOf, runningOf, runningActionsOf, failureOf, shownFailureOf, refresh, rememberTarget, readForDialog, closeDialog, previewMerge, commit, merge, push, dismiss, forget, historyOf, fetchedAtOf, openHistory, closeHistory, fetchRemotes, readCommit }
})

export function failedOtherBranch(failed: GitStoreFailure, result: GitStateResult | null): boolean {
  if (failed.action !== 'push' || result?.kind !== 'ready')
    return false
  return failed.branch !== (result.state.branch ?? result.state.operationBranch)
}

export function failureTitle(failed: GitStoreFailure, result: GitStateResult | null): string {
  return failedOtherBranch(failed, result) ? `${FAILURE_TITLES[failed.action]} for ${failed.branch}` : FAILURE_TITLES[failed.action]
}

function targetKey(path: string): string {
  return `${MERGE_TARGET_KEY}:${path}`
}

function readTarget(path: string): string | null {
  try {
    return localStorage.getItem(targetKey(path))
  }
  catch {
    return null
  }
}

function seenAt(result: GitStateResult | null, failed: Pick<GitStoreFailure, 'action' | 'branch'>): string | null {
  if (result?.kind !== 'ready')
    return null
  const { branch, head, branches } = result.state
  if (failed.action === 'push' && failed.branch !== branch) {
    const pushed = branches.find(each => each.name === failed.branch)
    return JSON.stringify([branch, pushed?.sha, pushed?.upstream?.ahead, pushed?.upstream?.behind])
  }
  const upstream = branch ? pushedUpstream(result.state, branch) : null
  return JSON.stringify([branch, head, upstream?.ahead, upstream?.behind])
}
