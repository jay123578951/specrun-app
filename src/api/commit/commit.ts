import type { GitActionResult, GitCommitRequest, GitIndexRunner, GitRunOutcome } from '../git/types'
import { CHANGED, failedAction, notReady, reasonOf } from '../git/actions'
import {
  COMMIT_ARGS,
  commitParentsArgs,
  commitsSinceArgs,
  committedEntriesArgs,
  CURRENT_BRANCH_ARGS,
  EDIT_INDEX_ARGS,
  GIT_COMMIT_TIMEOUT_MS,
  GIT_READ_TIMEOUT_MS,
  hasStagedArgs,
  HEAD_ARGS,
  MISSING_FILES_ARGS,
  REFRESH_INDEX_ARGS,
  stageFilesArgs,
  STATUS_ARGS,
  TOP_LEVEL_ARGS,
  treesSinceArgs,
  WRITE_TREE_ARGS,
} from '../git/args'
import { outputOf, succeeded } from '../git/output'
import { branchNameOf, parseUncommittedFiles } from '../git/parse'
import { gitReader, GitReadError, readGitState, stdoutOf } from '../git/read'
import { isBlocked } from '../git/rules'
import { indexEntry, removedEntry, retry, withScratchIndex } from './scratch-index'

const NOTHING_TO_COMMIT = 'The selected files have no changes to commit.'
// `git commit` 在 stdout 印出 `[<分支> <建立的 commit>] <標題>`，檢查程式的輸出走 stderr
const PRINTED_COMMIT = /^\[\S+ ([\da-f]{4,64})\] /m
const NO_IDENTITY = /Please tell me who you are|^fatal: (?:no (?:name|email) was given|empty ident name|unable to auto-detect (?:name|email address))/m

export async function commitFiles(git: GitIndexRunner, { branch, message, paths }: GitCommitRequest): Promise<GitActionResult> {
  if (!message.trim())
    return failedAction('commit', 'The message is empty.')

  const read = await readGitState(git)
  if (read.kind !== 'ready' || isBlocked(read.state) || !read.state.head)
    return notReady('commit', read)
  const { head } = read.state
  if (read.state.branch !== branch)
    return failedAction('commit', CHANGED)

  const deadline = Date.now() + GIT_COMMIT_TIMEOUT_MS
  const timeLeft = () => Math.max(1, deadline - Date.now())
  const step = async (args: string[], input?: string, env?: Record<string, string>) => stdoutOf(await git.run(args, { timeoutMs: timeLeft(), input, env }))

  try {
    const files = new Map(parseUncommittedFiles(await step(STATUS_ARGS)).map(file => [file.path, file]))
    const chosen = paths.flatMap(path => files.get(path) ?? [])
    if (chosen.length === 0)
      return failedAction('commit', NOTHING_TO_COMMIT)
    const topLevel = (await step(TOP_LEVEL_ARGS)).replace(/\r?\n$/, '')

    return await withScratchIndex(git, { name: 'write', head, timeoutMs: timeLeft() }, async (env) => {
      const missing = new Set((await step(MISSING_FILES_ARGS, undefined, env)).split('\0'))
      const removed = chosen.flatMap(({ path, from }) => [from, missing.has(path) ? path : undefined]).filter(path => path !== undefined)
      if (removed.length > 0)
        await step(EDIT_INDEX_ARGS, removed.map(path => removedEntry(head, path)).join(''), env)
      // `update-index` 略過 `/` 結尾的路徑，不會報錯
      const present = chosen.filter(({ path }) => !missing.has(path))
      await step(stageFilesArgs(topLevel), present.map(({ path }) => `${path.replace(/\/$/, '')}\0`).join(''), env)

      const staged = await git.run(hasStagedArgs(head), { timeoutMs: timeLeft(), env })
      if (succeeded(staged))
        return failedAction('commit', NOTHING_TO_COMMIT)
      if (staged.kind !== 'exited' || staged.status !== 1)
        throw new GitReadError(staged)

      const { readOptional } = gitReader(git)
      const [currentBranch, currentHead] = await Promise.all([readOptional(CURRENT_BRANCH_ARGS), readOptional(HEAD_ARGS)])
      if (!currentBranch || branchNameOf(currentBranch) !== branch || currentHead !== head)
        return failedAction('commit', CHANGED)

      // `LC_ALL` 蓋過其他語系變數，拿掉後檢查程式才能用使用者的編碼；`LC_MESSAGES` 只決定訊息的語言
      const committed = await git.run(COMMIT_ARGS, { timeoutMs: timeLeft(), input: message, stopOnReload: true, env: { ...env, LC_ALL: null, LC_MESSAGES: 'C' } })
      return finish(git, { head, env }, committed)
    })
  }
  catch (error) {
    if (error instanceof GitReadError)
      return failedAction('commit', commitReason(error.outcome), error.outcome)
    throw error
  }
}

async function finish(git: GitIndexRunner, { head, env }: { head: string, env: Record<string, string> }, committed: GitRunOutcome): Promise<GitActionResult> {
  const failed = () => failedAction('commit', commitReason(committed), committed)
  if (committed.kind === 'not-installed' || (committed.kind === 'exited' && committed.status !== 0))
    return failed()

  const read = (args: string[]) => git.run(args, { timeoutMs: GIT_READ_TIMEOUT_MS })
  const latest = await read(commitsSinceArgs(head))
  const since = succeeded(latest) ? latest.stdout.split('\n').filter(Boolean).map(line => line.split(' ')) : []
  const tip = since[0]?.[0]
  // `post-commit` 裡可以再 commit 或 amend，`git commit` 結束時 `HEAD` 不一定是它建立的那一筆
  const printed = succeeded(committed) ? PRINTED_COMMIT.exec(committed.stdout)?.[1] : undefined
  const own = printed ? await read(commitParentsArgs(printed)) : undefined
  const parent = own && succeeded(own) ? own.stdout.trim().split(' ')[1] : since.at(-1)?.[1]
  // 檢查程式裡的 `git add` 寫進 `GIT_INDEX_FILE` 指的那一份索引
  const madeIt = async () => {
    const written = await git.run(WRITE_TREE_ARGS, { timeoutMs: GIT_READ_TIMEOUT_MS, env })
    const trees = await read(treesSinceArgs(head))
    return succeeded(written) && succeeded(trees) && trees.stdout.split('\n').includes(written.stdout.trim())
  }
  if (!succeeded(committed) && (parent !== head || !await madeIt()))
    return failed()

  const updated = tip ? await updateIndex(git, head, tip) : latest
  if (parent && parent !== head)
    return failedAction('commit', 'The commit was made, but another commit was added at the same moment and may have been undone. Check the latest commits.', committed)
  return succeeded(updated)
    ? { ok: true }
    : failedAction('refresh-index', 'The commit was made, but git could not update its record of staged files. Run `git reset` to fix it.', updated)
}

async function updateIndex(git: GitIndexRunner, from: string, to: string): Promise<GitRunOutcome> {
  const run = (args: string[], input?: string) => git.run(args, { timeoutMs: GIT_READ_TIMEOUT_MS, input })
  const entries = await run(committedEntriesArgs(from, to))
  if (!succeeded(entries))
    return entries
  const updated = await retry(() => run(EDIT_INDEX_ARGS, parseCommittedEntries(entries.stdout)))
  if (succeeded(updated))
    await run(REFRESH_INDEX_ARGS)
  return updated
}

/** `diff-tree -r -z` 每個檔案兩欄：`:<舊模式> <新模式> <舊編號> <新編號> <記號>` 與路徑 */
function parseCommittedEntries(stdout: string): string {
  const fields = stdout.split('\0')
  let input = ''
  for (let index = 0; index + 1 < fields.length; index += 2) {
    const [, mode, , id] = fields[index]!.split(' ') as [string, string, string, string]
    input += indexEntry(mode, id, fields[index + 1]!)
  }
  return input
}

function commitReason(outcome: GitRunOutcome): string {
  if (NO_IDENTITY.test(outputOf(outcome)))
    return 'Git doesn\'t know your name and email yet.'
  return reasonOf(outcome, GIT_COMMIT_TIMEOUT_MS, 'The commit was stopped by git or by one of the project\'s checks.')
}
