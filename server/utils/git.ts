import type { GitActionResult, GitCommitResult, GitFetchResult, GitHistoryResult, GitMergePreview, GitMergeRequest, GitPushRequest, GitRunner, GitRunOutcome, GitStateOptions, GitStateResult } from '../../src/api/git/types'
import { execFile } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import process from 'node:process'
import { failedAction, mergeBranch, previewMerge, pushBranch } from '../../src/api/git/actions'
import { GIT_ENV, GIT_MAX_OUTPUT_BYTES, GIT_READ_TIMEOUT_MS } from '../../src/api/git/args'
import { fetchGitRemotes, readGitCommit, readGitHistory } from '../../src/api/git/history'
import { readGitState } from '../../src/api/git/read'
import { cliSettings } from './cli-resolver'
import { projectEntries } from './project-state'

const NOT_LISTED = 'This project is not in the project list.'
const INVALID_REQUEST = 'The request is not valid.'
// 這些變數會讓 git 改去操作別的 repo，不看執行時的資料夾
const REPO_OVERRIDES = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_NAMESPACE']

export async function projectGitState(input: unknown, options?: GitStateOptions): Promise<GitStateResult> {
  const git = await runnerFor(input)
  return git ? readGitState(git, options) : { kind: 'read-failed', output: NOT_LISTED }
}

export async function projectGitHistory(input: unknown): Promise<GitHistoryResult> {
  const git = await runnerFor(input)
  return git ? readGitHistory(git) : { kind: 'read-failed', output: NOT_LISTED }
}

export async function projectGitCommit(input: unknown, sha: unknown): Promise<GitCommitResult> {
  if (typeof sha !== 'string')
    return { kind: 'read-failed', output: INVALID_REQUEST }
  const git = await runnerFor(input)
  return git ? readGitCommit(git, sha) : { kind: 'read-failed', output: NOT_LISTED }
}

export async function fetchInProject(contentType: string | undefined, body: unknown): Promise<GitFetchResult> {
  if (!isJson(contentType))
    return { failures: [{ remote: null, output: INVALID_REQUEST }] }
  const git = await runnerFor((body as { path?: unknown } | null)?.path)
  return git ? fetchGitRemotes(git) : { failures: [{ remote: null, output: NOT_LISTED }] }
}

export async function previewInProject(contentType: string | undefined, body: unknown): Promise<GitMergePreview> {
  const { path, head, targetSha } = (body ?? {}) as Record<string, unknown>
  if (!isJson(contentType) || typeof head !== 'string' || typeof targetSha !== 'string')
    return { kind: 'unknown' }
  const git = await runnerFor(path)
  return git ? previewMerge(git, { head, targetSha }) : { kind: 'unknown' }
}

export async function mergeInProject(contentType: string | undefined, body: unknown): Promise<GitActionResult> {
  const request = isJson(contentType) ? mergeRequestOf(body) : null
  if (!request)
    return failedAction('merge', INVALID_REQUEST)
  const git = await runnerFor((body as { path?: unknown }).path)
  return git ? mergeBranch(git, request) : failedAction('merge', NOT_LISTED)
}

export async function pushInProject(contentType: string | undefined, body: unknown): Promise<GitActionResult> {
  const request = isJson(contentType) ? pushRequestOf(body) : null
  if (!request)
    return failedAction('push', INVALID_REQUEST)
  const git = await runnerFor((body as { path?: unknown }).path)
  return git ? pushBranch(git, request) : failedAction('push', NOT_LISTED)
}

// 瀏覽器不讓別的網站在沒有事先詢問的情況下送出 `application/json`，所以只收這一種
function isJson(contentType: string | undefined): boolean {
  return contentType?.split(';')[0]!.trim().toLowerCase() === 'application/json'
}

function isBranchName(value: unknown): value is string {
  return typeof value === 'string' && value !== '' && !value.startsWith('-')
}

function mergeRequestOf(body: unknown): GitMergeRequest | null {
  const { branch, head, target, targetSha, deleteBranch } = (body ?? {}) as Record<string, unknown>
  if (!isBranchName(branch) || !isBranchName(target) || typeof head !== 'string' || typeof targetSha !== 'string' || typeof deleteBranch !== 'boolean')
    return null
  return { branch, head, target, targetSha, deleteBranch }
}

function pushRequestOf(body: unknown): GitPushRequest | null {
  const { branch, sha, destination } = (body ?? {}) as Record<string, unknown>
  const { remote, branch: remoteBranch, setUpstream } = (destination ?? {}) as Record<string, unknown>
  if (!isBranchName(branch) || typeof sha !== 'string' || !isBranchName(remoteBranch) || typeof remote !== 'string' || typeof setUpstream !== 'boolean')
    return null
  return { branch, sha, destination: { remote, branch: remoteBranch, setUpstream } }
}

async function runnerFor(input: unknown): Promise<GitRunner | null> {
  const project = (await projectEntries()).find(entry => entry.path === input)?.path
  if (!project)
    return null

  const env: NodeJS.ProcessEnv = { ...process.env, ...GIT_ENV, ...(await cliSettings()).env }
  for (const name of REPO_OVERRIDES)
    delete env[name]
  return {
    run: (args, { timeoutMs }) => runGit(args, project, timeoutMs, env),
    exists: async path => (await statOrNull(path)) !== null,
    readText: path => readFile(path, 'utf8'),
    stat: async (path) => {
      const found = await statOrNull(path)
      return found && { mtimeMs: found.mtimeMs, size: found.size }
    },
  }
}

async function statOrNull(path: string) {
  try {
    return await stat(path)
  }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      return null
    throw error
  }
}

let gitUsable: Promise<boolean> | undefined

/** 沒裝 Xcode 開發工具的 Mac 上執行 /usr/bin/git 會跳出系統安裝提示，所以先問一次 */
function isGitUsable(): Promise<boolean> {
  gitUsable ??= new Promise((resolve) => {
    if (process.platform !== 'darwin')
      resolve(true)
    else
      execFile('/usr/bin/xcode-select', ['-p'], { timeout: GIT_READ_TIMEOUT_MS }, error => resolve(!error))
  })
  return gitUsable
}

async function runGit(args: string[], cwd: string, timeoutMs: number, env: NodeJS.ProcessEnv): Promise<GitRunOutcome> {
  if (!(await isGitUsable()))
    return { kind: 'not-installed' }

  const outcome = await new Promise<GitRunOutcome | 'missing'>((resolve) => {
    execFile('git', args, { cwd, env, timeout: timeoutMs, maxBuffer: GIT_MAX_OUTPUT_BYTES, encoding: 'utf8', windowsHide: true }, (error, stdout, stderr) => {
      if (!error)
        resolve({ kind: 'exited', status: 0, stdout, stderr })
      else if (error.killed)
        resolve({ kind: 'timed-out', stdout, stderr })
      else if (typeof error.code === 'number')
        resolve({ kind: 'exited', status: error.code, stdout, stderr })
      else if (error.code === 'ENOENT')
        resolve('missing')
      else
        resolve({ kind: 'failed', message: [stderr.trim(), error.message].filter(Boolean).join('\n') })
    })
  })
  if (outcome !== 'missing')
    return outcome
  // `execFile` 找不到 git，或 `cwd` 不存在，都回 `ENOENT`
  return await statOrNull(cwd) ? { kind: 'not-installed' } : { kind: 'failed', message: `${cwd} is not an existing folder.` }
}
