// @vitest-environment jsdom
import type { ChangeSummary, ParkedSummary } from '../api'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import ChangeRow from './ChangeRow.vue'

const gateway = vi.hoisted(() => ({ parkChange: vi.fn(), listChanges: vi.fn(), listParked: vi.fn() }))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)

const DAY = 24 * 60 * 60_000

function activeChange(lastModified: number): ChangeSummary {
  return { name: 'a', completedTasks: 1, totalTasks: 2, status: 'in-progress', lastModified, createdAt: null, summary: '' }
}

function parkedChange(parkedAt: number): ParkedSummary {
  return { name: 'p', completedTasks: 0, totalTasks: 0, status: 'no-tasks', parkedAt, createdAt: null, summary: '' }
}

describe('changeRow 時間欄位隨時間更新', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('active 卡昨日 18:38 的時刻，跨過午夜後一分鐘內改為相對寫法', async () => {
    vi.setSystemTime(new Date(2026, 5, 10, 23, 59, 30))
    const wrapper = mount(ChangeRow, { props: { change: activeChange(new Date(2026, 5, 10, 18, 38).getTime()) } })
    await nextTick()
    expect(wrapper.find('time').text()).toBe('18:38')

    vi.setSystemTime(new Date(2026, 5, 11, 0, 1, 0))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(wrapper.find('time').text()).toBe('5h ago')
  })

  it('parked 卡 11 天前，滿 12 天後一分鐘內改為 parked 12d ago', async () => {
    const parkedAt = new Date(2026, 5, 1, 12, 0).getTime()
    vi.setSystemTime(parkedAt + 11 * DAY + 60_000)
    const wrapper = mount(ChangeRow, { props: { change: parkedChange(parkedAt) } })
    await nextTick()
    expect(wrapper.find('time').text()).toBe('parked 11d ago')

    vi.setSystemTime(parkedAt + 12 * DAY + 1000)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(wrapper.find('time').text()).toBe('parked 12d ago')
  })
  it('跨日後的分鐘數每過一分鐘遞增，title 的完整時刻不變', async () => {
    const t = new Date(2026, 5, 10, 23, 58).getTime()
    vi.setSystemTime(new Date(2026, 5, 11, 0, 1, 0))
    const wrapper = mount(ChangeRow, { props: { change: activeChange(t) } })
    await nextTick()
    const title = wrapper.find('time').attributes('title')
    expect(wrapper.find('time').text()).toBe('3m ago')

    // 推進假時鐘本身就會讓 Date.now() 前進，不需再 setSystemTime
    await vi.advanceTimersByTimeAsync(60_000)
    expect(wrapper.find('time').text()).toBe('4m ago')

    await vi.advanceTimersByTimeAsync(60_000)
    expect(wrapper.find('time').text()).toBe('5m ago')
    expect(wrapper.find('time').attributes('title')).toBe(title)
  })

  it('視窗切回可見時立即重算，且每張卡片都更新（不等例行計時）', async () => {
    vi.setSystemTime(new Date(2026, 5, 10, 23, 59, 30))
    const a = mount(ChangeRow, { props: { change: activeChange(new Date(2026, 5, 10, 18, 38).getTime()) } })
    const b = mount(ChangeRow, { props: { change: activeChange(new Date(2026, 5, 10, 19, 38).getTime()) } })
    await nextTick()
    expect(a.find('time').text()).toBe('18:38')
    expect(b.find('time').text()).toBe('19:38')

    vi.setSystemTime(new Date(2026, 5, 11, 0, 1, 0))
    await vi.advanceTimersByTimeAsync(1000)
    expect(a.find('time').text()).toBe('18:38')
    document.dispatchEvent(new Event('visibilitychange'))
    await nextTick()
    expect(a.find('time').text()).toBe('5h ago')
    expect(b.find('time').text()).toBe('4h ago')
  })
})

function named(name: string, completedTasks: number, totalTasks: number, summary = ''): ChangeSummary {
  const status = totalTasks === 0 ? 'no-tasks' : completedTasks === totalTasks ? 'complete' : 'in-progress'
  return { name, completedTasks, totalTasks, status, lastModified: Date.now(), createdAt: null, summary }
}

function asParked({ lastModified, ...rest }: ChangeSummary): ParkedSummary {
  return { ...rest, parkedAt: lastModified }
}

function numberOf(wrapper: ReturnType<typeof mount>, text: string) {
  return wrapper.findAll('span').filter(el => el.text() === text).at(-1)!
}

describe('changeRow 的內容', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('有摘要時多一行；沒有摘要時只有名稱那一行；active 與 parked 相同', () => {
    for (const convert of [(c: ChangeSummary) => c, asParked]) {
      expect(mount(ChangeRow, { props: { change: convert(named('a', 1, 2, 'Because.')) } }).get('p').text()).toBe('Because.')
      expect(mount(ChangeRow, { props: { change: convert(named('a', 1, 2)) } }).find('p').exists()).toBe(false)
    }
  })

  it('做到一半：扇形圖示與 n/m，沒有進度條', () => {
    const wrapper = mount(ChangeRow, { props: { change: named('a', 2, 4) } })
    expect(wrapper.get('svg').attributes('data-shape')).toBe('part')
    expect(numberOf(wrapper, '2/4').classes()).toContain('text-text-2')
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
  })

  it('做完：綠色打勾，n/m 為綠色', () => {
    const wrapper = mount(ChangeRow, { props: { change: named('a', 4, 4) } })
    expect(wrapper.get('svg').attributes('data-shape')).toBe('done')
    expect(numberOf(wrapper, '4/4').classes()).toContain('text-done')
  })

  it('沒有任務：虛線圓與 No tasks', () => {
    const wrapper = mount(ChangeRow, { props: { change: named('a', 0, 0) } })
    expect(wrapper.get('svg').attributes('data-shape')).toBe('empty')
    expect(wrapper.text()).toContain('No tasks')
    expect(wrapper.text()).not.toMatch(/\d\/\d/)
  })

  it.each([[2, 4, 'text-ring-muted'], [4, 4, 'text-ring-done-old']])('parked %i/%i：圖示與 n/m 都是灰色', (done, total, tone) => {
    const wrapper = mount(ChangeRow, { props: { change: asParked(named('a', done, total)) } })
    expect(wrapper.get('svg').classes()).toContain(tone)
    expect(numberOf(wrapper, `${done}/${total}`).classes()).toContain('text-text-2')
  })
})

async function drag(target: Element, type: string, x = 0, y = 0) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  target.dispatchEvent(event)
  await nextTick()
}

describe('changeRow 的點擊與拖曳', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
    useChangesStore().parkAvailable = true
    Element.prototype.setPointerCapture = vi.fn()
    Element.prototype.releasePointerCapture = vi.fn()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  function mountRow(change: ChangeSummary | ParkedSummary = named('a', 1, 2)) {
    const show = vi.spyOn(useDetailStore(), 'show').mockResolvedValue()
    const wrapper = mount(ChangeRow, { props: { change }, attachTo: document.body })
    return { wrapper, show, row: wrapper.get('article') }
  }

  it('點擊、Enter、空白鍵打開詳情', async () => {
    const { row, show } = mountRow()
    await row.trigger('click')
    await row.trigger('keydown', { key: 'Enter' })
    await row.trigger('keydown', { key: ' ' })
    expect(show.mock.calls).toEqual([['a', false], ['a', false], ['a', false]])
  })

  it('移動沒超過 5px 就放開是點擊，不是拖曳', async () => {
    const { wrapper, row, show } = mountRow()
    await drag(row.element, 'pointerdown')
    await drag(row.element, 'pointermove', 3, 3)
    await drag(row.element, 'pointerup', 3, 3)
    await row.trigger('click')
    expect(wrapper.emitted('dragStart')).toBeUndefined()
    expect(show).toHaveBeenCalledTimes(1)
  })

  it('拖曳時跟著指標走、原位留下同高的凹槽；放開後不打開詳情，下一次點擊照常', async () => {
    const { wrapper, row, show } = mountRow()
    row.element.getBoundingClientRect = () => ({ height: 67 }) as DOMRect
    await drag(row.element, 'pointerdown')
    await drag(row.element, 'pointermove', 10, 40)
    expect(wrapper.emitted('dragStart')).toEqual([[{ name: 'a', from: 'active' }]])
    expect(row.classes()).toContain('card-dragging')
    expect((row.element as HTMLElement).style.getPropertyValue('translate')).toBe('10px 40px')
    expect(row.element.parentElement!.style.height).toBe('67px')

    await drag(row.element, 'pointerup', 10, 40)
    await row.trigger('click')
    expect(wrapper.emitted('dragEnd')).toEqual([[{ x: 10, y: 40 }]])
    expect(show).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(300)
    expect(row.classes()).not.toContain('card-dragging')
    await row.trigger('click')
    expect(show).toHaveBeenCalledTimes(1)
  })

  it('從動作按鈕按下不會拖曳；在別處放手之後，動作按鈕與鍵盤仍然有作用', async () => {
    const { wrapper, row, show } = mountRow()
    const park = vi.spyOn(useChangesStore(), 'park').mockResolvedValue()
    const button = wrapper.get('button[aria-label="Park this change"]')
    await drag(button.element, 'pointerdown')
    await drag(row.element, 'pointermove', 30, 30)
    expect(wrapper.emitted('dragStart')).toBeUndefined()

    await drag(row.element, 'pointerdown')
    await drag(row.element, 'pointermove', 30, 30)
    await drag(row.element, 'pointerup', 30, 30)
    await button.trigger('click')
    expect(park).toHaveBeenCalledWith('a')
    await row.trigger('keydown', { key: 'Enter' })
    expect(show).toHaveBeenCalledTimes(1)
  })
})

describe('changeRow 與詳情、時間欄位', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 5, 22, 18, 0))
    useChangesStore().parkAvailable = true
  })
  afterEach(() => vi.useRealTimers())

  it.each([
    [new Date(2026, 5, 1, 12, 0), 'parked 3w ago'],
    [new Date(2026, 5, 20, 12, 0), 'parked 2d ago'],
    [new Date(2026, 5, 22, 14, 22), 'parked 14:22'],
    [new Date(2026, 5, 22, 19, 30), 'parked 19:30'],
  ])('parked 顯示停放時點：%s', async (at, label) => {
    const wrapper = mount(ChangeRow, { props: { change: parkedChange(at.getTime()) } })
    await nextTick()
    expect(wrapper.get('time').text()).toBe(label)
  })

  it('不顯示建立時刻：有建立時刻時仍只有一個時間', async () => {
    const change = { ...activeChange(new Date(2026, 5, 22, 16, 38).getTime()), createdAt: new Date(2026, 0, 2, 3, 4).getTime() }
    const wrapper = mount(ChangeRow, { props: { change } })
    await nextTick()
    expect(wrapper.findAll('time').map(t => t.text())).toEqual(['16:38'])
    expect(wrapper.text()).not.toMatch(/03:04|01-02/)
  })

  it('再點一次目前這一筆會收合；parked 打開的是唯讀詳情', async () => {
    const detail = useDetailStore()
    const show = vi.spyOn(detail, 'show').mockImplementation(async (name, parked = false) => {
      detail.changeName = name
      detail.isParked = parked
    })
    const close = vi.spyOn(detail, 'close')
    const wrapper = mount(ChangeRow, { props: { change: parkedChange(0) } })

    await wrapper.get('article').trigger('click')
    expect(show.mock.calls).toEqual([['p', true]])
    expect(wrapper.get('article').attributes('aria-current')).toBe('true')

    await wrapper.get('article').trigger('click')
    expect(close).toHaveBeenCalledTimes(1)
    expect(wrapper.get('article').attributes('aria-current')).toBeUndefined()
  })

  it('詳情開啟中按目前這一筆的動作按鈕不收合；按鈕上的 Enter 與空白鍵留給按鈕自己', async () => {
    const detail = useDetailStore()
    detail.changeName = 'a'
    const close = vi.spyOn(detail, 'close')
    const show = vi.spyOn(detail, 'show')
    vi.spyOn(useChangesStore(), 'park').mockResolvedValue()
    const wrapper = mount(ChangeRow, { props: { change: activeChange(0) } })

    for (const button of wrapper.findAll('button')) {
      await button.trigger('click')
      for (const key of ['Enter', ' ']) {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
        button.element.dispatchEvent(event)
        expect(event.defaultPrevented).toBe(false)
      }
    }
    expect(close).not.toHaveBeenCalled()
    expect(show).not.toHaveBeenCalled()
  })
})

describe('搬移進行中不能再搬另一筆', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    Element.prototype.setPointerCapture = vi.fn()
  })

  async function movingA() {
    const store = useChangesStore()
    const [a, b, c] = [named('a', 1, 2), named('b', 1, 2), asParked(named('c', 1, 2))]
    store.changes = [a!, b!] as ChangeSummary[]
    store.parked = [c!] as ParkedSummary[]
    store.parkAvailable = true
    let finish!: (result: unknown) => void
    gateway.parkChange.mockReturnValue(new Promise(resolve => (finish = resolve)))
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: [b] })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [asParked(a as ChangeSummary), c] })

    const rows = [b!, c!].map(change => mount(ChangeRow, { props: { change }, attachTo: document.body }))
    const self = mount(ChangeRow, { props: { change: asParked(a as ChangeSummary) }, attachTo: document.body })
    const moving = store.park('a')
    await nextTick()
    return { store, rows, self, finish: async (result: unknown) => {
      finish(result)
      await moving
      await flushPromises()
    } }
  }

  const action = (wrapper: ReturnType<typeof mount>) => wrapper.findAll('button')[1]!

  it('其他各筆的按鈕停用並寫出正在搬移哪一筆，按下沒有作用；搬移中的那一筆顯示轉圈', async () => {
    const { rows, self } = await movingA()
    for (const row of rows) {
      expect(action(row).attributes('aria-disabled')).toBe('true')
      expect(action(row).attributes('title')).toBe('Wait until a has finished moving')
      expect(action(row).classes()).toContain('cursor-not-allowed')
      await action(row).trigger('click')
    }
    expect(gateway.parkChange).toHaveBeenCalledTimes(1)
    expect(self.find('.animate-spin').exists()).toBe(true)
    expect(action(self).attributes('title')).not.toContain('Wait')
  })

  it('搬移中拖曳任何一筆都不浮起，也不通知清單標示落點', async () => {
    const { rows, self } = await movingA()
    for (const row of [...rows, self]) {
      const article = row.get('article')
      await drag(article.element, 'pointerdown')
      await drag(article.element, 'pointermove', 40, 40)
      expect(row.emitted('dragStart')).toBeUndefined()
      expect(article.classes()).not.toContain('card-dragging')
    }
  })

  it.each([
    ['完成', { ok: true }],
    ['失敗', { ok: false, message: 'nope' }],
  ])('%s後恢復：按鈕可按、可以拖曳', async (_, result) => {
    const { rows, finish } = await movingA()
    await finish(result)
    const [b, c] = rows
    expect(action(b!).attributes('aria-disabled')).toBe('false')
    expect(action(b!).attributes('title')).toBe('Park this change')
    expect(action(c!).attributes('title')).toBe('Restore to openspec/changes')
    await drag(b!.get('article').element, 'pointerdown')
    await drag(b!.get('article').element, 'pointermove', 40, 40)
    expect(b!.emitted('dragStart')).toHaveLength(1)
  })
})

describe('changeRow 可抓取的游標', () => {
  beforeEach(() => setActivePinia(createPinia()))

  async function cursor(change: ChangeSummary | ParkedSummary, state: { parkAvailable: boolean, moving: boolean }) {
    const store = useChangesStore()
    store.parkAvailable = state.parkAvailable
    if (state.moving) {
      gateway.parkChange.mockReturnValue(new Promise(() => {}))
      store.changes = [{ ...activeChange(0), name: 'other' }]
      void store.park('other')
      expect(store.parkPending).toBe('other')
    }
    const wrapper = mount(ChangeRow, { props: { change }, attachTo: document.body })
    const css = await generate(classesIn(wrapper.element))
    const row = wrapper.get('article').element
    expect(resolve(css, row)['user-select']).toBe('none')
    return resolve(css, row).cursor
  }

  it.each([
    ['active', activeChange(0)],
    ['parked', parkedChange(0)],
  ] as const)('%s：能拖時是 grab', async (_, change) => {
    expect(await cursor(change, { parkAvailable: true, moving: false })).toBe('grab')
  })

  it.each([
    ['專案不能 Park', { parkAvailable: false, moving: false }],
    ['有一筆正在搬移', { parkAvailable: true, moving: true }],
  ])('%s：active 與 parked 都沒有', async (_, state) => {
    for (const change of [activeChange(0), parkedChange(0)])
      expect(await cursor(change, state)).toBeUndefined()
  })
})
