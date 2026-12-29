import type { GitChangesResult, GitIndexRunner, GitRunOptions, GitRunOutcome, GitUncommittedChange, GitUncommittedFile } from '../git/types'
import { EDIT_INDEX_ARGS, GIT_READ_TIMEOUT_MS, HEAD_ARGS, STATUS_ARGS, worktreeDiffArgs } from '../git/args'
import { parseUncommittedFiles } from '../git/parse'
import { gitReader, GitReadError, inBatches, readFailureOutput, stdoutOf } from '../git/read'
import { indexEntry, removedEntry, withScratchIndex } from './scratch-index'

export type ChangeContent
  = { kind: 'text', diff: string }
    | { kind: 'binary' }
    | { kind: 'too-long' }
    | { kind: 'unreadable' }
    | { kind: 'other-repo' }

export interface ChangedFile extends GitUncommittedFile {
  id: string
  content: ChangeContent
}

export type ChangesResult
  = { kind: 'ready', head: string, files: ChangedFile[] }
    | { kind: 'read-failed', output: string }

export async function readUncommittedChanges(git: GitIndexRunner): Promise<GitChangesResult> {
  const read = await readChanges(git)
  if (read.kind !== 'ready')
    return read
  return { kind: 'ready', files: read.files.map(withoutContent) }
}

export function withoutContent({ content, ...file }: ChangedFile): GitUncommittedChange {
  return { ...file, otherRepo: content.kind === 'other-repo' }
}

export async function readChanges(git: GitIndexRunner, signal?: AbortSignal): Promise<ChangesResult> {
  const { read, readOptional } = gitReader(git)
  try {
    const head = await readOptional(HEAD_ARGS)
    if (!head)
      return { kind: 'read-failed', output: 'No commits yet' }
    const files = parseUncommittedFiles(await read(STATUS_ARGS))
    if (files.length === 0)
      return { kind: 'ready', head, files: [] }

    return await withScratchIndex(git, { name: 'read', head, timeoutMs: GIT_READ_TIMEOUT_MS }, async (env) => {
      const input = worktreeEntries(files, head)
      if (input)
        stdoutOf(await git.run(EDIT_INDEX_ARGS, { timeoutMs: GIT_READ_TIMEOUT_MS, input, env }))
      return { kind: 'ready', head, files: await readContents(git, { files, head, env, signal }) }
    })
  }
  catch (error) {
    return { kind: 'read-failed', output: readFailureOutput(withoutStdout(error)) }
  }
}

// `git diff` 失敗前可能已經把前面檔案的內容印到 stdout
function withoutStdout(error: unknown): unknown {
  if (!(error instanceof GitReadError) || (error.outcome.kind !== 'exited' && error.outcome.kind !== 'timed-out'))
    return error
  return new GitReadError({ ...error.outcome, stdout: '' })
}

// 有一個檔案沒有讀取權限，或必要的 filter 執行不了時，`git diff` 以非零結束
function isRefused(outcome: GitRunOutcome): boolean {
  return outcome.kind === 'exited' && outcome.status !== 0
}

function isTooLong(outcome: GitRunOutcome): boolean {
  return outcome.kind === 'failed' && outcome.tooLong === true
}

function isOtherRepo({ path }: GitUncommittedFile): boolean {
  // `status -uall` 只有在資料夾本身是另一個 repo 時，才印出 `/` 結尾的路徑
  return path.endsWith('/')
}

// `git diff <commit>` 只列索引裡有的路徑，內容跟索引不同時讀的是資料夾裡的檔案，不看索引裡的編號
function worktreeEntries(files: GitUncommittedFile[], head: string): string {
  const added = files.filter(file => (file.status === 'A' || file.status === 'R') && !isOtherRepo(file))
  return [
    ...files.flatMap(({ from }) => from === undefined ? [] : [removedEntry(head, from)]),
    ...added.map(({ path }) => indexEntry('100644', head, path)),
  ].join('')
}

async function readContents(git: GitIndexRunner, { files, head, env, signal }: { files: GitUncommittedFile[], head: string, env: GitRunOptions['env'], signal?: AbortSignal }): Promise<ChangedFile[]> {
  const run = (options?: Parameters<typeof worktreeDiffArgs>[1]) => git.run(worktreeDiffArgs(head, options), { timeoutMs: GIT_READ_TIMEOUT_MS, env })
  const listed = new Set(files.map(file => file.path))
  const pathsOf = ({ path, from }: GitUncommittedFile) => from === undefined || listed.has(from) ? [path] : [from, path]

  const whole = await run()
  if (!isTooLong(whole) && !isRefused(whole)) {
    const diffs = parseDiff(stdoutOf(whole))
    return files.map(file => changedFile(file, pathsOf(file).flatMap(path => diffs.get(path) ?? [])))
  }

  const results = new Map<string, ChangedFile>()
  await inBatches(files, async (file) => {
    signal?.throwIfAborted()
    const paths = pathsOf(file)
    const diffsOf = (stdout: string) => [...parseDiff(stdout).values()]
    const outcome = await run({ paths })
    if (isRefused(outcome)) {
      results.set(file.path, { ...file, id: '', content: { kind: 'unreadable' } })
    }
    else if (isTooLong(outcome)) {
      const named = diffsOf(stdoutOf(await run({ paths, namesOnly: true })))
      results.set(file.path, { ...changedFile(file, named), content: { kind: 'too-long' } })
    }
    else {
      results.set(file.path, changedFile(file, diffsOf(stdoutOf(outcome))))
    }
  })
  return files.map(file => results.get(file.path)!)
}

function changedFile(file: GitUncommittedFile, diffs: FileDiff[]): ChangedFile {
  return { ...file, id: diffs.map(diff => diff.id).join(' '), content: contentOf(file, diffs) }
}

function contentOf(file: GitUncommittedFile, diffs: FileDiff[]): ChangeContent {
  if (isOtherRepo(file))
    return { kind: 'other-repo' }
  return diffs.some(diff => diff.binary) ? { kind: 'binary' } : { kind: 'text', diff: diffs.map(diff => diff.text).join('') }
}

interface FileDiff {
  id: string
  text: string
  binary: boolean
}

const DIFF_START = 'diff --git '

export function parseDiff(stdout: string): Map<string, FileDiff> {
  const diffs = new Map<string, FileDiff>()
  for (const text of stdout.split(/(?<=\n)(?=diff --git )/)) {
    if (!text.startsWith(DIFF_START))
      continue
    const end = text.search(/\n(?:--- |Binary files )/)
    const [first, ...header] = (end < 0 ? text : text.slice(0, end)).split('\n').filter(Boolean)
    const path = pathOf(first!.slice(DIFF_START.length))
    const binary = end >= 0 && text.startsWith('\nBinary files ', end)
    // 一般檔案換成 symlink 時，git 對同一個路徑印出刪除與新增兩段
    const previous = diffs.get(path)
    diffs.set(path, {
      id: [previous?.id, ...header].filter(Boolean).join(' '),
      text: `${previous?.text ?? ''}${text}`,
      binary: binary || previous?.binary === true,
    })
  }
  return diffs
}

const ESCAPES: Record<string, string> = { a: '\x07', b: '\b', t: '\t', n: '\n', v: '\v', f: '\f', r: '\r' }

/** 不偵測改名時，`diff --git a/<路徑> b/<路徑>` 的兩個路徑相同 */
function pathOf(names: string): string {
  const name = names.slice(0, (names.length - 1) / 2)
  if (!name.startsWith('"'))
    return name.slice('a/'.length)
  return name
    .slice('"a/'.length, -1)
    .replace(/\\(?:([0-7]{3})|(.))/g, (_, octal?: string, char?: string) => octal ? String.fromCharCode(Number.parseInt(octal, 8)) : ESCAPES[char!] ?? char!)
}
