// @vitest-environment jsdom
import type { ChangeSummary, ParkedSummary } from '../api'
import type { OpenArchiveSummary } from '../stores/changes'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { normalizeParkedList } from '../api/normalize-parked'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
import { useGitStore } from '../stores/git'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import ChangeSwitcher from './ChangeSwitcher.vue'
import { ready } from './git-fixture'

const gateway = vi.hoisted(() => ({
  getChangeDetail: vi.fn(),
  getParkedDetail: vi.fn(),
  getArchivedDetail: vi.fn(),
  listChanges: vi.fn(),
  listParked: vi.fn(),
  parkChange: vi.fn(),
  unparkChange: vi.fn(),
  getGitState: vi.fn(),
  listArchived: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)

const NOW = new Date(2026, 5, 22, 18, 0).getTime()
const DAY = 24 * 60 * 60_000

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  localStorage.clear()
  gateway.getChangeDetail.mockImplementation(async (name: string) => ({ ok: true, detail: detailOf(name, '## 1. Setup\n- [x] a\n## 2. Build\n- [ ] b\n') }))
  gateway.getParkedDetail.mockImplementation(async (name: string) => ({ ok: true, detail: detailOf(name, '') }))
  useChangesStore().firstLoadPending = false
  useChangesStore().parkAvailable = true
})
afterEach(() => vi.useRealTimers())

function detailOf(name: string, tasks: string) {
  return { name, artifacts: [
    { id: 'proposal', files: [{ path: 'proposal.md', content: '# hi' }] },
    { id: 'tasks', files: tasks ? [{ path: 'tasks.md', content: tasks }] : [] },
  ] }
}

function active(name: string, completedTasks = 1, totalTasks = 2, lastModified = NOW - 2 * DAY): ChangeSummary {
  const status = totalTasks === 0 ? 'no-tasks' : completedTasks === totalTasks ? 'complete' : 'in-progress'
  return { name, completedTasks, totalTasks, status, lastModified, createdAt: null, summary: '' }
}

function parked(name: string, currentSection: string | null = null, parkedAt: number | null = NOW - 9 * DAY): ParkedSummary {
  const { lastModified: _, ...rest } = active(name, 3, 8)
  return { ...rest, parkedAt, currentSection }
}

async function mountWith(changes: ChangeSummary[], parkedItems: ParkedSummary[], viewing: string, viewingParked = false) {
  useChangesStore().changes = changes
  useChangesStore().parked = parkedItems
  await useDetailStore().show(viewing, viewingParked)
  const wrapper = mount(ChangeSwitcher, { attachTo: document.body })
  await nextTick()
  const trigger = () => wrapper.get<HTMLElement>('[aria-expanded]')
  const menu = () => wrapper.find('[aria-label="Switch change"]')
  const rows = () => menu().findAll('.group')
  return {
    wrapper,
    trigger,
    menu,
    rows,
    row: (name: string, at = 0) => rows().filter(row => row.get('button').text().startsWith(name))[at]!,
    open: () => trigger().trigger('click'),
  }
}

const text = (el: { text: () => string }) => el.text().replace(/\s+/g, ' ')
const shapes = (el: { findAll: (s: string) => { attributes: (name: string) => string | undefined }[] }) => el.findAll('svg').map(svg => svg.attributes('data-shape'))

async function pointer(el: Element, type: string, pointerType = 'mouse') {
  const event = new MouseEvent(type, { bubbles: type === 'pointerdown' })
  Object.defineProperty(event, 'pointerType', { value: pointerType })
  el.dispatchEvent(event)
  await nextTick()
}

async function press(key: string, target: EventTarget = document.body) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  await nextTick()
  return event
}

const labelOf = (el: Element) => el.getAttribute('aria-labelledby')!.split(/\s+/).map(id => document.getElementById(id)!.textContent!.trim()).join(' ')

describe('名稱與切換按鈕', () => {
  it('只有 1 筆時沒有按鈕，名稱左邊有它的狀態圖示', async () => {
    const { wrapper } = await mountWith([active('add-report')], [], 'add-report')
    expect(wrapper.find('button').exists()).toBe(false)
    expect(text(wrapper)).toBe('add-report')
    expect(shapes(wrapper)).toEqual(['part'])

    await pointer(wrapper.element, 'pointerenter')
    await vi.advanceTimersByTimeAsync(500)
    expect(wrapper.find('[aria-label="Switch change"]').exists()).toBe(false)
  })

  it.each([
    { title: '只有 1 筆', changes: ['a'] },
    { title: '有切換按鈕', changes: ['a', 'b'] },
  ])('$title：名稱是標題元素，展開狀態仍掛在按鈕上', async ({ changes }) => {
    const { wrapper } = await mountWith(changes.map(name => active(name)), [], 'a')
    const heading = wrapper.get('[title="a"]').element.closest('h1, h2, h3, h4, h5, h6, [role="heading"]')!
    expect(heading).not.toBeNull()
    expect(heading.closest('button')).toBeNull()

    const marked = wrapper.findAll('[aria-expanded], [aria-controls]').map(el => el.element)
    if (changes.length === 1) {
      expect(marked).toEqual([])
      return
    }
    expect(marked.map(el => el.tagName)).toEqual(['BUTTON'])
    expect(heading.contains(marked[0]!)).toBe(true)
    expect(marked[0]!.hasAttribute('aria-expanded') && marked[0]!.hasAttribute('aria-controls')).toBe(true)
  })

  it('3 筆進行中加 1 筆 Parked：3 個狀態圖示與 3，名稱左邊沒有圖示', async () => {
    const { trigger } = await mountWith([active('a'), active('b', 0, 4), active('c', 0, 0)], [parked('p')], 'a')
    expect(shapes(trigger())).toEqual(['part', 'todo', 'empty'])
    expect(text(trigger())).toBe('a3 active')
  })

  it('7 筆進行中：5 個狀態圖示與 7', async () => {
    const seven = Array.from({ length: 7 }, (_, i) => active(`change-${i}`))
    const { trigger } = await mountWith(seven, [], 'change-0')
    expect(shapes(trigger())).toHaveLength(5)
    expect(text(trigger())).toContain('7 active')
  })

  it('1 筆進行中加 2 筆 Parked：名稱左邊有圖示，按鈕寫 2 parked', async () => {
    const { trigger } = await mountWith([active('a')], [parked('p'), parked('q')], 'a')
    expect(shapes(trigger())).toEqual(['part'])
    expect(text(trigger())).toBe('a2 parked')
  })

  it('正在看 Parked：灰色圖示與 Parked 標籤，按鈕寫 1 active；進行中有 2 筆以上時改為圖示', async () => {
    const { trigger } = await mountWith([active('a')], [parked('p')], 'p', true)
    expect(trigger().get('svg').classes()).toContain('text-ring-muted')
    expect(text(trigger())).toBe('pParked1 active')

    useChangesStore().changes = [active('a'), active('b', 2, 2)]
    await nextTick()
    expect(shapes(trigger())).toEqual(['part', 'part', 'done'])
    expect(text(trigger())).toBe('pParked2 active')
  })

  it.each(['p', 'q'])('沒有進行中、有 2 筆 Parked、正在看 %s：按鈕寫 2 parked，不是 0 active', async (name) => {
    const { trigger, open, rows } = await mountWith([], [parked('p'), parked('q')], name, true)
    expect(text(trigger())).toBe(`${name}Parked2 parked`)
    await open()
    expect(rows()).toHaveLength(2)
  })

  it('沒有進行中、只有 1 筆 Parked：沒有按鈕，仍標示 Parked', async () => {
    const { wrapper } = await mountWith([], [parked('p')], 'p', true)
    expect(wrapper.find('button').exists()).toBe(false)
    expect(text(wrapper)).toBe('pParked')
    expect(wrapper.get('svg').classes()).toContain('text-ring-muted')
  })

  it('任務數改變時沿用同一個圖示元素，扇形才補得出間距', async () => {
    const { trigger } = await mountWith([active('a', 3, 8), active('b', 1, 2)], [], 'a')
    const before = trigger().findAll('svg').map(svg => svg.element)
    useChangesStore().changes = [active('a', 4, 8), active('b', 1, 2)]
    await nextTick()
    const after = trigger().findAll('svg').map(svg => svg.element)
    expect(after[0]).toBe(before[0])
    expect(after[1]).toBe(before[1])
  })

  it('名稱保留最後一段，滑鼠停留時顯示全名', async () => {
    const name = 'quarterly-summary-reports-stay-hidden-til-published'
    const { wrapper } = await mountWith([active(name)], [], name)
    const title = wrapper.get(`[title="${name}"]`)
    expect(title.findAll('span').map(span => span.text())).toEqual(['quarterly-summary-reports-stay-hidden-til', '-published'])
  })

  it('別的 change 有更新時只換圖示', async () => {
    const { trigger } = await mountWith([active('a'), active('b', 1, 2)], [], 'a')
    useChangesStore().changes = [active('b', 2, 2), active('a')]
    await nextTick()
    expect(shapes(trigger())).toEqual(['done', 'part'])
    expect(text(trigger())).toContain('a2 active')
  })
})

describe('選單的開合', () => {
  const two = () => mountWith([active('a'), active('b')], [], 'a')

  it('滑鼠停 120ms 展開，更短不展開', async () => {
    const { wrapper, menu, trigger } = await two()
    await pointer(wrapper.element, 'pointerenter')
    await vi.advanceTimersByTimeAsync(119)
    await pointer(wrapper.element, 'pointerleave')
    await vi.advanceTimersByTimeAsync(500)
    expect(menu().exists()).toBe(false)
    expect(trigger().attributes('aria-expanded')).toBe('false')

    await pointer(wrapper.element, 'pointerenter')
    await vi.advanceTimersByTimeAsync(119)
    expect(menu().exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(menu().exists()).toBe(true)
    expect(trigger().attributes('aria-expanded')).toBe('true')
    expect(trigger().attributes('aria-controls')).toBe(menu().attributes('id'))
  })

  it('離開 200ms 收起；200ms 內回來就不收起', async () => {
    const { wrapper, menu } = await two()
    await pointer(wrapper.element, 'pointerenter')
    await vi.advanceTimersByTimeAsync(120)
    await pointer(wrapper.element, 'pointerleave')
    await vi.advanceTimersByTimeAsync(199)
    await pointer(wrapper.element, 'pointerenter')
    await vi.advanceTimersByTimeAsync(500)
    expect(menu().exists()).toBe(true)

    await pointer(wrapper.element, 'pointerleave')
    await vi.advanceTimersByTimeAsync(199)
    expect(menu().exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    expect(menu().exists()).toBe(false)
  })

  it('按鈕與選單之間的空隙也算在選單範圍內', async () => {
    const { wrapper, menu, open } = await two()
    await open()
    const css = await generate(classesIn(wrapper.element))
    const bridge = resolve(css, menu().element, [], 'before')
    expect(bridge).toMatchObject({ position: 'absolute', top: '-8px', height: '8px' })
    expect(resolve(css, menu().element).top).toBe('calc(100% + 6px)')
  })

  it('滑過展開的選單按 Esc 收起，滑鼠沒離開也不會自己再展開', async () => {
    const { wrapper, menu, trigger } = await two()
    await pointer(wrapper.element, 'pointerenter')
    await vi.advanceTimersByTimeAsync(120)
    await press('Escape')
    await vi.advanceTimersByTimeAsync(500)
    expect(menu().exists()).toBe(false)
    expect(document.activeElement).toBe(trigger().element)
  })

  it('按鈕與每一筆都是 Tab 走得到的原生按鈕', async () => {
    const { open, trigger, rows } = await two()
    await open()
    const buttons = [trigger().element, ...rows().flatMap(row => row.findAll('button').map(button => button.element))]
    expect(buttons).toHaveLength(5)
    for (const button of buttons) {
      expect(button.tagName).toBe('BUTTON')
      expect((button as HTMLButtonElement).disabled).toBe(false)
      expect(button.getAttribute('tabindex')).toBeNull()
    }
  })

  it('選單浮在內容上方，高度以視窗扣掉按鈕以上的空間為限並自己捲動', async () => {
    const { wrapper, menu, open } = await two()
    vi.spyOn(wrapper.element, 'getBoundingClientRect').mockReturnValue({ bottom: 58 } as DOMRect)
    await open()
    const list = menu().get<HTMLElement>('div')
    expect(list.element.style.maxHeight).toBe('calc(100vh - 80px)')
    const css = await generate(classesIn(wrapper.element))
    expect(resolve(css, menu().element).position).toBe('absolute')
    expect(resolve(css, list.element)['overflow-y']).toBe('auto')
  })

  it('觸控經過不展開', async () => {
    const { wrapper, menu } = await two()
    await pointer(wrapper.element, 'pointerenter', 'touch')
    await vi.advanceTimersByTimeAsync(500)
    expect(menu().exists()).toBe(false)
  })

  it('按一下固定展開，滑鼠離開也不收起，再按一下收起', async () => {
    const { wrapper, menu, open } = await two()
    await pointer(wrapper.element, 'pointerenter')
    await vi.advanceTimersByTimeAsync(120)
    await open()
    await pointer(wrapper.element, 'pointerleave')
    await vi.advanceTimersByTimeAsync(1000)
    expect(menu().exists()).toBe(true)

    await open()
    expect(menu().exists()).toBe(false)
  })

  it('esc 只收起選單並把焦點還給按鈕，按鍵不再往外傳；沒展開時不攔', async () => {
    const { menu, open, rows, trigger } = await two()
    const outside = vi.fn()
    window.addEventListener('keydown', outside)
    await open()
    rows()[1]!.get('button').element.focus()
    await press('ArrowDown')
    expect(outside).not.toHaveBeenCalled()

    const esc = await press('Escape')
    expect(menu().exists()).toBe(false)
    expect(document.activeElement).toBe(trigger().element)
    expect(esc.defaultPrevented).toBe(true)
    expect(outside).not.toHaveBeenCalled()

    await press('Escape')
    await press('ArrowDown')
    expect(outside).toHaveBeenCalledTimes(2)
    window.removeEventListener('keydown', outside)
  })

  it('settings 開著時 Esc 留給 Settings', async () => {
    const { menu, open } = await two()
    await open()
    useSettingsStore().isOpen = true
    await press('Escape')
    expect(menu().exists()).toBe(true)
  })

  it('點外面收起，點選單裡面不收起', async () => {
    const { menu, open } = await two()
    await open()
    await pointer(menu().get('h2').element, 'pointerdown')
    expect(menu().exists()).toBe(true)
    await pointer(document.body, 'pointerdown')
    expect(menu().exists()).toBe(false)
  })

  it('只剩一筆時收起', async () => {
    const { wrapper, open } = await two()
    await open()
    useChangesStore().changes = [active('a')]
    await nextTick()
    expect(wrapper.find('[aria-label="Switch change"]').exists()).toBe(false)
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('展開途中卸載不會留下計時器', async () => {
    const { wrapper } = await two()
    await pointer(wrapper.element, 'pointerenter')
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(1000)
    expect(document.querySelector('[aria-label="Switch change"]')).toBeNull()
  })
})

describe('選單的內容', () => {
  it('分為 Active 與 Parked 兩組，順序同清單；空的組不顯示', async () => {
    const { menu, open } = await mountWith([active('b'), active('a')], [parked('q'), parked('p')], 'a')
    await open()
    const groups = () => menu().findAll('[aria-labelledby]').map(group => [
      labelOf(group.element),
      ...group.findAll('[title]:not(button)').map(name => name.attributes('title')),
    ])
    expect(groups()).toEqual([['Active', 'b', 'a'], ['Parked', 'q', 'p']])

    useChangesStore().parked = []
    await nextTick()
    expect(groups()).toEqual([['Active', 'b', 'a']])
  })

  it('每一筆：名稱、進度、時間，第二行為狀態與分段；Parked 只寫分段', async () => {
    const { open, row } = await mountWith([
      active('aa', 22, 37, new Date(2026, 5, 22, 16, 38).getTime()),
      active('bb', 0, 0),
      active('cc', 0, 3),
      active('dd', 3, 3),
    ], [parked('pp', 'Wording'), parked('qq', null, null)], 'aa')
    gateway.getChangeDetail.mockResolvedValue({ ok: false, error: { kind: 'call-failed', message: 'x' } })
    await open()
    await flushPromises()

    const cells = (name: string) => [...row(name).get('button').element.children].slice(1).map(el => el.textContent!.trim())
    expect(cells('aa')).toEqual(['aaIn progressBuild', '22/37', '16:38'])
    expect(cells('bb')).toEqual(['bbPlanning', 'No tasks', '2d ago'])
    expect(cells('cc')).toEqual(['ccNot started', '0/3', '2d ago'])
    expect(cells('dd')).toEqual(['ddAll tasks done', '3/3', '2d ago'])
    expect(cells('pp')).toEqual(['ppWording', '3/8', '9d ago'])
    expect(cells('qq')).toEqual(['qq', '3/8', 'time unknown'])
  })

  it('還沒勾任何一項：進行中只寫 Not started，Parked 沒有第二行', async () => {
    const unchecked = normalizeParkedList({ parkAvailable: true, entries: [
      { name: 'pp', parkedAt: new Date(NOW - 9 * DAY).toISOString(), tasks: `## Build\n${'- [ ] t\n'.repeat(5)}` },
    ] })
    if (!unchecked.ok)
      throw new Error('normalize failed')
    const { open, row } = await mountWith([active('aa'), active('bb', 0, 8)], unchecked.items, 'aa')
    gateway.getChangeDetail.mockResolvedValue({ ok: true, detail: detailOf('bb', '## Build\n- [ ] b\n') })
    await open()
    await flushPromises()

    expect(gateway.getChangeDetail).toHaveBeenCalledWith('bb')
    const cells = (name: string) => [...row(name).get('button').element.children].slice(1).map(el => el.textContent!.trim())
    expect(cells('bb')).toEqual(['bbNot started', '0/8', '2d ago'])
    expect(cells('pp')).toEqual(['pp', '0/5', '9d ago'])
  })

  it('展開時補抓還沒有的分段，抓到後出現', async () => {
    const { open, row } = await mountWith([active('aa'), active('bb')], [], 'aa')
    let arrive!: (result: unknown) => void
    gateway.getChangeDetail.mockClear().mockReturnValue(new Promise(resolve => (arrive = resolve)))
    await open()
    expect(text(row('bb').get('button'))).toBe('bbIn progress1/22d ago')
    arrive({ ok: true, detail: detailOf('bb', '## Build\n- [x] a\n- [ ] b\n') })
    await flushPromises()
    expect(gateway.getChangeDetail.mock.calls).toEqual([['bb']])
    expect(row('bb').text()).toContain('Build')
  })

  it('做完的 n/m 為綠色，Parked 的為灰色且名稱較暗', async () => {
    const done = parked('pp')
    done.completedTasks = done.totalTasks
    const { open, row } = await mountWith([active('aa', 2, 2), active('bb')], [done], 'aa')
    await open()
    const number = (name: string) => row(name).findAll('span').find(span => /^\d+\/\d+$/.test(span.text()))!
    expect(number('aa').classes()).toContain('text-done')
    expect(number('bb').classes()).toContain('text-text-3')
    expect(number('pp').classes()).toContain('text-text-3')
    expect(row('pp').get('[title="pp"]').classes()).toContain('text-text-2')
    expect(row('aa').get('[title="aa"]').classes()).not.toContain('text-text-2')
  })

  it('做到一半的 Parked：圖示、進度與時間都是灰色，整筆沒有黃色或橘色', async () => {
    const { open, row } = await mountWith([active('aa')], [parked('pp', '前端')], 'aa')
    await open()
    const item = row('pp').get('button')
    expect(item.get('svg').attributes('data-shape')).toBe('part')
    expect(item.get('svg').classes()).toContain('text-ring-muted')
    expect(item.get('time').classes()).toContain('text-text-3')
    expect(item.findAll('span').find(span => span.text() === '3/8')!.classes()).toContain('text-text-3')
    expect(item.html()).not.toMatch(/text-(?:progress|attention)/)
  })

  it('時間每分鐘更新', async () => {
    const { open, row } = await mountWith([active('aa'), active('bb', 1, 2, NOW - 2 * DAY + 60_000)], [], 'aa')
    await open()
    expect(row('bb').get('time').text()).toBe('1d ago')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(row('bb').get('time').text()).toBe('2d ago')
  })

  it.each([
    {
      title: '開著不動跨過午夜，一分鐘內改寫',
      pass: () => vi.advanceTimersByTimeAsync(60_000),
      after: ['7h ago', '8h ago'],
    },
    {
      title: '睡眠後視窗重新可見，立即改寫',
      pass: async () => {
        vi.setSystemTime(new Date(2026, 5, 24, 9, 0))
        document.dispatchEvent(new Event('visibilitychange'))
        await nextTick()
      },
      after: ['1d ago', '1d ago'],
    },
  ])('今天的時刻：$title（Active 與 Parked）', async ({ pass, after }) => {
    vi.setSystemTime(new Date(2026, 5, 22, 23, 59, 30))
    const { open, rows } = await mountWith(
      [active('aa', 1, 2, new Date(2026, 5, 22, 17, 0).getTime())],
      [parked('pp', null, new Date(2026, 5, 22, 16, 0).getTime())],
      'aa',
    )
    await open()
    const times = () => rows().map(row => row.get('time').text())
    expect(times()).toEqual(['17:00', '16:00'])
    await pass()
    expect(times()).toEqual(after)
  })

  it('同名的 Active 與 Parked 只有正在看的那一筆是選中', async () => {
    const { open, rows } = await mountWith([active('same'), active('other')], [parked('same')], 'same', true)
    await open()
    expect(rows().map(row => row.get('button').attributes('aria-current'))).toEqual([undefined, undefined, 'true'])
    expect(rows()[2]!.get('button').classes()).toContain('bg-selected')

    await rows()[0]!.get('button').trigger('click')
    await open()
    expect(rows().map(row => row.get('button').attributes('aria-current'))).toEqual(['true', undefined, undefined])
  })

  it('滑鼠或鍵盤到某一筆時，Park 按鈕取代時間', async () => {
    const { wrapper, open, row } = await mountWith([active('aa'), active('bb')], [], 'aa')
    await open()
    const slot = row('bb').findAll('button')[1]!.element.parentElement!
    expect(slot.classList).toContain('opacity-0')
    const css = await generate(classesIn(wrapper.element))
    for (const state of ['hover', 'focus-within'])
      expect(css).toMatch(new RegExp(`group:${state}[^{]*\\)?[^{]*\\{[^}]*visibility:\\s*hidden`))
    expect(slot.className).toContain('group-hover:opacity-100')
    expect(slot.className).toContain('group-focus-within:opacity-100')
  })
})

describe('按下一筆與按下 Park', () => {
  it('按下另一筆就換過去、停在同一個分頁並收起；焦點還給按鈕', async () => {
    const { menu, open, row, trigger } = await mountWith([active('aa'), active('bb')], [parked('pp')], 'aa')
    const detail = useDetailStore()
    detail.selectTab('tasks')
    await open()
    row('bb').get('button').element.focus()
    await row('bb').get('button').trigger('click')
    await flushPromises()
    expect([detail.changeName, detail.isParked, detail.currentTab]).toEqual(['bb', false, 'tasks'])
    expect(menu().exists()).toBe(false)
    expect(document.activeElement).toBe(trigger().element)

    await open()
    await row('pp').get('button').trigger('click')
    expect([detail.changeName, detail.isParked]).toEqual(['pp', true])
  })

  it('按下正在看的那一筆只收起，不重新載入', async () => {
    const { menu, open, row } = await mountWith([active('aa')], [parked('pp')], 'pp', true)
    gateway.getParkedDetail.mockClear()
    await open()
    await row('pp').get('button').trigger('click')
    expect(menu().exists()).toBe(false)
    expect(gateway.getParkedDetail).not.toHaveBeenCalled()
  })

  it.each([
    { title: 'Park', isParkedNow: false, call: () => gateway.parkChange },
    { title: 'Restore', isParkedNow: true, call: () => gateway.unparkChange },
  ])('正在看的那一筆 $title 途中，在選單按下它：只收起，內容留著', async ({ isParkedNow, call }) => {
    const { menu, open, row } = await mountWith(
      isParkedNow ? [active('bb')] : [active('aa'), active('bb')],
      isParkedNow ? [parked('aa')] : [],
      'aa',
      isParkedNow,
    )
    const detail = useDetailStore()
    const content = detail.detail
    expect(content).not.toBeNull()
    call().mockReturnValue(new Promise(() => {}))
    await open()
    await row('aa').findAll('button')[1]!.trigger('click')
    await row('aa').get('button').trigger('click')

    expect(menu().exists()).toBe(false)
    expect(detail.detail).toBe(content)
    expect(detail.isParked).toBe(isParkedNow)
  })

  it('按 Park 不換筆也不收起，那一筆移到 Parked 組並轉圈', async () => {
    const { menu, open, row } = await mountWith([active('aa'), active('bb')], [], 'aa')
    gateway.parkChange.mockReturnValue(new Promise(() => {}))
    await open()
    await row('bb').findAll('button')[1]!.trigger('click')

    expect(gateway.parkChange).toHaveBeenCalledExactlyOnceWith('bb')
    expect(useDetailStore().changeName).toBe('aa')
    expect(menu().exists()).toBe(true)
    expect(menu().findAll('h2').map(h => h.text())).toEqual(['Active', 'Parked'])
    expect(menu().findAll('[aria-labelledby]')[1]!.text()).toContain('bb')
    const button = row('bb').findAll('button')[1]!
    expect(button.find('.animate-spin').exists()).toBe(true)
    expect(button.element.parentElement!.classList).not.toContain('opacity-0')
    expect(row('bb').get('time').classes()).toContain('invisible')
    expect(row('aa').findAll('button')[1]!.attributes('title')).toBe('Wait until bb has finished moving')
  })

  it('搬移完成後：那一筆留在 Parked 組，主區同一筆，選單仍展開', async () => {
    const { menu, open, row } = await mountWith([active('aa'), active('bb')], [], 'aa')
    gateway.parkChange.mockResolvedValue({ ok: true })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: [active('aa')] })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [parked('bb')] })
    await open()
    await row('bb').findAll('button')[1]!.trigger('click')
    await flushPromises()

    expect(useChangesStore().moving).toBeNull()
    expect(useDetailStore().changeName).toBe('aa')
    expect(menu().exists()).toBe(true)
    expect(menu().findAll('[aria-labelledby]')[1]!.text()).toContain('bb')
  })

  it('按別筆的 Restore 不換筆也不收起', async () => {
    const { menu, open, row } = await mountWith([active('aa')], [parked('pp')], 'aa')
    gateway.unparkChange.mockReturnValue(new Promise(() => {}))
    await open()
    await row('pp').findAll('button')[1]!.trigger('click')

    expect(gateway.unparkChange).toHaveBeenCalledExactlyOnceWith('pp')
    expect(useDetailStore().changeName).toBe('aa')
    expect(menu().exists()).toBe(true)
    const button = row('pp').findAll('button')[1]!
    expect(button.find('.animate-spin').exists()).toBe(true)
    expect(button.element.parentElement!.classList).not.toContain('opacity-0')
    expect(menu().findAll('h2').map(h => h.text())).toEqual(['Active'])
  })

  it('滑過展開後按下 Restore，選單縮短讓靜止的滑鼠落到外面：不收起', async () => {
    const { wrapper, menu, row } = await mountWith([active('aa')], [parked('pp')], 'aa')
    gateway.unparkChange.mockResolvedValue({ ok: true })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: [active('pp'), active('aa')] })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    const at = { clientX: 500, clientY: 190 }
    await pointer(wrapper.element, 'pointerenter')
    await vi.advanceTimersByTimeAsync(120)

    await row('pp').findAll('button')[1]!.trigger('click', at)
    await flushPromises()
    expect(menu().findAll('h2').map(h => h.text())).toEqual(['Active'])

    const leave = new MouseEvent('pointerleave', at)
    Object.defineProperty(leave, 'pointerType', { value: 'mouse' })
    wrapper.element.dispatchEvent(leave)
    await vi.advanceTimersByTimeAsync(200)
    expect(menu().exists()).toBe(true)
  })

  it('正在看的那一筆搬移中：仍是同一筆，選單裡只有它是選中', async () => {
    const { open, trigger, rows } = await mountWith([active('aa'), active('bb')], [], 'aa')
    gateway.parkChange.mockReturnValue(new Promise(() => {}))
    void useChangesStore().park('aa')
    await open()
    expect(text(trigger())).toBe('aaParked1 active')
    expect(rows().map(row => [row.get('[title]').attributes('title'), row.get('button').attributes('aria-current')])).toEqual([['bb', undefined], ['aa', 'true']])
  })

  it('專案不能 Park：每一筆的 Park 都停用並說明原因', async () => {
    const { open, rows } = await mountWith([active('aa'), active('bb')], [], 'aa')
    useChangesStore().parkAvailable = false
    useChangesStore().parkReason = 'git-worktree'
    await open()
    expect(rows().map(row => row.findAll('button')[1]!.attributes('title'))).toEqual(['Parking is not supported in a git worktree', 'Parking is not supported in a git worktree'])
  })
})

describe('選單裡按 Park／Restore 之後的焦點與固定展開', () => {
  const cases = [
    { action: 'Park', call: gateway.parkChange, target: 'bb', from: 'Active', to: 'Parked' },
    { action: 'Restore', call: gateway.unparkChange, target: 'pp', from: 'Parked', to: 'Active' },
  ]

  function serve(changes: string[], parkedNames: string[]) {
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: changes.map(name => active(name)) })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: parkedNames.map(name => parked(name)) })
  }

  async function opened(call: typeof gateway.parkChange) {
    const page = await mountWith([active('aa'), active('bb')], [parked('pp'), parked('qq')], 'aa')
    let finish!: (result: { ok: boolean, message?: string }) => void
    call.mockReturnValue(new Promise(resolve => (finish = resolve)))
    const action = (name: string) => page.row(name).findAll('button')[1]!.element as HTMLButtonElement
    async function complete(ok: boolean, target: string) {
      if (ok && target === 'bb')
        serve(['aa'], ['bb', 'pp', 'qq'])
      else if (ok)
        serve(['pp', 'aa', 'bb'], ['qq'])
      else
        serve(['aa', 'bb'], ['pp', 'qq'])
      finish(ok ? { ok } : { ok, message: 'nope' })
      await flushPromises()
      expect(useChangesStore().moving).toBeNull()
    }
    return { ...page, action, complete }
  }

  const held = () => {
    const el = document.activeElement as HTMLElement
    return [el.dataset.park, el.dataset.group]
  }

  describe.each(cases)('$action', ({ call, target, from, to }) => {
    it.each([
      ['完成', true, to],
      ['失敗撤回', false, from],
    ])('焦點在那顆按鈕上：搬移中與%s後都還在同一筆的那顆按鈕', async (_, ok, group) => {
      const { open, action, complete } = await opened(call)
      await open()
      action(target).focus()
      expect(held()).toEqual([target, from])
      action(target).click()
      await flushPromises()
      expect(held()).toEqual([target, to])
      expect(document.activeElement).toBe(action(target))

      await complete(ok, target)
      expect(held()).toEqual([target, group])
      expect(document.activeElement).toBe(action(target))
    })

    it.each([
      ['選單外', true],
      ['選單外', false],
      ['另一筆', true],
      ['另一筆', false],
    ])('按下後焦點移到%s：搬移結束（成功＝%s）不搶回來', async (where, ok) => {
      const { open, action, complete, row } = await opened(call)
      const outside = document.body.appendChild(document.createElement('input'))
      const elsewhere = () => where === '選單外' ? outside : row('aa').get('button').element as HTMLElement
      await open()
      action(target).focus()
      action(target).click()
      await flushPromises()
      elsewhere().focus()
      await complete(ok, target)
      expect(document.activeElement).toBe(elsewhere())
      outside.remove()
    })

    it('按下時焦點不在那顆按鈕上：不搶', async () => {
      const { open, action, complete } = await opened(call)
      const outside = document.body.appendChild(document.createElement('input'))
      await open()
      outside.focus()
      action(target).click()
      await flushPromises()
      expect(document.activeElement).toBe(outside)
      await complete(true, target)
      expect(document.activeElement).toBe(outside)
      outside.remove()
    })

    it('滑過展開後按下，滑鼠真的移開仍展開；Esc 收起', async () => {
      const { wrapper, menu, action, complete } = await opened(call)
      await pointer(wrapper.element, 'pointerenter')
      await vi.advanceTimersByTimeAsync(120)
      action(target).click()
      await nextTick()

      const leave = new MouseEvent('pointerleave', { clientX: 900, clientY: 700 })
      Object.defineProperty(leave, 'pointerType', { value: 'mouse' })
      wrapper.element.dispatchEvent(leave)
      await vi.advanceTimersByTimeAsync(1000)
      expect(menu().exists()).toBe(true)

      await complete(true, target)
      await vi.advanceTimersByTimeAsync(1000)
      expect(menu().exists()).toBe(true)

      await press('Escape')
      expect(menu().exists()).toBe(false)
    })
  })
})

function sealed(name: string, stage: 'uncommitted' | 'unpushed' = 'unpushed', completedTasks = 8, totalTasks = 8): OpenArchiveSummary {
  return { dir: `2026-06-22-${name}`, name, stage, archivedAt: '2026-06-22', completedTasks, totalTasks, status: completedTasks === totalTasks ? 'complete' : 'in-progress', lastModified: NOW - DAY }
}

async function mountSealed(changes: ChangeSummary[], parkedItems: ParkedSummary[], sealedItems: OpenArchiveSummary[], viewing: string) {
  gateway.getArchivedDetail.mockImplementation(async (dir: string) => ({ ok: true, detail: detailOf(dir, '') }))
  useChangesStore().archived = sealedItems
  const shown = sealedItems.find(item => item.name === viewing)
  const view = await mountWith(changes, parkedItems, viewing)
  if (shown) {
    await useDetailStore().showArchived(shown)
    await nextTick()
  }
  const groups = () => view.menu().findAll('[aria-labelledby]').map(group => [
    labelOf(group.element),
    ...group.findAll('[title]:not(button)').map(name => name.attributes('title')),
  ])
  return { ...view, groups }
}

describe('還沒推的封存：名稱與切換按鈕', () => {
  it('看著封存的、另有 1 筆進行中：灰字 Archived 沒有底色與外框，按鈕寫 1 active 且有底色與外框', async () => {
    const { wrapper, trigger } = await mountSealed([active('a')], [], [sealed('x')], 'x')
    expect(text(trigger())).toBe('xArchived1 active')
    expect(trigger().get('svg').classes()).toContain('text-done')
    const [tag, pill] = [...trigger().element.children].slice(-2)
    const css = await generate(classesIn(wrapper.element))
    expect(resolve(css, tag!)['background-color']).toBeUndefined()
    expect(resolve(css, tag!)['box-shadow']).toBeUndefined()
    expect(resolve(css, pill!)['background-color']).toContain('--sr-control-hover')
    expect(resolve(css, pill!)['box-shadow']).toBeDefined()
    expect(resolve(css, trigger().element).gap).toBe('8px')
  })

  it('1 筆進行中、3 筆封存、2 筆 Parked，看著進行中的：3 archived', async () => {
    const { trigger } = await mountSealed([active('a')], [parked('p'), parked('q')], [sealed('x'), sealed('y'), sealed('z')], 'a')
    expect(text(trigger())).toBe('a3 archived')
  })

  it('只有 3 筆封存：3 archived', async () => {
    const { trigger } = await mountSealed([], [], [sealed('x'), sealed('y'), sealed('z')], 'x')
    expect(text(trigger())).toBe('xArchived3 archived')
  })

  it('只有 1 筆封存：只有灰字，沒有按鈕', async () => {
    const { wrapper } = await mountSealed([], [], [sealed('x')], 'x')
    expect(text(wrapper)).toBe('xArchived')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it.each([
    { title: '有 1 筆進行中與別的封存：進行中的優先', changes: ['a'], parkedNames: ['p'], sealedNames: ['x', 'y'], label: 'xArchived1 active' },
    { title: '沒有進行中、沒有別的封存：寫 Parked 的筆數', changes: [], parkedNames: ['p', 'q'], sealedNames: ['x'], label: 'xArchived2 parked' },
    { title: '2 筆進行中：圖示加筆數', changes: ['a', 'b'], parkedNames: [], sealedNames: ['x'], label: 'xArchived2 active' },
  ])('看著封存的，$title', async ({ changes, parkedNames, sealedNames, label }) => {
    const { trigger } = await mountSealed(changes.map(name => active(name)), parkedNames.map(name => parked(name)), sealedNames.map(name => sealed(name)), 'x')
    expect(text(trigger())).toBe(label)
  })

  it('看著 Parked、沒有進行中、有 1 筆封存：1 archived；Parked 是沒有底色與外框的灰字', async () => {
    useChangesStore().archived = [sealed('x')]
    const { wrapper, trigger } = await mountWith([], [parked('p')], 'p', true)
    expect(text(trigger())).toBe('pParked1 archived')
    const tag = trigger().findAll('span').find(span => span.text() === 'Parked')!.element
    const style = resolve(await generate(classesIn(wrapper.element)), tag)
    expect(style.color).toContain('--sr-text-3')
    expect(style['background-color']).toBeUndefined()
    expect(style['box-shadow']).toBeUndefined()
  })
})

describe('正在看的剛被封存、還在等 git 判斷', () => {
  it.each([
    { title: 'git 還沒讀回來', answer: () => new Promise(() => {}) },
    { title: 'git 這次讀取失敗', answer: async () => ({ kind: 'read-failed', output: 'x' }) },
  ])('$title：仍是 2 筆，切換按鈕與固定展開的選單都留著', async ({ answer }) => {
    useProjectsStore().currentPath = '/p'
    useGitStore().entries['/p'] = { state: ready(), running: null, failure: null }
    const { trigger, menu, open } = await mountWith([active('add-report'), active('fix-login')], [], 'add-report')
    await open()
    gateway.getGitState.mockImplementation(answer)
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: [active('fix-login')] })

    await useChangesStore().loadSilently()
    await flushPromises()

    expect(useDetailStore().changeName).toBe('add-report')
    expect(gateway.getGitState).toHaveBeenCalled()
    expect(text(trigger())).toBe('add-report1 active')
    expect(menu().exists()).toBe(true)
  })
})

describe('還沒推的封存：選單', () => {
  it('四組依序排列，封存的只有一行、沒有 Park，做完綠色、沒做完橘色', async () => {
    const { open, groups, row } = await mountSealed(
      [active('a')],
      [parked('p')],
      [sealed('u', 'uncommitted'), sealed('x'), sealed('y', 'unpushed', 7, 8)],
      'a',
    )
    await open()
    expect(groups()).toEqual([['Active', 'a'], ['Archived, not committed', 'u'], ['Archived, not pushed', 'x', 'y'], ['Parked', 'p']])
    expect(row('x').findAll('button')).toHaveLength(1)
    expect(text(row('x').get('button'))).toBe('x8/81d ago')
    expect(row('x').get('time').classes()).not.toContain('group-hover:invisible')
    expect(row('x').get('svg').classes()).toContain('text-done')
    expect(row('y').get('svg').classes()).toContain('text-attention')
  })

  it('按下封存的那一筆就打開它', async () => {
    const { open, row } = await mountSealed([active('a')], [], [sealed('x')], 'a')
    await open()
    await row('x').get('button').trigger('click')
    await flushPromises()
    expect(useDetailStore().source).toBe('archived')
    expect(useDetailStore().archiveDir).toBe('2026-06-22-x')
  })

  it('按下正在看的封存只收起，不重新載入', async () => {
    const { open, row, menu } = await mountSealed([active('a')], [], [sealed('x')], 'x')
    await open()
    expect(row('x').get('button').attributes('aria-current')).toBe('true')
    const [opened, reads] = [useDetailStore().openCount, gateway.getArchivedDetail.mock.calls.length]

    await row('x').get('button').trigger('click')
    await flushPromises()
    expect(menu().exists()).toBe(false)
    expect([useDetailStore().openCount, gateway.getArchivedDetail.mock.calls.length]).toEqual([opened, reads])
  })

  it('正在看的已經推上去、還沒換走：仍列在原本那一組也算進筆數，換走後不再出現', async () => {
    const { open, groups, row, trigger } = await mountSealed([], [], [sealed('x'), sealed('y'), sealed('z')], 'x')
    useChangesStore().archived = [sealed('y'), sealed('z')]
    await nextTick()
    expect(text(trigger())).toBe('xArchived3 archived')
    await open()
    expect(groups()).toEqual([['Archived, not pushed', 'x', 'y', 'z']])
    expect(row('x').get('button').attributes('aria-current')).toBe('true')

    await row('y').get('button').trigger('click')
    await flushPromises()
    expect(text(trigger())).toBe('yArchived2 archived')
    await open()
    expect(groups()).toEqual([['Archived, not pushed', 'y', 'z']])
  })

  it.each([
    { stage: 'unpushed' as const, title: 'Archived, not pushed' },
    { stage: 'uncommitted' as const, title: 'Archived, not committed' },
  ])('之後讀不到 git，仍列在原本那一組：$title', async ({ stage, title }) => {
    useProjectsStore().currentPath = '/p'
    const { open, groups } = await mountSealed([active('a')], [], [sealed('x', stage)], 'x')
    useGitStore().entries['/p'] = { state: { kind: 'read-failed', output: 'x' }, running: null, failure: null }
    useChangesStore().archived = []
    await nextTick()
    await open()
    expect(groups()).toEqual([['Active', 'a'], [title, 'x']])
  })

  it('剛封存、清單還沒讀回來：照 git 的狀態分組', async () => {
    useProjectsStore().currentPath = '/p'
    const { open, groups } = await mountSealed([active('a')], [], [sealed('x', 'uncommitted')], 'x')
    useGitStore().entries['/p'] = { state: ready({ openArchives: [{ dir: '2026-06-22-x', stage: 'uncommitted' }], archiveDirs: ['2026-06-22-x'] }), running: null, failure: null }
    useChangesStore().archived = []
    await nextTick()
    await open()
    expect(groups()).toEqual([['Active', 'a'], ['Archived, not committed', 'x']])
  })
})

describe('還沒推的封存：選單的每一筆', () => {
  it('做完的 n/m 為綠色，沒做完的為灰色', async () => {
    const { open, row } = await mountSealed([active('a')], [], [sealed('x'), sealed('y', 'unpushed', 7, 8)], 'a')
    await open()
    const number = (name: string) => row(name).findAll('span').find(span => /^\d+\/\d+$/.test(span.text()))!.classes()
    expect(number('x')).toContain('text-done')
    expect(number('y')).toContain('text-text-3')
    expect(number('y')).not.toContain('text-done')
  })

  it('讀不到修改時間：寫 time unknown，排在同一組的最後', async () => {
    const items = [{ ...sealed('unknown'), lastModified: null }, { ...sealed('old'), lastModified: NOW - 5 * DAY }, sealed('new')]
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items })
    await useChangesStore().loadArchived(ready({ openArchives: items.map(({ dir }) => ({ dir, stage: 'unpushed' as const })) }))
    const { open, row, menu } = await mountWith([active('a')], [], 'a')
    await open()
    expect(menu().findAll('[aria-labelledby]')[1]!.findAll('[title]:not(button)').map(name => name.attributes('title'))).toEqual(['new', 'old', 'unknown'])
    expect(row('unknown').get('time').text()).toBe('time unknown')
  })

  it('清單還沒讀回來、git 已改列為 commit 過：照 git 目前的狀態分組', async () => {
    useProjectsStore().currentPath = '/p'
    const { open, groups } = await mountSealed([active('a')], [], [sealed('x', 'uncommitted')], 'x')
    useChangesStore().archived = []
    useGitStore().entries['/p'] = { state: ready({ openArchives: [{ dir: '2026-06-22-x', stage: 'unpushed' }], archiveDirs: ['2026-06-22-x'] }), running: null, failure: null }
    await nextTick()
    await open()
    expect(groups()).toEqual([['Active', 'a'], ['Archived, not pushed', 'x']])
  })
})
