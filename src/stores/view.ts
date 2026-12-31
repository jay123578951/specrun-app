import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { isArchiveOf } from '../api/normalize-archived'
import { useChangesStore } from './changes'
import { useDetailStore } from './detail'
import { useGitStore } from './git'
import { useProjectsStore } from './projects'

/**
 * 主區目前顯示的頁。Settings 永遠不在這個聯集裡——它是疊在任何頁之上的覆蓋層，
 * 開關不改變當前頁，因此沒有「切到 Settings」這回事。
 */
export type AppView = 'changes' | 'specs' | 'archived' | 'roadmap' | 'ask'

export type ProjectPage = Exclude<AppView, 'ask'>

/**
 * Roadmap 引用連結跳轉的目標只會是這三頁（design D5）：view 是目標頁、id 是該頁
 * 要開的識別鍵（spec id／change 名／archived 目錄名，含日期前綴）。
 */
export type PendingOpenView = 'specs' | 'archived' | 'changes'

export type ChangesScreen = 'no-project' | 'loading' | 'not-openspec' | 'change' | 'load-failed' | 'cli-unavailable' | 'no-active'

export interface PendingOpen {
  view: PendingOpenView
  id: string
}

const DETAILS_COLLAPSED_KEY = 'specrun.details-collapsed.v1'

/**
 * 換頁狀態（不引入 vue-router）。桌面 App 無 URL／歷史需求，這個規模
 * 引入 router 是為不存在的規模設計；跨元件（側欄、ProjectSwitcher、主區）共享，
 * 所以放 store 而非 App 內的 ref。
 */
export const useViewStore = defineStore('view', () => {
  const currentView = ref<AppView>('changes')
  const historyPath = ref<string | null>(null)

  /**
   * Roadmap 引用連結跳轉的待開目標（Requirement 引用連結的跳轉、design D5）。
   * `openOn()` 設定後交由目標頁自行消化：Specs／Archived 在各自 store 的 `enter()`
   * 載入完成後取用（見兩者的 `consumePendingOpen`），Changes 沒有進頁重載這回事，
   * 清單常駐，所以由 detail store 的 `reselect()` 取用；清單第一次載入完成前先留在這裡。
   */
  const pendingOpen = ref<PendingOpen | null>(null)

  const awaited = shallowRef<{ target: PendingOpen, settled: boolean } | null>(null)
  const linkWaiting = computed(() => !!awaited.value && !awaited.value.settled && awaited.value.target === pendingOpen.value)

  const detailsCollapsed = ref(readDetailsCollapsed())
  const changesScreen = computed<ChangesScreen>(() => {
    const projects = useProjectsStore()
    const changes = useChangesStore()
    const failure = changes.blockingError?.kind
    if (projects.loaded && !projects.hasProject)
      return 'no-project'
    if (changes.firstLoadPending)
      return 'loading'
    if (failure === 'not-openspec-project')
      return 'not-openspec'
    if (linkWaiting.value || useDetailStore().resuming)
      return 'loading'
    if (useDetailStore().isOpen)
      return 'change'
    if (failure === 'call-failed')
      return 'load-failed'
    if (changes.cliUnavailable)
      return 'cli-unavailable'
    return changes.archivedPending ? 'loading' : 'no-active'
  })

  const asideVisible = computed(() => currentView.value === 'changes'
    && useDetailStore().isOpen
    && !linkWaiting.value
    && !useDetailStore().resuming
    && useChangesStore().blockingError?.kind !== 'not-openspec-project'
    && !detailsCollapsed.value)

  const gitCentered = computed(() => {
    if (currentView.value !== 'changes' || changesScreen.value !== 'no-active')
      return false
    const path = useProjectsStore().currentPath
    const kind = useGitStore().stateOf(path)?.kind
    return path !== null && kind !== 'not-a-repo' && kind !== 'not-installed'
  })

  function toggleDetails(): void {
    detailsCollapsed.value = !detailsCollapsed.value
    try {
      localStorage.setItem(DETAILS_COLLAPSED_KEY, String(detailsCollapsed.value))
    }
    catch {}
  }

  function show(view: AppView): void {
    if (currentView.value === view)
      return

    currentView.value = view
    historyPath.value = null
    // 待開目標只給它指名的那一頁：換到別頁（含目標頁載入未完成就離開、切換專案回 changes）即作廢
    if (pendingOpen.value && pendingOpen.value.view !== view)
      pendingOpen.value = null
    if (view === 'changes')
      void useDetailStore().resume()
  }

  /** Roadmap 面板的引用連結跳轉到別頁（design D5）：先掛上待開目標，再照既有規則換頁 */
  function openOn(view: PendingOpenView, id: string): void {
    pendingOpen.value = { view, id }
    show(view)
  }

  /**
   * 供 Specs／Archived store 在 `enter()` 載入完成後呼叫：目標是自己就取出 id 並清空，
   * 不是就回傳 null（維持待開狀態給真正的目標頁）。消化後找不到該項是各自 store 的事
   * （spec：停在清單並 toast），這裡只負責「這一個是不是輪到我」。
   */
  function consumePendingOpen(forView: 'specs' | 'archived'): string | null {
    if (pendingOpen.value?.view !== forView)
      return null

    const id = pendingOpen.value.id
    pendingOpen.value = null
    return id
  }

  /**
   * Changes 沒有 `enter()` 可以等——清單是 App 掛載時就載入、跨頁常駐的（design D5）。
   * 目標是 changes 時查目前的 active、parked 與還沒推的封存清單（呼叫方確認清單已載入完成），找到就開詳情、
   * 找不到就沿用既有的全域 toast；清單讀取失敗時放棄，也不提示。git 認得那筆封存、
   * 封存清單還沒列出來時，先留著目標等清單讀完。回傳呼叫方是否不必再挑別筆。
   */
  function consumeForChanges(): boolean {
    const target = pendingOpen.value
    if (target?.view !== 'changes')
      return false

    const id = target.id
    const store = useChangesStore()
    if (!store.blockingError && awaitArchivedList(target))
      return true
    pendingOpen.value = null
    if (store.blockingError)
      return false

    if (store.visibleChanges.some(change => change.name === id)) {
      void useDetailStore().show(id, false)
      return true
    }
    if (store.visibleParked.some(item => item.name === id)) {
      void useDetailStore().show(id, true)
      return true
    }
    const archived = store.archived.find(item => isArchiveOf(item.dir, id))
    if (archived) {
      void useDetailStore().showArchived(archived)
      return true
    }
    store.notify(`Could not find "${id}". It may have been moved or removed.`)
    return false
  }

  function awaitArchivedList(target: PendingOpen): boolean {
    const store = useChangesStore()
    const named = (item: { name: string }) => item.name === target.id
    if (store.visibleChanges.some(named) || store.visibleParked.some(named) || store.archived.some(item => isArchiveOf(item.dir, target.id)))
      return false
    if (awaited.value?.target === target)
      return !awaited.value.settled

    const git = useGitStore().stateOf(useProjectsStore().currentPath)
    const listing = git?.kind === 'ready'
      && git.state.openArchives?.some(item => isArchiveOf(item.dir, target.id))
    if (!listing || store.archivedUnsupported)
      return false

    awaited.value = { target, settled: false }
    const settle = (): void => {
      if (pendingOpen.value !== target)
        return
      awaited.value = { target, settled: true }
      useDetailStore().reselect()
    }
    void store.loadArchived(git).then(settle, settle)
    return true
  }

  return { currentView, historyPath, pendingOpen, detailsCollapsed, changesScreen, asideVisible, gitCentered, toggleDetails, show, openOn, consumePendingOpen, consumeForChanges }
})

function readDetailsCollapsed(): boolean {
  try {
    return localStorage.getItem(DETAILS_COLLAPSED_KEY) === 'true'
  }
  catch {
    return false
  }
}
