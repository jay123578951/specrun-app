import type { GitIndexRunner, GitRunOutcome } from '../git/types'
import { buildIndexArgs, GIT_DIR_ARGS, GIT_READ_TIMEOUT_MS } from '../git/args'
import { stdoutOf } from '../git/read'

const RETRY_DELAY_MS = 200
const RETRIES = 2
const PREFIX = 'specrun-commit-'
const STALE_MS = 24 * 60 * 60_000

export interface ScratchIndexOptions {
  name: 'read' | 'write'
  head: string
  timeoutMs: number
}

export async function withScratchIndex<T>(git: GitIndexRunner, { name, head, timeoutMs }: ScratchIndexOptions, use: (env: { GIT_INDEX_FILE: string }) => Promise<T>): Promise<T> {
  const gitDir = stdoutOf(await git.run(GIT_DIR_ARGS, { timeoutMs: GIT_READ_TIMEOUT_MS })).trim()
  await removeStale(git, gitDir).catch(() => {})

  const path = `${gitDir}/${PREFIX}${name}-${crypto.randomUUID()}`
  try {
    // `--index-output` 期間 git 會鎖住原本的索引
    stdoutOf(await retry(() => git.run(buildIndexArgs(head, path), { timeoutMs })))
    return await use({ GIT_INDEX_FILE: path })
  }
  finally {
    await git.remove(path).catch(() => {})
    await git.remove(`${path}.lock`).catch(() => {})
  }
}

async function removeStale(git: GitIndexRunner, gitDir: string): Promise<void> {
  const names = (await git.list(gitDir)).filter(name => name.startsWith(PREFIX))
  await Promise.all(names.map(async (name) => {
    const found = await git.stat(`${gitDir}/${name}`)
    if (found && Date.now() - found.mtimeMs > STALE_MS)
      await git.remove(`${gitDir}/${name}`)
  }))
}

export async function retry(attempt: () => Promise<GitRunOutcome>): Promise<GitRunOutcome> {
  let outcome = await attempt()
  for (let retries = 0; retries < RETRIES && outcome.kind === 'exited' && outcome.status !== 0; retries++) {
    await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS))
    outcome = await attempt()
  }
  return outcome
}

/** 模式為 0 時，`--index-info` 會移除那個路徑 */
export function indexEntry(mode: string, id: string, path: string): string {
  return `${mode} ${id}\t${path}\0`
}

export function removedEntry(head: string, path: string): string {
  return indexEntry('0', '0'.repeat(head.length), path)
}
