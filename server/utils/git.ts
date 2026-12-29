import type { GitActionResult, GitChangesResult, GitCommitRequest, GitCommitResult, GitFetchResult, GitHistoryResult, GitIndexRunner, GitMergePreview, GitMergeRequest, GitPushRequest, GitRunOptions, GitRunOutcome, GitStateOptions, GitStateResult } from '../../src/api/git/types'
import { execFile } from 'node:child_process'
import { readdir, readFile, rm, stat } from 'node:fs/promises'
import process from 'node:process'
import { readUncommittedChanges } from '../../src/api/commit/changes'
import { commitFiles } from '../../src/api/commit/commit'
import { failedAction, mergeBranch, previewMerge, pushBranch } from '../../src/api/git/actions'
import { GIT_ENV, GIT_MAX_OUTPUT_BYTES, GIT_READ_TIMEOUT_MS, REPO_OVERRIDES } from '../../src/api/git/args'
import { fetchGitRemotes, readGitCommit, readGitHistory } from '../../src/api/git/history'
import { readGitState } from '../../src/api/git/read'
import { cliSettings } from './cli-resolver'
import { projectEntries } from './project-state'

export const NOT_LISTED = 'This project is not in the project list.'
export const INVALID_REQUEST = 'The request is not valid.'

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

export async function projectUncommittedChanges(input: unknown): Promise<GitChangesResult> {
  const git = await runnerFor(input)
  return git ? readUncommittedChanges(git) : { kind: 'read-failed', output: NOT_LISTED }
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

export async function commitInProject(contentType: string | undefined, body: unknown): Promise<GitActionResult> {
  const request = isJson(contentType) ? commitRequestOf(body) : null
  if (!request)
    return failedAction('commit', INVALID_REQUEST)
  const git = await runnerFor((body as { path?: unknown }).path)
  return git ? commitFiles(git, request) : failedAction('commit', NOT_LISTED)
}

// 瀏覽器不讓別的網站在沒有事先詢問的情況下送出 `application/json`，所以只收這一種
export function isJson(contentType: string | undefined): boolean {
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

function commitRequestOf(body: unknown): GitCommitRequest | null {
  const { branch, message, paths } = (body ?? {}) as Record<string, unknown>
  if (!isBranchName(branch) || typeof message !== 'string' || !Array.isArray(paths) || !paths.every(path => typeof path === 'string'))
    return null
  return { branch, message, paths }
}

export async function runnerFor(input: unknown): Promise<GitIndexRunner | null> {
  const project = (await projectEntries()).find(entry => entry.path === input)?.path
  if (!project)
    return null

  const env: NodeJS.ProcessEnv = { ...process.env, ...GIT_ENV, ...(await cliSettings()).env }
  for (const name of REPO_OVERRIDES)
    delete env[name]
  return {
    run: (args, options) => runGit(args, project, options, env),
    exists: async path => (await statOrNull(path)) !== null,
    readText: path => readFile(path, 'utf8'),
    stat: async (path) => {
      const found = await statOrNull(path)
      return found && { mtimeMs: found.mtimeMs, size: found.size }
    },
    remove: path => rm(path, { force: true }),
    list: path => readdir(path),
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

async function runGit(args: string[], cwd: string, { timeoutMs, input, env: extraEnv = {} }: GitRunOptions, baseEnv: NodeJS.ProcessEnv): Promise<GitRunOutcome> {
  if (!(await isGitUsable()))
    return { kind: 'not-installed' }

  const env = { ...baseEnv }
  for (const [name, value] of Object.entries(extraEnv)) {
    if (value === null)
      delete env[name]
    else
      env[name] = value
  }
  const outcome = await new Promise<GitRunOutcome | 'missing'>((resolve) => {
    const child = execFile('git', args, { cwd, env, timeout: timeoutMs, maxBuffer: GIT_MAX_OUTPUT_BYTES, encoding: 'utf8', windowsHide: true }, (error, stdout, stderr) => {
      if (!error)
        resolve({ kind: 'exited', status: 0, stdout, stderr })
      else if (error.killed)
        resolve({ kind: 'timed-out', stdout, stderr })
      else if (typeof error.code === 'number')
        resolve({ kind: 'exited', status: error.code, stdout, stderr })
      else if (error.code === 'ENOENT')
        resolve('missing')
      else if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER')
        resolve({ kind: 'failed', message: `git printed more than ${GIT_MAX_OUTPUT_BYTES} bytes.`, tooLong: true })
      else
        resolve({ kind: 'failed', message: [stderr.trim(), error.message].filter(Boolean).join('\n') })
    })
    if (input !== undefined) {
      // git 沒讀完就結束時，Node 在 stdin 上觸發 `EPIPE`，沒有人接就變成 uncaught exception
      child.stdin?.on('error', () => {})
      child.stdin?.end(input)
    }
  })
  if (outcome !== 'missing')
    return outcome
  // `execFile` 找不到 git，或 `cwd` 不存在，都回 `ENOENT`
  return await statOrNull(cwd) ? { kind: 'not-installed' } : { kind: 'failed', message: `${cwd} is not an existing folder.` }
}
