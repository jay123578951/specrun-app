// @vitest-environment jsdom
import type { ArchivedSummary, ChangeSummary, ParkedSummary, SpecSummary } from '../api'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useArchivedStore } from './archived'
import { useChangesStore } from './changes'
import { useDetailStore } from './detail'
import { useGitStore } from './git'
import { useProjectsStore } from './projects'
import { useSpecsStore } from './specs'
import { useViewStore } from './view'

const gateway = vi.hoisted(() => ({
  listChanges: vi.fn(),
  listParked: vi.fn(),
  getChangeDetail: vi.fn(),
  getParkedDetail: vi.fn(),
  listSpecs: vi.fn(),
  getSpecContent: vi.fn(),
  listArchived: vi.fn(),
  getArchivedDetail: vi.fn(),
  getGitState: vi.fn(),
}))

vi.mock('../api', () => ({ gateway }))

function spec(id: string): SpecSummary {
  return { id, requirementCount: 1 }
}

function archivedItem(dir: string): ArchivedSummary {
  return { dir, name: dir, archivedAt: null, completedTasks: 1, totalTasks: 1, status: 'in-progress' }
}

function active(name: string): ChangeSummary {
  return { name, completedTasks: 1, totalTasks: 3, status: 'in-progress', lastModified: 1, summary: '', createdAt: null }
}

function parkedItem(name: string): ParkedSummary {
  return { name, completedTasks: 1, totalTasks: 3, status: 'in-progress', parkedAt: 1, currentSection: null, summary: '', createdAt: null }
}

describe('view store：Ask', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('換到 Ask 後待開目標作廢，右欄不算看得到', () => {
    const view = useViewStore()
    view.openOn('specs', 'foo')
    view.show('ask')
    expect(view.currentView).toBe('ask')
    expect(view.pendingOpen).toBeNull()
    expect(view.asideVisible).toBe(false)
  })
})

describe('view store：openOn／pendingOpen', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    gateway.getChangeDetail.mockResolvedValue({ ok: true, detail: { name: 'x', artifacts: [] } })
    gateway.getParkedDetail.mockResolvedValue({ ok: true, detail: { name: 'x', artifacts: [] } })
  })

  it('openOn 依既有 show() 換頁，並掛上待開目標', () => {
    const view = useViewStore()
    view.openOn('specs', 'foo')

    expect(view.currentView).toBe('specs')
    expect(view.pendingOpen).toEqual({ view: 'specs', id: 'foo' })
  })

  it('consumePendingOpen 只在目標吻合時取出並清空，其餘頁問到的是 null', () => {
    const view = useViewStore()
    view.openOn('specs', 'foo')

    expect(view.consumePendingOpen('archived')).toBeNull()
    expect(view.pendingOpen).not.toBeNull() // 沒被問中的那一頁不能清掉別人的待開目標

    expect(view.consumePendingOpen('specs')).toBe('foo')
    expect(view.pendingOpen).toBeNull()
  })

  it('目標是 Changes 的 active change：切頁當下直接開啟，pendingOpen 不留存', () => {
    useChangesStore().firstLoadPending = false
    useChangesStore().changes = [active('a')]
    const view = useViewStore()
    view.show('specs') // 先離開預設的 changes 頁，換頁動作才會真的發生

    view.openOn('changes', 'a')

    expect(view.currentView).toBe('changes')
    expect(view.pendingOpen).toBeNull()
    expect(useDetailStore().changeName).toBe('a')
    expect(useDetailStore().isParked).toBe(false)
  })

  it('目標是 Changes 的 parked change：同樣切頁當下直接開啟', () => {
    useChangesStore().firstLoadPending = false
    useChangesStore().parked = [parkedItem('b')]
    const view = useViewStore()
    view.show('specs')

    view.openOn('changes', 'b')

    expect(useDetailStore().changeName).toBe('b')
    expect(useDetailStore().isParked).toBe(true)
  })

  it('目標是還沒推的封存：打開它，不出現找不到的提示', () => {
    const changes = useChangesStore()
    changes.firstLoadPending = false
    changes.archived = [{ ...archivedItem('2026-12-26-a'), name: 'a', stage: 'uncommitted' }]
    gateway.getArchivedDetail.mockResolvedValue({ ok: true, detail: { name: '2026-12-26-a', artifacts: [] } })
    const view = useViewStore()
    view.show('specs')

    view.openOn('changes', 'a')

    const detail = useDetailStore()
    expect([detail.changeName, detail.source, detail.archiveDir]).toEqual(['a', 'archived', '2026-12-26-a'])
    expect(changes.toasts).toEqual([])
  })

  it('目標名稱以日期開頭、封存清單已經讀到：打開它的封存', () => {
    const view = useViewStore()
    view.show('specs')
    useChangesStore().firstLoadPending = false
    useChangesStore().archived = [{ ...archivedItem('2026-05-28-typhoon-layer'), name: 'typhoon-layer', stage: 'unpushed' }]

    view.openOn('changes', '2026-05-28-typhoon-layer')

    const detail = useDetailStore()
    expect([detail.changeName, detail.source, detail.archiveDir]).toEqual(['typhoon-layer', 'archived', '2026-05-28-typhoon-layer'])
    expect(useChangesStore().toasts).toEqual([])
  })

  it('目標在 Changes 的 active／parked 清單中都找不到：照平常打開第一筆，並留下 toast', () => {
    const changes = useChangesStore()
    changes.firstLoadPending = false
    changes.changes = [active('a'), active('b')]
    const view = useViewStore()
    view.show('specs')

    view.openOn('changes', 'ghost')

    expect(useDetailStore().changeName).toBe('a')
    expect(changes.toasts.map(toast => toast.message)).toEqual(['Could not find "ghost". It may have been moved or removed.'])
  })

  it.each([
    { title: '目標不在清單上', parkedItems: [] },
    { title: '目標在讀得到的 Parked 裡', parkedItems: [parkedItem('ghost')] },
  ])('清單讀取失敗、$title：放棄開啟，不出現找不到的提示', ({ parkedItems }) => {
    const changes = useChangesStore()
    changes.firstLoadPending = false
    changes.parked = parkedItems
    changes.blockingError = { kind: 'call-failed', message: 'x' }
    const view = useViewStore()
    view.show('specs')

    view.openOn('changes', 'ghost')

    expect(view.currentView).toBe('changes')
    expect(view.pendingOpen).toBeNull()
    expect(useDetailStore().isOpen).toBe(false)
    expect(changes.toasts).toEqual([])
  })

  it('openOn(specs, x) 後，Specs 還沒載入完成就切到別頁：pendingOpen 作廢，之後進 Specs 即使 x 存在也不會自動開啟、不會 toast', async () => {
    gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '/p', specs: [spec('x')] })
    const view = useViewStore()
    const specsStore = useSpecsStore()
    const changes = useChangesStore()

    view.openOn('specs', 'x')
    expect(view.pendingOpen).toEqual({ view: 'specs', id: 'x' })

    // Specs 頁的 enter() 還沒跑完（載入未完成）就被切走
    view.show('changes')
    expect(view.pendingOpen).toBeNull()

    // 之後才真的進 Specs，即使清單裡有 x 也不該被自動打開
    view.show('specs')
    await specsStore.enter()

    expect(specsStore.openId).toBeNull()
    expect(changes.toasts).toHaveLength(0)
  })

  it('openOn(archived, y) 後切到 roadmap 同樣作廢：之後進 Archived 即使 y 存在也不會自動開啟、不會 toast', async () => {
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [archivedItem('y')] })
    const view = useViewStore()
    const archivedStore = useArchivedStore()
    const changes = useChangesStore()

    view.openOn('archived', 'y')
    expect(view.pendingOpen).toEqual({ view: 'archived', id: 'y' })

    view.show('roadmap')
    expect(view.pendingOpen).toBeNull()

    view.show('archived')
    await archivedStore.enter()

    expect(archivedStore.openDir).toBeNull()
    expect(changes.toasts).toHaveLength(0)
  })
})

describe('view store：離開 Changes 再回來', () => {
  const detailOf = (name: string, content: string) => ({ name, artifacts: ['proposal', 'design'].map(id => ({ id, missing: false, files: [{ path: `${id}.md`, content }] })) })

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.getChangeDetail.mockImplementation(async (name: string) => ({ ok: true, detail: detailOf(name, 'old') }))
    gateway.getParkedDetail.mockImplementation(async (name: string) => ({ ok: true, detail: detailOf(name, 'old') }))
  })

  const shown = () => {
    const { changeName, isParked, currentTab, artifacts } = useDetailStore()
    return [changeName, isParked, currentTab, artifacts[0]?.files[0]?.content]
  }

  function serve(names: string[], parkedNames: string[] = []) {
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: names.map(active) })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: parkedNames.map(parkedItem) })
  }

  async function reading(name: string, isParked = false) {
    serve(['a', 'b'], ['p'])
    await useChangesStore().load()
    await useDetailStore().show(name, isParked)
    useDetailStore().selectTab('design')
    await flushPromises()
    vi.clearAllMocks()
  }

  async function goTo(view: 'specs' | 'changes') {
    useViewStore().show(view)
    await flushPromises()
  }

  async function notify() {
    await useChangesStore().loadSilently()
    await useDetailStore().syncWithChanges()
    await flushPromises()
  }

  it.each([
    { name: 'b', isParked: false, read: gateway.getChangeDetail },
    { name: 'p', isParked: true, read: gateway.getParkedDetail },
  ])('回來仍是同一筆、同一個分頁，並重新取得一次（$name）', async ({ name, isParked, read }) => {
    await reading(name, isParked)
    await goTo('specs')
    expect(shown()).toEqual([name, isParked, 'design', 'old'])
    expect(read).not.toHaveBeenCalled()

    read.mockResolvedValue({ ok: true, detail: detailOf(name, 'new') })
    await goTo('changes')
    expect(shown()).toEqual([name, isParked, 'design', 'new'])
    expect(read).toHaveBeenCalledExactlyOnceWith(name)
  })

  it('離開期間收到變動通知，不重新取得內容；在 Changes 頁收到才會', async () => {
    await reading('b')
    await goTo('specs')
    serve(['b', 'a'])
    await notify()
    expect(shown()).toEqual(['b', false, 'design', 'old'])
    expect(gateway.getChangeDetail).not.toHaveBeenCalled()

    await goTo('changes')
    gateway.getChangeDetail.mockClear()
    await notify()
    expect(gateway.getChangeDetail).toHaveBeenCalledExactlyOnceWith('b')
  })

  it('離開期間被封存：回來才打開那時候最近改過的那一筆', async () => {
    await reading('b')
    serve(['a', 'c'])
    await goTo('specs')
    await notify()
    expect(gateway.getChangeDetail).not.toHaveBeenCalled()

    serve(['c', 'a'])
    await notify()
    await goTo('changes')
    expect(shown().slice(0, 2)).toEqual(['c', false])
    expect(useDetailStore().error).toBeNull()
    expect(gateway.getChangeDetail).toHaveBeenCalledExactlyOnceWith('c')
  })

  it('連結指的那一筆找不到：仍是離開前的那一筆（不是最近改過的），重新取得一次並提示', async () => {
    await reading('b')
    await goTo('specs')
    useViewStore().openOn('changes', 'ghost')
    await flushPromises()
    expect(shown()).toEqual(['b', false, 'design', 'old'])
    expect(gateway.getChangeDetail).toHaveBeenCalledExactlyOnceWith('b')
    expect(useChangesStore().toasts.map(toast => toast.message)).toEqual(['Could not find "ghost". It may have been moved or removed.'])
  })

  it.each(['p', 'ghost'])('進行中清單是讀取失敗的狀態時點連結 %s：原本那一筆留著，不提示找不到', async (target) => {
    await reading('b')
    await goTo('specs')
    useChangesStore().blockingError = { kind: 'call-failed', message: 'x' }

    useViewStore().openOn('changes', target)
    await flushPromises()

    expect(shown().slice(0, 3)).toEqual(['b', false, 'design'])
    expect(gateway.getParkedDetail).not.toHaveBeenCalled()
    expect([useViewStore().pendingOpen, useChangesStore().toasts]).toEqual([null, []])
  })

  it('由連結跳回正在看的那一筆：只取得一次', async () => {
    await reading('b')
    await goTo('specs')
    useViewStore().openOn('changes', 'b')
    await flushPromises()
    expect(shown()).toEqual(['b', false, 'design', 'old'])
    expect(gateway.getChangeDetail).toHaveBeenCalledExactlyOnceWith('b')
  })
})

describe('view store：連結指向剛封存、封存清單還沒回來的 change', () => {
  const dir = '2026-12-26-add-report'
  let list: (result: unknown) => void

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.getChangeDetail.mockImplementation(async (name: string) => ({ ok: true, detail: { name, artifacts: [] } }))
    gateway.getArchivedDetail.mockResolvedValue({ ok: true, detail: { name: dir, artifacts: [] } })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: [active('b')] })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    gateway.listArchived.mockReturnValue(new Promise(resolve => list = resolve))
  })

  async function clicked(folder = dir, target = 'add-report') {
    useProjectsStore().currentPath = '/p'
    gateway.getGitState.mockResolvedValue({ kind: 'ready', state: { openArchives: [{ dir: folder, stage: 'uncommitted' }], archiveDirs: [folder] } })
    await useChangesStore().load()
    await useDetailStore().show('b')
    await useGitStore().refresh('/p')
    void useChangesStore().loadArchived(useGitStore().stateOf('/p'))
    useViewStore().show('specs')

    useViewStore().openOn('changes', target)
    await flushPromises()
    await useChangesStore().loadSilently()
    await useDetailStore().syncWithChanges()
    await flushPromises()

    expect(useViewStore().changesScreen).toBe('loading')
    expect(useChangesStore().toasts).toEqual([])
  }

  const shown = () => [useViewStore().changesScreen, useDetailStore().changeName, useDetailStore().source]

  it('清單回來後打開它，不出現找不到的提示', async () => {
    await clicked()

    list({ ok: true, targetPath: '/p', items: [{ ...archivedItem(dir), name: 'add-report' }] })
    await flushPromises()

    expect(shown()).toEqual(['change', 'add-report', 'archived'])
    expect(useViewStore().pendingOpen).toBeNull()
    expect(useChangesStore().toasts).toEqual([])
  })

  it('名稱以日期開頭：清單回來後打開它的封存', async () => {
    const dated = '2026-05-28-typhoon-layer'
    await clicked(dated, dated)

    list({ ok: true, targetPath: '/p', items: [{ ...archivedItem(dated), name: 'typhoon-layer' }] })
    await flushPromises()

    expect(shown()).toEqual(['change', 'typhoon-layer', 'archived'])
    expect(useChangesStore().toasts).toEqual([])
  })

  it('清單讀取失敗：不卡在載入，回到原本那一筆', async () => {
    await clicked()

    list({ ok: false, targetPath: '/p', error: { kind: 'call-failed', message: 'x' } })
    await flushPromises()

    expect(shown()).toEqual(['change', 'b', 'active'])
    expect(useViewStore().pendingOpen).toBeNull()
  })
})

describe('view store：右欄的收起', () => {
  const KEY = 'specrun.details-collapsed.v1'

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    gateway.getChangeDetail.mockResolvedValue({ ok: true, detail: { name: 'x', artifacts: [] } })
  })
  afterEach(() => vi.restoreAllMocks())

  function restarted() {
    setActivePinia(createPinia())
    return useViewStore()
  }

  it('第一次使用是展開；收起、再展開之後重建 store 都維持', () => {
    expect(useViewStore().detailsCollapsed).toBe(false)
    useViewStore().toggleDetails()
    expect(localStorage.getItem(KEY)).toBe('true')
    expect(restarted().detailsCollapsed).toBe(true)
    useViewStore().toggleDetails()
    expect(restarted().detailsCollapsed).toBe(false)
  })

  it('存的內容看不懂時是展開', () => {
    localStorage.setItem(KEY, '{')
    expect(restarted().detailsCollapsed).toBe(false)
  })

  it('localStorage 丟錯：是展開，按下仍能收起', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    const view = restarted()
    expect(view.detailsCollapsed).toBe(false)
    view.toggleDetails()
    expect(view.detailsCollapsed).toBe(true)
    expect(restarted().detailsCollapsed).toBe(false)
  })

  it('git 卡片在中間：No active changes，收起過 Details 也一樣；此時沒有右欄', () => {
    const view = useViewStore()
    useProjectsStore().currentPath = '/p'
    expect(view.gitCentered).toBe(false)
    useChangesStore().firstLoadPending = false
    view.toggleDetails()
    expect([view.gitCentered, view.asideVisible]).toEqual([true, false])
    view.show('specs')
    expect(view.gitCentered).toBe(false)
  })

  it.each(['read-failed', 'not-a-repo', 'not-installed'] as const)('git 是 %s 時卡片是否在中間', (kind) => {
    useProjectsStore().currentPath = '/p'
    useChangesStore().firstLoadPending = false
    useGitStore().entries['/p'] = { state: kind === 'read-failed' ? { kind, output: 'x' } : { kind }, running: null, failure: null }
    expect(useViewStore().gitCentered).toBe(kind === 'read-failed')
  })

  it('openspec 無法執行：卡片不在中間', () => {
    useProjectsStore().currentPath = '/p'
    useChangesStore().firstLoadPending = false
    useChangesStore().blockingError = { kind: 'cli-unavailable', message: 'x' }
    expect(useViewStore().gitCentered).toBe(false)
  })

  it('打開著一筆 change：卡片不在中間，右欄收起與否都一樣', async () => {
    const view = useViewStore()
    useProjectsStore().currentPath = '/p'
    useChangesStore().firstLoadPending = false
    await useDetailStore().show('x')
    expect([view.gitCentered, view.asideVisible]).toEqual([false, true])
    view.toggleDetails()
    expect([view.gitCentered, view.asideVisible]).toEqual([false, false])
  })

  it.each(['not-openspec-project', 'call-failed'] as const)('清單讀取失敗（%s）：沒有卡片也沒有右欄', (kind) => {
    useProjectsStore().currentPath = '/p'
    useChangesStore().firstLoadPending = false
    useChangesStore().blockingError = { kind, message: 'x' }
    expect([useViewStore().gitCentered, useViewStore().asideVisible]).toEqual([false, false])
  })

  it('右欄看得到：在 Changes 頁、打開著一筆、沒有收起', async () => {
    const view = useViewStore()
    expect(view.asideVisible).toBe(false)
    await useDetailStore().show('x')
    expect(view.asideVisible).toBe(true)
    view.toggleDetails()
    expect(view.asideVisible).toBe(false)
    view.toggleDetails()
    view.show('specs')
    expect(view.asideVisible).toBe(false)
  })
})
