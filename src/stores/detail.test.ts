// @vitest-environment jsdom
import type { ChangeSummary, ParkedSummary } from '../api'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, watch } from 'vue'
import { splitDatePrefix } from '../api/normalize-archived'
import ArtifactBody from '../components/ArtifactBody.vue'
import ChangeSwitcher from '../components/ChangeSwitcher.vue'
import { useChangesStore } from './changes'
import { useDetailStore } from './detail'
import { useGitStore } from './git'
import { useProjectsStore } from './projects'
import { useViewStore } from './view'

const gateway = vi.hoisted(() => ({
  getChangeDetail: vi.fn(),
  getParkedDetail: vi.fn(),
  listChanges: vi.fn(),
  listParked: vi.fn(),
  parkChange: vi.fn(),
  unparkChange: vi.fn(),
  toggleTask: vi.fn(),
  getGitState: vi.fn(),
  pushBranch: vi.fn(),
  commitFiles: vi.fn(),
  listArchived: vi.fn(),
  getArchivedDetail: vi.fn(),
  listProjects: vi.fn(),
  switchProject: vi.fn(),
}))

vi.mock('../api', () => ({ gateway }))

const PUSH = { branch: 'dev', sha: 'a1', destination: { remote: 'origin', branch: 'dev', setUpstream: false } }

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

  it('一項都沒勾是 null；勾第一項立即有分段，取消後回到 null', async () => {
    gateway.getChangeDetail.mockResolvedValue(tasksOf('## 後端\n- [ ] a\n- [ ] b\n## 前端\n- [ ] c\n'))
    gateway.toggleTask.mockResolvedValue({ ok: true })
    const store = useDetailStore()
    await store.show('a')
    const section = computed(() => store.cachedSection('a'))
    expect(section.value).toBeNull()

    const written = store.toggleTask(1)
    expect(section.value).toBe('後端')
    await written
    void store.toggleTask(1)
    expect(section.value).toBeNull()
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

    release(tasksOf('## B\n- [x] a\n- [ ] b'))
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
    gateway.getChangeDetail.mockResolvedValue(tasksOf('## 前端\n- [x] z\n- [ ] a\n'))
    await useDetailStore().prefetch(['a'])
    gateway.getChangeDetail.mockClear()

    setActivePinia(createPinia())
    expect(useDetailStore().cachedSection('a')).toBe('前端')
    expect(gateway.getChangeDetail).not.toHaveBeenCalled()
  })

  it('勾完目前分段的最後一項：不等寫入完成就換到下一段', async () => {
    gateway.getChangeDetail.mockResolvedValue(tasksOf('## 後端\n- [x] z\n- [ ] a\n## 前端\n- [ ] b\n'))
    gateway.toggleTask.mockReturnValue(new Promise(() => {}))
    const store = useDetailStore()
    await store.show('a')
    const section = computed(() => store.cachedSection('a'))
    expect(section.value).toBe('後端')

    void store.toggleTask(2)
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

describe('detail store：還沒推的封存', () => {
  interface Archive { name: string, at: number, stage: 'uncommitted' | 'unpushed' | null }
  let world: { active: [string, number][], archives: Archive[], parked: string[] }

  const DATED = '2026-05-28-typhoon-layer'
  const DIR = (name: string) => name === DATED ? name : `2026-12-26-${name}`
  const gitNow = () => ({
    kind: 'ready',
    state: {
      branch: 'main',
      head: 'abc',
      branches: [{ name: 'main', sha: 'abc', upstream: null }],
      remotes: ['origin'],
      conflicts: [],
      operation: null,
      openArchives: world.archives.filter(each => each.stage).map(each => ({ dir: DIR(each.name), stage: each.stage })),
      archiveDirs: world.archives.map(each => DIR(each.name)),
    },
  })
  const listNow = () => ({ ok: true, targetPath: '/p', changes: world.active.map(([name, at]) => ({ ...change(name), lastModified: at })) })
  const file = (id: string, path: string, content: string) => ({ id, missing: false, files: [{ path, content }] })

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    vi.useFakeTimers()
    world = { active: [['add-report', 2], ['fix-login', 1]], archives: [], parked: [] }
    useProjectsStore().currentPath = '/p'
    gateway.getGitState.mockImplementation(async () => gitNow())
    gateway.listChanges.mockImplementation(async () => listNow())
    gateway.listParked.mockImplementation(async () => ({ ok: true, parkAvailable: true, items: world.parked.map(parked) }))
    gateway.listArchived.mockImplementation(async () => ({
      ok: true,
      targetPath: '/p',
      items: world.archives.map(({ name, at }) => ({ dir: DIR(name), name: splitDatePrefix(name).name, archivedAt: null, completedTasks: 1, totalTasks: 1, status: 'complete', lastModified: at })),
    }))
    gateway.getChangeDetail.mockImplementation(async (name: string) => ({
      ok: true,
      detail: { name, artifacts: [file('proposal', 'proposal.md', name), file('specs', 'specs/a/spec.md', 'A'), { id: 'design', missing: true, files: [] }, file('tasks', 'tasks.md', '- [ ] x')] },
    }))
    gateway.getArchivedDetail.mockImplementation(async (dir: string) => ({
      ok: true,
      detail: { name: dir, artifacts: [file('proposal', 'proposal.md', dir.slice(11)), file('specs/a', 'specs/a/spec.md', 'A'), file('specs/b', 'specs/b/spec.md', 'B'), file('tasks', 'tasks.md', '- [ ] x')] },
    }))
  })
  afterEach(() => vi.useRealTimers())

  const flush = () => vi.advanceTimersByTimeAsync(0)
  const shown = () => [useDetailStore().changeName, useDetailStore().source]
  const read = () => useGitStore().refresh('/p')

  async function start() {
    const changes = useChangesStore()
    useDetailStore()
    changes.loadGitForOpening('/p')
    await changes.load()
    await flush()
    await changes.loadArchived(useGitStore().stateOf('/p'))
    await flush()
  }

  async function notify({ first = 'git' }: { first?: 'git' | 'list' } = {}) {
    const changes = useChangesStore()
    const list = async () => {
      await Promise.all([changes.loadSilently(), changes.loadParked()])
      await flush()
    }
    const git = async () => {
      await read()
      await changes.loadArchived(useGitStore().stateOf('/p'))
      await flush()
    }
    for (const step of first === 'git' ? [git, list] : [list, git])
      await step()
    await useDetailStore().syncWithChanges()
    await flush()
  }

  function archive(name: string, stage: Archive['stage'] = 'uncommitted', at = 2) {
    world.active = world.active.filter(([each]) => each !== name)
    world.archives.push({ name, at, stage })
  }

  async function reading(name = 'add-report') {
    await start()
    await useDetailStore().show(name)
    useDetailStore().selectTab('tasks')
    await flush()
  }

  function recordNames() {
    const names: (string | null)[] = []
    watch(() => useDetailStore().changeName, name => names.push(name), { flush: 'sync' })
    return names
  }

  it.each(['git', 'list'] as const)('封存（%s 先回來）：同一筆、同分頁，中途沒有換到別筆', async (first) => {
    await reading()
    const store = useDetailStore()
    const [names, opened, tabs] = [recordNames(), store.openCount, store.artifacts.map(each => each.id)]
    archive('add-report')
    await notify({ first })

    expect([shown(), names, store.openCount, store.currentTab, store.loading]).toEqual([['add-report', 'archived'], [], opened, 'tasks', false])
    expect(store.artifacts.map(each => each.id)).toEqual(tabs)
    expect(store.artifacts[1]!.files.map(each => each.content)).toEqual(['A', 'B'])
    expect([store.tasksEditable, store.hasUncheckedTasks, store.currentChange, store.currentArchived?.stage]).toEqual([false, false, null, 'uncommitted'])
    await store.toggleTask(0)
    await store.checkAllTasks()
    expect(gateway.toggleTask).not.toHaveBeenCalled()
  })

  it('清單比 git 先回來、git 還沒回來：留在原本的內容', async () => {
    await reading()
    gateway.getGitState.mockReturnValue(new Promise(() => {}))
    archive('add-report')
    await useChangesStore().loadSilently()
    await useDetailStore().syncWithChanges()
    await vi.advanceTimersByTimeAsync(10_000)
    expect([shown(), useDetailStore().currentChange?.name, useDetailStore().staleWarning]).toEqual([['add-report', 'active'], 'add-report', false])
  })

  it('git 讀取失敗後，下一次讀到才決定', async () => {
    await reading()
    gateway.getGitState.mockResolvedValue({ kind: 'read-failed', output: 'x' })
    archive('add-report')
    await notify()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(shown()).toEqual(['add-report', 'active'])

    gateway.getGitState.mockImplementation(async () => gitNow())
    await notify()
    expect(shown()).toEqual(['add-report', 'archived'])
  })

  it('封存搬到一半就收到通知：兩邊都沒有時先留著，再讀一次看到了就留下', async () => {
    await reading()
    world.active = [['fix-login', 1]]
    await notify()
    expect(shown()).toEqual(['add-report', 'active'])

    archive('add-report')
    await vi.advanceTimersByTimeAsync(1500)
    expect(shown()).toEqual(['add-report', 'archived'])
  })

  it('等待途中自己換到別筆：不再被換掉', async () => {
    await reading()
    world.active = [['fix-login', 1], ['c', 0]]
    await notify()
    await useDetailStore().show('c')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(shown()).toEqual(['c', 'active'])
  })

  it.each([
    ['刪除', []],
    ['刪掉的跟以前的封存同名', [{ name: 'add-report', at: 9, stage: 'unpushed' as const }]],
  ])('%s：換到最近修改的，不出現錯誤', async (_, archives) => {
    world.archives = [...archives]
    await reading()
    world.active = [['fix-login', 1]]
    await notify()
    await vi.advanceTimersByTimeAsync(1500)
    expect([shown(), useDetailStore().error]).toEqual([['fix-login', 'active'], null])
  })

  it('專案不是 git repo：直接照刪除處理', async () => {
    gateway.getGitState.mockResolvedValue({ kind: 'not-a-repo' })
    await reading()
    world.active = [['fix-login', 1]]
    await notify()
    expect(shown()).toEqual(['fix-login', 'active'])
  })

  it('別的 change 被封存：仍是正在看的那一筆，封存的列入還沒 commit', async () => {
    await reading('fix-login')
    archive('add-report')
    await notify()
    expect(shown()).toEqual(['fix-login', 'active'])
    expect(useChangesStore().archived.map(each => [each.name, each.stage])).toEqual([['add-report', 'uncommitted']])
    expect(useChangesStore().changes.map(each => each.name)).toEqual(['fix-login'])
  })

  it('正在看的被刪除、最近修改的是還沒推的封存：換到它', async () => {
    world.archives = [{ name: 'old', at: 5, stage: 'unpushed' }]
    await reading()
    world.active = [['fix-login', 1]]
    await notify()
    await vi.advanceTimersByTimeAsync(1500)
    expect(shown()).toEqual(['old', 'archived'])
  })

  it('park 掉唯一進行中的、還有還沒推的封存：換到封存，不是 No active changes', async () => {
    world = { active: [['add-report', 2]], archives: [{ name: 'old', at: 1, stage: 'unpushed' }], parked: [] }
    await start()
    await useDetailStore().show('add-report')
    gateway.parkChange.mockImplementation(async () => {
      world.active = []
      world.parked = ['add-report']
      return { ok: true }
    })
    await useChangesStore().park('add-report')
    await flush()
    expect(shown()).toEqual(['old', 'archived'])
  })

  it('park 掉最後一筆、沒有封存：停在 No active changes', async () => {
    world.active = [['add-report', 2]]
    await reading()
    gateway.parkChange.mockImplementation(async () => {
      world.active = []
      world.parked = ['add-report']
      return { ok: true }
    })
    await useChangesStore().park('add-report')
    await flush()
    expect([shown(), useViewStore().changesScreen]).toEqual([[null, 'active'], 'no-active'])
  })

  it('沒有打開任何一筆、唯一一筆正在 Park：不打開它', async () => {
    world.active = [['add-report', 2]]
    await start()
    gateway.parkChange.mockReturnValue(new Promise(() => {}))
    void useChangesStore().park('add-report')
    useDetailStore().close()
    await notify()
    expect(shown()).toEqual([null, 'active'])
  })

  it('停在 No active changes 時出現第一筆還沒推的封存：自動打開', async () => {
    world.active = []
    await start()
    expect([shown()[0], useViewStore().changesScreen]).toEqual([null, 'no-active'])
    world.archives = [{ name: 'add-report', at: 1, stage: 'uncommitted' }]
    await notify()
    expect(shown()).toEqual(['add-report', 'archived'])
  })

  it('直接打開封存的：分頁順序為 proposal、specs、design、tasks，名稱沒有日期', async () => {
    world = { active: [], archives: [{ name: 'add-report', at: 1, stage: 'unpushed' }], parked: [] }
    gateway.getArchivedDetail.mockResolvedValue({
      ok: true,
      detail: { name: DIR('add-report'), artifacts: ['proposal', 'specs/a', 'specs/b', 'design', 'tasks'].map(id => file(id, `${id}.md`, id)) },
    })
    await start()
    const store = useDetailStore()
    expect([store.changeName, store.currentTab, store.artifacts.map(each => each.id)]).toEqual(['add-report', 'proposal', ['proposal', 'specs', 'design', 'tasks']])
    expect(store.artifacts[1]!.files.map(each => each.content)).toEqual(['specs/a', 'specs/b'])
    store.selectTab('tasks')
    expect([store.tasksEditable, store.hasUncheckedTasks]).toEqual([false, false])
    await store.toggleTask(0)
    await store.checkAllTasks()
    expect(gateway.toggleTask).not.toHaveBeenCalled()
  })

  it('openspec 低於 1.14：看著的被封存時換到進行中的', async () => {
    gateway.listArchived.mockResolvedValue({ ok: false, targetPath: '/p', error: { kind: 'cli-outdated', message: 'x' } })
    await reading()
    archive('add-report')
    await notify()
    expect([shown(), useChangesStore().archived]).toEqual([['fix-login', 'active'], []])
  })

  it('沒有安裝 git：看著的不見了直接照刪除處理', async () => {
    gateway.getGitState.mockResolvedValue({ kind: 'not-installed' })
    await reading()
    archive('add-report')
    await notify()
    expect(shown()).toEqual(['fix-login', 'active'])
  })

  it('一口氣做完後換到別筆：封存的不再列出', async () => {
    await reading()
    archive('add-report', null)
    await notify()
    await useDetailStore().show('fix-login')
    await flush()
    expect([shown(), useChangesStore().archived, useDetailStore().currentArchived]).toEqual([['fix-login', 'active'], [], null])
  })

  it('連結指的 change 正在看、但已經推上遠端：換到最近修改的並提示找不到', async () => {
    await reading()
    archive('add-report', 'unpushed')
    await notify()
    useViewStore().show('specs')
    world.archives[0]!.stage = null
    await notify()

    useViewStore().openOn('changes', 'add-report')
    await flush()

    expect(shown()).toEqual(['fix-login', 'active'])
    expect(useChangesStore().toasts.map(each => each.message)).toEqual(['Could not find "add-report". It may have been moved or removed.'])
  })

  const toasts = () => useChangesStore().toasts.map(each => each.message)

  function paintedScreens() {
    const screens: string[] = []
    mount(defineComponent({
      setup: () => () => {
        screens.push(shown().join(' '))
        return null
      },
    }))
    return screens
  }

  it.each(['git', 'list'] as const)('一口氣做完（%s 先回來）：換到最近修改的，途中沒有畫出封存的那一筆', async (first) => {
    await reading()
    const screens = paintedScreens()
    archive('add-report', null)
    await notify({ first })

    expect([shown(), toasts()]).toEqual([['fix-login', 'active'], ['add-report pushed']])
    expect(screens).toEqual(['add-report active', 'fix-login active'])
  })

  async function viewing(...others: { name: string, at: number }[]) {
    await reading()
    archive('add-report', 'unpushed')
    for (const { name, at } of others)
      archive(name, 'unpushed', at)
    await notify()
    expect(shown()).toEqual(['add-report', 'archived'])
  }

  function push(...names: string[]) {
    for (const each of world.archives) {
      if (!names.length || names.includes(each.name))
        each.stage = null
    }
  }

  function slowList(ms: number) {
    const listed = gateway.listArchived.getMockImplementation()!
    gateway.listArchived.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve(listed()), ms)))
  }

  it.each(['git', 'list'] as const)('正在看的被推上去（%s 先回來）：換到最近修改的，只換一次', async (first) => {
    world.active = [['add-search', 3], ['add-report', 2], ['fix-login', 1]]
    await viewing()
    const names = recordNames()
    push()
    await notify({ first })
    await useDetailStore().refresh()

    expect([shown(), names, toasts()]).toEqual([['add-search', 'active'], ['add-search'], ['add-report pushed']])
  })

  it('推上去後沒有別筆：關閉，提示照樣出現', async () => {
    world.active = [['add-report', 2]]
    await viewing()
    push()
    await notify()

    expect([shown(), useViewStore().changesScreen, toasts()]).toEqual([[null, 'active'], 'no-active', ['add-report pushed']])
  })

  it('沒有遠端：commit 前不動，commit 後換走，提示寫 committed', async () => {
    const git = () => ({ kind: 'ready', state: { ...gitNow().state, remotes: [] } })
    gateway.getGitState.mockImplementation(async () => git())
    await reading()
    archive('add-report')
    await notify()
    expect([shown(), toasts()]).toEqual([['add-report', 'archived'], []])

    push()
    await notify()

    expect([shown(), toasts()]).toEqual([['fix-login', 'active'], ['add-report committed']])
  })

  it('沒有遠端：在 App 裡 commit 而換走，只有 committed 那一則', async () => {
    gateway.getGitState.mockImplementation(async () => ({ kind: 'ready', state: { ...gitNow().state, remotes: [] } }))
    await reading()
    archive('add-report')
    await notify()
    gateway.commitFiles.mockImplementation(async () => {
      push()
      return { ok: true }
    })
    await useGitStore().commit('/p', { branch: 'main', message: 'm', paths: ['a.ts'] })
    await flush()

    expect([shown(), toasts()]).toEqual([['fix-login', 'active'], ['add-report committed']])
  })

  it('一次推 3 筆：只有一則提示', async () => {
    await viewing({ name: 'b', at: 5 }, { name: 'c', at: 6 })
    push()
    await notify()

    expect([shown(), toasts()]).toEqual([['fix-login', 'active'], ['add-report pushed']])
  })

  it('在 App 按 Push 成功：不用別的通知就換走並從頭打開，提示是 6 秒後消失的成功提示', async () => {
    gateway.getGitState.mockImplementation(async () => ({ ...gitNow(), state: { ...gitNow().state, branch: 'feat/add-report', branches: [{ name: 'feat/add-report', sha: 'abc', upstream: null }] } }))
    await viewing()
    useDetailStore().rememberScroll(300)
    const opened = useDetailStore().openCount
    gateway.pushBranch.mockImplementation(async () => {
      push()
      return { ok: true }
    })
    await useGitStore().push('/p', PUSH)
    await flush()

    expect([shown(), useDetailStore().openCount, useDetailStore().rememberedScroll()]).toEqual([['fix-login', 'active'], opened + 1, 0])
    expect(useChangesStore().toasts.map(each => [each.message, each.tone])).toEqual([['add-report pushed', 'success']])
    await vi.advanceTimersByTimeAsync(5999)
    expect(toasts()).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(toasts()).toEqual([])
  })

  it('在 App 推送、封存清單要等：先顯示 Pushed to，換走時原地換掉文字', async () => {
    await viewing()
    archive('b', 'unpushed', 9)
    slowList(1000)
    gateway.pushBranch.mockImplementation(async () => {
      push('add-report')
      return { ok: true }
    })
    await useGitStore().push('/p', PUSH)
    await flush()
    const [{ id }] = useChangesStore().toasts
    expect(toasts()).toEqual(['Pushed to origin/dev'])

    await vi.advanceTimersByTimeAsync(1000)
    expect(useChangesStore().toasts.map(each => [each.id, each.message])).toEqual([[id, 'add-report pushed']])
  })

  async function pushWithSlowRest({ git = 0, list }: { git?: number, list: number }) {
    await viewing()
    archive('b', 'unpushed', 9)
    slowList(list)
    gateway.pushBranch.mockImplementation(async () => {
      push('add-report')
      if (git)
        gateway.getGitState.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(gitNow()), git)))
      return { ok: true }
    })
    void useGitStore().push('/p', PUSH)
    await flush()
  }

  const toastsNow = () => useChangesStore().toasts.map(each => [each.message, each.tone])

  it('在 App 推送、封存清單超過 3 秒：同一則換成 pushed，從換掉起算 6 秒', async () => {
    await pushWithSlowRest({ list: 5000 })
    const [{ id }] = useChangesStore().toasts
    await vi.advanceTimersByTimeAsync(2999)
    expect(toasts()).toEqual(['Pushed to origin/dev'])

    await vi.advanceTimersByTimeAsync(1)
    expect(useChangesStore().toasts.map(each => [each.id, each.message])).toEqual([[id, 'add-report pushed']])
    await vi.advanceTimersByTimeAsync(5999)
    expect(toasts()).toEqual(['add-report pushed'])
    await vi.advanceTimersByTimeAsync(1)
    expect(toasts()).toEqual([])
  })

  it('在 App 推送、換走前使用者關掉第一則：換走的提示照樣出現', async () => {
    await pushWithSlowRest({ list: 1000 })
    useChangesStore().dismissToast(useChangesStore().toasts[0]!.id)

    await vi.advanceTimersByTimeAsync(1000)
    expect(toastsNow()).toEqual([['add-report pushed', 'success']])
  })

  it('在 App 推送、第一則快到 6 秒才換走：換掉文字後重新計時', async () => {
    await pushWithSlowRest({ git: 5000, list: 500 })
    await vi.advanceTimersByTimeAsync(5500)
    expect(toasts()).toEqual(['add-report pushed'])

    await vi.advanceTimersByTimeAsync(5999)
    expect(toasts()).toEqual(['add-report pushed'])
    await vi.advanceTimersByTimeAsync(1)
    expect(toasts()).toEqual([])
  })

  it('在 App 推送、第一則消失後才換走：另出一則', async () => {
    await pushWithSlowRest({ git: 7000, list: 500 })
    await vi.advanceTimersByTimeAsync(6000)
    expect(toasts()).toEqual([])

    await vi.advanceTimersByTimeAsync(1500)
    expect(toastsNow()).toEqual([['add-report pushed', 'success']])
  })

  it.each([
    ['只有正在看的一筆', []],
    ['一次推好幾筆', [{ name: 'b', at: 5 }, { name: 'c', at: 6 }]],
  ])('在 App 推送（%s）：任何時間點都只有一則', async (_, others) => {
    await viewing(...others)
    const seen: string[][] = []
    watch(() => useChangesStore().toasts, list => seen.push(list.map(each => each.message)), { flush: 'sync' })
    gateway.pushBranch.mockImplementation(async () => {
      push()
      return { ok: true }
    })
    await useGitStore().push('/p', PUSH)
    await flush()

    expect(seen).toEqual([['Pushed to origin/dev'], ['add-report pushed']])
  })

  it('在終端機推送：沒有 Pushed to，換走的提示是成功的樣子', async () => {
    await viewing()
    push()
    await notify()

    expect(toastsNow()).toEqual([['add-report pushed', 'success']])
  })

  it('在 App 推送時人在別頁：回來換走，不出現 add-report pushed', async () => {
    await viewing()
    useViewStore().show('specs')
    gateway.pushBranch.mockImplementation(async () => {
      push()
      return { ok: true }
    })
    await useGitStore().push('/p', PUSH)
    await flush()
    useViewStore().show('changes')
    await flush()

    expect([shown(), toasts()]).toEqual([['fix-login', 'active'], ['Pushed to origin/dev']])
  })

  it('在 App 按 Push 失敗：不動', async () => {
    await viewing()
    gateway.pushBranch.mockResolvedValue({ ok: false, failure: { action: 'push', output: 'rejected' } })
    await useGitStore().push('/p', PUSH)
    await vi.advanceTimersByTimeAsync(10_000)

    expect(gateway.pushBranch).toHaveBeenCalledTimes(1)
    expect([shown(), toasts()]).toEqual([['add-report', 'archived'], []])
  })

  it('還沒封存的 change 推送後不動，即使以前有一筆同名的封存已經推上去', async () => {
    world.archives = [{ name: 'add-report', at: 9, stage: null }]
    await reading()
    const [content, opened] = [useDetailStore().detail, useDetailStore().openCount]
    gateway.pushBranch.mockResolvedValue({ ok: true })
    await useGitStore().push('/p', PUSH)
    await notify()

    expect([shown(), useDetailStore().detail === content, useDetailStore().openCount, toasts()]).toEqual([['add-report', 'active'], true, opened, ['Pushed to origin/dev']])
  })

  it('別的封存被推上去：看著的不動、沒有提示，那一筆不再列出', async () => {
    await reading('fix-login')
    archive('add-report', 'unpushed')
    await notify()
    const opened = useDetailStore().openCount
    push()
    await notify()

    expect([shown(), useDetailStore().openCount, useChangesStore().archived, toasts()]).toEqual([['fix-login', 'active'], opened, [], []])
  })

  it.each([
    ['git 讀取失敗', () => ({ kind: 'read-failed', output: 'x' })],
    ['openArchives 讀不到', () => ({ kind: 'ready', state: { ...gitNow().state, openArchives: null } })],
    ['archiveDirs 讀不到', () => ({ kind: 'ready', state: { ...gitNow().state, archiveDirs: null } })],
  ])('%s：不動，下一次讀到已經推上去才換走', async (_, answered) => {
    await viewing()
    push()
    gateway.getGitState.mockImplementation(async () => answered())
    await notify()
    await vi.advanceTimersByTimeAsync(10_000)
    expect([shown(), toasts()]).toEqual([['add-report', 'archived'], []])

    gateway.getGitState.mockImplementation(async () => gitNow())
    await notify()
    expect([shown(), toasts()]).toEqual([['fix-login', 'active'], ['add-report pushed']])
  })

  async function waiting() {
    await viewing()
    archive('b', 'unpushed', 9)
    push('add-report')
    slowList(1000)
    await read()
    await flush()
  }

  const RESULTS = [
    ['成功', { ok: true }],
    ['失敗', { ok: false, failure: { action: 'push', output: 'rejected' } }],
  ] as const

  function heldPush() {
    let finish!: (result: unknown) => void
    gateway.pushBranch.mockImplementation(() => new Promise(resolve => finish = resolve))
    const done = useGitStore().push('/p', PUSH)
    return async (result: unknown) => {
      finish(result)
      await done
      await flush()
    }
  }

  it.each(RESULTS)('推送中讀到它已經推上去（按推送前發出的讀取）：不換走，推送%s回來後才換走，只有一則', async (_, result) => {
    await viewing()
    let answer!: () => void
    gateway.getGitState.mockImplementationOnce(() => new Promise(resolve => answer = () => resolve(gitNow())))
    const earlier = read()
    const finish = heldPush()
    push()
    answer()
    await earlier
    await vi.advanceTimersByTimeAsync(10_000)
    expect([useGitStore().runningOf('/p'), shown(), toasts()]).toEqual(['push', ['add-report', 'archived'], []])

    await finish(result)
    expect([shown(), toastsNow()]).toEqual([['fix-login', 'active'], [['add-report pushed', 'success']]])
  })

  it('推送中讀到已經推上去、沒有別的封存：推送期間不重新指派封存清單', async () => {
    await viewing()
    let answer!: () => void
    gateway.getGitState.mockImplementationOnce(() => new Promise(resolve => answer = () => resolve(gitNow())))
    const earlier = read()
    heldPush()
    push()
    let assigned = 0
    watch(() => useChangesStore().archived, () => assigned++, { flush: 'sync' })
    answer()
    await earlier
    await flush()

    expect([useGitStore().runningOf('/p'), gitNow().state.openArchives, assigned]).toEqual(['push', [], 0])
  })

  it.each([
    [...RESULTS[0], ['b'], ['fix-login', 'active']],
    [...RESULTS[1], [], ['b', 'archived']],
  ] as const)('等封存清單時按下推送：推送中不換走，推送%s回來後才換走，只有一則', async (_, result, pushed, expected) => {
    await waiting()
    const finish = heldPush()
    await vi.advanceTimersByTimeAsync(10_000)
    expect([useGitStore().runningOf('/p'), shown(), toasts()]).toEqual(['push', ['add-report', 'archived'], []])

    if (pushed.length)
      push(...pushed)
    await finish(result)
    await vi.advanceTimersByTimeAsync(1000)
    expect([shown(), toastsNow()]).toEqual([expected, [['add-report pushed', 'success']]])
  })

  it('封存清單還沒回來：留在原本內容，回來後直接換到最近修改的那一筆', async () => {
    await waiting()
    const [names, content] = [recordNames(), useDetailStore().detail]
    await vi.advanceTimersByTimeAsync(999)
    expect([shown(), useDetailStore().detail === content, useDetailStore().loading, toasts()]).toEqual([['add-report', 'archived'], true, false, []])

    await vi.advanceTimersByTimeAsync(1)
    expect([shown(), names, toasts()]).toEqual([['b', 'archived'], ['b'], ['add-report pushed']])
  })

  it('封存清單超過 3 秒：照已讀到的換，之後讀到也不再換', async () => {
    await viewing()
    archive('b', 'unpushed', 9)
    push('add-report')
    slowList(5000)
    await read()
    await vi.advanceTimersByTimeAsync(2999)
    expect(shown()).toEqual(['add-report', 'archived'])

    await vi.advanceTimersByTimeAsync(1)
    expect([shown(), toasts()]).toEqual([['fix-login', 'active'], ['add-report pushed']])
    await vi.advanceTimersByTimeAsync(3000)
    expect(shown()).toEqual(['fix-login', 'active'])
  })

  it('等待期間 git 與清單又通知幾次：不重新計時，只換一次', async () => {
    await viewing()
    archive('b', 'unpushed', 9)
    push('add-report')
    slowList(5000)
    await read()
    const names = recordNames()
    await vi.advanceTimersByTimeAsync(2000)
    await read()
    await useChangesStore().loadSilently()
    await useDetailStore().syncWithChanges()
    await vi.advanceTimersByTimeAsync(999)
    expect([names, toasts()]).toEqual([[], []])

    await vi.advanceTimersByTimeAsync(1)
    expect([shown(), names, toasts()]).toEqual([['fix-login', 'active'], ['fix-login'], ['add-report pushed']])
    await vi.advanceTimersByTimeAsync(10_000)
    expect([names, toasts()]).toEqual([['fix-login'], []])
  })

  it('等待期間 git 讀取失敗：放棄這次，下一次讀到才換走', async () => {
    await waiting()
    const listed = gateway.getGitState.getMockImplementation()!
    gateway.getGitState.mockResolvedValue({ kind: 'read-failed', output: 'x' })
    await read()
    await vi.advanceTimersByTimeAsync(5000)
    expect([shown(), toasts()]).toEqual([['add-report', 'archived'], []])

    gateway.getGitState.mockImplementation(listed)
    await read()
    await vi.advanceTimersByTimeAsync(1000)
    expect([shown(), toasts()]).toEqual([['b', 'archived'], ['add-report pushed']])
  })

  it('等待期間再讀到它其實沒推上去：放棄，不換也不提示', async () => {
    await waiting()
    world.archives.find(each => each.name === 'add-report')!.stage = 'unpushed'
    await read()
    await vi.advanceTimersByTimeAsync(10_000)

    expect([shown(), toasts()]).toEqual([['add-report', 'archived'], []])
  })

  it.each([
    ['自己換到別筆', async () => { await useDetailStore().show('fix-login') }, ['fix-login', 'active']],
    ['離開 Changes 頁', async () => { useViewStore().show('specs') }, ['add-report', 'archived']],
    ['切換專案', async () => {
      useChangesStore().invalidate()
      useDetailStore().resetForProject()
    }, [null, 'active']],
    ['從連結打開別筆', async () => { useViewStore().openOn('changes', 'fix-login') }, ['fix-login', 'active']],
  ])('等待期間%s：晚到的結果不再換', async (_, act, expected) => {
    await waiting()
    await act()
    await vi.advanceTimersByTimeAsync(1000)

    expect([shown(), toasts()]).toEqual([expected, []])
  })

  it('推送時在別頁：回來直接換走，沒有提示', async () => {
    await viewing()
    useViewStore().show('specs')
    push()
    await notify()
    useViewStore().show('changes')
    await flush()

    expect([shown(), toasts()]).toEqual([['fix-login', 'active'], []])
  })

  it('回來時 git 超過 3 秒：先留著，之後讀到才換走並提示', async () => {
    await viewing()
    useViewStore().show('specs')
    push()
    gateway.getGitState.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve(gitNow()), 5000)))
    useViewStore().show('changes')
    await vi.advanceTimersByTimeAsync(3000)
    expect([shown(), toasts()]).toEqual([['add-report', 'archived'], []])

    await vi.advanceTimersByTimeAsync(2000)
    expect([shown(), toasts()]).toEqual([['fix-login', 'active'], ['add-report pushed']])
  })

  it('回來時 git 讀取失敗：先留著，下一次讀到才換走並提示', async () => {
    await viewing()
    useViewStore().show('specs')
    push()
    gateway.getGitState.mockResolvedValue({ kind: 'read-failed', output: 'x' })
    useViewStore().show('changes')
    await vi.advanceTimersByTimeAsync(10_000)
    expect([shown(), toasts()]).toEqual([['add-report', 'archived'], []])

    gateway.getGitState.mockImplementation(async () => gitNow())
    await notify()
    expect([shown(), toasts()]).toEqual([['fix-login', 'active'], ['add-report pushed']])
  })

  it('等待封存清單時離開再回來：直接換走，沒有提示', async () => {
    await waiting()
    useViewStore().show('specs')
    await vi.advanceTimersByTimeAsync(1000)
    useViewStore().show('changes')
    await vi.advanceTimersByTimeAsync(3000)

    expect([shown(), toasts()]).toEqual([['b', 'archived'], []])
  })

  it('離開期間被封存：回來仍是那一筆', async () => {
    await reading()
    useViewStore().show('specs')
    archive('add-report')
    await notify()
    useViewStore().show('changes')
    await flush()
    expect([shown(), useDetailStore().error]).toEqual([['add-report', 'archived'], null])
  })

  it.each(['git', 'list'] as const)('切到沒有那個封存、change 還在進行中的分支（%s 先回來）：變回進行中', async (first) => {
    await reading()
    archive('add-report')
    await notify()
    world.archives = []
    world.active = [['add-report', 2], ['fix-login', 1]]
    const names = recordNames()
    await notify({ first })
    expect([shown(), names, useDetailStore().tasksEditable]).toEqual([['add-report', 'active'], [], true])
  })

  it('封存資料夾被刪掉：換到最近修改的', async () => {
    await reading()
    archive('add-report')
    await notify()
    world.archives = []
    await notify()
    expect(shown()).toEqual(['fix-login', 'active'])
  })

  it('這次讀取失敗：看著的封存不動', async () => {
    await reading()
    archive('add-report')
    await notify()
    gateway.getGitState.mockResolvedValue({ kind: 'read-failed', output: 'x' })
    await notify()
    expect(shown()).toEqual(['add-report', 'archived'])
  })

  it.each([
    ['封存後就重開 App', 3, ['add-report', 'archived']],
    ['封存後開始做下一筆', 0, ['fix-login', 'active']],
    ['時間相同時進行中的優先', 1, ['fix-login', 'active']],
  ])('啟動：%s', async (_, at, expected) => {
    archive('add-report', 'uncommitted', at)
    const names = recordNames()
    await start()
    expect([shown(), names]).toEqual([expected, [expected[0]]])
  })

  it('啟動：只剩還沒推的封存時打開它', async () => {
    world = { active: [], archives: [{ name: 'add-report', at: 1, stage: 'unpushed' }], parked: ['p', 'q'] }
    await start()
    expect(shown()).toEqual(['add-report', 'archived'])
  })

  it('啟動時封存清單比 git 晚：等它到了才打開', async () => {
    archive('add-report', 'uncommitted', 3)
    const listed = gateway.listArchived.getMockImplementation()!
    gateway.listArchived.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve(listed()), 800)))
    useDetailStore()
    useChangesStore().loadGitForOpening('/p')
    await useChangesStore().load()
    await flush()
    expect([shown()[0], useViewStore().changesScreen]).toEqual([null, 'loading'])

    await vi.advanceTimersByTimeAsync(800)
    expect(shown()).toEqual(['add-report', 'archived'])
  })

  it('git 超過 3 秒沒回來：先開進行中的，之後回來也不換', async () => {
    archive('add-report', 'uncommitted', 3)
    gateway.getGitState.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve(gitNow()), 5000)))
    useDetailStore()
    useChangesStore().loadGitForOpening('/p')
    await useChangesStore().load()
    await vi.advanceTimersByTimeAsync(2999)
    expect(shown()[0]).toBeNull()

    await vi.advanceTimersByTimeAsync(1)
    expect(shown()).toEqual(['fix-login', 'active'])
    await vi.advanceTimersByTimeAsync(3000)
    await useChangesStore().loadArchived(useGitStore().stateOf('/p'))
    await flush()
    expect([useChangesStore().archived.length, shown()]).toEqual([1, ['fix-login', 'active']])
  })

  it('封存清單超過 3 秒才讀到：先開進行中的，之後讀到也不換', async () => {
    archive('add-report', 'uncommitted', 3)
    const listed = gateway.listArchived.getMockImplementation()!
    gateway.listArchived.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve(listed()), 5000)))
    useDetailStore()
    useChangesStore().loadGitForOpening('/p')
    await useChangesStore().load()
    await vi.advanceTimersByTimeAsync(2999)
    expect(shown()[0]).toBeNull()
    await vi.advanceTimersByTimeAsync(1)
    expect(shown()).toEqual(['fix-login', 'active'])

    await vi.advanceTimersByTimeAsync(3000)
    expect([useChangesStore().archived.length, shown()]).toEqual([1, ['fix-login', 'active']])
  })

  it('切回時 git 還沒回來就換專案、兩邊有同名的封存：舊專案的狀態不濾掉新專案的封存，也不停在載入畫面', async () => {
    const other = { dir: DIR('add-search'), name: 'add-search', archivedAt: null, completedTasks: 1, totalTasks: 1, status: 'complete', lastModified: 5 }
    const pushed = { dir: DIR('add-report'), name: 'add-report', archivedAt: null, completedTasks: 1, totalTasks: 1, status: 'complete', lastModified: 4 }
    await reading()
    archive('add-report', 'unpushed')
    await notify()
    useViewStore().show('specs')

    let release!: () => void
    gateway.getGitState.mockImplementation((path: string) => {
      if (path === '/p')
        return new Promise(resolve => release = () => resolve(gitNow()))
      const state = { ...gitNow().state, openArchives: [{ dir: other.dir, stage: 'unpushed' }], archiveDirs: [other.dir, pushed.dir] }
      return Promise.resolve({ kind: 'ready', state })
    })
    world.archives[0]!.stage = null
    useViewStore().show('changes')
    await flush()
    expect([useDetailStore().resuming, useViewStore().changesScreen]).toEqual([true, 'loading'])

    gateway.switchProject.mockResolvedValue({ ok: true, snapshot: { projects: ['/p', '/q'].map(path => ({ path, name: path, current: path === '/q', temporary: false, badge: null })), currentPath: '/q', badgesIncluded: true } })
    gateway.listProjects.mockReturnValue(new Promise(() => {}))
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/q', changes: [] })
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/q', items: [other, pushed] })
    await useProjectsStore().switchTo('/q')
    await flush()
    const after = () => [useChangesStore().archived.map(each => each.dir), shown(), useDetailStore().resuming, useViewStore().changesScreen]
    const expected = [[other.dir], ['add-search', 'archived'], false, 'change']
    expect(after()).toEqual(expected)

    release()
    await vi.advanceTimersByTimeAsync(5000)

    expect(after()).toEqual(expected)
  })

  describe('名稱以日期開頭的 change', () => {
    beforeEach(() => {
      world.active = [[DATED, 2], ['fix-login', 1]]
    })

    it.each(['git', 'list'] as const)('封存（%s 先回來）：同一筆、同分頁，名稱去掉日期', async (first) => {
      await reading(DATED)
      const store = useDetailStore()
      const [names, opened] = [recordNames(), store.openCount]
      archive(DATED)
      await notify({ first })

      expect([shown(), names, store.openCount, store.currentTab]).toEqual([['typhoon-layer', 'archived'], ['typhoon-layer'], opened, 'tasks'])
      expect([store.archiveDir, store.currentArchived?.name]).toEqual([DATED, 'typhoon-layer'])
    })

    it('推上去：提示不帶日期', async () => {
      await reading(DATED)
      archive(DATED, 'unpushed')
      await notify()
      push()
      await notify()

      expect([shown(), toasts()]).toEqual([['fix-login', 'active'], ['typhoon-layer pushed']])
    })

    it.each(['git', 'list'] as const)('搬回進行中（%s 先回來）：名稱恢復完整、可以勾選', async (first) => {
      await reading(DATED)
      archive(DATED, 'unpushed')
      await notify()
      world.archives = []
      world.active = [[DATED, 2], ['fix-login', 1]]
      const names = recordNames()
      await notify({ first })

      expect([shown(), names, useDetailStore().tasksEditable]).toEqual([[DATED, 'active'], [DATED], true])
    })

    it('刪除、另有一筆同名的舊封存是最近修改的：不打開那筆舊封存', async () => {
      world.archives = [{ name: DATED, at: 9, stage: 'unpushed' }]
      await reading(DATED)
      world.active = [['fix-login', 1]]
      await notify()
      await vi.advanceTimersByTimeAsync(1500)

      expect([shown(), useDetailStore().error]).toEqual([['fix-login', 'active'], null])
    })
  })

  describe('git 改列為 commit 過之後讀不到 git：仍列在 Archived, not pushed', () => {
    const listNothing = () => gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [] })

    async function commit() {
      world.archives[0]!.stage = 'unpushed'
      await read()
      await useChangesStore().loadArchived(useGitStore().stateOf('/p'))
      await flush()
    }

    async function loseGit() {
      gateway.getGitState.mockResolvedValue({ kind: 'read-failed', output: 'x' })
      await read()
      await flush()
    }

    async function menuGroups() {
      const wrapper = mount(ChangeSwitcher, { attachTo: document.body })
      await wrapper.get('[aria-expanded]').trigger('click')
      await flush()
      const groups = wrapper.findAll('[role="group"][aria-labelledby]').map(group => [
        group.get('h2').text(),
        ...group.findAll('[title]:not(button)').map(each => each.attributes('title')),
      ])
      wrapper.unmount()
      return groups
    }

    const notPushed = [['Active', 'fix-login'], ['Archived, not pushed', 'add-report']]

    it('清單從沒列出它', async () => {
      await reading()
      listNothing()
      archive('add-report')
      await notify()
      expect(await menuGroups()).toEqual([['Active', 'fix-login'], ['Archived, not committed', 'add-report']])

      await commit()
      await loseGit()

      expect(useChangesStore().archived).toEqual([])
      expect(await menuGroups()).toEqual(notPushed)
    })

    it('清單曾列它為還沒 commit、之後不再列出', async () => {
      await reading()
      archive('add-report')
      await notify()
      expect(useChangesStore().archived.map(each => each.stage)).toEqual(['uncommitted'])

      listNothing()
      await commit()
      await loseGit()

      expect(useChangesStore().archived).toEqual([])
      expect(await menuGroups()).toEqual(notPushed)
    })

    it('從還寫著沒 commit 的舊清單打開它', async () => {
      await reading('fix-login')
      archive('add-report')
      await notify()

      listNothing()
      slowList(1000)
      world.archives[0]!.stage = 'unpushed'
      await read()
      void useChangesStore().loadArchived(useGitStore().stateOf('/p'))
      await flush()
      const [stale] = useChangesStore().archived
      expect(stale!.stage).toBe('uncommitted')
      await useDetailStore().showArchived(stale!)
      await flush()
      await loseGit()
      await vi.advanceTimersByTimeAsync(1000)

      expect(useChangesStore().archived).toEqual([])
      expect(await menuGroups()).toEqual(notPushed)
    })
  })

  describe('封存那一筆的完成數', () => {
    const tasks = (done: number) => Array.from({ length: 8 }, (_, i) => `- [${i < done ? 'x' : ' '}] t${i}`).join('\n')
    let listed: number

    beforeEach(() => {
      listed = 7
      gateway.listChanges.mockImplementation(async () => ({
        ...listNow(),
        changes: listNow().changes.map(each => ({ ...each, completedTasks: 7, totalTasks: 8 })),
      }))
      gateway.listArchived.mockImplementation(async () => ({
        ok: true,
        targetPath: '/p',
        items: world.archives.map(({ name, at }) => ({ dir: DIR(name), name, archivedAt: null, completedTasks: listed, totalTasks: 8, status: 'in-progress', lastModified: at })),
      }))
    })

    async function onScreen() {
      const wrapper = mount(ChangeSwitcher, { attachTo: document.body })
      await wrapper.get('[aria-expanded]').trigger('click')
      await flush()
      const icon = wrapper.get('[aria-expanded] > svg')
      const row = wrapper.get('[aria-current="true"]')
      const seen = [icon.attributes('data-shape'), icon.classes().find(name => name.startsWith('text-')), row.findAll('span').map(each => each.text()).find(each => /^\d+\/\d+$/.test(each))]
      wrapper.unmount()
      return seen
    }

    it('清單後來更新成 8/8，推上去而還沒換走時圖示與數字維持 8/8', async () => {
      await reading()
      archive('add-report')
      await notify()
      expect(await onScreen()).toEqual(['part', 'text-attention', '7/8'])

      listed = 8
      await notify()
      expect(await onScreen()).toEqual(['done', 'text-done', '8/8'])

      useViewStore().show('specs')
      world.archives[0]!.stage = null
      await notify()
      await useDetailStore().refresh()

      expect(useChangesStore().archived).toEqual([])
      expect(await onScreen()).toEqual(['done', 'text-done', '8/8'])
    })

    it.each(['git', 'list'] as const)('清單從沒列過它（%s 先回來）：完成數依 tasks 內容', async (first) => {
      await reading()
      gateway.getArchivedDetail.mockImplementation(async (dir: string) => ({
        ok: true,
        detail: { name: dir, artifacts: [file('proposal', 'proposal.md', 'p'), file('tasks', 'tasks.md', `## 1. A\n${tasks(8)}`)] },
      }))
      gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [] })
      archive('add-report')
      await notify({ first })

      expect(shown()).toEqual(['add-report', 'archived'])
      expect(await onScreen()).toEqual(['done', 'text-done', '8/8'])
    })
  })
})
