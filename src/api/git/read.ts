import type { GitOperation, GitRepoState, GitRunner, GitRunOutcome, GitStateOptions, GitStateResult } from './types'
import {
  BRANCHES_ARGS,
  compareArgs,
  compareRemoteArgs,
  CURRENT_BRANCH_ARGS,
  GIT_DIR_ARGS,
  GIT_READ_TIMEOUT_MS,
  HEAD_ARGS,
  OPERATION_MARKERS,
  REBASE_HEAD_NAME_FILES,
  REMOTE_HEADS_ARGS,
  REMOTES_ARGS,
  STATUS_ARGS,
} from './args'
import { outputOf, redactCredentials } from './output'
import { branchNameOf, parseBranches, parseComparison, parseRemoteDefaultBranches, parseRemoteRefs, parseRemotes, parseStatus } from './parse'
import { mergeTargetOf, preferredRemotes, pushedUpstream } from './rules'

const COMPARE_CONCURRENCY = 8

class GitReadError extends Error {
  constructor(readonly outcome: GitRunOutcome) {
    super('git read failed')
  }
}

export async function readGitState(git: GitRunner, { compareAll = false, rememberedTarget = null }: GitStateOptions = {}): Promise<GitStateResult> {
  try {
    const gitDir = await git.run(GIT_DIR_ARGS, { timeoutMs: GIT_READ_TIMEOUT_MS })
    if (gitDir.kind === 'exited' && gitDir.status !== 0 && gitDir.stderr.includes('not a git repository'))
      return { kind: 'not-a-repo' }

    const state = await readRepo(git, stdoutOf(gitDir).trim(), rememberedTarget)
    const others = state.branches.filter(branch => branch.name !== state.branch).map(branch => branch.name)
    if (state.head)
      await compare(git, state, compareAll ? others : others.filter(name => name === state.mergeTarget))
    return { kind: 'ready', state }
  }
  catch (error) {
    if (!(error instanceof GitReadError))
      return { kind: 'read-failed', output: redactCredentials(error instanceof Error ? error.message : String(error)) }
    if (error.outcome.kind === 'not-installed')
      return { kind: 'not-installed' }
    if (error.outcome.kind === 'timed-out')
      return { kind: 'read-failed', output: `git did not finish within ${GIT_READ_TIMEOUT_MS / 1000} seconds.` }
    return { kind: 'read-failed', output: outputOf(error.outcome) }
  }
}

function stdoutOf(outcome: GitRunOutcome): string {
  if (outcome.kind !== 'exited' || outcome.status !== 0)
    throw new GitReadError(outcome)
  return outcome.stdout
}

async function readRepo(git: GitRunner, gitDir: string, rememberedTarget: string | null): Promise<GitRepoState> {
  const run = (args: string[]) => git.run(args, { timeoutMs: GIT_READ_TIMEOUT_MS })
  const read = async (args: string[]) => stdoutOf(await run(args))
  // `symbolic-ref -q` 與 `rev-parse -q --verify` 找不到時以 1 結束，不印訊息
  const readOptional = async (args: string[]) => {
    const outcome = await run(args)
    return outcome.kind === 'exited' && outcome.status === 1 ? null : stdoutOf(outcome).trim()
  }

  const [branchRef, head, branchesOutput, remotesOutput, remoteHeads, status, operation] = await Promise.all([
    readOptional(CURRENT_BRANCH_ARGS),
    readOptional(HEAD_ARGS),
    read(BRANCHES_ARGS),
    read(REMOTES_ARGS),
    read(REMOTE_HEADS_ARGS),
    read(STATUS_ARGS),
    findOperation(git, gitDir),
  ])
  const branches = parseBranches(branchesOutput)
  const remoteDefaultBranches = parseRemoteDefaultBranches(remoteHeads)

  const state: GitRepoState = {
    branch: branchRef && branchNameOf(branchRef),
    head,
    branches,
    remotes: parseRemotes(remotesOutput),
    remoteDefaultBranches,
    mergeTarget: mergeTargetOf({ branches, remoteDefaultBranches }, rememberedTarget),
    ...parseStatus(status),
    operation,
    operationBranch: operation === 'rebase' ? await rebasingBranch(git, gitDir) : null,
  }
  await findSameNameRemote(git, state, parseRemoteRefs(remoteHeads))
  return state
}

async function findSameNameRemote(git: GitRunner, state: GitRepoState, remoteRefs: Set<string>): Promise<void> {
  const branch = state.branches.find(each => each.name === state.branch)
  if (!branch || pushedUpstream(state, branch.name))
    return
  const remote = preferredRemotes(state).find(each => remoteRefs.has(`refs/remotes/${each}/${branch.name}`))
  if (!remote)
    return
  const outcome = await git.run(compareRemoteArgs(remote, branch.name), { timeoutMs: GIT_READ_TIMEOUT_MS })
  const { onlyBranch: behind, onlyHead: ahead } = parseComparison(stdoutOf(outcome))
  branch.sameNameRemote = { remote, branch: branch.name, ahead, behind, gone: false }
}

async function findOperation(git: GitRunner, gitDir: string): Promise<GitOperation | null> {
  const found = await Promise.all(OPERATION_MARKERS.map(([file]) => git.exists(`${gitDir}/${file}`)))
  const marked = OPERATION_MARKERS[found.indexOf(true)]?.[1]
  if (marked)
    return marked
  // 一次 cherry-pick 或 revert 多個 commit 時，衝突後用 `git commit` 會讓 git 刪掉 `CHERRY_PICK_HEAD`，`sequencer/` 還在
  if (!(await git.exists(`${gitDir}/sequencer`)) || !(await git.exists(`${gitDir}/sequencer/todo`)))
    return null
  return (await git.readText(`${gitDir}/sequencer/todo`)).startsWith('revert') ? 'revert' : 'cherry-pick'
}

async function rebasingBranch(git: GitRunner, gitDir: string): Promise<string | null> {
  for (const file of REBASE_HEAD_NAME_FILES) {
    if (!(await git.exists(`${gitDir}/${file}`)))
      continue
    const ref = (await git.readText(`${gitDir}/${file}`)).trim()
    // 不在分支上時，git 在這個檔案寫的是 `detached HEAD`
    return ref.startsWith('refs/heads/') ? branchNameOf(ref) : null
  }
  return null
}

async function compare(git: GitRunner, state: GitRepoState, names: string[]): Promise<void> {
  const pending = state.branches.filter(branch => names.includes(branch.name))
  for (let start = 0; start < pending.length; start += COMPARE_CONCURRENCY) {
    await Promise.all(pending.slice(start, start + COMPARE_CONCURRENCY).map(async (branch) => {
      const outcome = await git.run(compareArgs(branch.name), { timeoutMs: GIT_READ_TIMEOUT_MS })
      branch.comparison = parseComparison(stdoutOf(outcome))
    }))
  }
}
