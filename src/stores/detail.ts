import type { ArtifactFile, ChangeDetail, ChangeDetailResult, ChangeSummary, GatewayError, ParkedSummary } from '../api'
import type { GitRepoState } from '../api/git/types'
import type { TaskLineEdit } from '../utils/task-line'
import type { TaskSection } from '../utils/task-sections'
import type { OpenArchiveSummary } from './changes'
import { defineStore } from 'pinia'
import { computed, ref, shallowReactive, shallowRef, watch } from 'vue'
import { gateway } from '../api'
import { isArchiveOf, splitDatePrefix } from '../api/normalize-archived'
import { isCheckedLine, isTaskLine, lineTextAt, lineTexts, toggleTaskLines } from '../utils/task-line'
import { currentSection, taskSections } from '../utils/task-sections'
import { ARCHIVED_WAIT_MS, useChangesStore } from './changes'
import { useGitStore } from './git'
import { useProjectsStore } from './projects'
import { useViewStore } from './view'

const VANISH_RECHECK_MS = 1500
const VANISH_STALL_MS = 300

interface Vanish {
  fresh: boolean
  recheck?: ReturnType<typeof setTimeout>
  rechecked: boolean
}

/**
 * 詳情檢視的狀態。詳情開合只是同一個畫面的變形，沒有 URL 需求，所以不引入 router。
 *
 * 新鮮度策略（stale-while-revalidate）：看過的 change（跨 session 也留著）立即
 * 顯示上次內容、零等待，但每次進入／切換仍照樣重取——快取只墊底、不取代重取，
 * 內容有變才靜默換上。旁邊跑 Claude Code 改檔案的場景下保鮮語意不丟。
 */
export const useDetailStore = defineStore('detail', () => {
  const changeName = ref<string | null>(null)
  const source = ref<'active' | 'parked' | 'archived'>('active')
  const archiveDir = ref<string | null>(null)
  const isParked = computed(() => source.value === 'parked')
  const openCount = ref(0)
  const switchCount = ref(0)
  const vanish = shallowRef<Vanish | null>(null)
  const resuming = ref(false)
  let resumeSeq = 0
  const detail = shallowRef<ChangeDetail | null>(null)
  /** 跨 change 記住的 tab 選取，fallback 後會被覆寫成實際落點 */
  const currentTab = ref<string | null>(null)
  /** 冷路徑載入中（無內容可顯示）；暖路徑的背景重取不打開這個旗標 */
  const loading = ref(false)
  /** 冷路徑失敗才進這裡；畫面上已有內容時的失敗走 staleWarning */
  const error = ref<GatewayError | null>(null)
  /** 背景重取失敗但畫面已有快取內容：不打斷閱讀，只留一個小提示 */
  const staleWarning = ref(false)
  const isOpen = computed(() => changeName.value !== null)
  const artifacts = computed(() => detail.value?.artifacts ?? [])
  const currentArtifact = computed(
    () => artifacts.value.find(artifact => artifact.id === currentTab.value) ?? null,
  )

  /**
   * 勾選只在單檔 tasks tab 開放：其他 artifact、多檔 tasks（非預設 schema）
   * 與 custom schema 的任何 tab 一律維持唯讀。parked change 整份唯讀——渲染端把
   * checkbox 交回 markdown-it 的 disabled 預設（視覺與行為一次到位）。
   */
  const tasksEditable = computed(() =>
    source.value === 'active' && !useChangesStore().vanishingName && currentArtifact.value?.id === 'tasks' && currentArtifact.value.files.length === 1)

  const listedChange = computed<ChangeSummary | ParkedSummary | null>(() => {
    const { visibleChanges, visibleParked, moving } = useChangesStore()
    const isCurrent = (change: { name: string }) => change.name === changeName.value
    if (source.value === 'archived')
      return null
    if (moving?.name === changeName.value)
      return [...visibleChanges, ...visibleParked].find(isCurrent) ?? null
    return (isParked.value ? visibleParked : visibleChanges).find(isCurrent) ?? null
  })
  const lastListed = shallowRef<ChangeSummary | ParkedSummary | null>(null)
  watch(listedChange, (change) => {
    if (change)
      lastListed.value = change
  }, { flush: 'sync' })
  const currentChange = computed(() => listedChange.value ?? (vanish.value ? lastListed.value : null))

  const entryCount = computed(() => {
    const changes = useChangesStore()
    const listed = source.value === 'archived'
      ? changes.archived.some(item => item.dir === archiveDir.value)
      : listedChange.value !== null
    return changes.activeCount + changes.archived.length + changes.parkedCount + (isOpen.value && !listed ? 1 : 0)
  })

  const sections = computed(() => sectionsOf(detail.value))

  const listedArchived = computed(() => useChangesStore().archived.find(item => item.dir === archiveDir.value) ?? null)
  const archivedSnapshot = shallowRef<OpenArchiveSummary | null>(null)
  const unlistedArchive = shallowRef<OpenArchiveSummary | null>(null)
  watch(listedArchived, (item) => {
    if (item)
      archivedSnapshot.value = item
  }, { flush: 'sync' })
  watch(() => repo()?.openArchives?.find(item => item.dir === archiveDir.value), (read) => {
    if (!read)
      return
    for (const kept of [archivedSnapshot, unlistedArchive]) {
      if (kept.value?.dir === read.dir)
        kept.value = { ...kept.value, stage: read.stage }
    }
  })
  const currentArchived = computed<OpenArchiveSummary | null>(() => {
    if (source.value !== 'archived')
      return null
    const listed = listedArchived.value ?? archivedSnapshot.value
    return listed ?? (unlistedArchive.value && withProgress(unlistedArchive.value, sections.value))
  })

  /** 看過的 change → 上次取得的內容；跨 session 存 localStorage */
  const cache = shallowReactive(new Map<string, ChangeDetail>(readPersistedCache()))
  const fetchedAt = new Map<string, number>()

  function remember(name: string, value: ChangeDetail): void {
    cache.set(name, value)
    writePersistedCache(cache)
  }

  /** 每次載入拿一個序號；只有最後發出的那次能寫回狀態（快速連按 ↑↓ 會有多個請求在飛） */
  let seq = 0
  let loadUnsettled = false

  let awaitingMove = false
  let parkedAheadAt: number | null = null

  /** 同一個 change 同時只發一次請求：預載與使用者點開撞在一起時共用同一趟 CLI */
  const inflight = new Map<string, Promise<ChangeDetailResult>>()

  function fetchDetail(name: string): Promise<ChangeDetailResult> {
    const running = inflight.get(name)
    if (running)
      return running

    const startedAt = Date.now()
    const request: Promise<ChangeDetailResult> = gateway.getChangeDetail(name)
      .then((result) => {
        if (result.ok && inflight.get(name) === request) {
          remember(name, result.detail)
          fetchedAt.set(name, startedAt)
        }
        return result
      })
      .finally(() => {
        if (inflight.get(name) === request)
          inflight.delete(name)
      })
    inflight.set(name, request)
    return request
  }

  function fetchCurrent(name: string): Promise<ChangeDetailResult> {
    if (source.value === 'archived')
      return fetchArchived(name, archiveDir.value!)
    return isParked.value ? gateway.getParkedDetail(name) : fetchDetail(name)
  }

  async function fetchArchived(name: string, dir: string): Promise<ChangeDetailResult> {
    const result = await gateway.getArchivedDetail(dir)
    return result.ok ? { ok: true, detail: asChangeDetail(name, result.detail, detail.value) } : result
  }

  /** 還沒輪到的預載對象；使用者點開時從這裡拿掉（該項改由 load() 立刻插隊取得） */
  const prefetchQueue: string[] = []
  let draining = false

  /**
   * 清單載入完成後依序把各 active change 的詳情抓進快取：啟動花幾秒，
   * 換來之後點開零等待。依序發、不並發轟 CLI；失敗就算了，點開時還會重取。
   */
  async function prefetch(names: string[]): Promise<void> {
    const rank = (name: string) => inflight.has(name) ? 0 : cache.has(name) ? 2 : 1
    enqueue([...names].sort((a, b) => rank(a) - rank(b)))

    // archive／刪掉的 change 不會再被看到，留著只會讓持久化的快取無限長大
    if (names.length) {
      for (const name of [...cache.keys()]) {
        if (!names.includes(name))
          cache.delete(name)
      }
      writePersistedCache(cache)
    }

    await drain()
  }

  async function refreshOutdated(): Promise<void> {
    enqueue(useChangesStore().changes
      .filter(({ name, lastModified }) => !inflight.has(name) && !(cache.has(name) && fetchedAt.get(name)! >= lastModified))
      .map(change => change.name))
    await drain()
  }

  function enqueue(names: string[]): void {
    prefetchQueue.push(...names.filter(name => !prefetchQueue.includes(name)))
  }

  async function drain(): Promise<void> {
    if (draining)
      return
    draining = true

    try {
      while (prefetchQueue.length)
        await fetchDetail(prefetchQueue.shift()!)
    }
    finally {
      draining = false
    }
  }

  function cachedSection(name: string): string | null {
    return currentSection(sectionsOf(cache.get(name)))?.title ?? null
  }

  let lookingBack: object | null = null
  let knownArchives: Set<string> | null = null
  let parkedAlready = false
  let leaving: { dir: string } | null = null

  function repo(): GitRepoState | null {
    const result = useGitStore().stateOf(useProjectsStore().currentPath)
    return result?.kind === 'ready' ? result.state : null
  }

  function sameNameArchives(name: string): string[] | null {
    return repo()?.archiveDirs?.filter(dir => isArchiveOf(dir, name)) ?? null
  }

  function noteArchives(name: string): void {
    const dirs = sameNameArchives(name)
    knownArchives = dirs && new Set(dirs)
  }

  let stallTimer: ReturnType<typeof setTimeout> | undefined

  function stopResuming(): void {
    resumeSeq++
    resuming.value = false
  }

  function cancelWaits(): void {
    clearTimeout(vanish.value?.recheck)
    clearTimeout(stallTimer)
    vanish.value = null
    useChangesStore().vanishingName = null
    stopResuming()
    lookingBack = null
    leaving = null
  }

  function begin(name: string, from: typeof source.value): void {
    cancelWaits()
    openCount.value++
    if (name !== changeName.value)
      switchCount.value++
    changeName.value = name
    source.value = from
    archiveDir.value = null
    archivedSnapshot.value = null
    unlistedArchive.value = null
    parkedAheadAt = null
    awaitingMove = isArriving()
    parkedAlready = useChangesStore().parked.some(item => item.name === name)
    lastListed.value = listedChange.value
    noteArchives(name)
  }

  async function show(name: string, parked = false): Promise<void> {
    begin(name, parked ? 'parked' : 'active')

    // parked 詳情不進快取：鍵是 change 名，與 active 撞名就會互相餵錯內容，
    // 而預載的清理邏輯（不在 active 清單中就淘汰）也會把它們掃掉。冷、小、少，重取即可。
    const cached = parked ? undefined : cache.get(name)
    if (cached) {
      // 暖路徑：先把上次的內容擺上去，重取在背景進行
      detail.value = cached
      currentTab.value = resolveTab(cached, currentTab.value)
    }
    else {
      // 冷路徑：面板先空著，但不留前一個 change 的內容
      detail.value = null
    }

    await load()
  }

  async function showArchived(item: OpenArchiveSummary): Promise<void> {
    begin(item.name, 'archived')
    archiveDir.value = item.dir
    archivedSnapshot.value = item
    detail.value = null
    await load()
  }

  async function load(): Promise<void> {
    const name = changeName.value
    if (!name)
      return

    const mine = ++seq
    loadUnsettled = true
    // 有內容在畫面上＝暖路徑：不開載入態、失敗也不換錯誤畫面
    const warm = detail.value !== null
    loading.value = !warm
    error.value = null
    staleWarning.value = false

    // 使用者要看的這一項插隊：現在就發，不排在預載隊伍後面等
    const queued = prefetchQueue.indexOf(name)
    if (queued !== -1)
      prefetchQueue.splice(queued, 1)

    const result = await fetchCurrent(name)
    if (mine !== seq)
      return

    loadUnsettled = false
    if (result.ok) {
      // 內容一模一樣就不動 detail：重賦值會整片重繪 markdown、白費一次高亮與捲動
      if (!warm || !isSameDetail(detail.value, result.detail)) {
        detail.value = result.detail
        currentTab.value = resolveTab(result.detail, currentTab.value)
      }
    }
    else {
      showFailure(result.error)
    }
    loading.value = awaitingMove && detail.value === null
  }

  function showFailure(failure: GatewayError): void {
    if (awaitingMove)
      return

    if (detail.value === null)
      error.value = failure
    else
      staleWarning.value = true
  }

  async function syncWithChanges({ parkedToo = false } = {}): Promise<void> {
    reselect()
    if (!vanish.value && useViewStore().currentView === 'changes' && (parkedToo || !isParked.value))
      await loadSilently()
  }

  /**
   * 背景重取當前 change：內容有變才靜默換上，失敗什麼都不做——不設 staleWarning、
   * 不進錯誤畫面，留著舊內容等下一次通知。例外是它作廢了還沒寫回的 load()：
   * 那次的結果改由這裡寫回，失敗照 load() 的方式呈現。
   */
  async function loadSilently(): Promise<void> {
    const name = changeName.value
    if (!name)
      return

    const mine = ++seq
    const result = await fetchCurrent(name)
    if (mine !== seq)
      return

    const takesOverLoad = loadUnsettled
    loadUnsettled = false
    if (!result.ok) {
      if (takesOverLoad) {
        showFailure(result.error)
        loading.value = awaitingMove && detail.value === null
      }
      return
    }

    loading.value = false
    error.value = null
    staleWarning.value = false
    if (!isSameDetail(detail.value, result.detail)) {
      detail.value = result.detail
      currentTab.value = resolveTab(result.detail, currentTab.value)
    }
  }

  function isArriving(): boolean {
    const { moving } = useChangesStore()
    return source.value !== 'archived' && moving?.name === changeName.value && !moving.landedFloor && (moving.direction === 'park') === isParked.value
  }

  function reselect(): void {
    const changes = useChangesStore()
    const name = changeName.value
    if (changes.firstLoadPending || (!name && changes.archivedPending))
      return
    const openedFromLink = useViewStore().consumeForChanges()
    if (openedFromLink || changes.blockingError)
      return
    if (!name) {
      openLatest()
      return
    }
    if (source.value === 'archived') {
      checkArchived()
      return
    }
    if (changes.moving?.name === name)
      return

    const isActive = changes.changes.some(change => change.name === name)
    if (isParked.value ? changes.parked.some(item => item.name === name) : isActive) {
      cancelWaits()
      return
    }

    if (isActive) {
      becomeActive(name)
      return
    }

    if (isParked.value) {
      if (changes.changesLandSeq !== parkedAheadAt)
        openLatest()
      return
    }

    if (!parkedAlready && changes.parked.some(item => item.name === name))
      openLatest()
    else if (vanish.value)
      settleVanished()
    else
      waitForGit()
  }

  function openLatest(gone: { dir?: string | null, name?: string } = {}): void {
    const changes = useChangesStore()
    const open = repo()?.openArchives?.map(item => item.dir)
    const active = changes.changes.find(change => change.name !== changes.moving?.name)
    const archived = changes.archived.find(item =>
      item.dir !== gone.dir && !(gone.name && isArchiveOf(item.dir, gone.name)) && (!open || open.includes(item.dir)))

    if (useViewStore().currentView === 'changes') {
      if (archived && (!active || (archived.lastModified ?? 0) > active.lastModified)) {
        void showArchived(archived)
        return
      }
      if (active) {
        void show(active.name)
        return
      }
    }
    close()
  }

  function waitForGit(): void {
    const waiting: Vanish = { fresh: false, rechecked: false }
    vanish.value = waiting
    settleVanished()
    if (vanish.value !== waiting)
      return
    stallTimer = setTimeout(() => useChangesStore().vanishingName = changeName.value, VANISH_STALL_MS)
    readForVanished(waiting)
  }

  function readForVanished(waiting: Vanish): void {
    const done = (): void => {
      if (vanish.value !== waiting)
        return
      waiting.fresh = true
      settleVanished()
    }
    waiting.fresh = false
    void useGitStore().refresh(useProjectsStore().currentPath).then(done, done)
  }

  function settleVanished(): void {
    const waiting = vanish.value
    const name = changeName.value
    if (!waiting || !name)
      return

    const git = useGitStore()
    const path = useProjectsStore().currentPath
    const result = git.stateOf(path)
    const usable = path !== null && result?.kind !== 'not-a-repo' && result?.kind !== 'not-installed'
    if (usable) {
      const added = sameNameArchives(name)?.find(dir => knownArchives
        ? !knownArchives.has(dir)
        : repo()!.openArchives?.some(item => item.dir === dir))
      if (added) {
        becomeArchived(name, added)
        return
      }
      if (!waiting.fresh || git.runningOf(path) || result?.kind === 'read-failed' || (result && !result.state.archiveDirs))
        return
      // `openspec archive` 改名失敗時改用複製再刪，途中兩邊都可能讀不到
      if (result && !waiting.rechecked) {
        waiting.recheck ??= setTimeout(() => {
          waiting.rechecked = true
          readForVanished(waiting)
        }, VANISH_RECHECK_MS)
        return
      }
    }
    cancelWaits()
    openLatest({ name })
  }

  function becomeArchived(name: string, dir: string): void {
    const seen = lastListed.value
    cancelWaits()
    source.value = 'archived'
    const { name: shownName, archivedAt } = splitDatePrefix(dir)
    changeName.value = shownName
    unlistedArchive.value = {
      dir,
      name: shownName,
      archivedAt,
      completedTasks: seen?.completedTasks ?? 0,
      totalTasks: seen?.totalTasks ?? 0,
      status: seen?.status ?? 'no-tasks',
      lastModified: seen && 'lastModified' in seen ? seen.lastModified : null,
      stage: repo()?.openArchives?.find(item => item.dir === dir)?.stage ?? 'unpushed',
    }
    archiveDir.value = dir
    void loadSilently()
    if (isPushed(dir))
      void leavePushed(dir)
  }

  function becomeActive(name: string): void {
    cancelWaits()
    changeName.value = name
    source.value = 'active'
    archiveDir.value = null
    archivedSnapshot.value = null
    unlistedArchive.value = null
    noteArchives(changeName.value!)
    void load()
  }

  function checkArchived(): void {
    const changes = useChangesStore()
    const name = changeName.value!
    const dir = archiveDir.value!
    if (changes.archivedUnsupported) {
      openLatest({ dir })
      return
    }

    const dirs = repo()?.archiveDirs
    if (!dirs || dirs.includes(dir)) {
      lookingBack = null
      if (isPushed(dir))
        void leavePushed(dir)
      return
    }
    const activeName = () => [dir, name].find(each => changes.changes.some(change => change.name === each))
    const active = activeName()
    if (active) {
      becomeActive(active)
      return
    }
    if (lookingBack)
      return

    const looking = {}
    lookingBack = looking
    const landed = changes.changesLandSeq
    void changes.loadSilently().then(() => {
      if (lookingBack !== looking)
        return
      lookingBack = null
      if (changes.changesLandSeq === landed)
        return
      const active = activeName()
      if (active)
        becomeActive(active)
      else
        openLatest({ dir })
    })
  }

  function followMove(move: { direction: 'park' | 'unpark', ok: boolean }): void {
    const name = changeName.value
    if (!awaitingMove || !name || source.value === 'archived' || (move.direction === 'park') !== isParked.value)
      return

    awaitingMove = false
    if (!move.ok) {
      void show(name, !isParked.value)
      return
    }

    inflight.delete(name)
    void load()
  }

  // 兩件事放在同一個 watch：Vue 依觸發的先後執行各個 watch，分開寫就不保證搬移結果先處理
  watch([
    () => useChangesStore().moveResult,
    () => useChangesStore().moving,
    () => useChangesStore().changesLandSeq,
    () => useChangesStore().parkedLandSeq,
    () => useChangesStore().firstLoadPending,
    () => useChangesStore().archivedPending,
    () => useChangesStore().archivedUnsupported,
    () => useChangesStore().archived,
  ], ([move, , changesLand, parkedLand], [previousMove, , previousChangesLand, previousParkedLand]) => {
    if (move && move !== previousMove && move.name === changeName.value) {
      followMove(move)
      if (!move.ok)
        return
    }
    if (parkedLand !== previousParkedLand && changesLand === previousChangesLand)
      parkedAheadAt = changesLand
    reselect()
  })

  watch([
    () => useGitStore().stateOf(useProjectsStore().currentPath),
    () => useGitStore().runningOf(useProjectsStore().currentPath),
  ], () => {
    const name = changeName.value
    if (!name)
      return
    if (vanish.value) {
      settleVanished()
    }
    else if (source.value === 'archived') {
      const changes = useChangesStore()
      if (!changes.firstLoadPending && !changes.blockingError)
        checkArchived()
    }
    else if (!knownArchives && useChangesStore().changes.some(change => change.name === name)) {
      noteArchives(name)
    }
  })

  function isPushed(dir: string): boolean {
    const state = repo()
    return !!state?.openArchives && !!state.archiveDirs?.includes(dir) && !state.openArchives.some(item => item.dir === dir)
  }

  function chosenElsewhere(): boolean {
    const view = useViewStore()
    return view.currentView !== 'changes' || resuming.value || view.pendingOpen?.view === 'changes'
  }

  function atMostArchivedWait(reading: Promise<void>): Promise<unknown> {
    return Promise.race([reading, new Promise(resolve => setTimeout(resolve, ARCHIVED_WAIT_MS))])
  }

  async function leavePushed(dir: string): Promise<void> {
    const isRunning = () => !!useGitStore().runningOf(useProjectsStore().currentPath)
    if (isRunning() || chosenElsewhere() || leaving?.dir === dir)
      return

    const mine = { dir }
    leaving = mine
    const reading = useChangesStore().loadArchived(useGitStore().stateOf(useProjectsStore().currentPath))
    // Vue 在同一輪 flush 裡接著重繪元件，沒有清單要讀時也 await 的話，畫面會先出現 Archived
    if (repo()!.openArchives!.length)
      await atMostArchivedWait(reading)
    if (leaving !== mine)
      return
    leaving = null
    if (archiveDir.value !== dir || isRunning() || chosenElsewhere() || !isPushed(dir))
      return

    const message = `${changeName.value} ${repo()!.remotes.length ? 'pushed' : 'committed'}`
    openLatest({ dir })
    const changes = useChangesStore()
    const succeeded = (source: string) => changes.toasts.some(each => each.tone === 'success' && each.source === source)
    changes.notifySuccess(message, !succeeded('push') && succeeded('commit') ? 'commit' : 'push')
  }

  async function resume(): Promise<void> {
    stopResuming()
    const dir = archiveDir.value
    if (dir && useViewStore().pendingOpen?.view !== 'changes' && repo()) {
      const mine = resumeSeq
      resuming.value = true
      await atMostArchivedWait(readForResume(dir))
      if (mine !== resumeSeq)
        return
      resuming.value = false
      if (useViewStore().currentView !== 'changes')
        return
    }
    if (dir && isPushed(dir))
      close()
    await reread()
  }

  async function readForResume(dir: string): Promise<void> {
    const git = useGitStore()
    const path = useProjectsStore().currentPath
    await git.refresh(path)
    if (path === useProjectsStore().currentPath && isPushed(dir))
      await useChangesStore().loadArchived(git.stateOf(path))
  }

  async function reread(): Promise<void> {
    const before = seq
    reselect()
    if (seq === before && !vanish.value)
      await load()
  }

  async function refresh(): Promise<void> {
    if (!changeName.value)
      return

    await reread()
  }

  function close(): void {
    seq++ // 讓飛在路上的請求作廢，免得關掉後才回來寫狀態
    cancelWaits()
    knownArchives = null
    lastListed.value = null
    archiveDir.value = null
    archivedSnapshot.value = null
    unlistedArchive.value = null
    awaitingMove = false
    parkedAheadAt = null
    changeName.value = null
    source.value = 'active'
    detail.value = null
    error.value = null
    staleWarning.value = false
    loading.value = false
  }

  function selectTab(id: string): void {
    currentTab.value = id
  }

  let leftAt = { openCount: 0, tab: null as string | null, top: 0 }

  function rememberScroll(top: number): void {
    leftAt = { openCount: openCount.value, tab: currentTab.value, top }
  }

  function rememberedScroll(): number {
    return leftAt.openCount === openCount.value && leftAt.tab === currentTab.value ? leftAt.top : 0
  }

  /**
   * 切換專案：關掉詳情、清空快取、預載隊伍與還沒回來的請求。
   * 快取以 change 名為鍵，跨專案可能撞名——留著就會拿 A 專案的內容墊 B 專案的底。
   * 代價是切回來時快取要重建，比餵錯內容划算得多。
   */
  function resetForProject(): void {
    close()
    prefetchQueue.length = 0
    inflight.clear()
    cache.clear()
    fetchedAt.clear()
    writePersistedCache(cache)
  }

  /** 寫入進行中的來源行號：同顆連點忽略，UI 也據此呈現 pending */
  const pendingTaskLines = ref<number[]>([])

  /**
   * 當前 tasks 是否還有未勾行——批次入口的可用性來源。
   * 非 tasks tab、parked、多檔或無 tasks 檔案時一律 false：入口的出現／停用
   * 與 checkbox 可互動的判定同源，前端不另立一套規則。
   */
  const hasUncheckedTasks = computed(() => {
    if (source.value !== 'active' || currentTab.value !== 'tasks')
      return false

    const file = tasksFile(detail.value)
    return file !== null && uncheckedEdits(file.content).length > 0
  })

  /**
   * tasks checkbox 的翻轉：對快取的來源字串就地翻行 → 重渲染 → 才發請求。
   * 樂觀更新後的字串與寫入成功後檔案的真實內容逐 byte 相同，watcher 重取回來與快取全等，
   * 既有的「無差異不重繪」自然吸收，畫面零閃爍。
   */
  async function toggleTask(line: number): Promise<void> {
    const file = tasksFile(detail.value)
    if (!file || pendingTaskLines.value.includes(line))
      return

    const expectedText = lineTextAt(file.content, line)
    if (expectedText === null || !isTaskLine(expectedText))
      return

    // 目標狀態取自來源字串而非 DOM——單一資料源，被忽略的點擊不會讓兩邊分岔
    await writeToggle([{ line, expectedText }], !isCheckedLine(expectedText))
  }

  /**
   * 批次勾選：把當前 tasks 檔案所有未勾行一次標記為完成。
   * 目標集合自來源字串算出，與單顆點擊共用同一條寫入通道；
   * 有任何寫入在飛時不發批次——那時快取已是樂觀翻轉後的內容，算出的 expectedText
   * 必然與磁碟不符，整批會被判衝突。
   */
  async function checkAllTasks(): Promise<void> {
    const file = tasksFile(detail.value)
    if (!file || pendingTaskLines.value.length)
      return

    await writeToggle(uncheckedEdits(file.content), true)
  }

  /**
   * 單顆與批次共用的寫入路徑：樂觀更新 → 鎖住涉及的行 → 送出 → 失敗整片彈回。
   * 彈回不依賴變動通知（衝突時檔案可能根本沒變）；但只在畫面仍是我們寫上去的那份時才彈，
   * 期間若已被通知換成更新的內容就不覆蓋。
   */
  async function writeToggle(edits: TaskLineEdit[], checked: boolean): Promise<void> {
    const name = changeName.value
    const file = tasksFile(detail.value)
    if (!name || !file || source.value !== 'active' || !edits.length)
      return

    const optimistic = toggleTaskLines(file.content, edits, checked)
    if (!optimistic.ok)
      return

    const before = file.content
    const lines = edits.map(edit => edit.line)
    setTasksContent(name, optimistic.content)
    pendingTaskLines.value = [...pendingTaskLines.value, ...lines]

    try {
      const result = await gateway.toggleTask(name, { edits, checked })
      if (result.ok) {
        useChangesStore().resolveToasts(`task:${name}`)
        return // 成功路徑靜默：畫面已是目標狀態，後續刷新交給變動通知
      }

      setTasksContent(name, before, optimistic.content)
      const toast = result.kind === 'conflict'
        ? { message: conflictMessage(edits.length) }
        : { message: result.message, detail: result.detail }
      useChangesStore().notify(toast.message, toast.detail, `task:${name}`)
    }
    finally {
      pendingTaskLines.value = pendingTaskLines.value.filter(pending => !lines.includes(pending))
    }
  }

  /** 換上新的 tasks 內容；`onlyIf` 有值時只在目前內容與它相符才動（彈回用） */
  function setTasksContent(name: string, content: string, onlyIf?: string): void {
    if (changeName.value !== name || source.value !== 'active')
      return

    const current = detail.value
    const file = tasksFile(current)
    if (!current || !file || (onlyIf !== undefined && file.content !== onlyIf))
      return

    const next: ChangeDetail = {
      ...current,
      artifacts: current.artifacts.map(artifact => artifact.id === 'tasks'
        ? { ...artifact, files: artifact.files.map(each => ({ ...each, content })) }
        : artifact),
    }
    detail.value = next
    remember(name, next) // 快取一起走，下次墊底的才是同一份
  }

  return {
    changeName,
    source,
    archiveDir,
    isParked,
    openCount,
    switchCount,
    currentChange,
    currentArchived,
    entryCount,
    resuming,
    detail,
    currentTab,
    loading,
    error,
    staleWarning,
    isOpen,
    artifacts,
    currentArtifact,
    tasksEditable,
    sections,
    pendingTaskLines,
    hasUncheckedTasks,
    toggleTask,
    checkAllTasks,
    show,
    showArchived,
    load,
    syncWithChanges,
    prefetch,
    refreshOutdated,
    cachedSection,
    reselect,
    resume,
    refresh,
    close,
    resetForProject,
    selectTab,
    rememberScroll,
    rememberedScroll,
  }
})

const CACHE_KEY = 'specrun.detail-cache.v1'

/** localStorage 不可用（隱私模式、配額滿）就整段降級為記憶體快取：不重試、不打擾使用者 */
let persistable = true

function readPersistedCache(): Array<[string, ChangeDetail]> {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw)
      return []

    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object')
      return []

    return Object.entries(parsed as Record<string, unknown>)
      .filter((entry): entry is [string, ChangeDetail] => isDetailShape(entry[1]))
  }
  catch {
    persistable = false
    return []
  }
}

function writePersistedCache(cache: Map<string, ChangeDetail>): void {
  if (!persistable)
    return

  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(cache)))
  }
  catch {
    persistable = false
  }
}

/** 前一版格式或被外部寫壞的資料不能直接餵進畫面，最低限度驗形狀後才收 */
function isDetailShape(value: unknown): value is ChangeDetail {
  const detail = value as ChangeDetail | null
  return !!detail && typeof detail === 'object'
    && typeof detail.name === 'string' && Array.isArray(detail.artifacts)
}

function asChangeDetail(name: string, archived: ChangeDetail, before: ChangeDetail | null): ChangeDetail {
  const isDelta = (id: string) => id.startsWith('specs/')
  const deltas = archived.artifacts.filter(artifact => isDelta(artifact.id))
  const artifacts = archived.artifacts.filter(artifact => !isDelta(artifact.id))
  if (deltas.length) {
    const after = artifacts.findIndex(artifact => artifact.id === 'proposal') + 1
    artifacts.splice(after, 0, { id: 'specs', files: deltas.flatMap(artifact => artifact.files), missing: false })
  }

  const kept = (before?.artifacts ?? []).flatMap(old =>
    artifacts.find(artifact => artifact.id === old.id) ?? (old.missing ? old : []))
  return { name, artifacts: [...kept, ...artifacts.filter(artifact => !kept.includes(artifact))] }
}

/**
 * 切 change 時保持當前 tab；目標沒有同名 artifact 才 fallback proposal，
 * 連 proposal 都沒有（custom schema）就取清單第一個。
 */
function resolveTab(detail: ChangeDetail, preferred: string | null): string | null {
  const ids = detail.artifacts.map(artifact => artifact.id)
  if (preferred && ids.includes(preferred))
    return preferred
  if (ids.includes('proposal'))
    return 'proposal'
  return ids[0] ?? null
}

function withProgress(item: OpenArchiveSummary, sections: TaskSection[]): OpenArchiveSummary {
  if (!sections.length)
    return item
  const completedTasks = sections.reduce((sum, section) => sum + section.completedTasks, 0)
  const totalTasks = sections.reduce((sum, section) => sum + section.totalTasks, 0)
  return { ...item, completedTasks, totalTasks, status: completedTasks === totalTasks ? 'complete' : 'in-progress' }
}

function sectionsOf(detail: ChangeDetail | null | undefined): TaskSection[] {
  const files = detail?.artifacts.find(artifact => artifact.id === 'tasks')?.files ?? []
  return files.flatMap(file => taskSections(file.content))
}

/** 可寫入的 tasks 檔案：恰一個既存檔才算，其餘情形一律唯讀 */
function tasksFile(detail: ChangeDetail | null): ArtifactFile | null {
  const artifact = detail?.artifacts.find(each => each.id === 'tasks')
  return artifact?.files.length === 1 ? artifact.files[0]! : null
}

/**
 * 所有未勾選的 task 行：判定沿用 task-line 既有的兩個函式——
 * 與 checkbox 可勾選與否的判準同一份，前端不會多出一套自己的規則，也不必查 DOM。
 */
function uncheckedEdits(content: string): TaskLineEdit[] {
  const edits: TaskLineEdit[] = []
  lineTexts(content).forEach((expectedText, line) => {
    if (isTaskLine(expectedText) && !isCheckedLine(expectedText))
      edits.push({ line, expectedText })
  })
  return edits
}

/** 衝突文案：批次的落點是「整批沒動」，與單顆的「這一項變了」不是同一件事 */
function conflictMessage(count: number): string {
  return count > 1
    ? 'Some of these tasks changed elsewhere. Nothing was updated.'
    : 'This task changed elsewhere. Reloading the latest version.'
}

/** artifact 只有數 KB，序列化比對足夠且不會漏欄位 */
function isSameDetail(a: ChangeDetail | null, b: ChangeDetail): boolean {
  return a !== null && JSON.stringify(a) === JSON.stringify(b)
}
