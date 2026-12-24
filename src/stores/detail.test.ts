// @vitest-environment jsdom
import type { ChangeSummary, ParkedSummary } from '../api'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ArtifactPanel from '../components/ArtifactPanel.vue'
import { useChangesStore } from './changes'
import { useDetailStore } from './detail'

const gateway = vi.hoisted(() => ({
  getChangeDetail: vi.fn(),
  getParkedDetail: vi.fn(),
  listChanges: vi.fn(),
  listParked: vi.fn(),
  parkChange: vi.fn(),
  unparkChange: vi.fn(),
  toggleTask: vi.fn(),
}))

vi.mock('../api', () => ({ gateway }))

const change = (name: string): ChangeSummary => ({ name, completedTasks: 1, totalTasks: 2, status: 'in-progress', lastModified: 1, createdAt: null, summary: '' })
const parked = (name: string): ParkedSummary => ({ name, completedTasks: 1, totalTasks: 2, status: 'in-progress', parkedAt: 1, createdAt: null, summary: '' })
const answer = (content: string) => ({ ok: true, detail: { name: 'a', artifacts: [{ id: 'proposal', missing: false, files: [{ path: 'proposal.md', content }] }] } })
const failed = { ok: false, error: { kind: 'call-failed', message: 'x' } }

describe('detail store：refresh()', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
  })

  async function opened(isParked = false) {
    const changes = useChangesStore()
    changes.changes = isParked ? [] : [change('a')]
    changes.parked = isParked ? [parked('a')] : []
    gateway.getChangeDetail.mockResolvedValue(answer('old'))
    gateway.getParkedDetail.mockResolvedValue(answer('old'))
    const store = useDetailStore()
    await store.show('a', isParked)
    return store
  }

  const shown = (store: ReturnType<typeof useDetailStore>) => store.artifacts[0]?.files[0]?.content

  it.each([false, true])('過程中舊內容還在，完成後換成新內容（parked：%s）', async (isParked) => {
    const store = await opened(isParked)
    const source = isParked ? gateway.getParkedDetail : gateway.getChangeDetail
    let resolve!: (value: unknown) => void
    source.mockReturnValue(new Promise(done => resolve = done))
    const running = store.refresh()
    expect([shown(store), store.loading, store.refreshing]).toEqual(['old', false, true])

    resolve(answer('new'))
    await running
    expect([shown(store), store.refreshing]).toEqual(['new', false])
  })

  it('內容沒有差異時不換掉', async () => {
    const store = await opened()
    const before = store.detail
    await store.refresh()
    expect(store.detail).toBe(before)
  })

  it.each([false, true])('項目已不在清單時收合，不再讀內容（parked：%s）', async (isParked) => {
    const store = await opened(isParked)
    useChangesStore().changes = []
    useChangesStore().parked = []
    vi.clearAllMocks()
    await store.refresh()
    expect([store.isOpen, store.error]).toEqual([false, null])
    expect(gateway.getChangeDetail).not.toHaveBeenCalled()
    expect(gateway.getParkedDetail).not.toHaveBeenCalled()
  })

  it('清單讀取失敗而清空時不收合；內容也失敗就留著舊內容並標示沒有更新', async () => {
    const store = await opened()
    const changes = useChangesStore()
    changes.changes = []
    changes.blockingError = { kind: 'cli-unavailable', message: 'x' }
    gateway.getChangeDetail.mockResolvedValue(failed)
    await store.refresh()
    expect([store.isOpen, shown(store), store.error, store.staleWarning]).toEqual([true, 'old', null, true])
  })

  it('清單讀取失敗而清空時，變動通知也不收合；清單恢復後那一筆不在才收合', async () => {
    const store = await opened()
    const changes = useChangesStore()
    changes.changes = []
    changes.blockingError = { kind: 'cli-unavailable', message: 'x' }
    gateway.getChangeDetail.mockResolvedValue(failed)
    await store.syncWithChanges([])
    expect([store.isOpen, shown(store), store.error]).toEqual([true, 'old', null])
    changes.blockingError = null
    await store.syncWithChanges([])
    expect(store.isOpen).toBe(false)
  })

  it('標示沒有更新之後，變動通知重新取得成功就清掉標示', async () => {
    const store = await opened()
    gateway.getChangeDetail.mockResolvedValueOnce(failed)
    await store.refresh()
    expect(store.staleWarning).toBe(true)
    await store.syncWithChanges(['a'])
    expect(store.staleWarning).toBe(false)
  })

  it('沒有開啟詳情時不做事', async () => {
    await useDetailStore().refresh()
    expect(gateway.getChangeDetail).not.toHaveBeenCalled()
  })
})

describe('detail store：第一次讀取還沒回來就收到變動通知', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
  })

  it('通知取得的內容到了之後，佔位的狀態要結束', async () => {
    let resolve!: (value: unknown) => void
    gateway.getChangeDetail.mockReturnValue(new Promise(done => resolve = done))
    const store = useDetailStore()
    const opening = store.show('a')
    const syncing = store.syncWithChanges(['a'])
    resolve(answer('new'))
    await Promise.all([opening, syncing])

    expect(store.artifacts[0]?.files[0]?.content).toBe('new')
    expect(store.loading).toBe(false)
  })

  it('讀取失敗後，通知重新取得成功就清掉錯誤畫面', async () => {
    gateway.getChangeDetail.mockResolvedValueOnce(failed).mockResolvedValue(answer('new'))
    const store = useDetailStore()
    await store.show('a')
    expect(store.error).not.toBeNull()
    await store.syncWithChanges(['a'])

    expect(store.artifacts[0]?.files[0]?.content).toBe('new')
    expect(store.error).toBeNull()
  })

  it('這次靜默重取失敗：落在錯誤狀態，佔位結束', async () => {
    let resolve!: (value: unknown) => void
    gateway.getChangeDetail.mockReturnValue(new Promise(done => resolve = done))
    const store = useDetailStore()
    const opening = store.show('a')
    const panel = mount(ArtifactPanel)
    await flushPromises()
    expect(panel.find('.animate-pulse').exists()).toBe(true)

    const syncing = store.syncWithChanges(['a'])
    resolve(failed)
    await Promise.all([opening, syncing])
    await flushPromises()

    expect([store.loading, store.error, store.staleWarning]).toEqual([false, failed.error, false])
    expect(panel.find('.animate-pulse').exists()).toBe(false)
    expect(panel.text()).toContain('Could not load this change')
    panel.unmount()
  })

  it('refresh 還沒回來就收到變動通知、兩者拿到同一個失敗：舊內容留著並出現 Not refreshed', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    useChangesStore().changes = [change('a')]
    gateway.getChangeDetail.mockResolvedValue(answer('old'))
    const store = useDetailStore()
    await store.show('a')
    const panel = mount(ArtifactPanel)
    await flushPromises()
    expect(panel.text()).not.toContain('Not refreshed')

    let resolve!: (value: unknown) => void
    gateway.getChangeDetail.mockClear()
    gateway.getChangeDetail.mockReturnValue(new Promise(done => resolve = done))
    const refreshing = store.refresh()
    const syncing = store.syncWithChanges(['a'])
    expect(gateway.getChangeDetail).toHaveBeenCalledTimes(1)
    resolve(failed)
    await Promise.all([refreshing, syncing])
    await flushPromises()

    expect([store.refreshing, store.loading, store.error, store.staleWarning]).toEqual([false, false, null, true])
    expect(panel.get('[data-status]').text()).toContain('Not refreshed')
    await vi.waitFor(() => expect(panel.text()).toContain('old'))
    panel.unmount()
  })
})

describe('detail store：開著的那一筆換組或離開清單', () => {
  const moves = [
    { action: 'unpark', from: 'parked', wasParked: true, before: [['b'], ['a', 'c']], after: [['a', 'b'], ['c']] },
    { action: 'park', from: 'active', wasParked: false, before: [['a', 'b'], ['c']], after: [['b'], ['a', 'c']] },
  ] as const
  type Move = (typeof moves)[number]

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.getChangeDetail.mockImplementation(async (name: string) => answer(`active ${name}`))
    gateway.getParkedDetail.mockImplementation(async (name: string) => answer(`parked ${name}`))
  })

  function serve([active, parkedNames]: readonly [readonly string[], readonly string[]]) {
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: active.map(change) })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: parkedNames.map(parked) })
  }

  async function openedA({ before, wasParked }: Move) {
    serve(before)
    await useChangesStore().load()
    await useDetailStore().show('a', wasParked)
    await flushPromises()
  }

  function startMove({ action, after }: Move) {
    let respond!: (value: unknown) => void
    gateway[`${action}Change`].mockReturnValue(new Promise(done => respond = done))
    const running = useChangesStore()[action]('a')
    const settle = async (result: unknown) => {
      respond(result)
      await running
      await flushPromises()
    }
    return {
      succeed: () => {
        serve(after)
        return settle({ ok: true })
      },
      fail: () => settle({ ok: false, message: 'nope' }),
    }
  }

  const state = () => {
    const store = useDetailStore()
    return [store.changeName, store.isParked, store.artifacts[0]?.files[0]?.content]
  }
  const closed = [null, false, undefined]

  it.each(moves)('$action 完成後關閉，沒有變動通知也一樣', async (move) => {
    await openedA(move)
    const { succeed } = startMove(move)
    await flushPromises()
    expect(state()).toEqual(['a', move.wasParked, `${move.from} a`])

    await succeed()
    expect(state()).toEqual(closed)
    expect(useDetailStore().error).toBeNull()
    expect(useChangesStore().moving).toBeNull()
  })

  it.each(moves)('$action 失敗時留著，內容與 parked 標示不變', async (move) => {
    await openedA(move)
    await startMove(move).fail()
    expect(useChangesStore().toasts.map(toast => toast.message)).toEqual(['nope'])
    expect(state()).toEqual(['a', move.wasParked, `${move.from} a`])

    await useChangesStore().load()
    await flushPromises()
    expect(state()).toEqual(['a', move.wasParked, `${move.from} a`])
  })

  it.each(moves.flatMap(move => [
    { ...move, other: 'b', otherParked: false },
    { ...move, other: 'c', otherParked: true },
  ]))('$action 途中切到 $other，完成後留在 $other', async ({ other, otherParked, ...move }) => {
    await openedA(move)
    const { succeed } = startMove(move)
    await useDetailStore().show(other, otherParked)

    await succeed()
    expect(state()).toEqual([other, otherParked, `${otherParked ? 'parked' : 'active'} ${other}`])
  })

  it.each(moves)('$action 途中自己收合，完成後維持關閉', async (move) => {
    await openedA(move)
    const { succeed } = startMove(move)
    useDetailStore().close()

    await succeed()
    expect(state()).toEqual(closed)
  })

  it.each(moves)('$action 途中從新的那一組點開同一筆，搬移前的清單先到也不關，完成後留著', async (move) => {
    await openedA(move)
    const { succeed } = startMove(move)
    await useDetailStore().show('a', !move.wasParked)
    const opened = ['a', !move.wasParked, `${move.wasParked ? 'active' : 'parked'} a`]

    const changes = useChangesStore()
    await Promise.all([changes.loadSilently(), changes.loadParked()])
    await useDetailStore().syncWithChanges(changes.changes.map(each => each.name))
    await flushPromises()
    expect(state()).toEqual(opened)

    await succeed()
    expect(changes.moving).toBeNull()
    expect(state()).toEqual(opened)
  })

  it.each([
    { ...moves[0], list: 'listParked', kind: 'call-failed' },
    { ...moves[1], list: 'listChanges', kind: 'call-failed' },
    { ...moves[1], list: 'listChanges', kind: 'cli-unavailable' },
  ] as const)('$action 完成但 $list 讀取失敗（$kind）時留著，下一次成功取得才關閉', async ({ list, kind, ...move }) => {
    await openedA(move)
    serve(move.after)
    gateway[list].mockResolvedValue({ ok: false, targetPath: '/p', error: { kind, message: 'x' } })
    gateway[`${move.action}Change`].mockResolvedValue({ ok: true })
    await useChangesStore()[move.action]('a')
    await flushPromises()
    expect(state()).toEqual(['a', move.wasParked, `${move.from} a`])

    serve(move.after)
    await useChangesStore().load()
    await flushPromises()
    expect(state()).toEqual(closed)
  })

  it.each(moves)('invalidate() 清空清單時不關；成功取得後還在就留著、不在才關閉（$from）', async (move) => {
    await openedA(move)
    const changes = useChangesStore()
    changes.invalidate()
    await flushPromises()
    expect([changes.changes, changes.parked]).toEqual([[], []])
    expect(state()).toEqual(['a', move.wasParked, `${move.from} a`])

    await changes.load()
    await flushPromises()
    expect(state()).toEqual(['a', move.wasParked, `${move.from} a`])

    serve([['b'], ['c']])
    await changes.load()
    await flushPromises()
    expect(state()).toEqual(closed)
  })

  async function openedFromNewGroup(move: Move) {
    serve(move.before)
    await useChangesStore().load()
    const moving = startMove(move)
    await useDetailStore().show('a', !move.wasParked)
    await flushPromises()
    return moving
  }

  const view = () => {
    const store = useDetailStore()
    return [store.changeName, store.isParked, store.loading, store.error, store.staleWarning, store.artifacts[0]?.files[0]?.content]
  }
  const source = (move: Move) => move.wasParked ? gateway.getChangeDetail : gateway.getParkedDetail
  const arrived = (move: Move) => `${move.wasParked ? 'active' : 'parked'} a`
  const waiting = (move: Move) => ['a', !move.wasParked, true, null, false, undefined]
  const loaded = (move: Move) => ['a', !move.wasParked, false, null, false, arrived(move)]

  it.each(moves)('$action 途中從新的那一組點開、檔案還沒到：顯示佔位，完成後自動取得內容', async (move) => {
    source(move).mockResolvedValueOnce(failed)
    const { succeed } = await openedFromNewGroup(move)
    const panel = mount(ArtifactPanel)
    await flushPromises()
    expect(view()).toEqual(waiting(move))
    expect(panel.find('.animate-pulse').exists()).toBe(true)
    expect(panel.text()).not.toContain('Could not load this change')

    await succeed()
    expect(view()).toEqual(loaded(move))
    panel.unmount()
  })

  it.each(moves)('$action 途中點開、搬移失敗：詳情關閉，只有搬移失敗的提示', async (move) => {
    source(move).mockResolvedValue(failed)
    const { fail } = await openedFromNewGroup(move)
    await fail()
    expect(state()).toEqual(closed)
    expect(useDetailStore().error).toBeNull()
    expect(useChangesStore().toasts.map(toast => toast.message)).toEqual(['nope'])
  })

  it.each(moves)('$action 途中就讀得到：照常顯示；搬移失敗仍然關閉', async (move) => {
    const { fail } = await openedFromNewGroup(move)
    expect(view()).toEqual(loaded(move))
    await fail()
    expect(state()).toEqual(closed)
  })

  it.each(moves)('$action 途中收到變動通知、讀取仍失敗：維持佔位', async (move) => {
    source(move).mockResolvedValue(failed)
    const { succeed } = await openedFromNewGroup(move)
    const changes = useChangesStore()
    await changes.loadSilently()
    await useDetailStore().syncWithChanges(changes.changes.map(each => each.name))
    await flushPromises()
    expect(view()).toEqual(waiting(move))

    source(move).mockResolvedValue(answer(arrived(move)))
    await succeed()
    expect(view()).toEqual(loaded(move))
  })

  it.each(moves)('$action 途中發出的讀取到完成時還沒回來：重新讀取，晚到的失敗不算', async (move) => {
    let stale!: (value: unknown) => void
    source(move).mockReturnValueOnce(new Promise(done => stale = done))
    serve(move.before)
    await useChangesStore().load()
    const { succeed } = startMove(move)
    const opening = useDetailStore().show('a', !move.wasParked)

    await succeed()
    stale(failed)
    await opening
    await flushPromises()
    expect(view()).toEqual(loaded(move))
  })

  it.each(moves)('$action 完成後仍讀不到：顯示讀取失敗', async (move) => {
    source(move).mockResolvedValue(failed)
    const { succeed } = await openedFromNewGroup(move)
    await succeed()
    expect(view()).toEqual(['a', !move.wasParked, false, failed.error, false, undefined])
  })

  it.each(moves)('$action 途中點開後又切到別筆，搬移失敗不影響目前畫面', async (move) => {
    source(move).mockResolvedValueOnce(failed)
    const { fail } = await openedFromNewGroup(move)
    const otherParked = move.wasParked
    const other = move.wasParked ? 'c' : 'b'
    await useDetailStore().show(other, otherParked)
    await fail()
    expect(state()).toEqual([other, otherParked, `${otherParked ? 'parked' : 'active'} ${other}`])
  })

  it.each(moves)('$action 途中點開後自己收合，完成後維持關閉', async (move) => {
    source(move).mockResolvedValueOnce(failed)
    const { succeed } = await openedFromNewGroup(move)
    useDetailStore().close()
    await succeed()
    expect(state()).toEqual(closed)
  })

  it.each(moves)('另一組有同名的、搬移前就開著它：$action 失敗後留著', async (move) => {
    serve([['a'], ['a']])
    await useChangesStore().load()
    await useDetailStore().show('a', !move.wasParked)
    await startMove(move).fail()
    expect(state()).toEqual(['a', !move.wasParked, arrived(move)])
  })

  it('勾選寫入失敗前切到同名的 parked：不把舊內容寫到 parked 那一筆', async () => {
    const tasks = (content: string) => ({ ok: true, detail: { name: 'a', artifacts: [{ id: 'tasks', missing: false, files: [{ path: 'tasks.md', content }] }] } })
    gateway.getChangeDetail.mockResolvedValue(tasks('- [ ] x'))
    gateway.getParkedDetail.mockResolvedValue(tasks('- [x] x'))
    serve([['a'], ['a']])
    await useChangesStore().load()
    const store = useDetailStore()
    await store.show('a')
    let respond!: (value: unknown) => void
    gateway.toggleTask.mockReturnValue(new Promise(done => respond = done))
    const writing = store.toggleTask(0)
    await store.show('a', true)
    respond({ ok: false, kind: 'conflict', message: 'x' })
    await writing
    expect(state()).toEqual(['a', true, '- [x] x'])
  })
})

describe('detail store：勾選任務的失敗提示', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.getChangeDetail.mockImplementation(async (name: string) => ({
      ok: true,
      detail: { name, artifacts: [{ id: 'tasks', missing: false, files: [{ path: 'tasks.md', content: '- [ ] one\n- [ ] two\n' }] }] },
    }))
  })

  const writeFails = () => gateway.toggleTask.mockResolvedValueOnce({ ok: false, kind: 'failed', message: 'Could not update this task.', detail: 'why' })
  const messages = () => useChangesStore().toasts.map(toast => toast.message)
  const writes = {
    單顆: () => useDetailStore().toggleTask(0),
    批次: () => useDetailStore().checkAllTasks(),
  }

  it.each(['單顆', '批次'] as const)('%s寫入失敗後再試一次成功，提示消失', async (kind) => {
    await useDetailStore().show('a')
    writeFails()
    await writes[kind]()
    expect(messages()).toEqual(['Could not update this task.'])

    gateway.toggleTask.mockResolvedValueOnce({ ok: true })
    await writes[kind]()
    expect(messages()).toEqual([])
  })

  it('別的 change 勾選成功不影響', async () => {
    await useDetailStore().show('a')
    writeFails()
    await writes.單顆()

    await useDetailStore().show('b')
    gateway.toggleTask.mockResolvedValueOnce({ ok: true })
    await writes.單顆()

    expect(gateway.toggleTask).toHaveBeenLastCalledWith('b', expect.anything())
    expect(messages()).toEqual(['Could not update this task.'])
  })

  it('沒附原因的衝突提示，同一個 change 批次勾選成功後也收掉', async () => {
    await useDetailStore().show('a')
    gateway.toggleTask.mockResolvedValueOnce({ ok: false, kind: 'conflict' })
    await writes.單顆()
    writeFails()
    await writes.單顆()
    expect(messages()).toHaveLength(2)

    gateway.toggleTask.mockResolvedValueOnce({ ok: true })
    await writes.批次()
    expect(messages()).toEqual([])
  })
})
