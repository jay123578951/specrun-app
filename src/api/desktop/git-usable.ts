import type { SpawnLimits } from './shell'
import { GIT_MAX_BUFFER, GIT_TIMEOUT_MS } from '../roadmap-git-args'
import { isMacOS, spawnBin } from './shell'

const LIMITS: SpawnLimits = { timeoutMs: GIT_TIMEOUT_MS, maxOutputBytes: GIT_MAX_BUFFER }

let gitUsable: Promise<boolean> | undefined

/** 沒裝 Xcode 開發工具的 Mac 上執行 /usr/bin/git 會跳出系統安裝提示，所以先問一次，整個 App 執行期間只問一次 */
export function isGitUsable(): Promise<boolean> {
  gitUsable ??= checkGitUsable()
  return gitUsable
}

async function checkGitUsable(): Promise<boolean> {
  if (!(await isMacOS()))
    return true
  const outcome = await spawnBin('/usr/bin/xcode-select', ['-p'], '/', LIMITS)
  return outcome.ok && !outcome.result.timedOut && outcome.result.status === 0
}
