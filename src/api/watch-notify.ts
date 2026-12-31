/** trailing debounce：git 操作／AI agent 批次改檔的連環寫入合併成一則通知 */
const DEBOUNCE_MS = 400

export const GIT_MAX_WAIT_MS = 2000

export function createNotifier(listeners: Set<() => void>, maxWaitMs?: number): () => void {
  let quiet: ReturnType<typeof setTimeout> | undefined
  let cap: ReturnType<typeof setTimeout> | undefined

  function send(): void {
    clearTimeout(quiet)
    clearTimeout(cap)
    cap = undefined
    for (const listener of [...listeners]) {
      try {
        listener()
      }
      catch {
        // 單一訂閱者（已斷線的 SSE 連線等）失敗不能影響其他人
      }
    }
  }

  return () => {
    clearTimeout(quiet)
    quiet = setTimeout(send, DEBOUNCE_MS)
    if (maxWaitMs !== undefined)
      cap ??= setTimeout(send, maxWaitMs)
  }
}

/**
 * `.git` 裡不算變動的路徑（相對於 `.git`）。App 自己的讀取也會寫到這三種：
 * `specrun-commit-` 開頭的另建索引；`git read-tree --index-output` 期間的 `index.lock`；
 * `git merge-tree --write-tree` 寫進 `objects/` 的物件。
 */
export function isIgnoredGitChange(relative: string): boolean {
  const segments = relative.split(/[/\\]/)
  const name = segments.at(-1)!
  return segments[0] === 'objects' || name.endsWith('.lock') || name.startsWith('specrun-commit-')
}
