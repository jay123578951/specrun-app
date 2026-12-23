import type { AppUpdateCheck, AppUpdateInstallResult, AppUpdateProgress } from '../types'
import { checkUpdate, closeResource, downloadAndInstallUpdate } from './shell'

export { restartApp } from './shell'

const CHECK_TIMEOUT_MS = 15_000
// Tauri updater 外掛的下載請求沒給 timeout 就不設上限，連線停住時 invoke 不會結束
const DOWNLOAD_TIMEOUT_MS = 10 * 60_000

/** Tauri updater 外掛查到新版時配的 Resource id，安裝要交回它 */
let pendingRid: number | null = null
let installingRid: number | null = null

export async function checkAppUpdate(): Promise<AppUpdateCheck> {
  if (import.meta.env.DEV)
    return { status: 'unsupported' }

  const outcome = await checkUpdate(CHECK_TIMEOUT_MS)
  if (!outcome.ok)
    return { status: 'unavailable' }

  if (outcome.metadata === null) {
    hold(null)
    return { status: 'current' }
  }

  const { rid, version } = outcome.metadata as { rid?: unknown, version?: unknown }
  if (typeof rid !== 'number' || typeof version !== 'string')
    return { status: 'unavailable' }

  hold(rid)
  return { status: 'available', version }
}

export async function installAppUpdate(
  onProgress: (progress: AppUpdateProgress) => void,
): Promise<AppUpdateInstallResult> {
  const rid = pendingRid
  if (rid === null)
    return { ok: false, message: 'There is no update to install.' }

  let downloadedBytes = 0
  let totalBytes: number | null = null
  installingRid = rid
  const result = await downloadAndInstallUpdate(rid, DOWNLOAD_TIMEOUT_MS, (event) => {
    if (event.event === 'Started') {
      totalBytes = event.data.contentLength || null
    }
    else if (event.event === 'Progress') {
      downloadedBytes += event.data.chunkLength
      onProgress({ downloadedBytes, totalBytes })
    }
  })
  installingRid = null
  if (rid !== pendingRid)
    release(rid)
  return result
}

function hold(rid: number | null): void {
  if (pendingRid !== null && pendingRid !== installingRid)
    release(pendingRid)
  pendingRid = rid
}

function release(rid: number): void {
  void closeResource(rid).catch(() => {})
}
