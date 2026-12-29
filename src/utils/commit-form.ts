import type { AiToolId } from '../api/ai-tools'
import type { LeftOut } from '../api/commit/left-out'
import type { CommitDraftChange, CommitDraftResult } from '../api/commit/types'
import type { GitOpenArchive, GitUncommittedChange } from '../api/git/types'
import { leftOutByRule } from '../api/commit/left-out'

export interface CommitChoice {
  key: string
  label: string
  change: CommitDraftChange | null
}

export type LeftOutReason = LeftOut | { kind: 'new' }

export interface CommitFile extends GitUncommittedChange {
  leftOut: LeftOutReason | null
  partlyRead: boolean
}

export interface CommitForm {
  message: string
  branch: string
  files: CommitFile[]
  checked: Set<string>
  picked: boolean
  writtenBy: AiToolId | null
  failure: { tool: AiToolId, reason: string } | null
}

export const ALL_FILES: CommitChoice = { key: 'all', label: 'All files', change: null }

export function activeKey(name: string): string {
  return `active:${name}`
}

export function archivedKey(dir: string): string {
  return `archived:${dir}`
}

export function commitChoices(active: { name: string }[], archived: { dir: string, name: string, stage: GitOpenArchive['stage'] }[]): CommitChoice[] {
  const uncommitted = archived.filter(each => each.stage === 'uncommitted')
  const names = [...active, ...uncommitted].map(each => each.name)
  const isShared = (name: string) => names.filter(each => each === name).length > 1
  return [
    ...active.map(({ name }): CommitChoice => ({ key: activeKey(name), label: name, change: { kind: 'active', name } })),
    ...uncommitted.map(({ dir, name }): CommitChoice => ({ key: archivedKey(dir), label: isShared(name) ? dir : name, change: { kind: 'archived', dir } })),
    ALL_FILES,
  ]
}

export function emptyForm(branch: string): CommitForm {
  return { message: '', branch, files: [], checked: new Set(), picked: false, writtenBy: null, failure: null }
}

export function writtenForm({ tool, branch, message, files }: Extract<CommitDraftResult, { kind: 'written' }>): CommitForm {
  return {
    message,
    branch,
    files,
    checked: new Set(files.filter(file => !file.leftOut).map(file => file.path)),
    picked: false,
    writtenBy: tool,
    failure: null,
  }
}

export function hasMessage(form: CommitForm): boolean {
  return form.writtenBy !== null || form.message.trim() !== ''
}

export function isWorthKeeping(form: CommitForm): boolean {
  return hasMessage(form) || form.failure !== null
}

export function pickByRule(form: CommitForm, latest: GitUncommittedChange[]): void {
  const known = new Set(form.files.map(file => file.path))
  const leftOut = leftOutByRule(latest)
  form.files = latest.map(file => ({ ...file, leftOut: leftOut.get(file.path) ?? null, partlyRead: false }))
  for (const file of form.files) {
    if (!known.has(file.path) && !file.leftOut)
      form.checked.add(file.path)
  }
}

export function currentFiles(form: CommitForm, latest: GitUncommittedChange[] | null): CommitFile[] {
  if (!latest)
    return form.files
  const known = new Map(form.files.map(file => [file.path, file]))
  const leftOut = leftOutByRule(latest)
  return latest.map((file) => {
    const before = known.get(file.path)
    return {
      ...file,
      leftOut: before ? before.leftOut : leftOut.get(file.path) ?? { kind: 'new' },
      partlyRead: before?.partlyRead ?? false,
    }
  })
}

export function filesChanged(form: CommitForm, latest: GitUncommittedChange[] | null): boolean {
  if (!latest)
    return false
  const known = new Map(form.files.map(file => [file.path, file.id]))
  return latest.length !== known.size || latest.some(file => known.get(file.path) !== file.id)
}
