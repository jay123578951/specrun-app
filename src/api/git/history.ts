import type { GitCommitResult, GitFetchFailure, GitFetchResult, GitHistoryResult, GitRunner, GitRunOutcome } from './types'
import {
  COMMIT_ID,
  commitFilesArgs,
  commitMessageArgs,
  CURRENT_BRANCH_ARGS,
  FETCH_HEAD_PATH_ARGS,
  fetchArgs,
  fetchRefspecsArgs,
  GIT_FETCH_TIMEOUT_MS,
  GIT_GRAPH_LIMIT,
  GIT_READ_TIMEOUT_MS,
  GRAPH_REFS_ARGS,
  graphLogArgs,
  HEAD_ARGS,
  REMOTES_ARGS,
  USER_NAME_ARGS,
} from './args'
import { outputOf, succeeded } from './output'
import { branchNameOf, parseCommitFiles, parseCommitMessage, parseGraphLog, parseGraphRefs, parseRemotes } from './parse'
import { gitReader, readFailureOutput } from './read'

export async function readGitHistory(git: GitRunner): Promise<GitHistoryResult> {
  const { read, readOptional } = gitReader(git)
  try {
    const [branchRef, head, refs, remotes, userName, fetchHead] = await Promise.all([
      readOptional(CURRENT_BRANCH_ARGS),
      readOptional(HEAD_ARGS),
      read(GRAPH_REFS_ARGS),
      read(REMOTES_ARGS),
      readOptional(USER_NAME_ARGS),
      read(FETCH_HEAD_PATH_ARGS),
    ])
    const commits = parseGraphLog(await read(graphLogArgs(head !== null)))
    // fetch 失敗時 git 也會重寫 `FETCH_HEAD`，內容是空的
    const file = await git.stat(fetchHead.trim())
    return {
      kind: 'ready',
      graph: {
        commits: commits.slice(0, GIT_GRAPH_LIMIT),
        truncated: commits.length > GIT_GRAPH_LIMIT,
        ...parseGraphRefs(refs),
        head,
        branch: branchRef && branchNameOf(branchRef),
        userName,
        remotes: parseRemotes(remotes),
      },
      fetchedAt: file && file.size > 0 ? file.mtimeMs : null,
    }
  }
  catch (error) {
    return { kind: 'read-failed', output: readFailureOutput(error) }
  }
}

export async function readGitCommit(git: GitRunner, sha: string): Promise<GitCommitResult> {
  if (!COMMIT_ID.test(sha))
    return { kind: 'read-failed', output: 'This is not a commit id.' }
  const { read } = gitReader(git)
  try {
    const [message, nameStatus, numstat] = await Promise.all([
      read(commitMessageArgs(sha)),
      read(commitFilesArgs(sha, '--name-status')),
      read(commitFilesArgs(sha, '--numstat')),
    ])
    return { kind: 'ready', commit: { ...parseCommitMessage(message), files: parseCommitFiles(nameStatus, numstat) } }
  }
  catch (error) {
    return { kind: 'read-failed', output: readFailureOutput(error) }
  }
}

export async function fetchGitRemotes(git: GitRunner): Promise<GitFetchResult> {
  const listed = await git.run(REMOTES_ARGS, { timeoutMs: GIT_READ_TIMEOUT_MS })
  if (!succeeded(listed))
    return { failures: [{ remote: null, output: fetchOutput(listed, GIT_READ_TIMEOUT_MS) }] }

  const failures: GitFetchFailure[] = []
  // 依序執行：每一次都寫同一個 `FETCH_HEAD`
  for (const remote of parseRemotes(listed.stdout)) {
    const config = await git.run(fetchRefspecsArgs(remote), { timeoutMs: GIT_READ_TIMEOUT_MS })
    if (config.kind !== 'exited' || config.status > 1) {
      failures.push({ remote, output: fetchOutput(config, GIT_READ_TIMEOUT_MS) })
      continue
    }
    const outcome = await git.run(fetchArgs(remote, config.stdout.split('\n')), { timeoutMs: GIT_FETCH_TIMEOUT_MS })
    if (!succeeded(outcome))
      failures.push({ remote, output: fetchOutput(outcome, GIT_FETCH_TIMEOUT_MS) })
  }
  return { failures }
}

function fetchOutput(outcome: GitRunOutcome, timeoutMs: number): string {
  if (outcome.kind === 'not-installed')
    return 'Git is not installed.'
  const timedOut = outcome.kind === 'timed-out' ? `git did not finish within ${timeoutMs / 1000} seconds.` : ''
  return [outputOf(outcome), timedOut].filter(Boolean).join('\n')
}
