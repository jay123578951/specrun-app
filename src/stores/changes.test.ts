import type { ArchivedListResult, ChangeSummary, ParkActionResult, ParkedSummary } from '../api'
import type { GitOpenArchive, GitStateResult } from '../api/git/types'
import type { MoveCard } from './changes'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { watch } from 'vue'
import { useChangesStore } from './changes'

const gateway = vi.hoisted(() => ({
  listChanges: vi.fn(),
  listParked: vi.fn(),
  parkChange: vi.fn(),
  unparkChange: vi.fn(),
  getDiagnostics: vi.fn(),
  listArchived: vi.fn(),
}))

vi.mock('../api', () => ({ gateway }))

function active(name: string, createdAt: number | null = null): ChangeSummary {
  return { name, completedTasks: 1, totalTasks: 3, status: 'in-progress', lastModified: 1, summary: '', createdAt }
}

function parkedItem(name: string, createdAt: number | null = null): ParkedSummary {
  return { name, completedTasks: 1, totalTasks: 3, status: 'in-progress', parkedAt: 1, currentSection: null, summary: '', createdAt }
}

/** 直接組 moving 用的快照，欄位對齊 active()／parkedItem() 的假資料 */
function card(name: string, createdAt: number | null = null): MoveCard {
  return { name, completedTasks: 1, totalTasks: 3, status: 'in-progress', summary: '', createdAt }
}

function serverSays(changes: ChangeSummary[], items: ParkedSummary[] = []): void {
  gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes })
  gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items })
}

function names(list: { name: string }[]): string[] {
  return list.map(item => item.name)
}

/** 停在半路的 gateway 呼叫：讓測試在「操作進行中」的那一刻檢查畫面 */
function deferred(): { promise: Promise<ParkActionResult>, settle: (result: ParkActionResult) => void } {
  let settle!: (result: ParkActionResult) => void
  const promise = new Promise<ParkActionResult>((resolve) => {
    settle = resolve
  })
  return { promise, settle }
}

/** 泛型版的 deferred：控制 listChanges／listParked 的落地時機，重現兩個競態的時序 */
function makeDeferred<T>(): { promise: Promise<T>, resolve: (value: T) => void } {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

describe('樂觀搬移', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('操作進行中：卡片先行呈現於目的地群組', async () => {
    serverSays([active('a'), active('b')])
    const store = useChangesStore()
    await store.load()

    const call = deferred()
    gateway.parkChange.mockReturnValue(call.promise)
    const running = store.park('a')

    expect(names(store.visibleChanges)).toEqual(['b'])
    expect(names(store.visibleParked)).toEqual(['a'])
    // 進行中標示的依據
    expect(store.parkPending).toBe('a')

    serverSays([active('b')], [parkedItem('a')])
    call.settle({ ok: true })
    await running
  })

  it('樂觀期間 loadSilently 整批替換底層資料，顯示清單仍套著樂觀層', async () => {
    serverSays([active('a'), active('b')])
    const store = useChangesStore()
    await store.load()

    const call = deferred()
    gateway.parkChange.mockReturnValue(call.promise)
    const running = store.park('a')

    // 旁邊存了一次檔，watcher 通知重載：a 尚未真的搬走，仍在伺服端清單裡
    gateway.listChanges.mockResolvedValue({
      ok: true,
      targetPath: '/p',
      changes: [active('a'), active('b'), active('c')],
    })
    await store.loadSilently()

    expect(names(store.changes)).toEqual(['a', 'b', 'c'])
    expect(names(store.visibleChanges)).toEqual(['b', 'c'])
    expect(names(store.visibleParked)).toEqual(['a'])

    serverSays([active('b'), active('c')], [parkedItem('a')])
    call.settle({ ok: true })
    await running
  })

  it('成功後以重新列舉的結果為準，樂觀狀態不殘留', async () => {
    serverSays([active('a'), active('b')])
    const store = useChangesStore()
    await store.load()

    gateway.parkChange.mockImplementation(async () => {
      serverSays([active('b')], [parkedItem('a')])
      return { ok: true }
    })
    await store.park('a')

    expect(store.moving).toBeNull()
    expect(store.parkPending).toBeNull()
    expect(names(store.visibleChanges)).toEqual(['b'])
    expect(names(store.visibleParked)).toEqual(['a'])
  })

  it('失敗後卡片回到原群組，並留下 toast', async () => {
    serverSays([active('a'), active('b')])
    const store = useChangesStore()
    await store.load()

    gateway.parkChange.mockResolvedValue({ ok: false, message: 'A change with this name is already parked.' })
    await store.park('a')

    expect(store.moving).toBeNull()
    expect(names(store.visibleChanges)).toEqual(['a', 'b'])
    expect(names(store.visibleParked)).toEqual([])
    expect(store.toasts).toHaveLength(1)
  })

  it('park 樂觀搬移的合成卡帶著來源的建立時刻，滿足欄位完整性而不因搬移變成 null', async () => {
    const createdAt = 1_757_954_280_000
    serverSays([active('a', createdAt), active('b')])
    const store = useChangesStore()
    await store.load()

    const call = deferred()
    gateway.parkChange.mockReturnValue(call.promise)
    const running = store.park('a')

    expect(store.visibleParked.find(item => item.name === 'a')?.createdAt).toBe(createdAt)

    serverSays([active('b')], [parkedItem('a', createdAt)])
    call.settle({ ok: true })
    await running
  })

  it('unpark 樂觀搬移的合成卡帶著來源的建立時刻，滿足欄位完整性而不因搬移變成 null', async () => {
    const createdAt = 1_757_954_280_000
    serverSays([active('b')], [parkedItem('a', createdAt)])
    const store = useChangesStore()
    await store.load()

    const call = deferred()
    gateway.unparkChange.mockReturnValue(call.promise)
    const running = store.unpark('a')

    expect(store.visibleChanges.find(item => item.name === 'a')?.createdAt).toBe(createdAt)

    serverSays([active('a', createdAt), active('b')])
    call.settle({ ok: true })
    await running
  })

  it('unpark 的樂觀層把卡片放回 Active 之首，且不再帶 parked 欄位', async () => {
    serverSays([active('b')], [parkedItem('a')])
    const store = useChangesStore()
    await store.load()

    const call = deferred()
    gateway.unparkChange.mockReturnValue(call.promise)
    const running = store.unpark('a')

    expect(names(store.visibleChanges)).toEqual(['a', 'b'])
    expect(names(store.visibleParked)).toEqual([])
    // 卡片以 parkedAt 的有無判別群組樣式，帶著它過去會被畫成 parked 卡
    expect(store.visibleChanges[0]).not.toHaveProperty('parkedAt')

    serverSays([active('a'), active('b')])
    call.settle({ ok: true })
    await running
  })

  it('對象已被外部刪除：操作完成後靜默收掉樂觀層，不留幽靈卡也不報錯', async () => {
    serverSays([active('a'), active('b')])
    const store = useChangesStore()
    await store.load()

    const call = deferred()
    gateway.parkChange.mockReturnValue(call.promise)
    const running = store.park('a')

    // 外部工具剛好刪掉了那個 change：操作仍在飛，合成卡（快照取材）留在目的地
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: [active('b')] })
    await store.loadSilently()
    expect(names(store.visibleParked)).toEqual(['a'])

    // 操作落定、重載後兩個群組都沒有它：settleMove 永遠等不到，靠兜底收掉 moving
    serverSays([active('b')])
    call.settle({ ok: true })
    await running

    expect(store.moving).toBeNull()
    expect(names(store.visibleChanges)).toEqual(['b'])
    expect(names(store.visibleParked)).toEqual([])
    expect(store.toasts).toHaveLength(0)
  })

  it('拿起前對象已被外部重載抽走：操作安靜放棄，不發出 gateway 呼叫', async () => {
    serverSays([active('b')])
    const store = useChangesStore()
    await store.load()

    await store.park('a')

    expect(store.moving).toBeNull()
    expect(gateway.parkChange).not.toHaveBeenCalled()
  })

  it('unpark 期間 loadParked 先落地：合成卡取材自快照，卡片不會兩邊都消失（拖回 Active 卡頓的根因）', async () => {
    serverSays([active('b')], [parkedItem('a')])
    const store = useChangesStore()
    await store.load()

    gateway.unparkChange.mockResolvedValue({ ok: true })
    // unpark 成功後的重載：loadParked（解析檔案，快）先落地，listChanges（跑 CLI，慢）卡住
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    const stuck = makeDeferred<Awaited<ReturnType<typeof gateway.listChanges>>>()
    gateway.listChanges.mockReturnValue(stuck.promise)

    const running = store.unpark('a')
    // 等 loadParked 落地（parked.value 已不含 a）；listChanges 仍卡著
    await vi.waitFor(() => expect(names(store.parked)).toEqual([]))

    // 空窗期：parked 這側已經沒有 a、changes 這側 CLI 還沒回——卡片必須仍在 Active 之首
    expect(names(store.visibleChanges)).toEqual(['a', 'b'])
    expect(names(store.visibleParked)).toEqual([])

    stuck.resolve({ ok: true, targetPath: '/p', changes: [active('a'), active('b')] })
    await running

    expect(store.moving).toBeNull()
    expect(names(store.visibleChanges)).toEqual(['a', 'b'])
  })

  it('unpark 遇 loadSilently 搶號：兩邊短暫都查無此卡是搬運空窗，不得誤判為外部刪除（卡片閃爍的根因）', async () => {
    serverSays([active('b')], [parkedItem('a')])
    const store = useChangesStore()
    await store.load()

    gateway.unparkChange.mockResolvedValue({ ok: true })
    // unpark 成功後 loadParked 先落地：parked 這側已不含 a
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })

    const stuck = makeDeferred<Awaited<ReturnType<typeof gateway.listChanges>>>()
    gateway.listChanges
      // call A：load() 自己發出的那次，稍後因搶號被丟棄
      .mockResolvedValueOnce({ ok: true, targetPath: '/p', changes: [active('a'), active('b')] })
      // call B：unpark 搬目錄必然驚動 watcher，loadSilently 搶號後發出的那次，卡住
      .mockReturnValueOnce(stuck.promise)

    const running = store.unpark('a')
    await Promise.resolve() // 讓 unpark 內部的 load() 起跑，同步發出 call A 與 loadParked
    const silentRun = store.loadSilently() // 搶號，發出 call B（卡住）

    await running

    // call A 被丟棄、call B 還卡著：changes 是搬移前舊資料（沒有 a）、parked 是新資料（也沒有 a）。
    // 「兩邊都查無此卡」在這裡是正常過渡——moving 必須留著，合成卡持續掛在 Active 之首
    expect(names(store.changes)).toEqual(['b'])
    expect(names(store.parked)).toEqual([])
    expect(store.moving).not.toBeNull()
    expect(names(store.visibleChanges)).toEqual(['a', 'b'])
    expect(names(store.visibleParked)).toEqual([])

    stuck.resolve({ ok: true, targetPath: '/p', changes: [active('a'), active('b')] })
    await silentRun

    expect(store.moving).toBeNull()
    expect(names(store.visibleChanges)).toEqual(['a', 'b'])
  })

  it('底層真實資料先落地含剛停放的卡片時，visibleParked 不與合成卡重複', async () => {
    serverSays([active('a'), active('b')])
    const store = useChangesStore()
    await store.load()

    // 模擬 load() 的 Promise.all 中 loadParked 先落地、listChanges 還沒落地的空窗：
    // parked.value 已經是含 a 的真實資料，但 moving 尚未撤除
    store.moving = { name: 'a', direction: 'park', card: card('a') }
    store.parked = [parkedItem('a')]

    expect(names(store.visibleParked)).toEqual(['a'])
  })

  it('unpark 方向對稱：changes.value 先落地含剛取消停放的卡片時，visibleChanges 不重複', async () => {
    serverSays([active('a')], [parkedItem('b')])
    const store = useChangesStore()
    await store.load()

    // 模擬 changes.value 先落地含 b（真實 unpark 結果），但 moving 尚未撤除
    store.moving = { name: 'b', direction: 'unpark', card: card('b') }
    store.changes = [active('a'), active('b')]

    expect(names(store.visibleChanges)).toEqual(['b', 'a'])
  })

  it('loadSilently 搶號使 load() 的 listChanges 結果被丟棄時，moving 要等底層資料真的落地才撤除', async () => {
    serverSays([active('a'), active('b')])
    const store = useChangesStore()
    await store.load()

    gateway.parkChange.mockResolvedValue({ ok: true })
    // parked 這一側幾乎總是先落地（loadParked 用 generation 守門，不受 loadSeq 搶號影響）
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [parkedItem('a')] })

    const stuck = makeDeferred<Awaited<ReturnType<typeof gateway.listChanges>>>()
    gateway.listChanges
      // call A：load() 自己發出的那次，稍後因搶號被丟棄，內容其實不重要
      .mockResolvedValueOnce({ ok: true, targetPath: '/p', changes: [active('a'), active('b')] })
      // call B：loadSilently 搶號後發出的那次，卡住不落地，方便觀察空窗期
      .mockReturnValueOnce(stuck.promise)

    const running = store.park('a')
    await Promise.resolve() // 讓 park 內部的 load() 起跑，同步發出 call A 與 loadParked
    const silentRun = store.loadSilently() // 搶號，發出 call B（卡住）

    await running

    // call A 被丟棄、call B 還卡著：changes.value 仍是搬移前的舊資料，
    // 但 moving 不能提前撤除——撤了就會讓過期的舊資料露出（卡片在 Active 復活）
    expect(names(store.changes)).toEqual(['a', 'b'])
    expect(store.moving).toMatchObject({ name: 'a', direction: 'park', card: card('a') })
    expect(names(store.visibleChanges)).toEqual(['b'])

    // 底層真實資料落地：loadSilently 的回應反映搬移結果，moving 這時才可以撤除
    stuck.resolve({ ok: true, targetPath: '/p', changes: [active('b')] })
    await silentRun

    expect(store.moving).toBeNull()
    expect(names(store.visibleChanges)).toEqual(['b'])
    expect(names(store.visibleParked)).toEqual(['a'])
  })
})

const messages = () => useChangesStore().toasts.map(toast => toast.message)

describe('提示停留多久', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('同來源的成功提示原地換掉文字，重新計時', () => {
    const store = useChangesStore()
    store.notifySuccess('Pushed to origin/main', 'push')
    store.notify('Failed.')
    const { id } = store.toasts[0]!

    vi.advanceTimersByTime(4000)
    store.notifySuccess('add-report pushed', 'push')
    expect(messages()).toEqual(['add-report pushed', 'Failed.'])
    expect(store.toasts[0]!.id).toBe(id)

    vi.advanceTimersByTime(5999)
    expect(messages()).toEqual(['add-report pushed'])
    vi.advanceTimersByTime(1)
    expect(messages()).toEqual([])
  })

  it('成功提示換掉同來源的失敗提示，其他提示不動', () => {
    const store = useChangesStore()
    store.notify('Push failed', undefined, 'push')
    store.notify('Merge failed', undefined, 'merge')

    store.notifySuccess('add-report pushed', 'push')
    expect(messages()).toEqual(['Merge failed', 'add-report pushed'])
  })

  it('沒附原因的 6 秒後消失', () => {
    const store = useChangesStore()
    store.notify('Failed.')
    store.notifyInfo('Info.')

    vi.advanceTimersByTime(5999)
    expect(messages()).toEqual(['Failed.', 'Info.'])
    vi.advanceTimersByTime(1)
    expect(messages()).toEqual([])
  })

  it('有附原因的 60 秒後仍在', () => {
    const store = useChangesStore()
    store.notify('Failed.', 'exit code 1')

    vi.advanceTimersByTime(60_000)
    expect(messages()).toEqual(['Failed.'])
  })

  it('暫停期間不消失，放開後重新計 6 秒', () => {
    const store = useChangesStore()
    store.notify('a')
    vi.advanceTimersByTime(3000)
    store.holdToasts()
    store.notify('added while held')

    vi.advanceTimersByTime(10_000)
    expect(messages()).toEqual(['a', 'added while held'])

    store.releaseToasts()
    vi.advanceTimersByTime(5999)
    expect(messages()).toEqual(['a', 'added while held'])
    vi.advanceTimersByTime(1)
    expect(messages()).toEqual([])
  })

  it('沒有暫停時呼叫放開，不重新計時', () => {
    const store = useChangesStore()
    store.notify('a')
    vi.advanceTimersByTime(3000)
    store.releaseToasts()

    vi.advanceTimersByTime(3000)
    expect(messages()).toEqual([])
  })

  it('手動關閉只影響那一則', () => {
    const store = useChangesStore()
    store.notify('a')
    store.notify('b')
    store.dismissToast(store.toasts[0]!.id)

    expect(messages()).toEqual(['b'])
    expect(vi.getTimerCount()).toBe(1)
  })
})

describe('提示的取代、上限與收掉', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
  })

  const refreshFailsWith = (detail: string) => gateway.listChanges.mockResolvedValue({
    ok: false,
    targetPath: '/p',
    error: { kind: 'call-failed', message: 'x', detail },
  })

  async function loaded(changes = [active('add-login'), active('fix-header')], items: ParkedSummary[] = []) {
    serverSays(changes, items)
    const store = useChangesStore()
    await store.load()
    return store
  }

  it('重新整理連續失敗兩次只有一則，原因是第二次的', async () => {
    const store = await loaded()
    refreshFailsWith('first')
    await store.load()
    refreshFailsWith('second')
    await store.load()

    expect(store.toasts.map(toast => [toast.message, toast.detail])).toEqual([['Refresh failed.', 'second']])
  })

  it('第四則擠掉最舊的', () => {
    const store = useChangesStore()
    for (const message of ['a', 'b', 'c', 'd'])
      store.notify(message, 'why')

    expect(messages()).toEqual(['b', 'c', 'd'])
  })

  it.each(['load', 'loadSilently'] as const)('%s 成功後 Refresh failed. 消失', async (method) => {
    const store = await loaded()
    refreshFailsWith('why')
    await store.load()
    store.notify('other', 'why')

    serverSays([active('add-login')])
    await store[method]()

    expect(messages()).toEqual(['other'])
  })

  it('別的 change Park 成功，add-login 的失敗仍在', async () => {
    const store = await loaded()
    gateway.parkChange.mockResolvedValueOnce({ ok: false, message: 'Could not park this change.', detail: 'why' })
    await store.park('add-login')
    gateway.parkChange.mockResolvedValueOnce({ ok: true })
    await store.park('fix-header')

    expect(messages()).toEqual(['Could not park this change.'])
  })

  it('同一筆 Restore 成功後失敗提示消失', async () => {
    const store = await loaded([], [parkedItem('add-login')])
    gateway.unparkChange.mockResolvedValueOnce({ ok: false, message: 'Could not restore this change.', detail: 'why' })
    await store.unpark('add-login')
    expect(messages()).toEqual(['Could not restore this change.'])

    gateway.unparkChange.mockResolvedValueOnce({ ok: true })
    await store.unpark('add-login')
    expect(messages()).toEqual([])
  })
})

describe('第一次載入失敗', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
  })

  const failure = { ok: false, targetPath: '/p', error: { kind: 'call-failed', message: 'x', detail: 'why' } }

  it('清單是空的：只設 blockingError，不發提示', async () => {
    serverSays([])
    gateway.listChanges.mockResolvedValue(failure)
    const store = useChangesStore()
    await store.load()

    expect(store.blockingError).toEqual(failure.error)
    expect(store.toasts).toEqual([])
  })

  it('清單有內容：保留清單並發一則提示', async () => {
    serverSays([active('a')])
    const store = useChangesStore()
    await store.load()
    gateway.listChanges.mockResolvedValue(failure)
    await store.load()

    expect(names(store.changes)).toEqual(['a'])
    expect(store.blockingError).toBeNull()
    expect(messages()).toEqual(['Refresh failed.'])
  })

  it('只有 Parked 有內容時重新整理失敗：保留 Parked 並發一則提示', async () => {
    serverSays([], [parkedItem('a'), parkedItem('b')])
    const store = useChangesStore()
    await store.load()
    gateway.listChanges.mockResolvedValue(failure)
    await store.load()

    expect(names(store.visibleParked)).toEqual(['a', 'b'])
    expect(store.blockingError).toBeNull()
    expect(messages()).toEqual(['Refresh failed.'])
  })

  it('首載時 Parked 先到、change 清單才失敗：只設 blockingError，重試又失敗仍不發提示', async () => {
    serverSays([], [parkedItem('a')])
    const stuck = makeDeferred<typeof failure>()
    gateway.listChanges.mockReturnValueOnce(stuck.promise).mockResolvedValue(failure)
    const store = useChangesStore()
    const first = store.load()
    await vi.waitFor(() => expect(names(store.parked)).toEqual(['a']))
    stuck.resolve(failure)
    await first

    expect(store.blockingError).toEqual(failure.error)
    expect(store.toasts).toEqual([])

    await store.load()

    expect(store.blockingError).toEqual(failure.error)
    expect(store.toasts).toEqual([])
  })
})

describe('提示的取代、順序與計時器清理', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('同一句話再出現：只剩一則、移到最下面、6 秒重新起算', () => {
    const store = useChangesStore()
    store.notify('Could not open this link.')
    store.notify('b', 'why')
    vi.advanceTimersByTime(4000)
    store.notify('Could not open this link.')

    expect(messages()).toEqual(['b', 'Could not open this link.'])
    vi.advanceTimersByTime(5999)
    expect(messages()).toEqual(['b', 'Could not open this link.'])
    vi.advanceTimersByTime(1)
    expect(messages()).toEqual(['b'])
  })

  it('已有三則時重複其中一則，不擠掉別則', () => {
    const store = useChangesStore()
    for (const message of ['a', 'b', 'c', 'b'])
      store.notify(message, 'why')

    expect(messages()).toEqual(['a', 'c', 'b'])
  })

  it('被擠掉與被清掉的提示不留計時器', () => {
    const store = useChangesStore()
    for (const message of ['a', 'b', 'c', 'd'])
      store.notify(message)

    expect(vi.getTimerCount()).toBe(3)
    store.clearToasts()
    expect([messages(), vi.getTimerCount()]).toEqual([[], 0])
  })

  it('重複暫停後放開一次就恢復；有附原因的放開後仍不計時', () => {
    const store = useChangesStore()
    store.notify('plain')
    store.notify('with reason', 'why')
    store.holdToasts()
    store.holdToasts()
    store.releaseToasts()

    vi.advanceTimersByTime(60_000)
    expect(messages()).toEqual(['with reason'])
  })

  it('兩個 change 的 Park 失敗文字相同，兩則都留著；同一個再失敗一次只換掉它自己的', async () => {
    serverSays([active('add-login'), active('fix-header')])
    const store = useChangesStore()
    await store.load()
    const fail = async (name: string, detail: string) => {
      gateway.parkChange.mockResolvedValueOnce({ ok: false, message: 'Could not park this change.', detail })
      await store.park(name)
    }

    await fail('add-login', 'first')
    await fail('fix-header', 'other')
    await fail('add-login', 'second')
    vi.advanceTimersByTime(60_000)

    expect(store.toasts.map(toast => toast.detail)).toEqual(['other', 'second'])
  })

  it('同一筆 Park 再試一次成功，失敗提示消失', async () => {
    serverSays([active('add-login')])
    const store = useChangesStore()
    await store.load()
    gateway.parkChange.mockResolvedValueOnce({ ok: false, message: 'Could not park this change.', detail: 'why' })
    await store.park('add-login')
    expect(messages()).toEqual(['Could not park this change.'])

    gateway.parkChange.mockResolvedValueOnce({ ok: true })
    await store.park('add-login')
    expect(messages()).toEqual([])
  })

  it('自動重載失敗：不收掉、不新增、原因維持原本那次', async () => {
    serverSays([active('a')])
    const store = useChangesStore()
    await store.load()
    const failure = (detail: string) => ({ ok: false, targetPath: '/p', error: { kind: 'call-failed', message: 'x', detail } })
    gateway.listChanges.mockResolvedValue(failure('manual'))
    await store.load()
    gateway.listChanges.mockResolvedValue(failure('silent'))
    await store.loadSilently()

    expect(store.toasts.map(toast => toast.detail)).toEqual(['manual'])
  })

  it('首載失敗後按重試又失敗，仍然不發提示', async () => {
    serverSays([])
    gateway.listChanges.mockResolvedValue({ ok: false, targetPath: '/p', error: { kind: 'call-failed', message: 'x', detail: 'why' } })
    const store = useChangesStore()
    await store.load()
    await store.load()

    expect(store.blockingError?.kind).toBe('call-failed')
    expect(messages()).toEqual([])
  })
})

describe('自動更新有沒有接上', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function watcherSays(...answers: (boolean | null)[]): void {
    for (const watching of answers)
      gateway.getDiagnostics.mockResolvedValueOnce(watching === null ? null : { watching })
  }

  async function check(store: ReturnType<typeof useChangesStore>, ...answers: (boolean | null)[]): Promise<void> {
    watcherSays(...answers)
    const running = store.checkLive()
    await vi.advanceTimersByTimeAsync(1500)
    await running
  }

  it('一開始就接上：只問一次', async () => {
    const store = useChangesStore()
    expect(store.live).toBe(true)
    await check(store, true)

    expect(store.live).toBe(true)
    expect(gateway.getDiagnostics).toHaveBeenCalledTimes(1)
  })

  it('第一次沒接上、1.5 秒後接上：全程為 true', async () => {
    const store = useChangesStore()
    const seen: boolean[] = []
    watch(() => store.live, value => seen.push(value), { flush: 'sync' })
    watcherSays(false, true)
    const running = store.checkLive()

    await vi.advanceTimersByTimeAsync(1499)
    expect(gateway.getDiagnostics).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await running

    expect(gateway.getDiagnostics).toHaveBeenCalledTimes(2)
    expect(store.live).toBe(true)
    expect(seen).toEqual([])
  })

  it('兩次都沒接上才為 false，之後接上會恢復', async () => {
    const store = useChangesStore()
    watcherSays(false, false)
    const running = store.checkLive()
    await vi.advanceTimersByTimeAsync(1499)
    expect(store.live).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    await running
    expect(store.live).toBe(false)

    await check(store, true)
    expect(store.live).toBe(true)
  })

  it('取不到診斷：維持原值，不論原本是哪一種、也不論是第幾次取不到', async () => {
    const store = useChangesStore()
    await check(store, null)
    expect(store.live).toBe(true)
    await check(store, false, null)
    expect(store.live).toBe(true)

    await check(store, false, false)
    await check(store, null)
    expect(store.live).toBe(false)
    await check(store, false, null)
    expect(store.live).toBe(false)
  })

  it('問診斷時直接丟錯：維持原值，不往外丟', async () => {
    const store = useChangesStore()
    gateway.getDiagnostics.mockRejectedValue(new Error('no access'))
    await expect(store.checkLive()).resolves.toBeUndefined()
    expect(store.live).toBe(true)
  })

  it('沒有專案時沒有東西可以監看：不算沒接上', async () => {
    const store = useChangesStore()
    gateway.getDiagnostics.mockResolvedValue({ watching: false, projectPath: null })
    await store.checkLive()
    expect(store.live).toBe(true)
    expect(gateway.getDiagnostics).toHaveBeenCalledTimes(1)
  })

  it('等待期間換了專案：作廢，不再問第二次', async () => {
    const store = useChangesStore()
    watcherSays(false, false)
    const running = store.checkLive()
    await vi.advanceTimersByTimeAsync(1000)
    store.invalidate()
    await vi.advanceTimersByTimeAsync(500)
    await running

    expect(store.live).toBe(true)
    expect(gateway.getDiagnostics).toHaveBeenCalledTimes(1)
  })

  it('第二次的回答在換專案之後才到：不採用', async () => {
    const store = useChangesStore()
    const late = makeDeferred<{ watching: boolean }>()
    gateway.getDiagnostics.mockResolvedValueOnce({ watching: false }).mockReturnValueOnce(late.promise)
    const running = store.checkLive()
    await vi.advanceTimersByTimeAsync(1500)
    store.invalidate()
    late.resolve({ watching: false })
    await running

    expect(store.live).toBe(true)
  })

  it('第一次的回答在換專案之後才到：不採用', async () => {
    const store = useChangesStore()
    const late = makeDeferred<{ watching: boolean }>()
    gateway.getDiagnostics.mockReturnValueOnce(late.promise).mockResolvedValue({ watching: false })
    const running = store.checkLive()
    store.invalidate()
    late.resolve({ watching: false })
    await vi.advanceTimersByTimeAsync(1500)
    await running

    expect(store.live).toBe(true)
  })

  it('換專案：前一個專案的「沒接上」不帶過去', async () => {
    const store = useChangesStore()
    await check(store, false, false)
    expect(store.live).toBe(false)

    store.invalidate()
    expect(store.live).toBe(true)
  })
})

describe('先行顯示的 Parked 那一筆', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
  })

  it('搬移中還不知道分段：currentSection 為 null，原有的那一筆分段不受影響', async () => {
    const store = useChangesStore()
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/repo', changes: [active('a')] })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [{ ...parkedItem('old'), currentSection: '前端' }] })
    await store.load()
    const pending = makeDeferred<ParkActionResult>()
    gateway.parkChange.mockReturnValueOnce(pending.promise)
    const running = store.park('a')

    expect(store.visibleParked.map(item => [item.name, item.currentSection]))
      .toEqual([['a', null], ['old', '前端']])

    pending.resolve({ ok: false, message: 'x' })
    await running
  })
})

describe('還沒推的封存', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  function gitSays(openArchives: GitOpenArchive[] | null): GitStateResult {
    return { kind: 'ready', state: { openArchives } } as GitStateResult
  }

  function listed(...entries: [string, number | null][]): ArchivedListResult {
    return {
      ok: true,
      targetPath: '/p',
      items: entries.map(([dir, lastModified]) => ({ dir, name: dir, archivedAt: null, completedTasks: 1, totalTasks: 1, status: 'complete', lastModified })),
    }
  }

  const open = (...dirs: string[]): GitOpenArchive[] => dirs.map(dir => ({ dir, stage: 'uncommitted' }))

  it('只留 git 列出的，帶上階段，最近修改的在前', async () => {
    const store = useChangesStore()
    gateway.listArchived.mockResolvedValue(listed(['a', 1], ['b', 2], ['old', 3]))

    await store.loadArchived(gitSays([{ dir: 'a', stage: 'unpushed' }, { dir: 'b', stage: 'uncommitted' }]))

    expect(store.archived.map(item => [item.dir, item.stage])).toEqual([['b', 'uncommitted'], ['a', 'unpushed']])
  })

  it.each<[string, GitStateResult | null]>([
    ['沒有還沒推的', gitSays([])],
    ['git 還沒讀到', null],
    ['git 沒讀到封存', gitSays(null)],
    ['git 讀取失敗', { kind: 'read-failed', output: '' }],
    ['不是 repo', { kind: 'not-a-repo' }],
  ])('%s：不呼叫 listArchived', async (_, state) => {
    await useChangesStore().loadArchived(state)

    expect(gateway.listArchived).not.toHaveBeenCalled()
  })

  it('版本低於 1.14：沒有還沒推的封存', async () => {
    const store = useChangesStore()
    gateway.listArchived.mockResolvedValueOnce(listed(['a', 1]))
    await store.loadArchived(gitSays(open('a')))
    gateway.listArchived.mockResolvedValue({ ok: false, targetPath: '/p', error: { kind: 'cli-outdated', message: 'x' } })

    await store.loadArchived(gitSays(open('a')))

    expect(store.archived).toEqual([])
  })

  it('這次讀取失敗（git 或 CLI）保留上一次', async () => {
    const store = useChangesStore()
    gateway.listArchived.mockResolvedValueOnce(listed(['a', 1]))
    await store.loadArchived(gitSays(open('a')))

    gateway.listArchived.mockResolvedValueOnce({ ok: false, targetPath: '/p', error: { kind: 'call-failed', message: 'x' } })
    await store.loadArchived(gitSays(open('a')))
    await store.loadArchived(gitSays(null))
    await store.loadArchived({ kind: 'read-failed', output: '' })

    expect(names(store.archived)).toEqual(['a'])
  })

  it.each<[string, GitStateResult]>([
    ['不是 git repo', { kind: 'not-a-repo' }],
    ['沒有安裝 git', { kind: 'not-installed' }],
  ])('%s：先前讀到的清掉', async (_, state) => {
    const store = useChangesStore()
    gateway.listArchived.mockResolvedValue(listed(['a', 1]))
    await store.loadArchived(gitSays(open('a')))

    await store.loadArchived(state)

    expect(store.archived).toEqual([])
  })

  it('commit 之後階段改為還沒推；推送後 3 筆一起消失', async () => {
    const store = useChangesStore()
    gateway.listArchived.mockResolvedValue(listed(['a', 3], ['b', 2], ['c', 1]))
    await store.loadArchived(gitSays(open('a', 'b', 'c')))
    expect(store.archived.map(item => item.stage)).toEqual(['uncommitted', 'uncommitted', 'uncommitted'])

    await store.loadArchived(gitSays(['a', 'b', 'c'].map(dir => ({ dir, stage: 'unpushed' }))))
    expect(store.archived.map(item => [item.dir, item.stage])).toEqual([['a', 'unpushed'], ['b', 'unpushed'], ['c', 'unpushed']])

    await store.loadArchived(gitSays([]))
    expect(store.archived).toEqual([])
  })

  it('還沒推的封存不算進進行中的清單與數量', async () => {
    const store = useChangesStore()
    serverSays([active('x')])
    await store.load()
    gateway.listArchived.mockResolvedValue(listed(['a', 1]))

    await store.loadArchived(gitSays(open('a')))

    expect(names(store.archived)).toEqual(['a'])
    expect(names(store.changes)).toEqual(['x'])
    expect(names(store.visibleChanges)).toEqual(['x'])
    expect(store.activeCount).toBe(1)
  })

  it('切換專案時前一個專案的封存立刻清掉', async () => {
    const store = useChangesStore()
    gateway.listArchived.mockResolvedValue(listed(['a', 1]))
    await store.loadArchived(gitSays(open('a')))

    store.invalidate()

    expect(store.archived).toEqual([])
  })

  it('推送後清空，先前還在飛的讀取不會把它寫回來', async () => {
    const store = useChangesStore()
    gateway.listArchived.mockResolvedValueOnce(listed(['a', 1]))
    await store.loadArchived(gitSays(open('a')))
    const slow = makeDeferred<ArchivedListResult>()
    gateway.listArchived.mockReturnValueOnce(slow.promise)
    const running = store.loadArchived(gitSays(open('a')))

    await store.loadArchived(gitSays([]))
    slow.resolve(listed(['a', 1]))
    await running

    expect(store.archived).toEqual([])
  })

  it('兩次讀取的回應順序相反時以後發的為準', async () => {
    const store = useChangesStore()
    const slow = makeDeferred<ArchivedListResult>()
    gateway.listArchived.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(listed(['a', 1], ['b', 2]))
    const first = store.loadArchived(gitSays(open('a')))

    await store.loadArchived(gitSays(open('a', 'b')))
    slow.resolve(listed(['a', 1]))
    await first

    expect(names(store.archived)).toEqual(['b', 'a'])
  })

  it('清單還沒回來又讀了一次 git：先回來的照樣寫入，檔案一直在寫也等得到', async () => {
    const store = useChangesStore()
    const [first, second] = [makeDeferred<ArchivedListResult>(), makeDeferred<ArchivedListResult>()]
    gateway.listArchived.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const running = [store.loadArchived(gitSays(open('a'))), store.loadArchived(gitSays(open('a')))]

    first.resolve(listed(['a', 1]))
    await running[0]
    expect(names(store.archived)).toEqual(['a'])

    second.resolve(listed(['a', 2]))
    await running[1]
    expect(store.archived[0]!.lastModified).toBe(2)
  })

  it('同一份 git 狀態的讀取還沒回來時不再呼叫一次', async () => {
    const store = useChangesStore()
    gateway.listArchived.mockResolvedValue(listed(['a', 1]))
    const state = gitSays(open('a'))

    await Promise.all([store.loadArchived(state), store.loadArchived(state)])

    expect(gateway.listArchived).toHaveBeenCalledTimes(1)
  })

  it('切換專案後晚到的結果被丟掉', async () => {
    const store = useChangesStore()
    const slow = makeDeferred<ArchivedListResult>()
    gateway.listArchived.mockReturnValueOnce(slow.promise)
    const running = store.loadArchived(gitSays(open('a')))

    store.invalidate()
    slow.resolve(listed(['a', 1]))
    await running

    expect(store.archived).toEqual([])
  })
})
