import type { GitAction, GitActionResult, GitFailedAction, GitFailure, GitMergeCommits, GitMergePreview, GitMergeRequest, GitStateResult } from '../api/git/types'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { gateway } from '../api'
import { pushDestination, pushedUpstream } from '../api/git/rules'

export const FAILURE_TITLES: Record<GitFailedAction, string> = { 'merge': 'Merge failed', 'push': 'Push failed', 'delete-branch': 'Branch not deleted', 'update-files': 'Some files differ' }

const MERGE_TARGET_KEY = 'specrun.merge-target.v1'

export interface GitStoreFailure extends GitFailure {
  branch: string
  seenAt: string | null
}

export interface ProjectGit {
  state: GitStateResult | null
  running: GitAction | null
  failure: GitStoreFailure | null
}

interface Control {
  reading: Promise<void> | null
  queued: boolean
  acting: boolean
  compareAll: boolean
}

export const useGitStore = defineStore('git', () => {
  const entries = ref<Record<string, ProjectGit>>({})
  const controls = new Map<string, Control>()
  const targets = new Map<string, string | null>()

  const stateOf = (path: string | null) => (path ? entries.value[path]?.state ?? null : null)
  const runningOf = (path: string | null) => (path ? entries.value[path]?.running ?? null : null)
  const failureOf = (path: string | null) => (path ? entries.value[path]?.failure ?? null : null)
  const shownFailureOf = (path: string | null) => (runningOf(path) ? null : failureOf(path))

  function open(path: string) {
    let control = controls.get(path)
    if (!control) {
      control = { reading: null, queued: false, acting: false, compareAll: false }
      controls.set(path, control)
      entries.value[path] = { state: null, running: null, failure: null }
    }
    return { control, entry: entries.value[path]! }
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
        const result = await gateway.getGitState(path, { compareAll: control.compareAll, rememberedTarget: rememberedTarget(path) })
        if (controls.get(path) !== control)
          return
        apply(entries.value[path]!, result)
      } while (control.queued && !control.acting)
    }
    finally {
      control.reading = null
    }
  }

  function apply(entry: ProjectGit, result: GitStateResult): void {
    entry.state = result
    const seen = seenAt(result)
    if (!entry.failure || seen === null)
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
      await read(path, control)
  }

  async function compareAll(path: string): Promise<void> {
    open(path).control.compareAll = true
    await refresh(path)
  }

  function stopComparing(path: string): void {
    const control = controls.get(path)
    if (control)
      control.compareAll = false
  }

  async function act(path: string, action: GitAction, branch: string, call: () => Promise<GitActionResult>): Promise<void> {
    const { control, entry } = open(path)
    if (entry.running)
      return

    entry.running = action
    control.acting = true
    const result = await call()
    control.acting = false
    if (controls.get(path) !== control)
      return

    await read(path, control)
    entry.running = null
    if (!result.ok)
      entry.failure = { ...result.failure, branch, seenAt: seenAt(entry.state) }
    else if (entry.failure?.action === action || (action === 'merge' && (entry.failure?.action === 'delete-branch' || entry.failure?.action === 'update-files')))
      entry.failure = null
  }

  function previewMerge(path: string, commits: GitMergeCommits): Promise<GitMergePreview> {
    return gateway.previewMerge(path, commits)
  }

  function merge(path: string, request: GitMergeRequest): Promise<void> {
    saveTarget(path, request.target)
    return act(path, 'merge', request.branch, () => gateway.mergeBranch(path, request))
  }

  async function push(path: string): Promise<void> {
    const result = stateOf(path)
    if (result?.kind !== 'ready')
      return
    const { branch } = result.state
    const destination = pushDestination(result.state)
    if (branch && destination)
      await act(path, 'push', branch, () => gateway.pushBranch(path, { branch, destination }))
  }

  function dismiss(path: string): void {
    const entry = entries.value[path]
    if (entry)
      entry.failure = null
  }

  function forget(path: string): void {
    controls.delete(path)
    delete entries.value[path]
    targets.delete(path)
    try {
      localStorage.removeItem(targetKey(path))
    }
    catch {}
  }

  return { entries, stateOf, runningOf, failureOf, shownFailureOf, refresh, rememberTarget, compareAll, stopComparing, previewMerge, merge, push, dismiss, forget }
})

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

function seenAt(result: GitStateResult | null): string | null {
  if (result?.kind !== 'ready')
    return null
  const { branch, head } = result.state
  const upstream = branch ? pushedUpstream(result.state, branch) : null
  return JSON.stringify([branch, head, upstream?.ahead, upstream?.behind])
}
