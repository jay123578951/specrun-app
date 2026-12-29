import type { GitActionResult, GitFailedAction, GitFailure, GitMergeCommits, GitMergePreview, GitMergeRequest, GitPushRequest, GitRunner, GitRunOutcome, GitStateResult } from './types'
import {
  branchTipArgs,
  changedPathsArgs,
  COMMIT_ID,
  commitTreeArgs,
  CURRENT_BRANCH_ARGS,
  deleteBranchArgs,
  GIT_MERGE_TIMEOUT_MS,
  GIT_PUSH_TIMEOUT_MS,
  GIT_READ_TIMEOUT_MS,
  HEAD_ARGS,
  isAncestorArgs,
  mergeTreeArgs,
  moveBranchArgs,
  pushArgs,
  STATUS_ARGS,
  switchArgs,
} from './args'
import { outputOf, succeeded } from './output'
import { branchNameOf, parseMergeTree, parseStatusPaths } from './parse'
import { readGitState } from './read'
import { describeGitPanel, isBlocked, pushableCount, pushDestination } from './rules'

export const CHANGED = 'The branches changed. Check the latest status, then try again.'

const UNCOMMITTED_OVERLAP = /^error: Your local changes to the following files would be overwritten by checkout:/m
const UNTRACKED_OVERLAP = /^error: (?:The following untracked working tree files would be (?:overwritten|removed) by checkout|Updating the following directories would lose untracked files in them):/m

export async function previewMerge(git: GitRunner, { head, targetSha }: GitMergeCommits): Promise<GitMergePreview> {
  if (!COMMIT_ID.test(head) || !COMMIT_ID.test(targetSha))
    return { kind: 'unknown' }
  return parseMergeTree(await git.run(mergeTreeArgs(targetSha, head), { timeoutMs: GIT_MERGE_TIMEOUT_MS }))
}

export async function mergeBranch(git: GitRunner, request: GitMergeRequest): Promise<GitActionResult> {
  const { branch, head, target, targetSha } = request
  const fail = (reason: string, ...outcomes: GitRunOutcome[]) => failedAction('merge', reason, ...outcomes)
  const step = (args: string[]) => git.run(args, { timeoutMs: GIT_MERGE_TIMEOUT_MS })

  const read = await readGitState(git)
  if (read.kind !== 'ready' || isBlocked(read.state))
    return notReady('merge', read)
  const { state } = read
  const destination = state.branches.find(each => each.name === target)
  if (state.branch !== branch || state.head !== head || target === branch || destination?.sha !== targetSha)
    return fail(CHANGED)
  if (destination.worktreePath)
    return fail(`${target} is open in another folder: ${destination.worktreePath}`)

  const isAncestor = (ancestor: string, descendant: string) => git.run(isAncestorArgs(ancestor, descendant), { timeoutMs: GIT_READ_TIMEOUT_MS })
  const ancestor = await isAncestor(targetSha, head)
  const forward = succeeded(ancestor)
  if (!forward && !(ancestor.kind === 'exited' && ancestor.status === 1))
    return fail(reasonOf(ancestor, GIT_READ_TIMEOUT_MS), ancestor)

  let merged = head
  if (!forward) {
    if (succeeded(await isAncestor(head, targetSha)))
      return fail(`${target} already has everything on this branch.`)
    const tree = await step(mergeTreeArgs(targetSha, head))
    const preview = parseMergeTree(tree)
    if (preview.kind === 'conflicts')
      return { ok: false, failure: { action: 'merge', reason: `${target} and ${branch} have conflicts.`, output: preview.files.join('\n') } }
    if (preview.kind === 'unknown')
      return fail(`Could not check ${target} for conflicts.`, tree)
    const committed = await step(commitTreeArgs(preview.tree, [targetSha, head], `Merge branch '${branch}' into ${target}`))
    if (!succeeded(committed))
      return fail(reasonOf(committed, GIT_MERGE_TIMEOUT_MS), committed)
    merged = committed.stdout.trim()
  }

  // 兩個訊息都照 git 自己寫進 reflog 的格式
  const undo = () => step(moveBranchArgs(target, { from: merged, to: targetSha, subject: `reset: moving to ${targetSha}` }))
  const subject = `merge ${branch}: ${forward ? 'Fast-forward' : 'Merge made by the \'ort\' strategy.'}`

  // git 寫不進檔案時只印錯誤、仍以 0 結束，所以比較切換前後的 `status`。直接接上去的合併不更新檔案
  const listChanged = forward ? null : await watchFiles(git, head, merged)

  const moved = await step(moveBranchArgs(target, { from: targetSha, to: merged, subject }))
  if (!succeeded(moved)) {
    if (moved.kind === 'timed-out')
      await undo()
    const changed = /is at \S+ but expected/.test(outputOf(moved))
    return fail(changed ? CHANGED : reasonOf(moved, GIT_MERGE_TIMEOUT_MS), moved)
  }

  const restore = async (reason: string, ...outcomes: GitRunOutcome[]) => {
    const restored = await undo()
    return succeeded(restored)
      ? fail(reason, ...outcomes)
      : fail(`${target} was moved to ${merged.slice(0, 7)} and could not be moved back.`, ...outcomes, restored)
  }

  // 目前分支在上面的核對之後多了 commit 時，`switch` 會把那個 commit 的檔案從資料夾拿掉
  const look = (args: string[]) => git.run(args, { timeoutMs: GIT_READ_TIMEOUT_MS })
  const [current, tip] = await Promise.all([look(CURRENT_BRANCH_ARGS), look(HEAD_ARGS)])
  if (current.kind !== 'exited' || tip.kind !== 'exited') {
    const unread = current.kind === 'exited' ? tip : current
    return restore(reasonOf(unread, GIT_READ_TIMEOUT_MS), unread)
  }
  if (current.status !== 0 || tip.status !== 0 || branchNameOf(current.stdout) !== branch || tip.stdout.trim() !== head)
    return restore(CHANGED)

  const switched = await step(switchArgs(target))
  if (!succeeded(switched)) {
    const current = await git.run(CURRENT_BRANCH_ARGS, { timeoutMs: GIT_READ_TIMEOUT_MS })
    if (current.kind !== 'exited')
      return fail(`Could not check whether the merge into ${target} finished.`, switched, current)
    // `post-checkout` 程式失敗時，`git switch` 切換完成了也以非零結束
    if (branchNameOf(current.stdout) !== target) {
      const failed = await restore(switchReason(switched, target), switched)
      const changed = await listChanged?.() ?? []
      if (failed.ok || changed.length === 0)
        return failed
      return {
        ok: false,
        failure: {
          action: 'merge',
          reason: `${sentence(failed.failure.reason)} ${changed.length} ${plural(changed, 'file')} here may already be from ${target}. Check ${plural(changed, 'it', 'them')} before you commit.`,
          output: [failed.failure.output, `Files that may be from ${target}:`, ...changed].filter(Boolean).join('\n'),
        },
      }
    }
  }

  const differing = listChanged ? await listChanged() : []
  if (!differing) {
    return request.deleteBranch
      ? failedAction('delete-branch', `${branch} is merged into ${target}. It was kept because the files here could not be checked.`, switched)
      : { ok: true }
  }
  if (differing.length > 0) {
    return {
      ok: false,
      failure: {
        action: 'update-files',
        reason: `${branch} is merged into ${target}, but ${differing.length} ${plural(differing, 'file')} here ${plural(differing, 'differs', 'differ')} from ${target}. Check ${plural(differing, 'it', 'them')} before you commit.`,
        output: [outputOf(switched), `Files that differ from ${target}:`, ...differing].filter(Boolean).join('\n'),
      },
    }
  }

  return request.deleteBranch ? deleteMerged(git, request) : { ok: true }
}

async function watchFiles(git: GitRunner, from: string, to: string): Promise<() => Promise<string[] | null>> {
  const run = (args: string[]) => git.run(args, { timeoutMs: GIT_READ_TIMEOUT_MS })
  const before = await run(STATUS_ARGS)
  return async () => {
    const [after, changed] = await Promise.all([run(STATUS_ARGS), run(changedPathsArgs(from, to))])
    if (!succeeded(before) || !succeeded(after) || !succeeded(changed))
      return null
    const known = new Set(parseStatusPaths(before.stdout))
    const updated = new Set(changed.stdout.split('\0'))
    return parseStatusPaths(after.stdout).filter(path => updated.has(path) && !known.has(path)).sort()
  }
}

function switchReason(switched: GitRunOutcome, target: string): string {
  const output = outputOf(switched)
  if (UNCOMMITTED_OVERLAP.test(output))
    return `Your uncommitted changes overlap with files from ${target}. Commit them first, then try again.`
  if (UNTRACKED_OVERLAP.test(output))
    return `${target} would overwrite or remove files here that are not in git. Move them first, then try again.`
  return reasonOf(switched, GIT_MERGE_TIMEOUT_MS)
}

function sentence(text: string): string {
  return text.endsWith('.') ? text : `${text}.`
}

function plural(items: unknown[], one: string, many = `${one}s`): string {
  return items.length === 1 ? one : many
}

async function deleteMerged(git: GitRunner, { branch, head, target }: GitMergeRequest): Promise<GitActionResult> {
  const tip = await git.run(branchTipArgs(branch), { timeoutMs: GIT_READ_TIMEOUT_MS })
  if (tip.kind === 'exited' && tip.status === 1)
    return { ok: true }
  if (tip.kind === 'exited' && tip.status === 0 && tip.stdout.trim() !== head)
    return failedAction('delete-branch', `${branch} is merged into ${target}. It was kept because it has newer commits.`)

  const deleted = succeeded(tip) ? await git.run(deleteBranchArgs(branch), { timeoutMs: GIT_MERGE_TIMEOUT_MS }) : tip
  return succeeded(deleted)
    ? { ok: true }
    : failedAction('delete-branch', `${branch} is merged into ${target}. Only deleting it failed.`, deleted)
}

export async function pushBranch(git: GitRunner, { branch, sha, destination }: GitPushRequest): Promise<GitActionResult> {
  const read = await readGitState(git, { countAll: true })
  if (read.kind !== 'ready' || isBlocked(read.state))
    return notReady('push', read)
  const { state } = read
  const current = pushDestination(state, branch)
  const unchanged = state.branches.find(each => each.name === branch)?.sha === sha
    && current?.remote === destination.remote
    && current.branch === destination.branch
    && current.setUpstream === destination.setUpstream
  if (!unchanged || pushableCount(state, branch) === 0)
    return failedAction('push', CHANGED)

  const pushed = await git.run(pushArgs(branch, destination), { timeoutMs: GIT_PUSH_TIMEOUT_MS })
  return succeeded(pushed)
    ? { ok: true }
    : { ok: false, failure: { action: 'push', ...pushReason(pushed, destination.remote), output: outputOf(pushed), destination } }
}

// 只比對 git、ssh、curl 自己的句型：`pre-push` 程式也可能印出 `timed out` 或 `Permission denied`
const SIGN_IN_FAILED = /could not read (?:Username|Password) for |Permission denied \((?!os error)|Permission denied, please try again|Authentication failed for /
const UNREACHABLE = new RegExp([
  /unable to access '[^\n]*': (?:Could not resolve (?:host|proxy)|Failed to connect to|Connection (?:timed out|refused)|Operation timed out|Resolving timed out)/,
  /RPC failed; curl (?:6|7|28) /,
  /^ssh: (?:Could not resolve hostname|connect to host)/,
  /^Connection (?:timed out during banner exchange|to \S+ port \d+ timed out)/,
  /errno=(?:Connection refused|Connection timed out|Operation timed out|Network is unreachable|No route to host)/,
].map(pattern => pattern.source).join('|'), 'm')

function pushReason(outcome: GitRunOutcome, remote: string): Pick<GitFailure, 'reason' | 'cause'> {
  const output = outputOf(outcome)
  if (/^!\t[^\t]*\t.*\((?:fetch first|non-fast-forward)\)/m.test(output))
    return { reason: 'The remote has new commits.', cause: 'remote-ahead' }
  if (SIGN_IN_FAILED.test(output))
    return { reason: `Could not sign in to ${remote}.` }
  if (UNREACHABLE.test(output))
    return { reason: `Could not reach ${remote}.` }
  return { reason: reasonOf(outcome, GIT_PUSH_TIMEOUT_MS) }
}

export function reasonOf(outcome: GitRunOutcome, timeoutMs: number, fallback = 'git reported an error.'): string {
  if (outcome.kind === 'timed-out')
    return timeoutMs < 120_000 ? `It did not finish within ${timeoutMs / 1000} seconds.` : `It did not finish within ${timeoutMs / 60_000} minutes.`
  if (outcome.kind === 'not-installed')
    return 'Git is not installed.'
  return /^(?:error|fatal): (.+)$/m.exec(outputOf(outcome))?.[1] ?? fallback
}

export function notReady(action: GitFailedAction, read: GitStateResult): GitActionResult {
  const reason = describeGitPanel(read).statusLines.join('  ·  ')
  return { ok: false, failure: { action, reason, output: read.kind === 'read-failed' ? read.output : '' } }
}

export function failedAction(action: GitFailedAction, reason: string, ...outcomes: GitRunOutcome[]): GitActionResult {
  return { ok: false, failure: { action, reason, output: outcomes.map(outputOf).filter(Boolean).join('\n') } }
}
