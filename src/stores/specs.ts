import type { GatewayError, SpecSummary } from '../api'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { gateway } from '../api'
import { useChangesStore } from './changes'
import { useViewStore } from './view'

/**
 * Specs 頁的狀態源。與 changes 那一側刻意不同的兩點：
 * 沒有 watcher（進頁重載即可，弱一致），也沒有內容快取（切頁即關、不記憶——
 * spec 全文小、重取一趟就好，留著只會多一份跨專案撞名的風險）。
 */
export const useSpecsStore = defineStore('specs', () => {
  const specs = shallowRef<SpecSummary[]>([])
  const targetPath = ref('')
  const firstLoadPending = ref(true)
  const refreshing = ref(false)
  /** 佔住清單區的錯誤；CLI 不可用另由 `cliUnavailable` 抬成常駐提示 */
  const listError = ref<GatewayError | null>(null)

  /** 目前開啟的 spec 識別名；null＝面板未開 */
  const openId = ref<string | null>(null)
  const content = ref<string | null>(null)
  const loading = ref(false)
  const contentRefreshing = ref(false)
  const contentError = ref<GatewayError | null>(null)
  const staleWarning = ref(false)
  const keptItem = shallowRef<SpecSummary | null>(null)

  const isOpen = computed(() => openId.value !== null)
  const cliUnavailable = computed(() => listError.value?.kind === 'cli-unavailable')
  const busy = computed(() => firstLoadPending.value || refreshing.value || contentRefreshing.value)
  const count = computed(() => specs.value.length)
  const openItem = computed(() => specs.value.find(spec => spec.id === openId.value) ?? keptItem.value)

  /** 清單與內容各自一組序號：兩邊的請求會同時在飛，共用會互相作廢 */
  let listSeq = 0
  let contentSeq = 0

  /** 進入 Specs 頁：不接續上次狀態，清空後重新載入 */
  async function enter(): Promise<void> {
    reset()
    if (await load())
      consumePendingOpen()
  }

  /**
   * Roadmap 引用連結跳轉到 Specs 頁的待開目標（design D5）：載入完成後才問
   * `view.pendingOpen`，不是輪到自己就 no-op；找到就開，找不到（例如期間被刪除）
   * 停在清單並照 Requirement 引用連結的跳轉以非阻斷 toast 告知。
   */
  function consumePendingOpen(): void {
    const id = useViewStore().consumePendingOpen('specs')
    if (id === null || listError.value)
      return

    if (specs.value.some(spec => spec.id === id))
      void open(id)
    else
      useChangesStore().notify(`Could not find "${id}". It may have been moved or removed.`)
  }

  function reset(): void {
    listSeq++
    specs.value = []
    targetPath.value = ''
    listError.value = null
    firstLoadPending.value = true
    refreshing.value = false
    close()
  }

  /** 回傳本輪是否仍有效（沒被後發的請求作廢）；只有有效的那輪才算資料落地 */
  async function load(): Promise<boolean> {
    const mine = ++listSeq
    if (!firstLoadPending.value)
      refreshing.value = true

    try {
      const result = await gateway.listSpecs()
      if (mine !== listSeq)
        return false

      if (result.ok) {
        specs.value = result.specs
        targetPath.value = result.targetPath
        listError.value = null
        keptItem.value = null
        if (openId.value !== null && !openItem.value)
          close()
        return true
      }

      // 清單是這頁的全部內容，沒有「留著舊資料只丟 toast」的餘地
      keptItem.value = openItem.value
      specs.value = []
      targetPath.value = result.targetPath || targetPath.value
      listError.value = result.error
      return true
    }
    finally {
      if (mine === listSeq) {
        firstLoadPending.value = false
        refreshing.value = false
      }
    }
  }

  /** 開啟／原地切換：面板不留前一個 spec 的內容（與 change 詳情的冷路徑同姿態） */
  async function open(id: string): Promise<void> {
    openId.value = id
    keptItem.value = null
    content.value = null
    await loadContent()
  }

  async function loadContent(): Promise<void> {
    const id = openId.value
    if (!id)
      return

    const mine = ++contentSeq
    const warm = content.value !== null
    loading.value = !warm
    contentError.value = null
    staleWarning.value = false

    const result = await gateway.getSpecContent(id)
    if (mine !== contentSeq)
      return

    if (result.ok)
      content.value = result.content
    else if (warm)
      staleWarning.value = true
    else
      contentError.value = result.error

    loading.value = false
  }

  async function refreshContent(): Promise<void> {
    if (!openId.value)
      return

    contentRefreshing.value = true
    try {
      await loadContent()
    }
    finally {
      contentRefreshing.value = false
    }
  }

  async function refresh(): Promise<void> {
    if (await load())
      await refreshContent()
  }

  function close(): void {
    contentSeq++ // 讓飛在路上的請求作廢，免得關掉後才回來寫狀態
    openId.value = null
    keptItem.value = null
    content.value = null
    contentError.value = null
    staleWarning.value = false
    loading.value = false
    contentRefreshing.value = false
  }

  /** ↑↓ 切換相鄰 spec；找不到當前項（清單剛換過）時從頭進入，而不是原地卡住 */
  function move(step: number): void {
    const ids = specs.value.map(spec => spec.id)
    const current = ids.indexOf(openId.value ?? '')
    const next = ids[current === -1 ? 0 : Math.min(ids.length - 1, Math.max(0, current + step))]
    if (next && next !== openId.value)
      void open(next)
  }

  return {
    specs,
    targetPath,
    firstLoadPending,
    refreshing,
    listError,
    openId,
    content,
    loading,
    contentRefreshing,
    contentError,
    staleWarning,
    isOpen,
    cliUnavailable,
    busy,
    count,
    openItem,
    enter,
    reset,
    load,
    open,
    loadContent,
    refreshContent,
    refresh,
    close,
    move,
  }
})
