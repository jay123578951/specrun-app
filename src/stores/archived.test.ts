import type { ArchivedSummary } from '../api'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useArchivedStore } from './archived'
import { useChangesStore } from './changes'
import { useViewStore } from './view'

const gateway = vi.hoisted(() => ({
  listArchived: vi.fn(),
  getArchivedDetail: vi.fn(),
}))

vi.mock('../api', () => ({ gateway }))

function archivedItem(dir: string): ArchivedSummary {
  return { dir, name: dir, archivedAt: null, completedTasks: 1, totalTasks: 1, status: 'in-progress' }
}

describe('archived store：enter() 消化 Roadmap 跳轉來的 pendingOpen', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    gateway.getArchivedDetail.mockResolvedValue({ ok: true, detail: { name: 'x', artifacts: [] } })
  })

  it('找到目標：載入完成後自動開啟', async () => {
    gateway.listArchived.mockResolvedValue({
      ok: true,
      targetPath: '/p',
      items: [archivedItem('2026-09-02-badge-issuance-roster')],
    })
    useViewStore().openOn('archived', '2026-09-02-badge-issuance-roster')

    await useArchivedStore().enter()

    expect(useArchivedStore().openDir).toBe('2026-09-02-badge-issuance-roster')
    expect(useViewStore().pendingOpen).toBeNull()
  })

  it('找不到目標：停在清單、不開面板，並留下非阻斷 toast', async () => {
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [] })
    useViewStore().openOn('archived', '2026-09-02-已刪除')

    await useArchivedStore().enter()

    expect(useArchivedStore().isOpen).toBe(false)
    expect(useChangesStore().toasts).toHaveLength(1)
  })

  it('過期的 enter() 回應搶先落地時，不得用還沒更新的舊清單消化 pendingOpen（序號作廢也要擋住 consumePendingOpen，不只擋 load() 寫資料）', async () => {
    const store = useArchivedStore()
    const changes = useChangesStore()
    const dir = '2026-09-02-badge-issuance-roster'

    let resolveStale!: (value: Awaited<ReturnType<typeof gateway.listArchived>>) => void
    gateway.listArchived.mockImplementationOnce(() => new Promise((resolve) => {
      resolveStale = resolve
    }))
    const staleEnter = store.enter()

    let resolveFresh!: (value: Awaited<ReturnType<typeof gateway.listArchived>>) => void
    gateway.listArchived.mockImplementationOnce(() => new Promise((resolve) => {
      resolveFresh = resolve
    }))
    const freshEnter = store.enter()
    useViewStore().openOn('archived', dir)

    resolveStale({ ok: true, targetPath: '/p', items: [] })
    await staleEnter

    resolveFresh({ ok: true, targetPath: '/p', items: [archivedItem(dir)] })
    await freshEnter

    expect(store.openDir).toBe(dir)
    expect(changes.toasts).toHaveLength(0)
  })
})

describe('archived store：CLI 錯誤旗標', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it.each([
    ['cli-unavailable', true, false],
    ['cli-outdated', false, true],
    ['call-failed', false, false],
  ] as const)('%s 只亮對應旗標', async (kind, unavailable, outdated) => {
    gateway.listArchived.mockResolvedValue({ ok: false, targetPath: '/p', error: { kind, message: 'x' } })
    const store = useArchivedStore()
    await store.load()
    expect(store.cliUnavailable).toBe(unavailable)
    expect(store.cliOutdated).toBe(outdated)
  })
})

describe('archived store：refresh() 一起更新清單與開啟中的詳情', () => {
  const list = (...dirs: string[]) => ({ ok: true, targetPath: '/p', items: dirs.map(dir => ({ ...archivedItem(dir), name: `name-${dir}` })) })
  const answer = (content: string) => ({ ok: true, detail: { name: 'a', artifacts: [{ id: 'proposal', missing: false, files: [{ path: 'proposal.md', content }] }, { id: 'tasks', missing: false, files: [{ path: 'tasks.md', content: '' }] }] } })
  const failed = { ok: false, targetPath: '/p', error: { kind: 'call-failed', message: 'x' } }

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
  })

  async function opened() {
    gateway.listArchived.mockResolvedValue(list('a', 'b'))
    gateway.getArchivedDetail.mockResolvedValue(answer('old'))
    const store = useArchivedStore()
    await store.load()
    await store.open('a')
    store.selectTab('tasks')
    return store
  }

  const shown = (store: ReturnType<typeof useArchivedStore>) => store.artifacts[0]?.files[0]?.content

  it('過程中舊內容還在，完成後換成新內容並留在同一個分頁', async () => {
    const store = await opened()
    let resolve!: (value: unknown) => void
    gateway.getArchivedDetail.mockReturnValue(new Promise(done => resolve = done))
    const running = store.refresh()
    await vi.waitFor(() => expect(store.contentRefreshing).toBe(true))
    expect([shown(store), store.loading, store.busy]).toEqual(['old', false, true])

    resolve(answer('new'))
    await running
    expect([shown(store), store.currentTab, store.busy]).toEqual(['new', 'tasks', false])
  })

  it('內容沒有差異時不換掉', async () => {
    const store = await opened()
    const before = store.artifacts
    await store.refresh()
    expect(store.artifacts).toBe(before)
  })

  it('項目已不在清單時收合', async () => {
    const store = await opened()
    gateway.listArchived.mockResolvedValue(list('b'))
    await store.refresh()
    expect([store.isOpen, store.contentError]).toEqual([false, null])
  })

  it('內容讀取失敗時舊內容留著並標示沒有更新', async () => {
    const store = await opened()
    gateway.getArchivedDetail.mockResolvedValue(failed)
    await store.refresh()
    expect([shown(store), store.contentError, store.staleWarning]).toEqual(['old', null, true])
  })

  it('清單讀取失敗時詳情的內容與名稱都留著', async () => {
    const store = await opened()
    gateway.listArchived.mockResolvedValue(failed)
    await store.refresh()
    expect([shown(store), store.openName]).toEqual(['old', 'name-a'])
  })
})
