import type { GitBranch, GitOpenArchive, GitOperation, GitRepoState, GitRunner, GitRunOutcome, GitStateOptions, GitStateResult } from './types'
import {
  ARCHIVE_ROOT,
  ARCHIVE_TREE_ARGS,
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
  REMOTE_TIPS_ARGS,
  remoteArchiveArgs,
  REMOTES_ARGS,
  remoteTreeArgs,
  SHOW_PATHS_ARGS,
  STATUS_ARGS,
  UNPUSHED_ARCHIVE_ARGS,
  unpushedCountArgs,
} from './args'
import { outputOf, redactCredentials } from './output'
import { branchNameOf, parseArchiveLog, parseArchiveStatus, parseArchiveTree, parseBranches, parseComparison, parseRemoteDefaultBranches, parseRemoteRefs, parseRemotes, parseStatus } from './parse'
import { mergeTargetOf, preferredRemotes, pushedUpstream } from './rules'

const CONCURRENCY = 8

export class GitReadError extends Error {
  constructor(readonly outcome: GitRunOutcome) {
    super('git read failed')
  }
}

export async function readGitState(git: GitRunner, { compareAll = false, countAll = false, rememberedTarget = null }: GitStateOptions = {}): Promise<GitStateResult> {
  try {
    const gitDir = await git.run(GIT_DIR_ARGS, { timeoutMs: GIT_READ_TIMEOUT_MS })
    if (gitDir.kind === 'exited' && gitDir.status !== 0 && gitDir.stderr.includes('not a git repository'))
      return { kind: 'not-a-repo' }

    const state = await readRepo(git, stdoutOf(gitDir).trim(), { countAll, rememberedTarget })
    if (state.head && compareAll)
      await compare(git, state, state.branches.filter(branch => branch.name !== state.branch).map(branch => branch.name))
    return { kind: 'ready', state }
  }
  catch (error) {
    if (error instanceof GitReadError && error.outcome.kind === 'not-installed')
      return { kind: 'not-installed' }
    return { kind: 'read-failed', output: readFailureOutput(error) }
  }
}

export function readFailureOutput(error: unknown): string {
  if (!(error instanceof GitReadError))
    return redactCredentials(error instanceof Error ? error.message : String(error))
  if (error.outcome.kind === 'not-installed')
    return 'Git is not installed.'
  if (error.outcome.kind === 'timed-out')
    return `git did not finish within ${GIT_READ_TIMEOUT_MS / 1000} seconds.`
  return outputOf(error.outcome)
}

export function stdoutOf(outcome: GitRunOutcome): string {
  if (outcome.kind !== 'exited' || outcome.status !== 0)
    throw new GitReadError(outcome)
  return outcome.stdout
}

export function gitReader(git: GitRunner) {
  const run = (args: string[]) => git.run(args, { timeoutMs: GIT_READ_TIMEOUT_MS })
  return {
    read: async (args: string[]) => stdoutOf(await run(args)),
    // `symbolic-ref -q`、`rev-parse -q --verify`、`config --get` 找不到時以 1 結束
    readOptional: async (args: string[]) => {
      const outcome = await run(args)
      return outcome.kind === 'exited' && outcome.status === 1 ? null : stdoutOf(outcome).trim()
    },
  }
}

async function readRepo(git: GitRunner, gitDir: string, { countAll, rememberedTarget }: { countAll: boolean, rememberedTarget: string | null }): Promise<GitRepoState> {
  const { read, readOptional } = gitReader(git)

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
  const remotes = parseRemotes(remotesOutput)
  const remoteRefs = parseRemoteRefs(remoteHeads)

  const state: GitRepoState = {
    branch: branchRef && branchNameOf(branchRef),
    head,
    branches,
    remotes,
    remoteDefaultBranches,
    mergeTarget: mergeTargetOf({ branches, remoteDefaultBranches }, rememberedTarget),
    ...parseStatus(status),
    operation,
    operationBranch: operation === 'rebase' ? await rebasingBranch(git, gitDir) : null,
    ...await readArchives(git, { head, remotes, remoteRefs, status }),
  }
  await inBatches(countAll ? branches : branches.filter(branch => branch.name === state.branch), async (branch) => {
    await findSameNameRemote(git, state, branch, remoteRefs)
    if (remotes.length > 0 && !pushedUpstream(state, branch.name))
      branch.unpushedCount = Number((await read(unpushedCountArgs(branch.name))).trim())
  })
  return state
}

interface ArchiveSources {
  head: string | null
  remotes: string[]
  remoteRefs: Set<string>
  status: string
}

async function readArchives(git: GitRunner, { head, remotes, remoteRefs, status }: ArchiveSources): Promise<Pick<GitRepoState, 'openArchives' | 'archiveDirs'>> {
  const { read } = gitReader(git)
  try {
    const [paths, tree] = await Promise.all([read(SHOW_PATHS_ARGS), head ? read(ARCHIVE_TREE_ARGS) : ''])
    const [topLevel, prefix] = paths.split(/\r?\n/)
    const root = `${prefix}${ARCHIVE_ROOT}`
    const committed = new Set(parseArchiveTree(tree))
    const changed = parseArchiveStatus(status, root)

    const onDisk = new Set(committed)
    await inBatches(changed.removed.filter(dir => committed.has(dir)), async (dir) => {
      if (!(await git.exists(`${topLevel}/${root}${dir}`)))
        onDisk.delete(dir)
    })

    const uncommitted = changed.present.filter(dir => !committed.has(dir))
    const openArchives: GitOpenArchive[] = uncommitted.map(dir => ({ dir, stage: 'uncommitted' }))
    if (head && remotes.length > 0) {
      const added = parseArchiveLog(await read(UNPUSHED_ARCHIVE_ARGS), root).filter(dir => onDisk.has(dir))
      const unpushed = remoteRefs.size === 0 ? added : await missingOnRemotes(read, added)
      openArchives.push(...unpushed.map((dir): GitOpenArchive => ({ dir, stage: 'unpushed' })))
    }
    return { openArchives, archiveDirs: [...onDisk, ...uncommitted] }
  }
  catch {
    return { openArchives: null, archiveDirs: null }
  }
}

async function missingOnRemotes(read: (args: string[]) => Promise<string>, dirs: string[]): Promise<string[]> {
  const touched = new Set<string>()
  await inBatches(dirs, async (dir) => {
    if (await read(remoteArchiveArgs(dir)))
      touched.add(dir)
  })
  const missing = new Set(touched)
  if (missing.size) {
    const tips = [...new Set((await read(REMOTE_TIPS_ARGS)).split(/\r?\n/).filter(Boolean))]
    // TODO(debt): 每條遠端分支各跑一次 `ls-tree`。上限：幾百條遠端分支。升級條件：有資料夾在所有遠端分支上都找不到、git 狀態讀取明顯變慢時，改成一次查完所有分支。
    for (let start = 0; start < tips.length && missing.size; start += CONCURRENCY) {
      const wanted = [...missing]
      await Promise.all(tips.slice(start, start + CONCURRENCY).map(async (tip) => {
        for (const dir of parseArchiveTree(await read(remoteTreeArgs(tip, wanted))))
          missing.delete(dir)
      }))
    }
  }
  return dirs.filter(dir => !touched.has(dir) || missing.has(dir))
}

export async function inBatches<T>(items: T[], each: (item: T) => Promise<void>): Promise<void> {
  for (let start = 0; start < items.length; start += CONCURRENCY)
    await Promise.all(items.slice(start, start + CONCURRENCY).map(each))
}

async function findSameNameRemote(git: GitRunner, state: GitRepoState, branch: GitBranch, remoteRefs: Set<string>): Promise<void> {
  if (pushedUpstream(state, branch.name))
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
  await inBatches(pending, async (branch) => {
    const outcome = await git.run(compareArgs(branch.name), { timeoutMs: GIT_READ_TIMEOUT_MS })
    branch.comparison = parseComparison(stdoutOf(outcome))
  })
}
