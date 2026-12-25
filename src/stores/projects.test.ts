import type { ChangeSummary, ProjectEntry } from '../api'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useArchivedStore } from './archived'
import { useChangesStore } from './changes'
import { useDetailStore } from './detail'
import { useGitStore } from './git'
import { useProjectsStore } from './projects'
import { useRoadmapStore } from './roadmap'
import { useSpecsStore } from './specs'
import { useViewStore } from './view'

const gateway = vi.hoisted(() => ({
  getGitState: vi.fn(async () => ({ kind: 'not-a-repo' as const })),
  listProjects: vi.fn(),
  listChanges: vi.fn(),
  listParked: vi.fn(),
  parkChange: vi.fn(),
  unparkChange: vi.fn(),
  pickFolder: vi.fn(),
  reorderProjects: vi.fn(),
  switchProject: vi.fn(),
  addProject: vi.fn(),
  removeProject: vi.fn(),
  listSpecs: vi.fn(),
  listArchived: vi.fn(),
  listRoadmap: vi.fn(),
  getChangeDetail: vi.fn(),
  getDiagnostics: vi.fn(),
}))

vi.mock('../api', () => ({ gateway }))

function active(name: string): ChangeSummary {
  return { name, completedTasks: 1, totalTasks: 3, status: 'in-progress', lastModified: 1, summary: '', createdAt: null }
}

function project(path: string, overrides: Partial<ProjectEntry> = {}): ProjectEntry {
  return { path, name: path, current: false, temporary: false, badge: null, ...overrides }
}

function counted(length: number): ProjectEntry['badge'] {
  return Array.from({ length }, () => ({ completedTasks: 1, totalTasks: 3 }))
}

/** 兩個專案的清單，第一項是目前專案；徽章由呼叫端指定，模擬 refreshBadges 之外的既有數字 */
function twoProjects(currentBadge: number | null, otherBadge: number | null): ProjectEntry[] {
  return [
    project('/current', { current: true, badge: currentBadge === null ? null : counted(currentBadge) }),
    project('/other', { current: false, badge: otherBadge === null ? null : counted(otherBadge) }),
  ]
}

describe('projects store：目前專案徽章的即時更新', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
  })

  async function seeded(currentBadge: number | null, otherBadge: number | null) {
    gateway.listProjects.mockResolvedValue({
      ok: true,
      snapshot: { projects: twoProjects(currentBadge, otherBadge), currentPath: '/current', badgesIncluded: true },
    })
    const projects = useProjectsStore()
    await projects.load()
    const changes = useChangesStore()
    return { projects, changes }
  }

  it('新增 change 後（loadSilently 落地）目前專案的徽章跟著增加', async () => {
    const { projects, changes } = await seeded(1, 5)

    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/current', changes: [active('a'), active('b')] })
    await changes.loadSilently()

    expect(projects.projects.find(each => each.path === '/current')?.badge).toEqual(counted(2))
  })

  it('移除 change 後（手動 Refresh／load 落地）目前專案的徽章跟著減少', async () => {
    const { projects, changes } = await seeded(3, 5)

    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/current', changes: [active('a')] })
    await changes.load()

    expect(projects.projects.find(each => each.path === '/current')?.badge).toEqual(counted(1))
  })

  it('park 之後（runParkAction 內部的 load 落地）目前專案的徽章跟著減少', async () => {
    const { projects, changes } = await seeded(2, 5)

    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/current', changes: [active('a'), active('b')] })
    await changes.load()
    expect(projects.projects.find(each => each.path === '/current')?.badge).toEqual(counted(2))

    gateway.parkChange.mockImplementation(async () => {
      gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/current', changes: [active('b')] })
      return { ok: true }
    })
    await changes.park('a')

    expect(projects.projects.find(each => each.path === '/current')?.badge).toEqual(counted(1))
  })

  it('取數失敗（CLI 失敗、非 openspec 專案）落地時徽章寫回 null，不編造成 0', async () => {
    const { projects, changes } = await seeded(4, 5)

    gateway.listChanges.mockResolvedValue({
      ok: false,
      targetPath: '/current',
      error: { kind: 'not-openspec-project', message: 'Not an openspec project.' },
    })
    await changes.load()

    expect(projects.projects.find(each => each.path === '/current')?.badge).toBeNull()
  })

  it('暫時性呼叫失敗（call-failed，既有卡片留著）不落地，徽章維持原值不變成 0', async () => {
    const { projects, changes } = await seeded(4, 5)

    // 先有一筆真實資料，讓 changes.value 非空——這樣 call-failed 分支才會走「既有卡片留著」
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/current', changes: [active('a')] })
    await changes.load()
    expect(projects.projects.find(each => each.path === '/current')?.badge).toEqual(counted(1))

    gateway.listChanges.mockResolvedValue({
      ok: false,
      targetPath: '/current',
      error: { kind: 'call-failed', message: 'Command failed.' },
    })
    await changes.load()

    // call-failed 不算真實落地：changesLandSeq 不動，徽章沿用上一次的真實數字，不被編成 0
    expect(projects.projects.find(each => each.path === '/current')?.badge).toEqual(counted(1))
  })

  it('目前專案的徽章依清單順序帶各筆自己的進度；全部沒了是空陣列', async () => {
    const { projects, changes } = await seeded(1, 5)

    gateway.listChanges.mockResolvedValue({
      ok: true,
      targetPath: '/current',
      changes: [{ ...active('b'), completedTasks: 3, totalTasks: 8 }, { ...active('a'), completedTasks: 8, totalTasks: 8 }],
    })
    await changes.load()
    expect(projects.projects[0]!.badge).toEqual([{ completedTasks: 3, totalTasks: 8 }, { completedTasks: 8, totalTasks: 8 }])

    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/current', changes: [] })
    await changes.load()
    expect(projects.projects[0]!.badge).toEqual([])
  })

  it('非目前專案的徽章不受本次改動影響', async () => {
    const { projects, changes } = await seeded(1, 5)

    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/current', changes: [active('a'), active('b'), active('c')] })
    await changes.loadSilently()

    expect(projects.projects.find(each => each.path === '/other')?.badge).toEqual(counted(5))
  })
})

describe('projects store：切回視窗只更新徽章', () => {
  const one = [{ completedTasks: 1, totalTasks: 3 }]
  const done = [{ completedTasks: 3, totalTasks: 3 }]

  function listed(entries: ProjectEntry[]) {
    return { ok: true, snapshot: { projects: entries, currentPath: '/a', badgesIncluded: true } }
  }

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
  })

  async function seeded() {
    gateway.listProjects.mockResolvedValue(listed([project('/a', { current: true }), project('/b', { badge: one })]))
    const store = useProjectsStore()
    await store.load()
    gateway.listProjects.mockClear()
    return store
  }

  it('只換徽章，順序、名稱與目前專案照舊', async () => {
    const store = await seeded()
    gateway.listProjects.mockResolvedValue({
      ok: true,
      snapshot: {
        projects: [project('/b', { name: 'x', current: true, badge: done }), project('/a')],
        currentPath: '/b',
        badgesIncluded: true,
      },
    })

    await store.refreshBadgesInPlace()

    expect(store.projects.map(each => [each.path, each.name, each.current, each.badge]))
      .toEqual([['/a', '/a', true, null], ['/b', '/b', false, done]])
    expect(store.currentPath).toBe('/a')
  })

  it.each([
    ['帶著舊進度', one],
    ['讀不到目前專案', null],
  ])('等待期間目前專案的進度變了，回應%s：保留新的進度', async (_, stale) => {
    const store = await seeded()
    let answer: (value: unknown) => void = () => {}
    gateway.listProjects.mockReturnValue(new Promise(resolve => answer = resolve))
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/a', changes: [active('a'), active('b')] })

    const refreshed = store.refreshBadgesInPlace()
    await useChangesStore().load()
    answer(listed([project('/a', { current: true, badge: stale }), project('/b', { badge: done })]))
    await refreshed

    expect(store.projects.map(each => each.badge)).toEqual([counted(2), done])
  })

  it('每個專案各自換上新的進度；讀不到的那一個變空白；回來之前原本的留著', async () => {
    gateway.listProjects.mockResolvedValue(listed([project('/a', { current: true }), project('/b', { badge: one }), project('/c', { badge: one }), project('/d', { badge: one })]))
    const store = useProjectsStore()
    await store.load()
    let answer: (value: unknown) => void = () => {}
    gateway.listProjects.mockReturnValue(new Promise(resolve => answer = resolve))

    const refreshed = store.refreshBadgesInPlace()
    expect(store.projects.map(each => each.badge)).toEqual([null, one, one, one])

    answer(listed([project('/a', { current: true }), project('/b', { badge: done }), project('/c'), project('/d', { badge: [] })]))
    await refreshed
    expect(store.projects.map(each => each.badge)).toEqual([null, done, null, []])
  })

  it('等待期間使用者調整了順序：維持新順序，只有徽章更新', async () => {
    gateway.listProjects.mockResolvedValue(listed([project('/a', { current: true }), project('/b', { badge: one }), project('/c', { badge: one })]))
    const store = useProjectsStore()
    await store.load()
    let answer: (value: unknown) => void = () => {}
    gateway.listProjects.mockReturnValue(new Promise(resolve => answer = resolve))
    gateway.reorderProjects.mockReturnValue(new Promise(() => {}))

    const refreshed = store.refreshBadgesInPlace()
    void store.reorder(['/c', '/a', '/b'])
    answer(listed([project('/a', { current: true }), project('/b', { badge: done }), project('/c', { badge: [] })]))
    await refreshed

    expect(store.projects.map(each => [each.path, each.badge])).toEqual([['/c', []], ['/a', null], ['/b', done]])
  })

  it.each([
    ['成功', () => Promise.resolve(listed([project('/b', { badge: one })]))],
    ['回報失敗', () => Promise.resolve({ ok: false, message: 'x' })],
    ['丟出例外', () => Promise.reject(new Error('x'))],
  ])('上一次%s之後可以再刷新', async (_, respond) => {
    const store = await seeded()
    gateway.listProjects.mockImplementationOnce(respond)
    await store.refreshBadgesInPlace()
    gateway.listProjects.mockResolvedValue(listed([project('/b', { badge: done })]))

    await store.refreshBadgesInPlace()

    expect(store.projects[1]!.badge).toEqual(done)
  })

  it('切換專案後重取徽章', async () => {
    const store = await seeded()
    gateway.switchProject.mockResolvedValue({
      ok: true,
      snapshot: { projects: [project('/a'), project('/b', { current: true })], currentPath: '/b', badgesIncluded: false },
    })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/b', changes: [] })
    gateway.listProjects.mockResolvedValue(listed([project('/a', { badge: done }), project('/b', { current: true })]))

    void store.switchTo('/b')
    await flushPromises()

    expect(gateway.listProjects).toHaveBeenCalledTimes(1)
    expect(store.projects[0]!.badge).toEqual(done)
  })

  it('上一次還沒回來時略過', async () => {
    const store = await seeded()
    let answer: (value: unknown) => void = () => {}
    gateway.listProjects.mockReturnValue(new Promise(resolve => answer = resolve))

    const first = store.refreshBadgesInPlace()
    await store.refreshBadgesInPlace()
    expect(gateway.listProjects).toHaveBeenCalledTimes(1)

    answer(listed([project('/b', { badge: done })]))
    await first
    expect(store.projects[1]!.badge).toEqual(done)
  })

  it('busy 時略過', async () => {
    const store = await seeded()
    gateway.switchProject.mockReturnValue(new Promise(() => {}))
    void store.switchTo('/b')
    await flushPromises()

    await store.refreshBadgesInPlace()

    expect(gateway.listProjects).not.toHaveBeenCalled()
  })

  it('期間切過專案就丟掉結果', async () => {
    const store = await seeded()
    let answer: (value: unknown) => void = () => {}
    gateway.listProjects.mockReturnValueOnce(new Promise(resolve => answer = resolve))
    gateway.listProjects.mockReturnValue(new Promise(() => {}))
    gateway.switchProject.mockResolvedValue({
      ok: true,
      snapshot: { projects: [project('/a'), project('/b', { current: true })], currentPath: '/b', badgesIncluded: false },
    })
    gateway.listChanges.mockReturnValue(new Promise(() => {}))

    const refreshed = store.refreshBadgesInPlace()
    void store.switchTo('/b')
    await flushPromises()
    answer(listed([project('/b', { badge: done })]))
    await refreshed

    expect(store.projects[1]!.badge).toEqual(one)
  })

  it.each([
    ['回報失敗', () => Promise.resolve({ ok: false, message: 'x' })],
    ['丟出例外', () => Promise.reject(new Error('x'))],
  ])('請求%s：保留原本的徽章、沒有提示', async (_, respond) => {
    const store = await seeded()
    gateway.listProjects.mockImplementation(respond)

    await store.refreshBadgesInPlace()

    expect(store.projects[1]!.badge).toEqual(one)
    expect(useChangesStore().toasts).toEqual([])
  })
})

describe('projects store：切換專案與換 CLI 後的刷新只更新徽章', () => {
  const one = [{ completedTasks: 1, totalTasks: 3 }]
  const done = [{ completedTasks: 3, totalTasks: 3 }]

  function listed(entries: ProjectEntry[], currentPath: string) {
    return { ok: true, snapshot: { projects: entries, currentPath, badgesIncluded: true } }
  }

  const stale = () => listed([project('/a', { badge: done }), project('/b', { current: true, badge: done }), project('/c', { badge: [] })], '/b')

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/b', changes: [active('x')] })
    gateway.getChangeDetail.mockReturnValue(new Promise(() => {}))
    gateway.reorderProjects.mockResolvedValue({ ok: true })
    gateway.switchProject.mockResolvedValue({
      ok: true,
      snapshot: { projects: [project('/a'), project('/b', { current: true }), project('/c')], currentPath: '/b', badgesIncluded: false },
    })
  })

  async function seeded() {
    gateway.listProjects.mockResolvedValue(listed([project('/a', { current: true }), project('/b', { badge: one }), project('/c', { badge: one })], '/a'))
    const store = useProjectsStore()
    await store.load()
    gateway.listProjects.mockClear()
    return store
  }

  async function switched() {
    const store = await seeded()
    let answer: (value: unknown) => void = () => {}
    gateway.listProjects.mockReturnValue(new Promise(resolve => answer = resolve))
    await store.switchTo('/b')
    const settle = async (value: unknown) => {
      answer(value)
      await flushPromises()
    }
    return { store, settle }
  }

  const rows = (store: ReturnType<typeof useProjectsStore>) => store.projects.map(each => [each.path, each.current, each.badge])

  it('切換後在刷新回來前調整順序：維持新順序，非目前專案的徽章各自更新', async () => {
    const { store, settle } = await switched()

    await store.reorder(['/c', '/a', '/b'])
    await settle(stale())

    expect(rows(store)).toEqual([['/c', false, []], ['/a', false, done], ['/b', true, counted(1)]])
  })

  it('切換後在刷新回來前移除別的專案：不會再出現', async () => {
    const { store, settle } = await switched()
    gateway.removeProject.mockResolvedValue({
      ok: true,
      snapshot: { projects: [project('/a'), project('/b', { current: true })], currentPath: '/b', badgesIncluded: false },
    })

    await store.remove('/c')
    await settle(stale())

    expect(rows(store)).toEqual([['/a', false, done], ['/b', true, counted(1)]])
  })

  it('刷新等待期間目前專案的進度變了：不被較舊的結果蓋掉', async () => {
    const { store, settle } = await switched()
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/b', changes: [active('x'), active('y')] })
    await useChangesStore().load()

    await settle(stale())

    expect(store.currentProject?.badge).toEqual(counted(2))
  })

  it('直接刷新（換 CLI）：回應的順序、項目、名稱與目前專案都不採用', async () => {
    const store = await seeded()
    gateway.listProjects.mockResolvedValue(listed([project('/d'), project('/c', { name: 'x', current: true, badge: done }), project('/a')], '/c'))

    await store.refreshBadges()

    expect(store.projects.map(each => [each.path, each.name, each.current, each.badge]))
      .toEqual([['/a', '/a', true, null], ['/b', '/b', false, one], ['/c', '/c', false, done]])
    expect(store.currentPath).toBe('/a')
  })

  it('切回視窗的刷新還沒回來時切換專案：切換後的刷新照樣跑', async () => {
    const store = await seeded()
    gateway.listProjects.mockReturnValueOnce(new Promise(() => {}))
    gateway.listProjects.mockResolvedValue(stale())
    void store.refreshBadgesInPlace()

    await store.switchTo('/b')
    await flushPromises()

    expect(gateway.listProjects).toHaveBeenCalledTimes(2)
    expect(store.projects[0]!.badge).toEqual(done)
  })
})

describe('projects store：startAdd 的「選擇進行中」狀態', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('等待 gateway.pickFolder 期間 picking 為真，選擇流程結束後恢復為假', async () => {
    let resolvePick: (outcome: { status: 'canceled' }) => void = () => {}
    const pending = new Promise<{ status: 'canceled' }>((resolve) => {
      resolvePick = resolve
    })
    gateway.pickFolder.mockReturnValue(pending)

    const projects = useProjectsStore()
    expect(projects.picking).toBe(false)

    const started = projects.startAdd()
    expect(projects.picking).toBe(true)

    resolvePick({ status: 'canceled' })
    await started

    expect(projects.picking).toBe(false)
  })

  it('重疊呼叫 startAdd 兩次，picking 不擋下任何一次——各自真的呼叫 gateway.pickFolder', async () => {
    gateway.pickFolder.mockResolvedValue({ status: 'canceled' })
    const projects = useProjectsStore()

    await Promise.all([projects.startAdd(), projects.startAdd()])

    expect(gateway.pickFolder).toHaveBeenCalledTimes(2)
  })
})

describe('projects store：reorder', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
  })

  async function seeded() {
    gateway.listProjects.mockResolvedValue({
      ok: true,
      snapshot: {
        projects: [project('/a', { current: true }), project('/b'), project('/c')],
        currentPath: '/a',
        badgesIncluded: true,
      },
    })
    const store = useProjectsStore()
    await store.load()
    return store
  }

  const paths = (store: ReturnType<typeof useProjectsStore>) => store.projects.map(each => each.path)

  it('成功後順序維持，且不經過 busy', async () => {
    const store = await seeded()
    gateway.reorderProjects.mockResolvedValue({ ok: true })

    const done = store.reorder(['/c', '/a', '/b'])
    expect(paths(store)).toEqual(['/c', '/a', '/b'])
    expect(store.busy).toBe(false)
    await done

    expect(paths(store)).toEqual(['/c', '/a', '/b'])
  })

  it('失敗時彈回並發出 toast', async () => {
    const store = await seeded()
    gateway.reorderProjects.mockResolvedValue({ ok: false, message: 'Could not save the project order.' })

    await store.reorder(['/c', '/a', '/b'])

    expect(paths(store)).toEqual(['/a', '/b', '/c'])
    expect(useChangesStore().toasts[0]?.message).toBe('Could not save the project order.')
  })

  it('連續兩次排序只在第一次存完後再送最後一份', async () => {
    const store = await seeded()
    let release!: () => void
    gateway.reorderProjects.mockImplementationOnce(() => new Promise((resolve) => {
      release = () => resolve({ ok: true })
    }))
    gateway.reorderProjects.mockResolvedValue({ ok: true })

    const first = store.reorder(['/b', '/a', '/c'])
    void store.reorder(['/b', '/c', '/a'])
    void store.reorder(['/c', '/b', '/a'])
    expect(gateway.reorderProjects).toHaveBeenCalledTimes(1)
    release()
    await first

    expect(gateway.reorderProjects).toHaveBeenCalledTimes(2)
    expect(gateway.reorderProjects).toHaveBeenLastCalledWith(['/c', '/b', '/a'])
    expect(paths(store)).toEqual(['/c', '/b', '/a'])
  })

  it('排序存檔途中呼叫 switchTo 會等存完才開始', async () => {
    const store = await seeded()
    let release!: () => void
    gateway.reorderProjects.mockImplementation(() => new Promise((resolve) => {
      release = () => resolve({ ok: true })
    }))
    gateway.switchProject.mockResolvedValue({
      ok: true,
      snapshot: { projects: [project('/a'), project('/b', { current: true }), project('/c')], currentPath: '/b', badgesIncluded: false },
    })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/b', changes: [] })

    const saved = store.reorder(['/b', '/a', '/c'])
    const switched = store.switchTo('/b')
    await Promise.resolve()
    expect(gateway.switchProject).not.toHaveBeenCalled()
    release()
    await saved
    await switched

    expect(gateway.switchProject).toHaveBeenCalledTimes(1)
  })
  it('成功時不收回傳的清單快照，保留畫面上較新的狀態', async () => {
    const store = await seeded()
    // 回傳的是存檔當下的舊快照：順序、current、徽章都與畫面不同
    gateway.reorderProjects.mockResolvedValue({
      ok: true,
      snapshot: { projects: [project('/a'), project('/b', { current: true, badge: counted(9) }), project('/c')], currentPath: '/b', badgesIncluded: false },
    })

    await store.reorder(['/c', '/a', '/b'])

    expect(paths(store)).toEqual(['/c', '/a', '/b'])
    expect(store.currentPath).toBe('/a')
    expect(store.projects.find(each => each.path === '/a')?.current).toBe(true)
    expect(store.projects.find(each => each.path === '/b')?.badge).toBeNull()
  })

  it('失敗彈回時保留各項目當下的 current 與徽章', async () => {
    const store = await seeded()
    gateway.reorderProjects.mockImplementation(async () => {
      // 存檔途中目前專案的徽章被背景刷新
      store.projects = store.projects.map(each => (each.path === '/a' ? { ...each, badge: counted(4) } : each))
      return { ok: false, message: 'The project list has changed. Try again.' }
    })

    await store.reorder(['/c', '/a', '/b'])

    expect(paths(store)).toEqual(['/a', '/b', '/c'])
    const a = store.projects.find(each => each.path === '/a')
    expect(a?.current).toBe(true)
    expect(a?.badge).toEqual(counted(4))
    expect(useChangesStore().toasts[0]?.message).toBe('The project list has changed. Try again.')
  })

  it('gateway 丟出例外時同樣彈回並發出 toast', async () => {
    const store = await seeded()
    gateway.reorderProjects.mockRejectedValue(new Error('boom'))

    await store.reorder(['/c', '/a', '/b'])

    expect(paths(store)).toEqual(['/a', '/b', '/c'])
    expect(useChangesStore().toasts[0]?.message).toBe('Could not save the project order.')
  })

  it('排隊的那一份失敗時，回到第一份（最後一次存成功）而不是最初的順序', async () => {
    const store = await seeded()
    let release!: () => void
    gateway.reorderProjects.mockImplementationOnce(() => new Promise((resolve) => {
      release = () => resolve({ ok: true })
    }))
    gateway.reorderProjects.mockResolvedValueOnce({ ok: false, message: 'Could not save the project order.' })

    const first = store.reorder(['/b', '/a', '/c'])
    void store.reorder(['/c', '/b', '/a'])
    expect(paths(store)).toEqual(['/c', '/b', '/a'])
    release()
    await first

    expect(gateway.reorderProjects).toHaveBeenCalledTimes(2)
    expect(paths(store)).toEqual(['/b', '/a', '/c'])
    expect(useChangesStore().toasts).toHaveLength(1)
  })

  it('第一份失敗時，排隊的那一份不再送出，回到最初的順序', async () => {
    const store = await seeded()
    let release!: () => void
    gateway.reorderProjects.mockImplementationOnce(() => new Promise((resolve) => {
      release = () => resolve({ ok: false, message: 'Could not save the project order.' })
    }))

    const first = store.reorder(['/b', '/a', '/c'])
    void store.reorder(['/c', '/b', '/a'])
    release()
    await first

    expect(gateway.reorderProjects).toHaveBeenCalledTimes(1)
    expect(paths(store)).toEqual(['/a', '/b', '/c'])
  })

  it('一次存成功後，下一次失敗回到這次存成功的順序', async () => {
    const store = await seeded()
    gateway.reorderProjects.mockResolvedValueOnce({ ok: true })
    await store.reorder(['/c', '/a', '/b'])

    gateway.reorderProjects.mockResolvedValueOnce({ ok: false, message: 'Could not save the project order.' })
    await store.reorder(['/b', '/c', '/a'])

    expect(paths(store)).toEqual(['/c', '/a', '/b'])
  })

  it('失敗之後可以再排序（存檔狀態有重置）', async () => {
    const store = await seeded()
    gateway.reorderProjects.mockResolvedValueOnce({ ok: false, message: 'Could not save the project order.' })
    await store.reorder(['/c', '/a', '/b'])

    gateway.reorderProjects.mockResolvedValueOnce({ ok: true })
    await store.reorder(['/b', '/a', '/c'])

    expect(gateway.reorderProjects).toHaveBeenCalledTimes(2)
    expect(gateway.reorderProjects).toHaveBeenLastCalledWith(['/b', '/a', '/c'])
    expect(paths(store)).toEqual(['/b', '/a', '/c'])
  })

  it('暫時項留在最前面，送給 gateway 的順序不含暫時項', async () => {
    gateway.listProjects.mockResolvedValue({
      ok: true,
      snapshot: {
        projects: [project('/t', { temporary: true }), project('/a', { current: true }), project('/b'), project('/c')],
        currentPath: '/a',
        badgesIncluded: true,
      },
    })
    const store = useProjectsStore()
    await store.load()
    gateway.reorderProjects.mockResolvedValue({ ok: true })

    const done = store.reorder(['/c', '/a', '/b'])
    expect(paths(store)).toEqual(['/t', '/c', '/a', '/b'])
    await done

    expect(gateway.reorderProjects).toHaveBeenCalledWith(['/c', '/a', '/b'])
  })

  it('排序存檔途中呼叫 switchTo，存完之後才送出 switchProject', async () => {
    const store = await seeded()
    let release!: () => void
    const order: string[] = []
    gateway.reorderProjects.mockImplementation(() => new Promise((resolve) => {
      release = () => {
        order.push('saved')
        resolve({ ok: true })
      }
    }))
    gateway.switchProject.mockImplementation(async () => {
      order.push('switch')
      return {
        ok: true,
        snapshot: { projects: [project('/b'), project('/a'), project('/c', { current: true })], currentPath: '/c', badgesIncluded: false },
      }
    })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/c', changes: [] })

    const saved = store.reorder(['/b', '/a', '/c'])
    const switched = store.switchTo('/c')
    await Promise.resolve()
    await Promise.resolve()
    expect(store.busy).toBe(false)
    release()
    await saved
    await switched

    expect(order).toEqual(['saved', 'switch'])
  })
})

describe('projects store：換專案時作廢前一個專案還在讀的清單', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/other', changes: [] })
  })

  function deferred() {
    let resolve!: (value: unknown) => void
    const promise = new Promise((done) => {
      resolve = done
    })
    return { promise, resolve }
  }

  it('specs、archived、roadmap 晚到的結果都不落在新專案上', async () => {
    const snapshot = (currentPath: string) => ({
      ok: true,
      snapshot: {
        projects: ['/current', '/other'].map(path => project(path, { current: path === currentPath })),
        currentPath,
        badgesIncluded: true,
      },
    })
    gateway.listProjects.mockResolvedValue(snapshot('/current'))
    const projects = useProjectsStore()
    await projects.load()

    const late = { specs: deferred(), archived: deferred(), roadmap: deferred() }
    gateway.listSpecs.mockReturnValue(late.specs.promise)
    gateway.listArchived.mockReturnValue(late.archived.promise)
    gateway.listRoadmap.mockReturnValue(late.roadmap.promise)
    const specs = useSpecsStore()
    const archived = useArchivedStore()
    const roadmap = useRoadmapStore()
    const loads = [specs.load(), archived.load(), roadmap.load()]

    gateway.switchProject.mockResolvedValue(snapshot('/other'))
    gateway.listProjects.mockResolvedValue(snapshot('/other'))
    await projects.switchTo('/other')

    late.specs.resolve({ ok: true, targetPath: '/current', specs: [{ id: 'old', requirementCount: 1 }] })
    late.archived.resolve({ ok: true, targetPath: '/current', items: [{ dir: 'old', name: 'old', archivedAt: null, completedTasks: 1, totalTasks: 1, status: 'complete' }] })
    late.roadmap.resolve({ ok: true, targetPath: '/current', dirExists: true, offExists: false, items: [{ file: 'old.md' }], refs: { specs: [], changes: [], archived: [], parked: [] } })
    await Promise.all(loads)

    expect([specs.count, specs.targetPath], 'specs').toEqual([0, ''])
    expect([archived.count, archived.targetPath], 'archived').toEqual([0, ''])
    expect([roadmap.count, roadmap.targetPath], 'roadmap').toEqual([0, ''])
  })
})

describe('projects store：換專案後顯示哪一筆', () => {
  const snapshot = (currentPath: string) => ({
    ok: true,
    snapshot: {
      projects: ['/current', '/other'].map(path => project(path, { current: path === currentPath })),
      currentPath,
      badgesIncluded: true,
    },
  })
  const answer = (content: string) => ({ ok: true, detail: { name: 'x', artifacts: [{ id: 'proposal', missing: false, files: [{ path: 'proposal.md', content }] }] } })
  const shown = () => [useDetailStore().changeName, useDetailStore().artifacts[0]?.files[0]?.content]
  const requested = () => gateway.getChangeDetail.mock.calls.map(([name]) => name)

  beforeEach(async () => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/current', changes: [active('a'), active('b')] })
    gateway.getChangeDetail.mockResolvedValue(answer('current'))
    gateway.listProjects.mockResolvedValue(snapshot('/current'))
    await useProjectsStore().load()
    await useChangesStore().load()
    await useDetailStore().show('b')
  })

  function moveToOther(...names: string[]) {
    gateway.getChangeDetail.mockReset().mockResolvedValue(answer('other'))
    gateway.switchProject.mockResolvedValue(snapshot('/other'))
    gateway.listProjects.mockResolvedValue(snapshot('/other'))
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/other', changes: names.map(active) })
    return useProjectsStore().switchTo('/other')
  }

  it.each(['changes', 'specs'] as const)('停在 %s：打開新專案的第一筆，不拿前一筆的名稱去新專案讀', async (page) => {
    useViewStore().show(page)
    await moveToOther('x', 'y')
    await flushPromises()
    expect(useViewStore().currentView).toBe('changes')
    expect(shown()).toEqual(['x', 'other'])
    expect(requested()[0]).toBe('x')
    expect(requested()).not.toContain('b')
  })

  it('新專案有同名的、前一個專案的讀取還沒回來：不共用那一次，晚到的內容不顯示', async () => {
    let late!: (value: unknown) => void
    gateway.getChangeDetail.mockReturnValue(new Promise(done => late = done))
    void useDetailStore().load()
    await moveToOther('b')
    late(answer('current'))
    await flushPromises()
    expect(shown()).toEqual(['b', 'other'])
    await useDetailStore().show('b')
    expect(shown()).toEqual(['b', 'other'])
  })

  it('新專案的清單到了之後才問監看有沒有接上', async () => {
    const asked: number[] = []
    gateway.getDiagnostics.mockImplementation(async () => {
      asked.push(useChangesStore().activeCount)
      return { projectPath: '/other', watching: true }
    })
    await moveToOther('x', 'y', 'z')
    await flushPromises()
    expect(asked).toEqual([3])
  })

  it('新專案沒有進行中的：什麼都不打開', async () => {
    await moveToOther()
    await flushPromises()
    expect(shown()).toEqual([null, undefined])
    expect(requested()).toEqual([])
  })
})

describe('projects store：換專案時清掉提示', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/other', changes: [] })
  })

  const snapshot = (currentPath: string) => ({
    ok: true,
    snapshot: {
      projects: ['/current', '/other'].map(path => project(path, { current: path === currentPath })),
      currentPath,
      badgesIncluded: true,
    },
  })
  const messages = () => useChangesStore().toasts.map(toast => toast.message)

  async function withOldToast() {
    gateway.listProjects.mockResolvedValue(snapshot('/current'))
    const projects = useProjectsStore()
    await projects.load()
    useChangesStore().notify('Refresh failed.', 'why', 'refresh')
    gateway.listProjects.mockResolvedValue(snapshot('/other'))
    return projects
  }

  it('換專案後舊提示消失', async () => {
    const projects = await withOldToast()
    gateway.switchProject.mockResolvedValue(snapshot('/other'))
    await projects.switchTo('/other')

    expect(messages()).toEqual([])
  })

  it('切換失敗時舊提示保留並多一則失敗', async () => {
    const projects = await withOldToast()
    gateway.switchProject.mockResolvedValue({ ok: false, message: 'Could not switch projects.' })
    await projects.switchTo('/other')

    expect(messages()).toEqual(['Refresh failed.', 'Could not switch projects.'])
  })

  it('重複加入專案的告知沒有被清掉', async () => {
    const projects = await withOldToast()
    gateway.pickFolder.mockResolvedValue({ status: 'picked', path: '/other' })
    gateway.addProject.mockResolvedValue({ ...snapshot('/other'), alreadyExisted: true })
    await projects.startAdd()

    expect(messages()).toEqual(['That project is already in the list. Switched to it.'])
  })

  it('加入新專案而換了目前專案：有沒有附原因的提示都清掉', async () => {
    const projects = await withOldToast()
    useChangesStore().notify('Could not open this link.')
    gateway.pickFolder.mockResolvedValue({ status: 'picked', path: '/other' })
    gateway.addProject.mockResolvedValue(snapshot('/other'))
    await projects.startAdd()

    expect(messages()).toEqual([])
  })

  it('移除目前專案而換到別的專案：舊提示消失', async () => {
    const projects = await withOldToast()
    gateway.removeProject.mockResolvedValue(snapshot('/other'))
    await projects.remove('/current')

    expect(messages()).toEqual([])
  })

  it('移除別的專案、目前專案沒換：提示保留', async () => {
    const projects = await withOldToast()
    gateway.removeProject.mockResolvedValue(snapshot('/current'))
    await projects.remove('/other')

    expect(messages()).toEqual(['Refresh failed.'])
  })
})

describe('projects store：換專案時的 Git 狀態', () => {
  const notRepo = { kind: 'not-a-repo' as const }

  function snapshot(paths: string[], currentPath: string) {
    return { ok: true, snapshot: { projects: paths.map(path => project(path, { current: path === currentPath })), currentPath, badgesIncluded: true } }
  }

  beforeEach(async () => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.getGitState.mockResolvedValue(notRepo)
    gateway.listProjects.mockResolvedValue(snapshot(['/a', '/b'], '/a'))
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/b', changes: [active('x')] })
    gateway.getChangeDetail.mockReturnValue(new Promise(() => {}))
    await useProjectsStore().load()
    await useGitStore().refresh('/a')
    gateway.getGitState.mockClear()
  })

  const readPaths = () => gateway.getGitState.mock.calls.map(call => (call as unknown[])[0])

  it('切換專案時讀新專案，不等它回來就載入 change 清單；原專案的內容留著', async () => {
    gateway.getGitState.mockReturnValue(new Promise(() => {}))
    gateway.switchProject.mockResolvedValue(snapshot(['/a', '/b'], '/b'))

    await useProjectsStore().switchTo('/b')

    expect(readPaths()).toEqual(['/b'])
    expect(useChangesStore().changes.map(each => each.name)).toEqual(['x'])
    expect(useGitStore().stateOf('/a')).toEqual(notRepo)
  })

  it('讀取 git 失敗時 change 清單照常載入', async () => {
    const readFailed = { kind: 'read-failed', output: 'boom' }
    gateway.getGitState.mockResolvedValue(readFailed as never)
    gateway.switchProject.mockResolvedValue(snapshot(['/a', '/b'], '/b'))

    await useProjectsStore().switchTo('/b')
    await flushPromises()

    expect(useGitStore().stateOf('/b')).toEqual(readFailed)
    expect(useChangesStore().changes.map(each => each.name)).toEqual(['x'])
    expect(useChangesStore().blockingError).toBeNull()
  })

  it('加入專案而換了目前專案時讀新專案', async () => {
    gateway.pickFolder.mockResolvedValue({ status: 'picked', path: '/c' })
    gateway.addProject.mockResolvedValue(snapshot(['/a', '/b', '/c'], '/c'))
    await useProjectsStore().startAdd()
    expect(readPaths()).toEqual(['/c'])
  })

  it('移除目前專案：清掉它的狀態，讀換上來的專案', async () => {
    gateway.removeProject.mockResolvedValue(snapshot(['/b'], '/b'))
    await useProjectsStore().remove('/a')
    expect(useGitStore().stateOf('/a')).toBeNull()
    expect(readPaths()).toEqual(['/b'])
  })

  it('移除別的專案：只清掉那一個', async () => {
    await useGitStore().refresh('/b')
    gateway.getGitState.mockClear()
    gateway.removeProject.mockResolvedValue(snapshot(['/a'], '/a'))

    await useProjectsStore().remove('/b')

    expect(useGitStore().stateOf('/b')).toBeNull()
    expect(useGitStore().stateOf('/a')).toEqual(notRepo)
    expect(readPaths()).toEqual([])
  })

  it('移除失敗時狀態留著', async () => {
    gateway.removeProject.mockResolvedValue({ ok: false, message: 'no' })
    await useProjectsStore().remove('/a')
    expect(useGitStore().stateOf('/a')).toEqual(notRepo)
  })
  it('移除專案時清掉它的合併目標，移除失敗時留著', async () => {
    const sentTarget = async () => {
      await useGitStore().refresh('/a')
      return (gateway.getGitState.mock.lastCall as unknown as [string, { rememberedTarget: string | null }])[1].rememberedTarget
    }
    await useGitStore().rememberTarget('/a', 'jay')

    gateway.removeProject.mockResolvedValueOnce({ ok: false, message: 'no' })
    await useProjectsStore().remove('/a')
    expect(await sentTarget()).toBe('jay')

    gateway.removeProject.mockResolvedValueOnce(snapshot(['/b'], '/b'))
    await useProjectsStore().remove('/a')
    expect(await sentTarget()).toBeNull()
  })
})
