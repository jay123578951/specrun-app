import type { CliSettings, WorkflowFilesEntry } from '../api'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useArchivedStore } from './archived'
import { useChangesStore } from './changes'
import { useProjectsStore } from './projects'
import { useSettingsStore } from './settings'
import { useSpecsStore } from './specs'
import { useViewStore } from './view'

const gateway = vi.hoisted(() => ({
  getCliSettings: vi.fn(),
  applyCliPath: vi.fn(),
  redetectCli: vi.fn(),
  getDiagnostics: vi.fn(),
  revealPath: vi.fn(),
  listChanges: vi.fn(),
  listParked: vi.fn(),
  listProjects: vi.fn(),
  listSpecs: vi.fn(),
  listArchived: vi.fn(),
  checkCliUpdate: vi.fn(),
  listWorkflowFiles: vi.fn(),
  updateWorkflowFiles: vi.fn(),
  checkAppUpdate: vi.fn(),
}))

vi.mock('../api', () => ({ gateway }))

const AUTO_OK: CliSettings = { mode: 'auto', bin: 'openspec', version: '1.8.2', message: null }
const OVERRIDE_OK: CliSettings = {
  mode: 'override',
  bin: '/Users/me/Library/pnpm/openspec',
  version: '1.8.2',
  message: null,
}

function serverIsQuiet(): void {
  gateway.checkAppUpdate.mockResolvedValue({ status: 'current' })
  gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: [] })
  gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
  gateway.listProjects.mockResolvedValue({
    ok: true,
    snapshot: { projects: [], currentPath: '/p', badgesIncluded: true },
  })
  gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '/p', specs: [] })
  gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [] })
  gateway.checkCliUpdate.mockResolvedValue({ status: 'current' })
  gateway.listWorkflowFiles.mockResolvedValue({ ok: true, entries: [] })
  gateway.getDiagnostics.mockResolvedValue({
    configPath: '/config.json',
    projectPath: '/p',
    watching: true,
    appVersion: '0.0.0',
    canReveal: true,
  })
}

/** 開著 Settings、目前生效的是自動偵測到的執行檔——各案例的共同起點 */
async function opened() {
  const store = useSettingsStore()
  gateway.getCliSettings.mockResolvedValue(AUTO_OK)
  await store.open()
  return store
}

describe('settings store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    serverIsQuiet()
  })

  it('每次打開 Settings 各查一次 App 新版', async () => {
    await opened()
    await opened()

    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(2)
  })

  it('新版查詢沒回來，Settings 照常打開並載入內容', async () => {
    gateway.checkAppUpdate.mockReturnValue(new Promise(() => {}))
    const store = await opened()

    expect(store.isOpen).toBe(true)
    expect(gateway.checkCliUpdate).toHaveBeenCalledTimes(1)
  })

  it('驗證失敗不寫入、不重載，且目前生效的解析結果不變', async () => {
    const store = await opened()
    gateway.applyCliPath.mockResolvedValue({ ok: false, message: '"/gone" does not exist.' })

    store.editPath()
    store.setDraft('/gone')
    await store.apply()

    expect(store.settings).toEqual(AUTO_OK)
    expect(store.status).toEqual({ kind: 'ok', bin: 'openspec', version: '1.8.2' })
    expect(store.applyError).toBe('"/gone" does not exist.')
    expect(store.editingPath).toBe(true)
    expect(gateway.listChanges).not.toHaveBeenCalled()
    expect(gateway.listProjects).not.toHaveBeenCalled()
  })

  it('套用成功後重載 change 清單與徽章，modal 維持開啟且狀態列留成功態', async () => {
    const store = await opened()
    gateway.applyCliPath.mockResolvedValue({ ok: true, settings: OVERRIDE_OK })

    store.editPath()
    store.setDraft('/Users/me/Library/pnpm/openspec')
    await store.apply()

    expect(gateway.listChanges).toHaveBeenCalledTimes(1)
    expect(gateway.listProjects).toHaveBeenCalledTimes(1)
    expect(store.isOpen).toBe(true)
    expect(store.settings?.mode).toBe('override')
    expect(store.editingPath).toBe(false)
    expect(store.status).toEqual({
      kind: 'ok',
      bin: '/Users/me/Library/pnpm/openspec',
      version: '1.8.2',
    })
  })

  it('套用成功後 archived 被重載', async () => {
    const store = await opened()
    gateway.applyCliPath.mockResolvedValue({ ok: true, settings: OVERRIDE_OK })
    const archived = useArchivedStore()
    const load = vi.spyOn(archived, 'load')

    store.editPath()
    store.setDraft('/Users/me/Library/pnpm/openspec')
    await store.apply()

    expect(load).toHaveBeenCalledTimes(1)
    expect(gateway.listArchived).toHaveBeenCalledTimes(1)
  })

  it('目前頁為 Changes 時不另外重載 specs', async () => {
    const store = await opened()
    gateway.applyCliPath.mockResolvedValue({ ok: true, settings: OVERRIDE_OK })

    store.editPath()
    store.setDraft('/x/openspec')
    await store.apply()

    expect(gateway.listSpecs).not.toHaveBeenCalled()
  })

  it('目前頁為 Specs 時一併重載該頁的引擎資料', async () => {
    const store = await opened()
    useViewStore().show('specs')
    useSpecsStore()
    gateway.applyCliPath.mockResolvedValue({ ok: true, settings: OVERRIDE_OK })

    store.editPath()
    store.setDraft('/x/openspec')
    await store.apply()

    expect(gateway.listSpecs).toHaveBeenCalledTimes(1)
  })

  it('按 Change 帶入生效的路徑，Cancel 收起，下次按帶入的仍是生效的路徑', async () => {
    gateway.getCliSettings.mockResolvedValue(OVERRIDE_OK)
    const store = useSettingsStore()
    await store.open()
    expect(store.editingPath).toBe(false)

    store.editPath()
    expect(store.editingPath).toBe(true)
    expect(store.draft).toBe(OVERRIDE_OK.bin)

    store.setDraft('/x/openspec')
    store.cancelEditPath()
    expect(store.editingPath).toBe(false)

    store.editPath()
    expect(store.draft).toBe(OVERRIDE_OK.bin)
  })

  it('重新打開 Settings 後收起；換分類時留著', async () => {
    const store = await opened()
    store.editPath()
    store.setDraft('/x/openspec')

    store.tab = 'projects'
    expect(store.editingPath).toBe(true)
    expect(store.draft).toBe('/x/openspec')

    store.close()
    await store.open()
    expect(store.editingPath).toBe(false)
  })

  async function openedWithLateResult() {
    const store = await opened()
    store.close()
    let answer!: (result: CliSettings) => void
    gateway.getCliSettings.mockReturnValue(new Promise<CliSettings>((resolve) => {
      answer = resolve
    }))
    const opening = store.open()
    store.editPath()
    return {
      store,
      async arrive(result: CliSettings) {
        answer(result)
        await opening
      },
    }
  }

  it('打開的結果晚到：按過 Change 並改過草稿，草稿不被蓋掉', async () => {
    const { store, arrive } = await openedWithLateResult()
    store.setDraft('/x/openspec')

    await arrive(OVERRIDE_OK)

    expect(store.settings).toEqual(OVERRIDE_OK)
    expect(store.editingPath).toBe(true)
    expect(store.draft).toBe('/x/openspec')
    expect(store.draftEdited).toBe(true)
  })

  it('打開的結果晚到：按過 Change 但沒改草稿，帶入新的生效路徑', async () => {
    const { store, arrive } = await openedWithLateResult()
    expect(store.draft).toBe('')

    await arrive(OVERRIDE_OK)

    expect(store.editingPath).toBe(true)
    expect(store.draft).toBe(OVERRIDE_OK.bin)
    expect(store.draftEdited).toBe(false)
  })

  it('草稿空白按套用出現的提示，在結果帶入路徑時消失', async () => {
    const { store, arrive } = await openedWithLateResult()
    await store.apply()
    expect(store.applyError).toBe('Enter the path to the openspec executable.')

    await arrive(OVERRIDE_OK)

    expect(store.draft).toBe(OVERRIDE_OK.bin)
    expect(store.applyError).toBeNull()
  })

  it('改動輸入後，上一次的失敗訊息消失', async () => {
    const store = await opened()
    gateway.applyCliPath.mockResolvedValue({ ok: false, message: 'nope' })

    store.editPath()
    store.setDraft('/gone')
    await store.apply()
    expect(store.applyError).toBe('nope')

    store.setDraft('/gone2')
    expect(store.applyError).toBeNull()
  })

  it('切回自動偵測會重跑解析並比照套用成功後重載', async () => {
    const store = await opened()
    store.editPath()
    gateway.redetectCli.mockResolvedValue(AUTO_OK)

    await store.useAuto()

    expect(gateway.redetectCli).toHaveBeenCalledTimes(1)
    expect(store.settings?.mode).toBe('auto')
    expect(store.editingPath).toBe(false)
    expect(gateway.listChanges).toHaveBeenCalledTimes(1)
    expect(gateway.listArchived).toHaveBeenCalledTimes(1)
  })

  it('reveal 成功時不顯示任何提示', async () => {
    const store = await opened()
    gateway.revealPath.mockResolvedValue({ status: 'revealed' })

    await store.reveal('/p')

    expect(useChangesStore().toasts).toHaveLength(0)
  })

  it('reveal 失敗顯示「Could not open that location.」，不再提 enclosing folder', async () => {
    const store = await opened()
    gateway.revealPath.mockResolvedValue({ status: 'failed' })

    await store.reveal('/p')

    const toasts = useChangesStore().toasts
    expect(toasts).toHaveLength(1)
    expect(toasts[0]!.message).toBe('Could not open that location.')
  })

  it('reveal 在此平台不支援時顯示不提 enclosing folder 的說明', async () => {
    const store = await opened()
    gateway.revealPath.mockResolvedValue({ status: 'unsupported' })

    await store.reveal('/p')

    const toasts = useChangesStore().toasts
    expect(toasts).toHaveLength(1)
    expect(toasts[0]!.message).toBe('Opening that location is not available on this platform.')
  })

  it('晚到的舊回應不得寫回狀態', async () => {
    const store = await opened()
    let settle!: (value: { ok: true, settings: CliSettings }) => void
    gateway.applyCliPath.mockReturnValue(new Promise((resolve) => {
      settle = resolve
    }))

    store.editPath()
    store.setDraft('/slow/openspec')
    const inFlight = store.apply()

    // 套用還在飛時重新開啟 modal：refresh() 搶號，那次套用的結果就此作廢
    gateway.getCliSettings.mockResolvedValue(AUTO_OK)
    await store.open()

    settle({ ok: true, settings: OVERRIDE_OK })
    await inFlight

    expect(store.settings).toEqual(AUTO_OK)
    expect(gateway.listChanges).not.toHaveBeenCalled()
  })
  describe('更新檢查', () => {
    it('開啟 Settings 且有可用執行檔時檢查，先是檢查中再是結果', async () => {
      let resolve!: (v: unknown) => void
      gateway.checkCliUpdate.mockReturnValue(new Promise((r) => {
        resolve = r
      }))
      const store = await opened()

      expect(store.checkingUpdate).toBe(true)
      expect(store.updateCheck).toBeNull()

      resolve({ status: 'available', latest: '1.15.0' })
      await vi.waitFor(() => expect(store.checkingUpdate).toBe(false))
      expect(store.updateCheck).toEqual({ status: 'available', latest: '1.15.0' })
    })

    it('沒有可用執行檔時不檢查', async () => {
      gateway.getCliSettings.mockResolvedValue({ mode: 'auto', bin: null, version: null, message: 'x' })
      const store = useSettingsStore()
      await store.open()

      expect(gateway.checkCliUpdate).not.toHaveBeenCalled()
      expect(store.updateCheck).toBeNull()
      expect(store.checkingUpdate).toBe(false)
    })

    it('套用新執行檔成功後以新執行檔重新檢查', async () => {
      const store = await opened()
      await vi.waitFor(() => expect(store.checkingUpdate).toBe(false))
      gateway.checkCliUpdate.mockResolvedValue({ status: 'too-old' })
      gateway.applyCliPath.mockResolvedValue({ ok: true, settings: OVERRIDE_OK })

      store.editPath()
      store.setDraft('/x/openspec')
      await store.apply()

      expect(gateway.checkCliUpdate).toHaveBeenCalledTimes(2)
      await vi.waitFor(() => expect(store.updateCheck).toEqual({ status: 'too-old' }))
    })

    it('晚到的舊結果不覆蓋新結果', async () => {
      const resolvers: ((v: unknown) => void)[] = []
      gateway.checkCliUpdate.mockImplementation(() => new Promise((r) => {
        resolvers.push(r)
      }))
      const store = await opened()
      gateway.applyCliPath.mockResolvedValue({ ok: true, settings: OVERRIDE_OK })

      store.editPath()
      store.setDraft('/x/openspec')
      await store.apply()
      expect(resolvers).toHaveLength(2)

      resolvers[1]!({ status: 'current' })
      await vi.waitFor(() => expect(store.updateCheck).toEqual({ status: 'current' }))
      resolvers[0]!({ status: 'available', latest: '9.9.9' })
      await Promise.resolve()

      expect(store.updateCheck).toEqual({ status: 'current' })
    })

    it('切回自動偵測成功後以新執行檔重新檢查', async () => {
      const store = await opened()
      await vi.waitFor(() => expect(store.checkingUpdate).toBe(false))
      gateway.redetectCli.mockResolvedValue(AUTO_OK)
      gateway.checkCliUpdate.mockResolvedValue({ status: 'available', latest: '2.0.0' })

      store.editPath()
      await store.useAuto()

      expect(gateway.checkCliUpdate).toHaveBeenCalledTimes(2)
      await vi.waitFor(() => expect(store.updateCheck).toEqual({ status: 'available', latest: '2.0.0' }))
    })

    it('套用失敗時不重新檢查，也不動既有結果', async () => {
      const store = await opened()
      await vi.waitFor(() => expect(store.updateCheck).toEqual({ status: 'current' }))
      gateway.applyCliPath.mockResolvedValue({ ok: false, message: 'nope' })

      store.editPath()
      store.setDraft('/gone')
      await store.apply()

      expect(gateway.checkCliUpdate).toHaveBeenCalledTimes(1)
      expect(gateway.listArchived).not.toHaveBeenCalled()
      expect(store.updateCheck).toEqual({ status: 'current' })
    })

    it('重新檢查期間不留前一個執行檔的舊結果', async () => {
      const store = await opened()
      await vi.waitFor(() => expect(store.updateCheck).toEqual({ status: 'current' }))
      gateway.checkCliUpdate.mockReturnValue(new Promise(() => {}))

      void store.checkUpdate()

      expect(store.checkingUpdate).toBe(true)
      expect(store.updateCheck).toBeNull()
    })

    it('換成沒有可用版本的執行檔後清掉舊結果、不再檢查', async () => {
      const store = await opened()
      await vi.waitFor(() => expect(store.updateCheck).toEqual({ status: 'current' }))
      gateway.applyCliPath.mockResolvedValue({
        ok: true,
        settings: { mode: 'override', bin: '/x/openspec', version: null, message: 'broken' },
      })

      store.editPath()
      store.setDraft('/x/openspec')
      await store.apply()

      expect(gateway.checkCliUpdate).toHaveBeenCalledTimes(1)
      expect(store.updateCheck).toBeNull()
      expect(store.checkingUpdate).toBe(false)
    })

    it('重新檢查被取代時，舊檢查的結果也不會讓檢查中提早結束', async () => {
      const resolvers: ((v: unknown) => void)[] = []
      gateway.checkCliUpdate.mockImplementation(() => new Promise((r) => {
        resolvers.push(r)
      }))
      const store = await opened()
      void store.checkUpdate()
      expect(resolvers).toHaveLength(2)

      resolvers[0]!({ status: 'unavailable' })
      await Promise.resolve()
      await Promise.resolve()

      expect(store.checkingUpdate).toBe(true)
      expect(store.updateCheck).toBeNull()
    })

    it('檢查拋例外時視為無法檢查', async () => {
      gateway.checkCliUpdate.mockRejectedValue(new Error('boom'))
      const store = await opened()

      await vi.waitFor(() => expect(store.updateCheck).toEqual({ status: 'unavailable' }))
    })
  })

  describe('流程檔一覽', () => {
    const A = { path: '/a', version: '1.13.1', status: 'behind' as const }
    const B = { path: '/b', version: '1.13.1', status: 'behind' as const }
    const C = { path: '/c', version: '1.14.1', status: 'current' as const }

    async function openedWith(entries: WorkflowFilesEntry[] = [A, B, C]) {
      gateway.listWorkflowFiles.mockResolvedValue({ ok: true, entries })
      const store = await opened()
      await vi.waitFor(() => expect(store.workflowFiles).not.toBeNull())
      return store
    }

    describe('目前專案與其他專案', () => {
      const D = { path: '/d', version: null, status: 'unset' as const }

      function currentIs(path: string | null) {
        useProjectsStore().projects = [A, B, C, D].map(e => ({ path: e.path, name: e.path, current: e.path === path, temporary: false, badge: null }))
      }

      it('目前專案在清單：單獨取出，其餘為其他專案，落後數只算其他專案', async () => {
        currentIs('/a')
        const store = await openedWith([A, B, C, D])
        expect(store.workflowCurrent).toEqual(A)
        expect(store.workflowOthers).toEqual([B, C, D])
        expect(store.workflowOthersBehind).toBe(1)
      })

      it('沒有目前專案：其他專案是清單全部', async () => {
        currentIs(null)
        const store = await openedWith([A, B, C, D])
        expect(store.workflowCurrent).toBeNull()
        expect(store.workflowOthers).toEqual([A, B, C, D])
        expect(store.workflowOthersBehind).toBe(2)
      })

      it('目前專案是暫時加入、不在清單：其他專案是清單全部', async () => {
        useProjectsStore().projects = [{ path: '/tmp/x', name: 'x', current: true, temporary: true, badge: null }]
        const store = await openedWith([A, B, C, D])
        expect(store.workflowCurrent).toBeNull()
        expect(store.workflowOthers).toHaveLength(4)
      })

      it('其他專案某列更新成功：落後數減 1', async () => {
        currentIs('/a')
        const store = await openedWith([A, B, C, D])
        gateway.updateWorkflowFiles.mockResolvedValue({ ok: true })
        gateway.listWorkflowFiles.mockResolvedValue({ ok: true, entries: [A, { ...B, version: '1.14.1', status: 'current' }, C, D] })
        await store.updateWorkflowFile('/b')
        expect(store.workflowOthersBehind).toBe(0)
      })

      it('「其他專案」每次開啟都重設為收起', async () => {
        const store = await openedWith()
        expect(store.workflowOthersOpen).toBe(false)
        store.workflowOthersOpen = true
        store.close()
        await store.open()
        expect(store.workflowOthersOpen).toBe(false)
      })
    })

    it('換了執行檔（套用成功、切回自動偵測）就重讀一覽；套用失敗不重讀', async () => {
      const store = useSettingsStore()
      gateway.listWorkflowFiles.mockClear()

      gateway.applyCliPath.mockResolvedValueOnce({ ok: false, message: 'nope' })
      store.setDraft('/nope')
      await store.apply()
      expect(gateway.listWorkflowFiles).not.toHaveBeenCalled()

      gateway.applyCliPath.mockResolvedValueOnce({ ok: true, settings: { mode: 'override', bin: '/b/openspec', version: '1.14.1', message: null } })
      store.setDraft('/b/openspec')
      await store.apply()
      expect(gateway.listWorkflowFiles).toHaveBeenCalledTimes(1)

      gateway.redetectCli.mockResolvedValueOnce({ mode: 'auto', bin: 'openspec', version: '2.1.1', message: null })
      await store.useAuto()
      expect(gateway.listWorkflowFiles).toHaveBeenCalledTimes(2)
    })

    it('開啟 Settings 時讀取一覽', async () => {
      const store = await openedWith()
      expect(gateway.listWorkflowFiles).toHaveBeenCalledTimes(1)
      expect(store.workflowFiles).toEqual([A, B, C])
      expect(store.workflowFilesError).toBeNull()
    })

    it('整個通道失敗：一覽為空並留下訊息', async () => {
      gateway.listWorkflowFiles.mockResolvedValue({ ok: false, message: 'boom' })
      const store = await opened()
      await vi.waitFor(() => expect(store.workflowFilesError).toBe('boom'))
      expect(store.workflowFiles).toBeNull()
    })

    it('更新中不可重複觸發，且其他列不受影響', async () => {
      const store = await openedWith()
      let finish!: (v: unknown) => void
      gateway.updateWorkflowFiles.mockImplementation((path: string) =>
        path === '/a' ? new Promise((r) => { finish = r }) : Promise.resolve({ ok: false, message: 'x' }))

      const first = store.updateWorkflowFile('/a')
      expect(store.workflowOps['/a']).toEqual({ kind: 'updating' })
      void store.updateWorkflowFile('/a')
      expect(gateway.updateWorkflowFiles).toHaveBeenCalledTimes(1)

      await store.updateWorkflowFile('/b')
      expect(store.workflowOps['/b']).toEqual({ kind: 'failed', message: 'x' })
      expect(store.workflowOps['/a']).toEqual({ kind: 'updating' })

      gateway.listWorkflowFiles.mockResolvedValue({ ok: true, entries: [A, B, C] })
      finish({ ok: true })
      await first
      expect(store.workflowOps['/a']).toEqual({ kind: 'done', warning: null })
    })

    it('成功後只重讀並替換該專案那一列，其他列維持原物件', async () => {
      const store = await openedWith()
      const before = store.workflowFiles!
      gateway.updateWorkflowFiles.mockResolvedValue({ ok: true })
      gateway.listWorkflowFiles.mockResolvedValue({
        ok: true,
        entries: [{ ...A, version: '1.14.1', status: 'current' }, { ...B, version: '9.9.9' }, C],
      })

      await store.updateWorkflowFile('/a')

      expect(store.workflowFiles![0]).toEqual({ path: '/a', version: '1.14.1', status: 'current' })
      expect(store.workflowFiles![1]).toBe(before[1])
      expect(store.workflowFiles![2]).toBe(before[2])
    })

    it('成功附帶警告：警告留在該列', async () => {
      const store = await openedWith()
      gateway.updateWorkflowFiles.mockResolvedValue({ ok: true, warning: 'skipped cleanup' })
      await store.updateWorkflowFile('/a')
      expect(store.workflowOps['/a']).toEqual({ kind: 'done', warning: 'skipped cleanup' })
    })

    it('失敗：留下訊息、該列資料不變，可再次觸發', async () => {
      const store = await openedWith()
      gateway.updateWorkflowFiles.mockResolvedValue({ ok: false, message: 'exit 1' })
      await store.updateWorkflowFile('/a')
      expect(store.workflowOps['/a']).toEqual({ kind: 'failed', message: 'exit 1' })
      expect(store.workflowFiles![0]).toEqual(A)

      await store.updateWorkflowFile('/a')
      expect(gateway.updateWorkflowFiles).toHaveBeenCalledTimes(2)
    })

    it('更新成功但重讀失敗：該列不動，並提示讀不到新版本', async () => {
      const store = await openedWith()
      gateway.updateWorkflowFiles.mockResolvedValue({ ok: true })
      gateway.listWorkflowFiles.mockResolvedValue({ ok: false, message: 'x' })
      await store.updateWorkflowFile('/a')
      expect(store.workflowFiles![0]).toEqual(A)
      expect(store.workflowOps['/a']).toEqual({ kind: 'done', warning: 'Updated, but the new version could not be read.' })
    })

    it('兩個專案同時更新成功：兩列各自換成新資料，互不覆蓋', async () => {
      const store = await openedWith()
      const finish: Record<string, (v: unknown) => void> = {}
      gateway.updateWorkflowFiles.mockImplementation((path: string) => new Promise((r) => {
        finish[path] = r
      }))
      gateway.listWorkflowFiles.mockResolvedValue({
        ok: true,
        entries: [{ ...A, version: '1.14.1', status: 'current' }, { ...B, version: '1.14.1', status: 'current' }, C],
      })
      const pa = store.updateWorkflowFile('/a')
      const pb = store.updateWorkflowFile('/b')
      finish['/b']!({ ok: true })
      await pb
      expect(store.workflowFiles![0]).toEqual(A)
      expect(store.workflowFiles![1]!.status).toBe('current')
      finish['/a']!({ ok: true })
      await pa
      expect(store.workflowFiles![0]!.status).toBe('current')
      expect(store.workflowFiles![1]!.status).toBe('current')
      expect(store.workflowFiles![2]).toEqual(C)
    })

    it('整份重讀時，進行中的列保留、其他列的舊結果作廢', async () => {
      const store = await openedWith()
      gateway.updateWorkflowFiles.mockResolvedValueOnce({ ok: false, message: 'x' })
      await store.updateWorkflowFile('/b')
      gateway.updateWorkflowFiles.mockReturnValueOnce(new Promise(() => {}))
      void store.updateWorkflowFile('/a')

      await store.loadWorkflowFiles()

      expect(store.workflowOps['/a']).toEqual({ kind: 'updating' })
      expect(store.workflowOps['/b']).toBeUndefined()
    })

    it('整份重讀在更新中途開始、更新完成後才回來：剛更新完成的列不被舊結果蓋掉，其他列照新結果', async () => {
      const store = await openedWith()
      let releaseReload!: (v: unknown) => void
      // 整份重讀先送出，卡住不回
      gateway.listWorkflowFiles.mockReturnValueOnce(new Promise((r) => {
        releaseReload = r
      }))
      const reload = store.loadWorkflowFiles()
      // 更新 /a：完成後重讀這一列拿到新版本
      gateway.updateWorkflowFiles.mockResolvedValue({ ok: true, warning: 'kept legacy' })
      gateway.listWorkflowFiles.mockResolvedValueOnce({ ok: true, entries: [{ path: '/a', version: '1.14.1', status: 'current' }] })
      await store.updateWorkflowFile('/a')
      expect(store.workflowFiles![0]).toEqual({ path: '/a', version: '1.14.1', status: 'current' })

      // 舊的整份重讀這時才回來：/a 還是舊的 behind，/c 有新變化
      releaseReload({ ok: true, entries: [A, B, { path: '/c', version: '1.15.0', status: 'ahead' }] })
      await reload

      expect(store.workflowFiles![0]).toEqual({ path: '/a', version: '1.14.1', status: 'current' })
      expect(store.workflowOps['/a']).toEqual({ kind: 'done', warning: 'kept legacy' })
      expect(store.workflowFiles![1]).toEqual(B)
      expect(store.workflowFiles![2]).toEqual({ path: '/c', version: '1.15.0', status: 'ahead' })
    })

    it('更新完成之後才開始的整份重讀：以新結果為準，done 訊息清掉', async () => {
      const store = await openedWith()
      gateway.updateWorkflowFiles.mockResolvedValue({ ok: true })
      gateway.listWorkflowFiles.mockResolvedValueOnce({ ok: true, entries: [{ path: '/a', version: '1.14.1', status: 'current' }] })
      await store.updateWorkflowFile('/a')

      gateway.listWorkflowFiles.mockResolvedValueOnce({ ok: true, entries: [{ path: '/a', version: '1.15.0', status: 'ahead' }, B, C] })
      await store.loadWorkflowFiles()

      expect(store.workflowFiles![0]).toEqual({ path: '/a', version: '1.15.0', status: 'ahead' })
      expect(store.workflowOps['/a']).toBeUndefined()
    })
  })

  describe('打開時停在哪一類與警示', () => {
    const BROKEN: CliSettings = { mode: 'auto', bin: null, version: null, message: 'x' }
    const UNAVAILABLE = { kind: 'cli-unavailable' as const, message: 'x' }

    function diagnosed(projectPath: string | null, watching: boolean) {
      gateway.getDiagnostics.mockResolvedValue({ configPath: '/config.json', projectPath, watching, appVersion: '0.0.0', canReveal: true })
    }

    it.each(['projects', 'ai-tools', 'about'] as const)('上次停在 %s，再打開仍停在 openspec', async (last) => {
      const store = await opened()
      expect(store.tab).toBe('openspec')

      store.tab = last
      store.close()
      await store.open()

      expect(store.tab).toBe('openspec')
    })

    it('結果回來之前就停在 openspec', () => {
      gateway.getCliSettings.mockReturnValue(new Promise(() => {}))
      const store = useSettingsStore()
      store.tab = 'about'
      void store.open()

      expect(store.isOpen).toBe(true)
      expect(store.tab).toBe('openspec')
    })

    it('打開後才得知跑不動時不換分類', async () => {
      gateway.getCliSettings.mockResolvedValue(BROKEN)
      const store = useSettingsStore()
      const opening = store.open()
      store.tab = 'projects'
      await opening

      expect(store.cliBroken).toBe(true)
      expect(store.tab).toBe('projects')
    })

    it('輸入的路徑驗證失敗但原本的可用：不警示', async () => {
      const store = await opened()
      gateway.applyCliPath.mockResolvedValue({ ok: false, message: 'nope' })
      store.editPath()
      store.setDraft('/gone')
      await store.apply()

      expect(store.status.kind).toBe('ok')
      expect(store.cliBroken).toBe(false)
    })

    it.each([
      ['有目前專案而即時刷新沒接上', '/p', false, true],
      ['沒有目前專案且沒接上', null, false, false],
      ['有目前專案且已接上', '/p', true, false],
    ])('%s', async (_name, projectPath, watching, missing) => {
      diagnosed(projectPath, watching)
      const store = await opened()

      expect(store.liveRefreshMissing).toBe(missing)
      expect(store.cliBroken).toBe(false)
    })

    it('結果還沒取得：不警示', () => {
      const store = useSettingsStore()
      gateway.getCliSettings.mockReturnValue(new Promise(() => {}))
      void store.open()

      expect(store.cliBroken).toBe(false)
      expect(store.liveRefreshMissing).toBe(false)
    })

    it.each([
      ['沒有執行檔', { bin: null, version: '1.8.2' }],
      ['問不到版本', { bin: '/usr/local/bin/openspec', version: null }],
    ])('%s 就算跑不動', async (_name, part) => {
      gateway.getCliSettings.mockResolvedValue({ mode: 'override', message: 'x', ...part })
      const store = useSettingsStore()
      await store.open()

      expect(store.cliBroken).toBe(true)
    })

    it('版本太舊不算跑不動：停在 openspec、不警示', async () => {
      useArchivedStore().listError = { kind: 'cli-outdated', message: 'x' }
      gateway.getCliSettings.mockResolvedValue({ ...AUTO_OK, version: '1.13.2' })
      const store = useSettingsStore()
      await store.open()

      expect(store.tab).toBe('openspec')
      expect(store.cliBroken).toBe(false)
    })

    it('打開期間重新偵測才發現跑不動：出現警示但不換頁', async () => {
      const store = await opened()
      gateway.redetectCli.mockResolvedValue(BROKEN)
      gateway.listChanges.mockResolvedValue({ ok: false, targetPath: '/p', error: UNAVAILABLE })
      store.tab = 'projects'
      await store.useAuto()

      expect(useChangesStore().cliUnavailable).toBe(true)
      expect(store.cliBroken).toBe(true)
      expect(store.tab).toBe('projects')
    })

    it('套用可用的路徑後警示消失、仍停在 openspec', async () => {
      useChangesStore().blockingError = UNAVAILABLE
      gateway.getCliSettings.mockResolvedValue(BROKEN)
      const store = useSettingsStore()
      await store.open()
      expect(store.tab).toBe('openspec')
      expect(store.cliBroken).toBe(true)

      gateway.applyCliPath.mockResolvedValue({ ok: true, settings: OVERRIDE_OK })
      store.editPath()
      store.setDraft(OVERRIDE_OK.bin!)
      await store.apply()

      expect(store.cliBroken).toBe(false)
      expect(store.tab).toBe('openspec')

      store.close()
      gateway.getCliSettings.mockResolvedValue(OVERRIDE_OK)
      await store.open()

      expect(store.tab).toBe('openspec')
    })
  })
})
