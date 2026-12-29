import type { AiToolId } from '../api/ai-tools'
import type { CommitDraftRequest, CommitDraftResult } from '../api/commit/types'
import type { GitStateResult, GitUncommittedChange } from '../api/git/types'
import type { CommitChoice, CommitForm } from '../utils/commit-form'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { gateway } from '../api'
import { toolOf } from '../api/ai-tools'
import { isBlocked } from '../api/git/rules'
import { activeKey, ALL_FILES, archivedKey, commitChoices, currentFiles, emptyForm, hasMessage, isWorthKeeping, pickByRule, writtenForm } from '../utils/commit-form'
import { useAiToolsStore } from './ai-tools'
import { useChangesStore } from './changes'
import { useDetailStore } from './detail'
import { useGitStore } from './git'

export interface CommitWriting {
  id: number
  tool: AiToolId | null
  startedAt: number
  controller: AbortController
}

export interface ProjectCommit {
  current: CommitChoice
  forms: Record<string, CommitForm>
  latest: GitUncommittedChange[] | null
  readError: string | null
  writing: CommitWriting | null
}

export type CommitPhase = 'idle' | 'writing' | 'review'

export const useCommitStore = defineStore('commit', () => {
  const git = useGitStore()
  const aiTools = useAiToolsStore()

  const entries = ref<Record<string, ProjectCommit>>({})
  const openPath = ref<string | null>(null)
  const reads = new Map<string, { running: Promise<void> | null, again: boolean }>()
  let lastWriting = 0

  const choices = computed(() => commitChoices(useChangesStore().visibleChanges, useChangesStore().archived))

  const entryOf = (path: string): ProjectCommit | null => entries.value[path] ?? null
  const currentForm = (entry: ProjectCommit): CommitForm | undefined => entry.forms[entry.current.key]

  function phaseOf(path: string): CommitPhase {
    const entry = entryOf(path)
    if (entry?.writing)
      return 'writing'
    return entry && Object.values(entry.forms).some(isWorthKeeping) ? 'review' : 'idle'
  }

  function branchOf(path: string): string {
    const result = git.stateOf(path)
    return (result?.kind === 'ready' && result.state.branch) || ''
  }

  function shownChoice(): CommitChoice {
    const detail = useDetailStore()
    const key = detail.currentArchived
      ? archivedKey(detail.currentArchived.dir)
      : detail.changeName && !detail.isParked ? activeKey(detail.changeName) : null
    return choices.value.find(each => each.key === key) ?? ALL_FILES
  }

  async function prepare(path: string): Promise<void> {
    if (phaseOf(path) !== 'idle')
      await readFiles(path)
  }

  function open(path: string): void {
    openPath.value = path
    if (phaseOf(path) !== 'idle') {
      writeIfEmpty()
      return
    }
    const kept = entryOf(path)
    if (!kept || !Object.values(kept.forms).some(form => form.picked)) {
      discard(path)
      entries.value[path] = { current: shownChoice(), forms: {}, latest: null, readError: null, writing: null }
    }
    else if (!choices.value.some(each => each.key === kept.current.key)) {
      kept.current = shownChoice()
    }
    void write(path, () => aiTools.resolveActive())
  }

  function close(path: string): void {
    if (openPath.value === path)
      openPath.value = null
  }

  function discard(path: string): void {
    stopWriting(path)
    delete entries.value[path]
    reads.delete(path)
  }

  function stopWriting(path: string): void {
    const entry = entryOf(path)
    entry?.writing?.controller.abort()
    if (entry)
      entry.writing = null
  }

  function choose(path: string, key: string): void {
    const entry = entryOf(path)
    const choice = choices.value.find(each => each.key === key)
    if (!entry || !choice || key === entry.current.key)
      return

    const noTool = !entry.writing && !aiTools.active
    stopWriting(path)
    entry.current = choice
    const form = currentForm(entry)
    if (form && isWorthKeeping(form))
      readSkipped(path)
    else if (noTool)
      openForm(path, entry)
    else
      void write(path, () => aiTools.active ?? aiTools.resolveActive())
  }

  function writeAgain(path: string): void {
    if (entryOf(path) && !entryOf(path)!.writing && aiTools.active)
      void write(path, () => aiTools.active)
  }

  function writeIfEmpty({ afterLogin = false } = {}): void {
    const path = openPath.value
    const entry = path && entryOf(path)
    if (!path || !entry || entry.writing || !aiTools.active)
      return
    const form = currentForm(entry)
    const waiting = !form || (!form.message.trim() && (form.failure ? afterLogin : !form.writtenBy))
    if (waiting)
      void write(path, () => aiTools.active)
  }

  function openForm(path: string, entry: ProjectCommit, key = entry.current.key): CommitForm {
    if (!entry.forms[key]) {
      const form = emptyForm(branchOf(path))
      if (entry.latest)
        pickByRule(form, entry.latest)
      entry.forms[key] = form
    }
    return entry.forms[key]!
  }

  async function write(path: string, findTool: () => AiToolId | null | Promise<AiToolId | null>): Promise<void> {
    stopWriting(path)
    const entry = entryOf(path)!
    const { key, change } = entry.current
    const id = ++lastWriting
    const controller = new AbortController()
    entry.writing = { id, tool: null, startedAt: Date.now(), controller }
    const isStopped = () => entryOf(path)?.writing?.id !== id

    const tool = await findTool()
    if (isStopped())
      return
    if (!tool) {
      entry.writing = null
      openForm(path, entry, key)
      if (openPath.value === path)
        await readFiles(path)
      return
    }

    entry.writing!.tool = tool
    await reads.get(path)?.running
    if (isStopped())
      return
    const result = await askForDraft(path, { tool, change }, controller.signal)
    if (isStopped())
      return

    entry.writing = null
    if (result.kind === 'written') {
      entry.forms[key] = writtenForm(result)
      entry.latest = result.files
      entry.readError = null
      readSkipped(path)
      return
    }
    openForm(path, entry, key).failure = { tool, reason: result.kind === 'failed' ? result.reason : `${toolOf(tool).name} was stopped.` }
    void aiTools.check()
    if (openPath.value === path && !entry.latest)
      await readFiles(path)
    else
      readSkipped(path)
  }

  async function askForDraft(path: string, request: CommitDraftRequest, signal: AbortSignal): Promise<CommitDraftResult> {
    try {
      return await gateway.draftCommitMessage(path, request, signal)
    }
    catch (error) {
      return { kind: 'failed', reason: error instanceof Error ? error.message : String(error) }
    }
  }

  function readFiles(path: string): Promise<void> {
    const read = reads.get(path) ?? { running: null, again: false }
    reads.set(path, read)
    if (entryOf(path)?.writing || read.running) {
      read.again = true
      return read.running ?? Promise.resolve()
    }
    read.running = readUntilSettled(path, read).finally(() => read.running = null)
    return read.running
  }

  async function readUntilSettled(path: string, read: { again: boolean }): Promise<void> {
    const entry = entryOf(path)
    do {
      read.again = false
      const result = await gateway.getUncommittedChanges(path)
      if (!entry || entryOf(path) !== entry)
        return
      entry.readError = result.kind === 'ready' ? null : result.output
      if (result.kind !== 'ready')
        continue
      entry.latest = result.files
      for (const form of Object.values(entry.forms)) {
        if (!hasMessage(form))
          pickByRule(form, result.files)
      }
    } while (read.again && !entry.writing)
  }

  function readSkipped(path: string): void {
    if (openPath.value === path && reads.get(path)?.again)
      void readFiles(path)
  }

  function editMessage(path: string, message: string): void {
    const entry = entryOf(path)
    const form = entry && currentForm(entry)
    if (!form || entry.writing)
      return
    if (!hasMessage(form))
      form.branch = branchOf(path)
    form.message = message
  }

  function check(path: string, files: string[], checked: boolean): void {
    const entry = entryOf(path)
    const form = entry && currentForm(entry)
    if (!form || entry.writing)
      return
    form.picked = true
    for (const file of files) {
      if (checked)
        form.checked.add(file)
      else
        form.checked.delete(file)
    }
  }

  async function submit(path: string): Promise<void> {
    const entry = entryOf(path)
    const form = entry && currentForm(entry)
    const branch = branchOf(path)
    if (!form || entry.writing || !branch)
      return
    const paths = currentFiles(form, entry.latest).map(file => file.path).filter(file => form.checked.has(file))
    if (paths.length === 0 || !form.message.trim())
      return
    const result = await git.commit(path, { branch, message: form.message, paths })
    if (result && (result.ok || result.failure.action === 'refresh-index') && entryOf(path) === entry)
      discard(path)
  }

  watch(() => Object.keys(entries.value).filter(path => isAllCommitted(git.stateOf(path))), paths => paths.forEach(discard))

  watch([openPath, () => git.stateOf(openPath.value)], ([path, state], [previousPath, previousState]) => {
    if (path && path === previousPath && state !== previousState)
      void readFiles(path)
  })

  watch(() => aiTools.completedLogins, () => writeIfEmpty({ afterLogin: true }))
  watch(() => aiTools.active, (tool, previous) => {
    if (tool && !previous)
      writeIfEmpty()
  })

  return { entries, choices, entryOf, phaseOf, prepare, open, close, discard, choose, writeAgain, editMessage, check, submit }
})

function isAllCommitted(result: GitStateResult | null): boolean {
  return result?.kind === 'ready' && !isBlocked(result.state) && result.state.head !== null && result.state.uncommittedCount === 0
}
