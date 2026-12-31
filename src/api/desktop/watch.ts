import { createNotifier, GIT_MAX_WAIT_MS, isIgnoredGitChange } from '../watch-notify'
import { isInside, join, toRelative } from './paths'
import { resolveTarget, subscribeToCurrentProjectChange } from './projects'
import { statPath, unwatchPaths, watchPaths } from './shell'

/**
 * 桌面形態下目標專案 `openspec/changes/**`、`openspec/roadmap/**` 與 `openspec/roadmap.off`
 * 的變動來源：整個 App 共用一份監看，事件經尾端合併後通知所有訂閱者。語意與 web 形態
 * 那側（server/utils/change-watcher.ts）一致——換的只有持有者與執行形態，不是使用者
 * 看到的結果。
 *
 * 一律監看整個 `openspec/`，再用路徑過濾出上述三處：`changes/` 與 `roadmap/` 不一定
 * 已經存在，直接監看 `openspec/` 才收得到它們之後被建出來的第一個檔案。範圍外的事件
 * 在進入合併等待之前就濾掉。與 web 形態唯一的差異：`changes/`、`roadmap/` 目錄自己被
 * 搬動或建立的事件，web 形態算數，這裡不算——`paths.ts` 的 `isInside` 不把根目錄自己
 * 算在「底下」。
 *
 * 通知刻意粗粒度——只喊「有變動」、不帶 change 名或路徑，訂閱者收到後自行重取；
 * 漏報由下一次任何變動補上，重複報則被尾端合併吃掉。
 *
 * 切專案的重接由這裡自己訂閱 projects.ts 的出口跟上，不推給呼叫端（design D3）。
 */

/**
 * fs plugin 的監看延遲只合併「多久收一批」，一批之內仍是逐則送上來，所以它在這裡
 * 只當作壓跨行程訊息量的節流——畫面上什麼時候真的重取由 watch-notify.ts 的合併決定（design D2）。
 */
const CHANNEL_DELAY_MS = 100

type Listener = () => void

const listeners = new Set<Listener>()
const gitListeners = new Set<Listener>()
const notify = createNotifier(listeners)
const notifyGit = createNotifier(gitListeners, GIT_MAX_WAIT_MS)
let rid: number | null = null
let gitRid: number | null = null
/**
 * 同一個目標只嘗試接一次：接不上就是失去通知能力，不重試
 * （自動發現 openspec 專案是 non-goal）。換目標才由 remount 重置。
 */
let mounted = false
/** 每次重接 +1；接上途中若被換掉，那一輪的結果直接丟棄 */
let generation = 0

/**
 * `openspec/` 的監看目前有沒有接上（環境診斷用）。無目標專案、兩層目錄都監看不了皆為 false；
 * 接上之後恆為 true——外殼的監看通道不回報中斷，這個形態取不到失效訊號，
 * 語意因此是「有沒有接上」而不是「此刻是否仍有效」（design D6）。
 */
export function isWatching(): boolean {
  return rid !== null
}

/** 訂閱變動通知；回傳取消訂閱。第一個訂閱者到來時才接上監看 */
export function subscribeToChanges(listener: Listener): () => void {
  listeners.add(listener)
  void ensureWatching()
  return () => {
    listeners.delete(listener)
  }
}

export function subscribeToGitChanges(listener: Listener): () => void {
  gitListeners.add(listener)
  void ensureWatching()
  return () => {
    gitListeners.delete(listener)
  }
}

// 加入、移除、切換三個動作換掉目前專案時，監看跟著換目標（design D3）
subscribeToCurrentProjectChange(() => {
  void remount()
})

/**
 * 換目標後重接。接不上沿既有語意：失去通知能力，其餘功能照常、手動刷新仍可用。
 * 重接本身不補發通知——切換動作已經重載了清單（design D7）。
 */
async function remount(): Promise<void> {
  generation++
  stopWatching()
  mounted = false
  if (listeners.size || gitListeners.size)
    await ensureWatching()
}

async function ensureWatching(): Promise<void> {
  if (mounted)
    return
  mounted = true

  const mine = generation
  // 監看的是解開 symlink 後的實際位置，而且監看路徑得先拿到檔案存取授權，
  // 兩件事都是 resolveTarget() 做的——設定裡的原字串兩樣都不成立（design D4）
  const target = await resolveTarget()
  // 無目標專案（或目標讀不到）就不接；期間已被重接過的話這一輪作廢
  if (!target.ok || mine !== generation)
    return

  const [openspec, git] = await Promise.all([
    watchOpenspec(target.targetPath),
    watchGit(target.targetPath),
  ])

  // 接上途中目標被換掉，或最後一個訂閱者已經離開：這一輪沒有用處，立刻收掉，
  // 不留下沒有訂閱者的監看
  if (mine !== generation || (listeners.size === 0 && gitListeners.size === 0)) {
    if (mine === generation)
      mounted = false
    for (const created of [openspec, git]) {
      if (created !== null)
        void closeWatch(created)
    }
    return
  }
  rid = openspec
  gitRid = git
}

function watchOpenspec(targetPath: string): Promise<number | null> {
  const openspecDir = join(targetPath, 'openspec')
  const changesDir = join(openspecDir, 'changes')
  const roadmapDir = join(openspecDir, 'roadmap')
  const roadmapOff = join(openspecDir, 'roadmap.off')
  return tryWatch(openspecDir, (paths) => {
    if (paths.some(each => each === roadmapOff || isInside(each, changesDir) || isInside(each, roadmapDir)))
      notify()
  })
}

async function watchGit(targetPath: string): Promise<number | null> {
  const gitDir = join(targetPath, '.git')
  try {
    if (!(await statPath(gitDir)).isDirectory)
      return null
  }
  catch {
    return null
  }
  return tryWatch(gitDir, (paths) => {
    if (paths.some(each => isInside(each, gitDir) && !isIgnoredGitChange(toRelative(each, gitDir))))
      notifyGit()
  })
}

async function tryWatch(dir: string, onEvent: (paths: string[]) => void): Promise<number | null> {
  try {
    return await watchPaths([dir], { recursive: true, delayMs: CHANNEL_DELAY_MS }, onEvent)
  }
  catch {
    return null
  }
}

function stopWatching(): void {
  for (const current of [rid, gitRid]) {
    if (current !== null)
      void closeWatch(current)
  }
  rid = null
  gitRid = null
}

/** 取消監看失敗＝外殼那側已經沒有這個資源，沒有第二條路可走，也沒有畫面可報 */
async function closeWatch(id: number): Promise<void> {
  try {
    await unwatchPaths(id)
  }
  catch {
    // 收不掉就算了
  }
}
