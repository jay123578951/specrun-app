import type { GitActionResult, GitCommitResult, GitFetchResult, GitFileStat, GitHistoryResult, GitMergeCommits, GitMergePreview, GitMergeRequest, GitPushRequest, GitRunner, GitRunOutcome, GitStateOptions, GitStateResult } from '../git/types'
import * as actions from '../git/actions'
import { GIT_ENV, GIT_MAX_OUTPUT_BYTES } from '../git/args'
import { fetchGitRemotes, readGitCommit, readGitHistory } from '../git/history'
import { readGitState } from '../git/read'
import { cliSettings } from './cli'
import { config } from './config-store'
import { isGitUsable } from './git-usable'
import { parentDir } from './paths'
import { currentProjectPath, ensureAccess } from './projects'
import { canonicalPath, pathExists, readTextFile, spawnBin, statPath } from './shell'

type RunnerOutcome = { ok: true, git: GitRunner } | { ok: false, message: string }

export async function getGitState(projectPath: string, options?: GitStateOptions): Promise<GitStateResult> {
  const runner = await runnerFor(projectPath)
  return runner.ok ? readGitState(runner.git, options) : { kind: 'read-failed', output: runner.message }
}

export async function getGitHistory(projectPath: string): Promise<GitHistoryResult> {
  const runner = await runnerFor(projectPath)
  return runner.ok ? readGitHistory(runner.git) : { kind: 'read-failed', output: runner.message }
}

export async function getGitCommit(projectPath: string, sha: string): Promise<GitCommitResult> {
  const runner = await runnerFor(projectPath)
  return runner.ok ? readGitCommit(runner.git, sha) : { kind: 'read-failed', output: runner.message }
}

export async function fetchRemotes(projectPath: string): Promise<GitFetchResult> {
  const runner = await runnerFor(projectPath)
  return runner.ok ? fetchGitRemotes(runner.git) : { failures: [{ remote: null, output: runner.message }] }
}

export async function previewMerge(projectPath: string, commits: GitMergeCommits): Promise<GitMergePreview> {
  const runner = await runnerFor(projectPath)
  return runner.ok ? actions.previewMerge(runner.git, commits) : { kind: 'unknown' }
}

export async function mergeBranch(projectPath: string, request: GitMergeRequest): Promise<GitActionResult> {
  const runner = await runnerFor(projectPath)
  return runner.ok ? actions.mergeBranch(runner.git, request) : actions.failedAction('merge', runner.message)
}

export async function pushBranch(projectPath: string, request: GitPushRequest): Promise<GitActionResult> {
  const runner = await runnerFor(projectPath)
  return runner.ok ? actions.pushBranch(runner.git, request) : actions.failedAction('push', runner.message)
}

async function runnerFor(projectPath: string): Promise<RunnerOutcome> {
  try {
    if (!(await config()).projects.includes(projectPath) && projectPath !== await currentProjectPath())
      return { ok: false, message: 'This project is not in the project list.' }

    const cwd = await canonicalPath(projectPath)
    await ensureAccess(cwd)
    if (!(await statPath(cwd)).isDirectory)
      return { ok: false, message: `${projectPath} is not an existing folder.` }

    const env = { ...GIT_ENV, ...await loginShellPath() }
    return {
      ok: true,
      git: {
        run: (args, { timeoutMs }) => runGit(args, cwd, timeoutMs, env),
        exists: path => withAccess(path, pathExists),
        readText: path => withAccess(path, readTextFile),
        stat: path => withAccess(path, fileStat),
      },
    }
  }
  catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

async function loginShellPath(): Promise<Record<string, string> | undefined> {
  try {
    return (await cliSettings()).env
  }
  catch {
    return undefined
  }
}

// git 目錄可能在專案資料夾外面（worktree，或專案是 repo 裡的子資料夾），Tauri 的 fs plugin 要另外授權才讀得到
async function withAccess<T>(path: string, read: (path: string) => Promise<T>): Promise<T> {
  await ensureAccess(parentDir(path))
  return read(path)
}

async function fileStat(path: string): Promise<GitFileStat | null> {
  if (!(await pathExists(path)))
    return null
  const { mtime, size } = await statPath(path)
  return mtime === null ? null : { mtimeMs: mtime, size }
}

async function runGit(args: string[], cwd: string, timeoutMs: number, env: Record<string, string>): Promise<GitRunOutcome> {
  if (!(await isGitUsable()))
    return { kind: 'not-installed' }

  const outcome = await spawnBin('git', args, cwd, { timeoutMs, maxOutputBytes: GIT_MAX_OUTPUT_BYTES }, env)
  if (!outcome.ok) {
    // Rust 找不到執行檔時，Unix 回 `os error 2`，Windows 回 `program not found`
    return /os error 2\)|program not found/.test(outcome.message)
      ? { kind: 'not-installed' }
      : { kind: 'failed', message: outcome.message }
  }

  const { status, stdout, stderr, timedOut, truncated } = outcome.result
  if (timedOut)
    return { kind: 'timed-out', stdout, stderr }
  if (truncated)
    return { kind: 'failed', message: `git printed more than ${GIT_MAX_OUTPUT_BYTES} bytes.` }
  if (status === null)
    return { kind: 'failed', message: [stderr.trim(), 'git was stopped before it finished.'].filter(Boolean).join('\n') }
  return { kind: 'exited', status, stdout, stderr }
}
