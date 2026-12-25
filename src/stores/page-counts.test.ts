import type { ChangeSummary, ProjectEntry } from '../api'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useArchivedStore } from './archived'
import { useChangesStore } from './changes'
import { usePageCountsStore } from './page-counts'
import { useProjectsStore } from './projects'
import { useRoadmapStore } from './roadmap'
import { useSpecsStore } from './specs'

const gateway = vi.hoisted(() => ({
  getGitState: vi.fn(async () => ({ kind: 'not-a-repo' as const })),
  listProjects: vi.fn(),
  switchProject: vi.fn(),
  listChanges: vi.fn(),
  listParked: vi.fn(),
  listSpecs: vi.fn(),
  listArchived: vi.fn(),
  listRoadmap: vi.fn(),
  getChangeDetail: vi.fn(() => new Promise(() => {})),
}))
vi.mock('../api', () => ({ gateway }))

const error = { kind: 'call-failed', message: 'x' }

function change(name: string, completedTasks = 1): ChangeSummary {
  return { name, completedTasks, totalTasks: 3, status: 'in-progress', lastModified: 1, summary: '', createdAt: null }
}

const changesAre = (...items: ChangeSummary[]) => gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '', changes: items })
const specsOf = (count: number) => ({ ok: true, targetPath: '', specs: Array.from({ length: count }, (_, i) => ({ id: `s${i}`, requirementCount: 1 })) })
const itemsOf = (count: number) => ({ ok: true, targetPath: '', items: Array.from({ length: count }, (_, i) => ({ dir: `d${i}`, file: `f${i}` })), refs: { specs: [], changes: [], archived: [], parked: [] } })

function snapshot(current: string) {
  const projects = ['/a', '/b'].map((path): ProjectEntry => ({ path, name: path, current: path === current, temporary: false, badge: null }))
  return { ok: true, snapshot: { projects, currentPath: current, badgesIncluded: false } }
}

function held<T>(value: T) {
  let release = () => {}
  const promise = new Promise<T>((resolve) => {
    release = () => resolve(value)
  })
  return { promise, release }
}

const fetches = () => [gateway.listSpecs, gateway.listArchived, gateway.listRoadmap].map(fetch => fetch.mock.calls.length)

async function started() {
  const store = usePageCountsStore()
  await useProjectsStore().load()
  await useChangesStore().load()
  return store
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  gateway.getChangeDetail.mockReturnValue(new Promise(() => {}))
  gateway.listProjects.mockResolvedValue(snapshot('/a'))
  gateway.switchProject.mockImplementation(async (path: string) => {
    gateway.listProjects.mockResolvedValue(snapshot(path))
    return snapshot(path)
  })
  gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
  changesAre(change('one'), change('two'))
  gateway.listSpecs.mockResolvedValue(specsOf(12))
  gateway.listArchived.mockResolvedValue(itemsOf(46))
  gateway.listRoadmap.mockResolvedValue(itemsOf(7))
})

describe('page-counts：取得的時機', () => {
  it('change 清單載入後才開始，三個依序取得，數字陸續出現', async () => {
    const list = held({ ok: true, targetPath: '', changes: [change('one'), change('two')] })
    const specs = held(specsOf(12))
    const archived = held(itemsOf(46))
    gateway.listChanges.mockReturnValue(list.promise)
    gateway.listSpecs.mockReturnValue(specs.promise)
    gateway.listArchived.mockReturnValue(archived.promise)
    const store = usePageCountsStore()
    await useProjectsStore().load()
    void useChangesStore().load()
    await flushPromises()
    expect(fetches()).toEqual([0, 0, 0])
    expect(store.counts).toEqual({ changes: null, specs: null, archived: null, roadmap: null })

    list.release()
    await flushPromises()
    expect(fetches()).toEqual([1, 0, 0])
    expect(store.counts).toEqual({ changes: 2, specs: null, archived: null, roadmap: null })

    specs.release()
    await flushPromises()
    expect(fetches()).toEqual([1, 1, 0])
    archived.release()
    await flushPromises()
    expect(store.counts).toEqual({ changes: 2, specs: 12, archived: 46, roadmap: 7 })
  })

  it('取不到的留空、不跳提示，其他頁照常；真的是 0 就是 0', async () => {
    gateway.listArchived.mockResolvedValue({ ok: false, targetPath: '', error: { kind: 'cli-outdated', message: 'x' } })
    gateway.listRoadmap.mockResolvedValue(itemsOf(0))
    const store = await started()
    await flushPromises()
    expect(store.counts).toEqual({ changes: 2, specs: 12, archived: null, roadmap: 0 })
    expect(useChangesStore().toasts).toEqual([])
  })

  it('change 清單讀取失敗：Changes 留空，其他頁仍會取得', async () => {
    gateway.listChanges.mockResolvedValue({ ok: false, targetPath: '', error })
    const store = await started()
    await flushPromises()
    expect(store.counts).toEqual({ changes: null, specs: 12, archived: 46, roadmap: 7 })
  })

  it('沒有目標專案時不取得', async () => {
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot: { projects: [], currentPath: null, badgesIncluded: true } })
    await started()
    await flushPromises()
    expect(fetches()).toEqual([0, 0, 0])
  })

  it('封存一筆 change：Changes 減 1，重取後 Archived 加 1', async () => {
    const store = await started()
    await flushPromises()
    changesAre(change('one'))
    gateway.listArchived.mockResolvedValue(itemsOf(47))
    await useChangesStore().loadSilently()
    await flushPromises()
    expect(store.counts).toMatchObject({ changes: 1, archived: 47 })
    expect(fetches()).toEqual([2, 2, 2])
  })

  it('只改了任務或順序，不重取', async () => {
    await started()
    await flushPromises()
    changesAre(change('two', 3), change('one'))
    await useChangesStore().loadSilently()
    await flushPromises()
    expect(fetches()).toEqual([1, 1, 1])
  })

  it('重取失敗時改為留空', async () => {
    const store = await started()
    await flushPromises()
    changesAre(change('one'))
    gateway.listSpecs.mockResolvedValue({ ok: false, targetPath: '', error })
    await useChangesStore().loadSilently()
    await flushPromises()
    expect(store.counts.specs).toBeNull()
  })
})

describe('page-counts：切換專案', () => {
  it('切換後立即清空並重取，前一個專案晚到的數字被丟棄', async () => {
    const late = held(specsOf(99))
    gateway.listSpecs.mockReturnValueOnce(late.promise)
    const store = await started()
    await flushPromises()

    const list = held({ ok: true, targetPath: '', changes: [change('b')] })
    gateway.listChanges.mockReturnValue(list.promise)
    void useProjectsStore().switchTo('/b')
    await flushPromises()
    expect(store.counts).toEqual({ changes: null, specs: null, archived: null, roadmap: null })

    late.release()
    await flushPromises()
    expect(store.counts.specs).toBeNull()

    gateway.listSpecs.mockResolvedValue(specsOf(3))
    list.release()
    await flushPromises()
    expect(store.counts).toEqual({ changes: 1, specs: 3, archived: 46, roadmap: 7 })
  })

  it('兩個專案的 change 名稱相同也會重取', async () => {
    await started()
    await flushPromises()
    await useProjectsStore().switchTo('/b')
    await flushPromises()
    expect(fetches()).toEqual([2, 2, 2])
  })
})

describe('page-counts：進入某一頁', () => {
  it('用該頁載入的結果；離開後數字留著', async () => {
    const store = await started()
    await flushPromises()
    const specs = useSpecsStore()
    gateway.listSpecs.mockResolvedValue(specsOf(13))
    await specs.enter()
    await flushPromises()
    expect(store.counts.specs).toBe(13)

    gateway.listSpecs.mockResolvedValue(specsOf(14))
    await specs.refresh()
    await flushPromises()
    expect(store.counts.specs).toBe(14)

    specs.reset()
    await flushPromises()
    expect(store.counts.specs).toBe(14)
  })

  it('該頁載入失敗就留空', async () => {
    const store = await started()
    await flushPromises()
    gateway.listArchived.mockResolvedValue({ ok: false, targetPath: '', error })
    await useArchivedStore().enter()
    await flushPromises()
    expect(store.counts.archived).toBeNull()
  })

  it('背景比該頁早發出、比該頁晚回來的結果不蓋掉該頁的數字，後面的頁照常取得', async () => {
    const late = held(specsOf(12))
    gateway.listSpecs.mockReturnValueOnce(late.promise).mockResolvedValue(specsOf(13))
    const store = await started()
    await flushPromises()
    await useSpecsStore().enter()
    await flushPromises()
    late.release()
    await flushPromises()
    expect(store.counts).toMatchObject({ specs: 13, archived: 46, roadmap: 7 })
  })

  it('背景還沒輪到的頁已經自己載入過，就不再取一次', async () => {
    const slow = held(specsOf(12))
    gateway.listSpecs.mockReturnValueOnce(slow.promise)
    const store = await started()
    await flushPromises()
    await useArchivedStore().enter()
    await flushPromises()
    slow.release()
    await flushPromises()
    expect(fetches()).toEqual([1, 1, 1])
    expect(store.counts).toMatchObject({ specs: 12, archived: 46, roadmap: 7 })
  })
})

describe('page-counts：更新時機的其餘情況', () => {
  const pages = [
    { page: 'specs', load: () => gateway.listSpecs, of: specsOf, store: () => useSpecsStore() },
    { page: 'archived', load: () => gateway.listArchived, of: itemsOf, store: () => useArchivedStore() },
    { page: 'roadmap', load: () => gateway.listRoadmap, of: itemsOf, store: () => useRoadmapStore() },
  ] as const

  it.each(pages)('$page：載入與刷新完成後都用該頁的結果，離開後留著', async ({ page, load, of, store: pageStore }) => {
    const store = await started()
    await flushPromises()

    load().mockResolvedValue(of(20))
    await pageStore().enter()
    await flushPromises()
    expect(store.counts[page]).toBe(20)

    load().mockResolvedValue(of(21))
    await pageStore().load()
    await flushPromises()
    expect(store.counts[page]).toBe(21)

    pageStore().reset()
    await flushPromises()
    expect(store.counts[page]).toBe(21)
  })

  it('新增一筆 change 也重取三頁', async () => {
    await started()
    await flushPromises()
    changesAre(change('one'), change('two'), change('three'))
    await useChangesStore().loadSilently()
    await flushPromises()
    expect(fetches()).toEqual([2, 2, 2])
  })

  it('不輪詢：放著不動不會再取', async () => {
    vi.useFakeTimers()
    try {
      await started()
      await vi.advanceTimersByTimeAsync(10 * 60_000)
      expect(fetches()).toEqual([1, 1, 1])
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('換 CLI 後還在讀的封存清單（當時不在 Archived 頁），切換專案後才回來，不能算在新專案上', async () => {
    const store = await started()
    await flushPromises()

    const late = held(itemsOf(99))
    gateway.listArchived.mockReturnValueOnce(late.promise).mockResolvedValue(itemsOf(5))
    const reload = useArchivedStore().load()
    await useProjectsStore().switchTo('/b')
    await flushPromises()
    late.release()
    await reload
    await flushPromises()

    expect(store.counts.archived).toBe(5)
  })
})
