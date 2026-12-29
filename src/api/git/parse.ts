import type { GitBranch, GitCommitDetail, GitCommitFile, GitComparison, GitFileStatus, GitGraphBranch, GitGraphCommit, GitGraphTag, GitMergePreview, GitRepoState, GitRunOutcome, GitUncommittedFile, GitUpstream } from './types'

import { ARCHIVE_ROOT } from './args'
import { LISTED_FILES } from './rules'

const HEADS = 'refs/heads/'
const REMOTES = 'refs/remotes/'
const TAGS = 'refs/tags/'
const CONFLICT_CODES = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU'])

export function branchNameOf(ref: string): string {
  const trimmed = ref.trim()
  return trimmed.startsWith(HEADS) ? trimmed.slice(HEADS.length) : trimmed
}

function linesOf(stdout: string): string[] {
  return stdout.split('\n').filter(Boolean)
}

export function parseRemotes(stdout: string): string[] {
  return linesOf(stdout)
}

export function parseBranches(stdout: string): GitBranch[] {
  return linesOf(stdout).map((line) => {
    const [ref, sha, upstreamRef, remote, remoteRef, track, worktreePath] = line.split('\0')
    return {
      name: branchNameOf(ref!),
      sha: sha!,
      upstream: parseUpstream(upstreamRef!, remote!, remoteRef!, track!),
      worktreePath: worktreePath || null,
    }
  })
}

// 對應到另一條本地分支時，git 給的遠端名稱是 `.`
function parseUpstream(upstreamRef: string, remote: string, remoteRef: string, track: string): GitUpstream | null {
  if (!upstreamRef || remote === '.')
    return null
  return {
    remote,
    branch: branchNameOf(remoteRef),
    ahead: Number(/ahead (\d+)/.exec(track)?.[1] ?? 0),
    behind: Number(/behind (\d+)/.exec(track)?.[1] ?? 0),
    gone: track === 'gone',
  }
}

export function parseRemoteRefs(stdout: string): Set<string> {
  return new Set(linesOf(stdout).map(line => line.split('\0')[0]!))
}

/** 只有 `refs/remotes/<遠端>/HEAD` 這類 symref 有第二欄 */
export function parseRemoteDefaultBranches(stdout: string): string[] {
  const heads = linesOf(stdout).map(line => line.split('\0')).filter(([, symref]) => symref)
  const isOrigin = ([ref]: string[]) => Number(ref === 'refs/remotes/origin/HEAD')
  return heads
    .sort((a, b) => isOrigin(b) - isOrigin(a))
    .map(([ref, symref]) => symref!.slice(ref!.length - 'HEAD'.length))
}

interface StatusEntry {
  code: string
  path: string
  from?: string
}

function statusEntries(stdout: string): StatusEntry[] {
  const fields = stdout.split('\0')
  const entries: StatusEntry[] = []
  for (let index = 0; index < fields.length; index++) {
    const field = fields[index]!
    if (!field)
      continue
    const code = field.slice(0, 2)
    // `--porcelain=v1 -z` 的改名與複製後面多一欄原本的路徑
    const from = code.includes('R') || code.includes('C') ? fields[++index] : undefined
    entries.push({ code, path: field.slice(3), from })
  }
  return entries
}

// 先看 `D`：git 會回報 `RD`、`AD`，這時檔案已經不在了
function fileStatusOf(code: string): GitFileStatus {
  if (code.includes('D'))
    return 'D'
  if (code.includes('R'))
    return 'R'
  if (/[?AC]/.test(code))
    return 'A'
  return code.includes('T') ? 'T' : 'M'
}

function uncommittedFileOf({ code, path, from }: StatusEntry): GitUncommittedFile {
  const status = fileStatusOf(code)
  return status === 'R' ? { path, status, from } : { path, status }
}

/** `git rm --cached` 之後檔案還在時，`status` 會對同一個路徑印出 `D` 與 `??` 兩筆 */
export function parseUncommittedFiles(stdout: string): GitUncommittedFile[] {
  const files = new Map<string, GitUncommittedFile>()
  for (const { code, path, from } of statusEntries(stdout).sort(byPath)) {
    if (!files.has(path))
      files.set(path, { path, status: fileStatusOf(code), ...(code.includes('R') && { from }) })
  }
  return [...files.values()]
}

function byPath(a: StatusEntry, b: StatusEntry): number {
  return Number(a.path > b.path) - Number(a.path < b.path)
}

export function parseStatus(stdout: string): Pick<GitRepoState, 'uncommittedCount' | 'uncommittedFiles' | 'conflicts'> {
  const entries = statusEntries(stdout)
  return {
    uncommittedCount: entries.length,
    uncommittedFiles: [...entries].sort(byPath).slice(0, LISTED_FILES).map(uncommittedFileOf),
    conflicts: entries.filter(entry => CONFLICT_CODES.has(entry.code)).map(entry => entry.path),
  }
}

export function parseStatusPaths(stdout: string): string[] {
  return statusEntries(stdout).map(entry => entry.path)
}

function archiveDirOf(path: string, root: string): string | null {
  const end = path.indexOf('/', root.length)
  return path.startsWith(root) && end > 0 ? path.slice(root.length, end) : null
}

function archiveDirsOf(paths: string[], root: string): string[] {
  return [...new Set(paths.map(path => archiveDirOf(path, root)).filter(dir => dir !== null))]
}

/** `ls-tree -d --name-only -z` 的輸出，路徑相對於執行時的資料夾 */
export function parseArchiveTree(stdout: string): string[] {
  return stdout.split('\0').filter(Boolean).map(path => path.slice(ARCHIVE_ROOT.length))
}

export function parseArchiveStatus(stdout: string, root: string): { present: string[], removed: string[] } {
  const entries = statusEntries(stdout)
  return {
    present: archiveDirsOf(entries.filter(entry => entry.code[1] !== 'D').map(entry => entry.path), root),
    removed: archiveDirsOf(entries.flatMap(entry => [
      ...(entry.code.includes('D') ? [entry.path] : []),
      ...(entry.code.includes('R') ? [entry.from!] : []),
    ]), root),
  }
}

/** `log --name-only -z` 的輸出，路徑相對於 repo 根目錄 */
export function parseArchiveLog(stdout: string, root: string): string[] {
  return archiveDirsOf(stdout.split('\0'), root)
}

/** `rev-list --left-right --count <分支>...HEAD` 的輸出 */
export function parseComparison(stdout: string): GitComparison {
  const match = /^(\d+)\s+(\d+)\s*$/.exec(stdout)
  if (!match)
    throw new Error(`Unexpected rev-list output: ${stdout}`)
  return { onlyBranch: Number(match[1]), onlyHead: Number(match[2]) }
}

// `merge-tree` 以 0 結束是沒有衝突、1 是有衝突；舊版 git 與沒有共同來源的分支以其他值結束
export function parseMergeTree(outcome: GitRunOutcome): GitMergePreview {
  if (outcome.kind !== 'exited')
    return { kind: 'unknown' }
  const [tree, ...files] = outcome.stdout.split('\0').filter(Boolean)
  if (outcome.status === 0 && tree)
    return { kind: 'clean', tree }
  return outcome.status === 1 && files.length > 0 ? { kind: 'conflicts', files } : { kind: 'unknown' }
}

export function parseGraphRefs(stdout: string): { branches: GitGraphBranch[], tags: GitGraphTag[] } {
  const branches: GitGraphBranch[] = []
  const tags: GitGraphTag[] = []
  for (const line of linesOf(stdout)) {
    const [ref, sha, peeled, symref, upstream] = line.split('\0') as [string, string, string, string, string]
    if (symref)
      continue
    if (ref.startsWith(TAGS))
      tags.push({ name: ref.slice(TAGS.length), sha: peeled || sha })
    else if (ref.startsWith(REMOTES))
      branches.push({ name: ref.slice(REMOTES.length), sha, kind: 'remote', upstream: null })
    else
      branches.push({ name: branchNameOf(ref), sha, kind: 'local', upstream: upstream.startsWith(REMOTES) ? upstream.slice(REMOTES.length) : null })
  }
  return { branches, tags }
}

function commitOf(sha: string, parents: string, seconds: string, author: string, subject: string): GitGraphCommit {
  return { sha, parents: parents ? parents.split(' ') : [], committedAt: Number(seconds) * 1000, author, subject }
}

export function parseGraphLog(stdout: string): GitGraphCommit[] {
  return linesOf(stdout).map((line) => {
    const [sha, parents, seconds, author, subject] = line.split('\0') as [string, string, string, string, string]
    return commitOf(sha, parents, seconds, author, subject)
  })
}

export function parseCommitMessage(stdout: string): Omit<GitCommitDetail, 'files'> {
  const [sha, parents, author, email, seconds, subject, body] = stdout.split('\0')
  if (body === undefined)
    throw new Error(`Unexpected show output: ${stdout}`)
  return { ...commitOf(sha!, parents!, seconds!, author!, subject!), email: email!, body: body.trim() }
}

/** `--name-status -z` 與 `--numstat -z` 的輸出，兩者都不偵測改名 */
export function parseCommitFiles(nameStatus: string, numstat: string): GitCommitFile[] {
  const fields = nameStatus.split('\0')
  const statuses = new Map<string, GitFileStatus>()
  for (let index = 0; index + 1 < fields.length; index += 2)
    statuses.set(fields[index + 1]!, fields[index] as GitFileStatus)
  // 二進位檔的行數是 `-`
  const count = (value: string) => value === '-' ? null : Number(value)
  return numstat.split('\0').filter(Boolean).map((record) => {
    const [added, deleted, ...rest] = record.split('\t')
    const path = rest.join('\t')
    const status = statuses.get(path)
    if (!status)
      throw new Error(`No status for ${path}`)
    return { path, status, added: count(added!), deleted: count(deleted!) }
  })
}
