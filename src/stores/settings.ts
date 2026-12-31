import type { CliSettings, CliUpdateCheck, EnvironmentDiagnostics, WorkflowFilesEntry } from '../api'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { gateway } from '../api'
import { useAppUpdateStore } from './app-update'
import { useArchivedStore } from './archived'
import { useChangesStore } from './changes'
import { useProjectsStore } from './projects'
import { useSpecsStore } from './specs'
import { useViewStore } from './view'

/**
 * Settings 覆蓋層的狀態源。Settings 是疊在任何頁之上的 modal，
 * 不進 `AppView` 聯集、不佔 App.vue 並排的兩塊面板——因此這裡只管自己，
 * 開關與主區的導覽狀態零耦合。
 */

export type CliStatus
  = { kind: 'unknown' }
    | { kind: 'ok', bin: string, version: string }
    | { kind: 'failed', message: string }

export type SettingsTab = 'openspec' | 'projects' | 'ai-tools' | 'about'

export type WorkflowRowOp
  = { kind: 'updating' }
    | { kind: 'done', warning: string | null }
    | { kind: 'failed', message: string }

export const useSettingsStore = defineStore('settings', () => {
  const isOpen = ref(false)
  const tab = ref<SettingsTab>('openspec')
  /** 目前生效的解析結果；null＝尚未取得（modal 首次開啟前） */
  const settings = ref<CliSettings | null>(null)
  const editingPath = ref(false)
  const draft = ref('')
  const prefilled = ref('')
  const draftEdited = computed(() => draft.value !== prefilled.value)
  const applyError = ref<string | null>(null)
  const applying = ref(false)
  const detecting = ref(false)
  const diagnostics = ref<EnvironmentDiagnostics | null>(null)

  const updateCheck = ref<CliUpdateCheck | null>(null)
  const checkingUpdate = ref(false)

  const workflowFiles = ref<WorkflowFilesEntry[] | null>(null)
  const workflowFilesError = ref<string | null>(null)
  const workflowOps = ref<Record<string, WorkflowRowOp>>({})
  const workflowOthersOpen = ref(false)

  /** 目前專案在流程檔一覽裡那一列；目前專案不在清單、或沒有目前專案時為 null */
  const workflowCurrent = computed(() => {
    const path = useProjectsStore().currentProject?.path
    return workflowFiles.value?.find(entry => entry.path === path) ?? null
  })
  const workflowOthers = computed(() => (workflowFiles.value ?? []).filter(entry => entry !== workflowCurrent.value))
  const workflowOthersBehind = computed(() => workflowOthers.value.filter(entry => entry.status === 'behind').length)

  const busy = computed(() => applying.value || detecting.value)
  const canReveal = computed(() => diagnostics.value?.canReveal === true)

  const status = computed<CliStatus>(() => {
    const current = settings.value
    if (!current)
      return { kind: 'unknown' }
    if (current.bin && current.version)
      return { kind: 'ok', bin: current.bin, version: current.version }
    return { kind: 'failed', message: current.message ?? 'The openspec CLI is not available.' }
  })

  const cliBroken = computed(() => settings.value !== null && !(settings.value.bin && settings.value.version))
  const liveRefreshMissing = computed(() =>
    diagnostics.value !== null && diagnostics.value.projectPath !== null && !diagnostics.value.watching,
  )

  /**
   * 載入序號：每個會寫回狀態的動作各拿一號，只有最後發出的那次能寫回
   * （沿用 changes／detail 的 seq 防護——換 CLI 期間晚到的舊回應不得覆蓋新狀態）。
   */
  let seq = 0

  async function open(): Promise<void> {
    tab.value = 'openspec'
    isOpen.value = true
    workflowOthersOpen.value = false
    editingPath.value = false
    void useAppUpdateStore().check()
    await refresh()
    void checkUpdate()
    void loadWorkflowFiles()
  }

  function close(): void {
    isOpen.value = false
  }

  let checkSeq = 0

  async function checkUpdate(): Promise<void> {
    const mine = ++checkSeq
    const current = settings.value
    if (!current?.bin || !current.version) {
      updateCheck.value = null
      checkingUpdate.value = false
      return
    }

    updateCheck.value = null
    checkingUpdate.value = true
    let result: CliUpdateCheck
    try {
      result = await gateway.checkCliUpdate()
    }
    catch {
      result = { status: 'unavailable' }
    }
    if (mine !== checkSeq)
      return

    updateCheck.value = result
    checkingUpdate.value = false
  }

  let workflowSeq = 0
  const refreshedAt = new Map<string, number>()

  async function loadWorkflowFiles(): Promise<void> {
    const mine = ++workflowSeq
    const result = await gateway.listWorkflowFiles()
    if (mine !== workflowSeq)
      return

    if (!result.ok) {
      workflowFiles.value = null
      workflowFilesError.value = result.message
      return
    }

    workflowFilesError.value = null
    const keepCurrent = (path: string): boolean => (refreshedAt.get(path) ?? -1) >= mine
    const current = workflowFiles.value
    workflowFiles.value = result.entries.map(entry => keepCurrent(entry.path) ? current?.find(item => item.path === entry.path) ?? entry : entry)
    workflowOps.value = Object.fromEntries(
      Object.entries(workflowOps.value).filter(([path, op]) => op.kind === 'updating' || keepCurrent(path)),
    )
  }

  async function updateWorkflowFile(path: string): Promise<void> {
    if (workflowOps.value[path]?.kind === 'updating')
      return

    workflowOps.value = { ...workflowOps.value, [path]: { kind: 'updating' } }
    const result = await gateway.updateWorkflowFiles(path)
    if (!result.ok) {
      workflowOps.value = { ...workflowOps.value, [path]: { kind: 'failed', message: result.message } }
      return
    }

    let warning = result.warning ?? null
    const fresh = await gateway.listWorkflowFiles()
    const entry = fresh.ok ? fresh.entries.find(item => item.path === path) : undefined
    if (entry && workflowFiles.value)
      workflowFiles.value = workflowFiles.value.map(item => item.path === path ? entry : item)
    else
      warning ??= 'Updated, but the new version could not be read.'

    refreshedAt.set(path, workflowSeq)
    workflowOps.value = { ...workflowOps.value, [path]: { kind: 'done', warning } }
  }

  /** 取回目前的解析結果與診斷；兩者互不等待 */
  async function refresh(): Promise<void> {
    const mine = ++seq
    const [cli, env] = await Promise.all([gateway.getCliSettings(), gateway.getDiagnostics()])
    if (mine !== seq)
      return

    if (!editingPath.value) {
      adopt(cli)
    }
    else {
      settings.value = cli
      if (!draftEdited.value && draft.value !== pathOf(cli)) {
        fillDraft()
        applyError.value = null
      }
    }
    diagnostics.value = env
  }

  function pathOf(current: CliSettings | null): string {
    // 第一段命中時 bin 是命令名 `openspec` 而非路徑，填進草稿會誤導；只有帶目錄的值才預填
    return current?.bin?.includes('/') ? current.bin : ''
  }

  function fillDraft(): void {
    prefilled.value = pathOf(settings.value)
    draft.value = prefilled.value
  }

  function adopt(next: CliSettings): void {
    settings.value = next
    fillDraft()
    applyError.value = null
  }

  function editPath(): void {
    fillDraft()
    applyError.value = null
    editingPath.value = true
  }

  function cancelEditPath(): void {
    editingPath.value = false
    applyError.value = null
  }

  /**
   * 切回自動偵測：撤掉持久化的覆寫並重跑三段降級。兩種模式互斥，
   * 所以這個切換本身就是動作，沒有「選了但沒套用」的中間態。
   */
  async function useAuto(): Promise<void> {
    if (busy.value)
      return

    detecting.value = true
    const mine = ++seq
    try {
      const result = await gateway.redetectCli()
      if (mine !== seq)
        return
      adopt(result)
      editingPath.value = false
      void checkUpdate()
      void loadWorkflowFiles()
      await reloadAfterCliChange()
    }
    finally {
      detecting.value = false
    }
  }

  /**
   * 驗證與套用合成單一動作，不另設儲存鈕——這樣就沒有「已驗證但忘記存」的中間態。
   * 成功才持久化並立即生效；失敗不寫入、原先生效的執行檔不受影響，訊息就地貼在狀態列。
   */
  async function apply(): Promise<void> {
    if (busy.value)
      return

    const path = draft.value.trim()
    if (!path) {
      applyError.value = 'Enter the path to the openspec executable.'
      return
    }

    applying.value = true
    const mine = ++seq
    try {
      const result = await gateway.applyCliPath(path)
      if (mine !== seq)
        return

      if (!result.ok) {
        applyError.value = result.message
        return
      }

      adopt(result.settings)
      editingPath.value = false
      void checkUpdate()
      void loadWorkflowFiles()
      // modal 不自動關：狀態列留著成功態，使用者關掉就看到資料已經回來
      await reloadAfterCliChange()
    }
    finally {
      applying.value = false
    }
  }

  /**
   * 換 CLI 執行檔後的重載範圍，比照 `projects.ts` 的 `adopt()`：
   * change 清單、archived 清單（同樣由 CLI 產生）、目前所在頁的引擎資料、各專案徽章。
   * watcher 監看檔案系統、與 CLI 無關，不重掛。
   */
  async function reloadAfterCliChange(): Promise<void> {
    const changes = useChangesStore()
    changes.invalidate()
    await Promise.all([changes.load(), useArchivedStore().load()])

    if (useViewStore().currentView === 'specs')
      await useSpecsStore().load()

    // 徽章每項一趟 CLI，不擋這次套用的關鍵路徑
    void useProjectsStore().refreshBadges()
  }

  function setDraft(value: string): void {
    draft.value = value
    applyError.value = null
  }

  /**
   * 在檔案管理器中開啟某路徑的所在位置。按鈕在不支援的平台上已是禁用，
   * 這裡的 unsupported 只是兜底；失敗沒有專屬位置可貼，走全 App 共用的 toast。
   */
  async function reveal(path: string | null): Promise<void> {
    if (!path)
      return

    const outcome = await gateway.revealPath(path)
    if (outcome.status === 'revealed')
      return

    useChangesStore().notify(
      outcome.status === 'unsupported'
        ? 'Opening that location is not available on this platform.'
        : 'Could not open that location.',
    )
  }

  return {
    isOpen,
    tab,
    settings,
    editingPath,
    draft,
    draftEdited,
    applyError,
    applying,
    detecting,
    diagnostics,
    busy,
    canReveal,
    status,
    cliBroken,
    liveRefreshMissing,
    updateCheck,
    checkingUpdate,
    workflowFiles,
    workflowFilesError,
    workflowOps,
    workflowOthersOpen,
    workflowCurrent,
    workflowOthers,
    workflowOthersBehind,
    open,
    close,
    refresh,
    checkUpdate,
    loadWorkflowFiles,
    updateWorkflowFile,
    editPath,
    cancelEditPath,
    useAuto,
    apply,
    setDraft,
    reveal,
  }
})
