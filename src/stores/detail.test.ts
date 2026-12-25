// @vitest-environment jsdom
import type { ChangeSummary, ParkedSummary } from '../api'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, watch } from 'vue'
import ArtifactBody from '../components/ArtifactBody.vue'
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
const parked = (name: string): ParkedSummary => ({ name, completedTasks: 1, totalTasks: 2, status: 'in-progress', parkedAt: 1, currentSection: null, createdAt: null, summary: '' })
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
    changes.firstLoadPending = false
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
    expect([shown(store), store.loading]).toEqual(['old', false])

    resolve(answer('new'))
    await running
    expect(shown(store)).toBe('new')
  })

  it('內容沒有差異時不換掉', async () => {
    const store = await opened()
    const before = store.detail
    await store.refresh()
    expect(store.detail).toBe(before)
  })

  it.each([false, true])('項目已不在清單、也沒有別筆時關閉，不再讀內容（parked：%s）', async (isParked) => {
    const store = await opened(isParked)
    useChangesStore().changes = []
    useChangesStore().parked = []
    vi.clearAllMocks()
    await store.refresh()
    expect([store.isOpen, store.error]).toEqual([false, null])
    expect(gateway.getChangeDetail).not.toHaveBeenCalled()
    expect(gateway.getParkedDetail).not.toHaveBeenCalled()
  })

  it('清單讀取失敗而清空時不關閉；內容也失敗就留著舊內容並標示沒有更新', async () => {
    const store = await opened()
    const changes = useChangesStore()
    changes.changes = []
    changes.blockingError = { kind: 'cli-unavailable', message: 'x' }
    gateway.getChangeDetail.mockResolvedValue(failed)
    await store.refresh()
    expect([store.isOpen, shown(store), store.error, store.staleWarning]).toEqual([true, 'old', null, true])
  })

  it('清單讀取失敗而清空時，變動通知也不關閉；清單恢復後那一筆不在才關閉', async () => {
    const store = await opened()
    const changes = useChangesStore()
    changes.changes = []
    changes.blockingError = { kind: 'cli-unavailable', message: 'x' }
    gateway.getChangeDetail.mockResolvedValue(failed)
    await store.syncWithChanges()
    expect([store.isOpen, shown(store), store.error]).toEqual([true, 'old', null])
    changes.blockingError = null
    await store.syncWithChanges()
    expect(store.isOpen).toBe(false)
  })

  it('標示沒有更新之後，變動通知重新取得成功就清掉標示', async () => {
    const store = await opened()
    gateway.getChangeDetail.mockResolvedValueOnce(failed)
    await store.refresh()
    expect(store.staleWarning).toBe(true)
    await store.syncWithChanges()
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
    const syncing = store.syncWithChanges()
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
    await store.syncWithChanges()

    expect(store.artifacts[0]?.files[0]?.content).toBe('new')
    expect(store.error).toBeNull()
  })

  it('這次靜默重取失敗：落在錯誤狀態，佔位結束', async () => {
    let resolve!: (value: unknown) => void
    gateway.getChangeDetail.mockReturnValue(new Promise(done => resolve = done))
    const store = useDetailStore()
    const opening = store.show('a')
    const panel = mount(ArtifactBody)
    await flushPromises()
    expect(panel.find('.animate-pulse').exists()).toBe(true)

    const syncing = store.syncWithChanges()
    resolve(failed)
    await Promise.all([opening, syncing])
    await flushPromises()

    expect([store.loading, store.error, store.staleWarning]).toEqual([false, failed.error, false])
    expect(panel.find('.animate-pulse').exists()).toBe(false)
    expect(panel.text()).toContain('Could not load this change')
    panel.unmount()
  })

  it('refresh 還沒回來就收到變動通知、兩者拿到同一個失敗：舊內容留著並標示沒有更新', async () => {
    useChangesStore().changes = [change('a')]
    gateway.getChangeDetail.mockResolvedValue(answer('old'))
    const store = useDetailStore()
    await store.show('a')
    const panel = mount(ArtifactBody)
    await flushPromises()

    let resolve!: (value: unknown) => void
    gateway.getChangeDetail.mockClear()
    gateway.getChangeDetail.mockReturnValue(new Promise(done => resolve = done))
    const refreshing = store.refresh()
    const syncing = store.syncWithChanges()
    expect(gateway.getChangeDetail).toHaveBeenCalledTimes(1)
    resolve(failed)
    await Promise.all([refreshing, syncing])
    await flushPromises()

    expect([store.loading, store.error, store.staleWarning]).toEqual([false, null, true])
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
  const firstActive = (name: string) => [name, false, `active ${name}`]
  const afterMove = (move: { after: Move['after'] }) => firstActive(move.after[0][0])

  it.each(moves)('$action 完成後：restore 留在同一筆，park 換到進行中的第一筆；沒有變動通知也一樣', async (move) => {
    await openedA(move)
    const { succeed } = startMove(move)
    await flushPromises()
    expect(state()).toEqual(['a', move.wasParked, `${move.from} a`])

    await succeed()
    expect(state()).toEqual(afterMove(move))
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

  it.each(moves)('$action 途中自己關閉，完成後打開進行中的第一筆，不算正在搬的', async (move) => {
    await openedA(move)
    const { succeed } = startMove(move)
    useDetailStore().close()

    await succeed()
    expect(state()).toEqual(firstActive('b'))
  })

  it.each(moves)('$action 途中從新的那一組點開同一筆，搬移前的清單先到也不換掉，完成後留著', async (move) => {
    await openedA(move)
    const { succeed } = startMove(move)
    await useDetailStore().show('a', !move.wasParked)
    const opened = ['a', !move.wasParked, `${move.wasParked ? 'active' : 'parked'} a`]

    const changes = useChangesStore()
    await Promise.all([changes.loadSilently(), changes.loadParked()])
    await useDetailStore().syncWithChanges()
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
  ] as const)('$action 完成但 $list 讀取失敗（$kind）時留著，下一次成功取得才照新的清單決定', async ({ list, kind, ...move }) => {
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
    expect(state()).toEqual(afterMove(move))
  })

  it.each(moves)('invalidate() 清空清單時不動；成功取得後還在就留著、不在才換到進行中的第一筆（$from）', async (move) => {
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
    expect(state()).toEqual(firstActive('b'))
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
    const panel = mount(ArtifactBody)
    await flushPromises()
    expect(view()).toEqual(waiting(move))
    expect(panel.find('.animate-pulse').exists()).toBe(true)
    expect(panel.text()).not.toContain('Could not load this change')

    await succeed()
    expect(view()).toEqual(loaded(move))
    panel.unmount()
  })

  it.each(moves)('$action 途中點開、搬移失敗：改回原來那一組並顯示那邊的內容，只有搬移失敗的提示', async (move) => {
    source(move).mockResolvedValue(failed)
    const { fail } = await openedFromNewGroup(move)
    await fail()
    expect(view()).toEqual(['a', move.wasParked, false, null, false, `${move.from} a`])
    expect(useChangesStore().toasts.map(toast => toast.message)).toEqual(['nope'])
  })

  it.each(moves)('$action 途中就讀得到：照常顯示；搬移失敗仍然改回原來那一組', async (move) => {
    const { fail } = await openedFromNewGroup(move)
    expect(view()).toEqual(loaded(move))
    await fail()
    expect(state()).toEqual(['a', move.wasParked, `${move.from} a`])
  })

  it.each(moves)('$action 途中收到變動通知、讀取仍失敗：維持佔位', async (move) => {
    source(move).mockResolvedValue(failed)
    const { succeed } = await openedFromNewGroup(move)
    const changes = useChangesStore()
    await changes.loadSilently()
    await useDetailStore().syncWithChanges()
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

  async function openedAfterSuccess(move: Move) {
    serve(move.before)
    await useChangesStore().load()
    gateway.listChanges.mockReturnValue(new Promise(() => {}))
    gateway.listParked.mockReturnValue(new Promise(() => {}))
    gateway[`${move.action}Change`].mockResolvedValue({ ok: true })
    void useChangesStore()[move.action]('a')
    await flushPromises()
    expect(useChangesStore().moving?.name).toBe('a')
    await useDetailStore().show('a', !move.wasParked)
    await flushPromises()
  }

  it.each(moves)('$action 成功、清單還沒重讀回來時點開、第一次就讀不到：顯示讀取失敗', async (move) => {
    source(move).mockResolvedValue(failed)
    await openedAfterSuccess(move)
    expect(view()).toEqual(['a', !move.wasParked, false, failed.error, false, undefined])
  })

  it.each(moves)('$action 成功、清單還沒重讀回來時點開、讀到之後 refresh 失敗：內容留著並標示沒有更新', async (move) => {
    await openedAfterSuccess(move)
    expect(view()).toEqual(loaded(move))

    source(move).mockResolvedValue(failed)
    await useDetailStore().refresh()
    expect(view()).toEqual(['a', !move.wasParked, false, null, true, arrived(move)])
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

  it.each(moves)('$action 途中點開後自己關閉，完成後打開進行中的第一筆，不算正在搬的', async (move) => {
    source(move).mockResolvedValueOnce(failed)
    const { succeed } = await openedFromNewGroup(move)
    useDetailStore().close()
    await succeed()
    expect(state()).toEqual(firstActive('b'))
  })

  it.each(moves)('另一組有同名的、搬移前就開著它：$action 失敗後留著', async (move) => {
    serve([['a'], ['a']])
    await useChangesStore().load()
    await useDetailStore().show('a', !move.wasParked)
    await startMove(move).fail()
    expect(state()).toEqual(['a', !move.wasParked, arrived(move)])
  })

  it('restore 完成：內容沒有清空過、分頁不變，改讀進行中的那一份', async () => {
    const files = (content: string) => ({ ok: true, detail: { name: 'a', artifacts: ['proposal', 'tasks'].map(id => ({ id, missing: false, files: [{ path: `${id}.md`, content }] })) } })
    gateway.getParkedDetail.mockResolvedValue(files('parked a'))
    gateway.getChangeDetail.mockResolvedValue(files('active a'))
    await openedA(moves[0])
    const store = useDetailStore()
    store.selectTab('tasks')
    const seen: Array<[boolean, boolean]> = []
    const stop = watch(() => [store.detail !== null, store.loading] as [boolean, boolean], value => seen.push(value), { flush: 'sync' })

    await startMove(moves[0]).succeed()
    stop()
    expect([state(), store.currentTab, store.staleWarning]).toEqual([['a', false, 'active a'], 'tasks', false])
    expect(seen.every(([hasContent, loading]) => hasContent && !loading)).toBe(true)
  })

  it('park 途中清單先少了這一筆，接著搬移失敗：仍留在同一筆', async () => {
    await openedA(moves[1])
    const { fail } = startMove(moves[1])
    serve([['b'], ['c']])
    await useChangesStore().loadSilently()
    await flushPromises()
    expect(state()).toEqual(['a', false, 'active a'])

    await fail()
    expect(state()).toEqual(['a', false, 'active a'])
  })

  it('搬移的呼叫丟出例外：從新的那一組點開的也改回原來那一組', async () => {
    serve(moves[0].before)
    await useChangesStore().load()
    gateway.unparkChange.mockImplementation(async () => {
      await useDetailStore().show('a')
      throw new Error('boom')
    })
    await expect(useChangesStore().unpark('a')).rejects.toThrow('boom')
    await flushPromises()
    expect(state()).toEqual(['a', true, 'parked a'])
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

describe('detail store：reselect() 決定現在顯示哪一筆', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.getChangeDetail.mockImplementation(async (name: string) => answer(`active ${name}`))
    gateway.getParkedDetail.mockImplementation(async (name: string) => answer(`parked ${name}`))
  })

  async function land(active: string[], parkedNames: string[] = []) {
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: active.map(change) })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: parkedNames.map(parked) })
    await useChangesStore().load()
    await flushPromises()
  }

  const shown = () => [useDetailStore().changeName, useDetailStore().isParked]

  it('清單還沒載入：不動', async () => {
    await useDetailStore().show('a')
    useDetailStore().reselect()
    expect(shown()).toEqual(['a', false])
  })

  it('變動通知比第一次載入先拿到清單：第一次載入結束後照樣打開第一筆', async () => {
    let finishFirst!: (value: unknown) => void
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    gateway.listChanges
      .mockReturnValueOnce(new Promise(done => finishFirst = done))
      .mockResolvedValue({ ok: true, targetPath: '/p', changes: [change('a')] })
    useDetailStore()
    const first = useChangesStore().load()
    await useChangesStore().loadSilently()
    await flushPromises()
    expect(shown()).toEqual([null, false])

    finishFirst({ ok: true, targetPath: '/p', changes: [] })
    await first
    await flushPromises()
    expect(shown()).toEqual(['a', false])
  })

  it.each([false, true])('清單讀取失敗：不動（parked：%s）', async (isParked) => {
    await land(isParked ? ['b'] : ['a', 'b'], ['a'])
    await useDetailStore().show('a', isParked)
    gateway.listChanges.mockResolvedValue({ ok: false, targetPath: '/p', error: { kind: 'cli-unavailable', message: 'x' } })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    await useChangesStore().load()
    await flushPromises()
    expect(useChangesStore().changes).toEqual([])
    expect(shown()).toEqual(['a', isParked])
  })

  it('還在搬移：不動，搬完才換', async () => {
    await land(['a', 'b'])
    await useDetailStore().show('a')
    let respond!: (value: unknown) => void
    gateway.parkChange.mockReturnValue(new Promise(done => respond = done))
    const parking = useChangesStore().park('a')
    await land(['b'])
    expect(shown()).toEqual(['a', false])

    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [parked('a')] })
    respond({ ok: true })
    await parking
    await flushPromises()
    expect(shown()).toEqual(['b', false])
  })

  it.each([
    { isParked: false, before: [['a', 'b'], ['c']], after: [['b', 'd', 'a'], []] },
    { isParked: true, before: [['b'], ['a', 'c']], after: [['d'], ['c', 'a']] },
    { isParked: true, before: [[], ['a']], after: [['d'], ['a']] },
  ])('還在原本那一組：別筆增減、換順序都不動，也不重新取得（parked：$isParked）', async ({ isParked, before, after }) => {
    await land(before[0]!, before[1])
    await useDetailStore().show('a', isParked)
    vi.clearAllMocks()
    await land(after[0]!, after[1])
    expect(shown()).toEqual(['a', isParked])
    expect(gateway.getChangeDetail).not.toHaveBeenCalled()
    expect(gateway.getParkedDetail).not.toHaveBeenCalled()
  })

  it('正在看的 parked 到了進行中（App 外面搬的）：留在同一筆', async () => {
    await land(['b'], ['a'])
    await useDetailStore().show('a', true)
    await land(['b', 'a'])
    expect(shown()).toEqual(['a', false])
    expect(useDetailStore().artifacts[0]?.files[0]?.content).toBe('active a')
  })

  it.each([false, true])('不見了、還有進行中的：打開第一筆（parked：%s）', async (isParked) => {
    await land(['a', 'b', 'c'], ['a'])
    await useDetailStore().show('a', isParked)
    await land(['c', 'b'])
    expect(shown()).toEqual(['c', false])
    expect(useDetailStore().error).toBeNull()
  })

  it('一筆都沒打開時出現第一筆進行中的：自動打開', async () => {
    useDetailStore()
    await land([], ['p'])
    expect(shown()).toEqual([null, false])
    await land(['a'], ['p'])
    expect(shown()).toEqual(['a', false])
  })

  it('不見了、也沒有進行中的：關閉，不自動打開 parked', async () => {
    useDetailStore()
    await land(['a'], ['p'])
    expect(shown()).toEqual(['a', false])
    await land([], ['p'])
    expect(shown()).toEqual([null, false])
    expect(gateway.getParkedDetail).not.toHaveBeenCalled()
  })

  it('第一筆正在 park：換到下一筆進行中的，不打開正要離開的那一筆', async () => {
    await land(['a', 'b', 'c'])
    await useDetailStore().show('b')
    gateway.parkChange.mockReturnValue(new Promise(() => {}))
    void useChangesStore().park('a')
    await land(['a', 'c'])
    expect(shown()).toEqual(['c', false])
  })

  it.each(['listChanges', 'listParked'] as const)('第一次載入時 %s 先到：兩邊到齊前不打開、不讀內容', async (firstList) => {
    const results = {
      listChanges: { ok: true, targetPath: '/p', changes: ['a', 'b'].map(change) },
      listParked: { ok: true, parkAvailable: true, items: [parked('p')] },
    }
    const secondList = firstList === 'listChanges' ? 'listParked' : 'listChanges'
    let finish!: (value: unknown) => void
    gateway[firstList].mockResolvedValue(results[firstList])
    gateway[secondList].mockReturnValue(new Promise(done => finish = done))
    useDetailStore()
    const loading = useChangesStore().load()
    await flushPromises()
    expect(shown()).toEqual([null, false])
    expect(gateway.getChangeDetail).not.toHaveBeenCalled()

    finish(results[secondList])
    await loading
    await flushPromises()
    expect(shown()).toEqual(['a', false])
    expect(gateway.getChangeDetail).toHaveBeenCalledExactlyOnceWith('a')
  })

  it('restore：進行中清單比搬移結果先到，內容留著，成功後改成進行中的同一筆', async () => {
    await land(['b'], ['a'])
    await useDetailStore().show('a', true)
    let respond!: (value: unknown) => void
    gateway.unparkChange.mockReturnValue(new Promise(done => respond = done))
    const restoring = useChangesStore().unpark('a')

    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: ['b', 'a'].map(change) })
    await useChangesStore().loadSilently()
    await useDetailStore().syncWithChanges()
    await flushPromises()
    expect(shown()).toEqual(['a', true])
    expect(useDetailStore().artifacts[0]?.files[0]?.content).toBe('parked a')

    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    respond({ ok: true })
    await restoring
    await flushPromises()
    expect(shown()).toEqual(['a', false])
    expect(useDetailStore().artifacts[0]?.files[0]?.content).toBe('active a')
  })

  it('沒有進行中的、也沒打開任何一筆時 Restore：搬完打開剛才那一筆', async () => {
    useDetailStore()
    await land([], ['p', 'q'])
    expect(shown()).toEqual([null, false])

    gateway.unparkChange.mockResolvedValue({ ok: true })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: [change('q')] })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [parked('p')] })
    await useChangesStore().unpark('q')
    await flushPromises()
    expect(shown()).toEqual(['q', false])
  })
})

describe('detail store：正在看的 Parked 在 App 外被 Restore、進行中清單讀取失敗', () => {
  const tasks = (content: string) => ({ ok: true, detail: { name: 'a', artifacts: [{ id: 'tasks', missing: false, files: [{ path: 'tasks.md', content }] }] } })
  const listed = (names: string[]) => ({ ok: true, targetPath: '/p', changes: names.map(change) })
  const parkedListed = (names: string[]) => ({ ok: true, parkAvailable: true, items: names.map(parked) })

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.getChangeDetail.mockImplementation(async (name: string) => tasks(`- [ ] active ${name}`))
    gateway.getParkedDetail.mockImplementation(async (name: string) => tasks(`- [ ] parked ${name}`))
  })

  const state = () => {
    const store = useDetailStore()
    return [store.changeName, store.isParked, store.artifacts[0]?.files[0]?.content, store.tasksEditable]
  }
  const kept = ['a', true, '- [ ] parked a', false]

  const focusWindow = async () => {
    await useChangesStore().loadParked()
    await useChangesStore().loadSilently()
    await useDetailStore().syncWithChanges({ parkedToo: true })
    await flushPromises()
  }
  const pressRefresh = async () => {
    await useChangesStore().load()
    await useDetailStore().refresh()
    await flushPromises()
  }
  const ways = [
    { way: '切回視窗', read: focusWindow, kind: 'call-failed' },
    { way: '按 Refresh', read: pressRefresh, kind: 'call-failed' },
    { way: '按 Refresh', read: pressRefresh, kind: 'cli-unavailable' },
  ]
  const cases = ways.flatMap(way => [
    { ...way, title: '另有進行中的', others: ['b'] },
    { ...way, title: '沒有進行中的', others: [] as string[] },
  ])

  async function restoredOutside({ others, read, kind }: (typeof cases)[number]) {
    gateway.listChanges.mockResolvedValue(listed(others))
    gateway.listParked.mockResolvedValue(parkedListed(['a', 'q']))
    await useChangesStore().load()
    await useDetailStore().show('a', true)
    await flushPromises()

    gateway.listChanges.mockResolvedValue({ ok: false, targetPath: '/p', error: { kind, message: 'x' } })
    gateway.listParked.mockResolvedValue(parkedListed(['q']))
    gateway.getParkedDetail.mockResolvedValue(failed)
    await read()
    expect(useChangesStore().parked.map(item => item.name)).toEqual(['q'])
  }

  it.each(cases)('$way（$kind）、$title：留在同一筆；之後清單裡有它就變成可以勾選', async (testCase) => {
    await restoredOutside(testCase)
    expect(state()).toEqual(kept)
    expect(useDetailStore().isOpen).toBe(true)

    await testCase.read()
    expect(state()).toEqual(kept)

    gateway.listChanges.mockResolvedValue(listed([...testCase.others, 'a']))
    await testCase.read()
    expect(state()).toEqual(['a', false, '- [ ] active a', true])
    expect([useDetailStore().error, useDetailStore().staleWarning]).toEqual([null, false])
  })

  it.each(cases)('$way（$kind）、$title：之後清單裡沒有它就不再停在那一筆', async (testCase) => {
    await restoredOutside(testCase)
    expect(state()).toEqual(kept)

    gateway.listChanges.mockResolvedValue(listed(testCase.others))
    await testCase.read()
    if (testCase.others.length)
      expect(state()).toEqual(['b', false, '- [ ] active b', true])
    else
      expect([useDetailStore().isOpen, useDetailStore().detail]).toEqual([false, null])
  })

  it('停住之後換到另一筆 Parked：那一筆照常在被刪除時換走', async () => {
    await restoredOutside(cases[0]!)
    gateway.getParkedDetail.mockImplementation(async (name: string) => tasks(`- [ ] parked ${name}`))
    await useDetailStore().show('q', true)

    gateway.listChanges.mockResolvedValue(listed(['b']))
    gateway.listParked.mockResolvedValue(parkedListed([]))
    await focusWindow()
    expect(state()).toEqual(['b', false, '- [ ] active b', true])
  })

  it('停住之後換專案：打開新專案的第一筆，不留舊的那一筆', async () => {
    await restoredOutside(cases[0]!)
    useChangesStore().invalidate()
    useDetailStore().resetForProject()

    gateway.listChanges.mockResolvedValue(listed(['z']))
    gateway.listParked.mockResolvedValue(parkedListed([]))
    await useChangesStore().load()
    await flushPromises()
    expect(state()).toEqual(['z', false, '- [ ] active z', true])
  })
})

describe('detail store：快取裡的目前分段', () => {
  const tasksOf = (...files: string[]) => ({ ok: true, detail: { name: 'x', artifacts: [{ id: 'tasks', missing: false, files: files.map((content, i) => ({ path: `${i}.md`, content })) }] } })
  const at = (name: string, lastModified: number) => ({ ...change(name), lastModified })

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(1000)
  })
  afterEach(() => vi.useRealTimers())

  const requested = () => gateway.getChangeDetail.mock.calls.map(([name]) => name)

  it('沒有快取回 null；抓到之後是第一個沒做完的分段，多個檔案依序接起來', async () => {
    gateway.getChangeDetail.mockResolvedValue(tasksOf('## 1. 後端\n- [x] a\n', '- [x] b\n## 2. 前端\n- [ ] c\n'))
    const store = useDetailStore()
    const section = computed(() => store.cachedSection('a'))
    expect(section.value).toBeNull()

    await store.prefetch(['a'])
    expect(section.value).toBe('前端')
  })

  it('全部做完、沒有 tasks 都是 null', async () => {
    gateway.getChangeDetail.mockResolvedValueOnce(tasksOf('## A\n- [x] a\n')).mockResolvedValueOnce(answer('x'))
    const store = useDetailStore()
    await store.prefetch(['a', 'b'])
    expect([store.cachedSection('a'), store.cachedSection('b')]).toEqual([null, null])
  })

  it('只重抓比快取新的與沒有快取的，一次一筆；抓完再叫一次就不抓', async () => {
    gateway.getChangeDetail.mockResolvedValue(tasksOf('- [ ] a'))
    const store = useDetailStore()
    await store.prefetch(['same', 'newer'])
    gateway.getChangeDetail.mockClear()

    vi.setSystemTime(3000)
    useChangesStore().changes = [at('newer', 2000), at('same', 1000), at('missing', 500)]
    let release!: (value: unknown) => void
    gateway.getChangeDetail.mockReturnValueOnce(new Promise(done => release = done))
    const running = store.refreshOutdated()
    void store.refreshOutdated()
    await flushPromises()
    expect(requested()).toEqual(['newer'])

    release(tasksOf('## B\n- [ ] b'))
    await running
    expect(requested()).toEqual(['newer', 'missing'])
    expect(store.cachedSection('newer')).toBe('B')

    await store.refreshOutdated()
    expect(requested()).toEqual(['newer', 'missing'])
  })

  it('取得期間檔案又改了：下一次仍會重抓', async () => {
    let release!: (value: unknown) => void
    gateway.getChangeDetail.mockReturnValueOnce(new Promise(done => release = done)).mockResolvedValue(tasksOf('- [ ] a'))
    const store = useDetailStore()
    const running = store.prefetch(['a'])
    vi.setSystemTime(2000)
    release(tasksOf('- [ ] a'))
    await running

    useChangesStore().changes = [at('a', 1500)]
    await store.refreshOutdated()
    expect(requested()).toEqual(['a', 'a'])
  })

  it('重開 App：上一次抓到的分段不用重新讀取就有', async () => {
    gateway.getChangeDetail.mockResolvedValue(tasksOf('## 前端\n- [ ] a\n'))
    await useDetailStore().prefetch(['a'])
    gateway.getChangeDetail.mockClear()

    setActivePinia(createPinia())
    expect(useDetailStore().cachedSection('a')).toBe('前端')
    expect(gateway.getChangeDetail).not.toHaveBeenCalled()
  })

  it('勾完目前分段的最後一項：不等寫入完成就換到下一段', async () => {
    gateway.getChangeDetail.mockResolvedValue(tasksOf('## 後端\n- [ ] a\n## 前端\n- [ ] b\n'))
    gateway.toggleTask.mockReturnValue(new Promise(() => {}))
    const store = useDetailStore()
    await store.show('a')
    const section = computed(() => store.cachedSection('a'))
    expect(section.value).toBe('後端')

    void store.toggleTask(1)
    expect(section.value).toBe('前端')
  })

  it('換專案之後才回來的內容不進快取', async () => {
    let release!: (value: unknown) => void
    gateway.getChangeDetail.mockReturnValueOnce(new Promise(done => release = done))
    const store = useDetailStore()
    const running = store.prefetch(['a'])
    store.resetForProject()
    release(tasksOf('## 舊專案\n- [ ] a'))
    await running
    expect(store.cachedSection('a')).toBeNull()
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
