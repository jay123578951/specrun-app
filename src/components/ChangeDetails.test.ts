// @vitest-environment jsdom
import type { ChangeSummary, ParkedSummary } from '../api'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
import { useGitStore } from '../stores/git'
import { useProjectsStore } from '../stores/projects'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import ChangeDetails from './ChangeDetails.vue'
import { onDev, ready } from './git-fixture'

const gateway = vi.hoisted(() => ({
  getChangeDetail: vi.fn(),
  getParkedDetail: vi.fn(),
  getArchivedDetail: vi.fn(),
  toggleTask: vi.fn(),
  getGitState: vi.fn(),
  pushBranch: vi.fn(),
  listChanges: vi.fn(),
  listParked: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)

HTMLDialogElement.prototype.showModal ??= function () {
  this.open = true
}
HTMLDialogElement.prototype.close ??= function () {
  this.open = false
  this.dispatchEvent(new Event('close'))
}

const NOW = new Date(2026, 5, 22, 18, 38).getTime()
const DAY = 24 * 60 * 60_000

function tasksOf(...sections: [number, number][]): string {
  return sections.map(([done, total], i) =>
    `## ${i + 1}. S${i + 1}\n${Array.from({ length: total }, (_, n) => `- [${n < done ? 'x' : ' '}] t${n}`).join('\n')}`).join('\n\n')
}

function withTasks(files: string[]) {
  return (name: string) => Promise.resolve({ ok: true, detail: { name, artifacts: [
    { id: 'proposal', files: [{ path: 'proposal.md', content: '# hi' }] },
    { id: 'tasks', files: files.map((content, i) => ({ path: `tasks-${i}.md`, content })) },
  ] } })
}

function active(name: string, completedTasks = 1, totalTasks = 2, lastModified = NOW - 2 * DAY): ChangeSummary {
  const status = totalTasks === 0 ? 'no-tasks' : completedTasks === totalTasks ? 'complete' : 'in-progress'
  return { name, completedTasks, totalTasks, status, lastModified, createdAt: null, summary: '' }
}

function parked(name: string, parkedAt: number | null = NOW - 9 * DAY): ParkedSummary {
  const { lastModified: _, ...rest } = active(name)
  return { ...rest, parkedAt, currentSection: null }
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  localStorage.clear()
  gateway.getChangeDetail.mockImplementation(withTasks([tasksOf([1, 2])]))
  gateway.getParkedDetail.mockImplementation(withTasks([tasksOf([1, 2])]))
  useChangesStore().firstLoadPending = false
})
afterEach(() => vi.useRealTimers())

async function open(name = 'x', isParked = false) {
  if (!useChangesStore().changes.length && !isParked)
    useChangesStore().changes = [active(name)]
  await useDetailStore().show(name, isParked)
  const wrapper = mount(ChangeDetails, { attachTo: document.body })
  await flushPromises()
  const button = (label: string) => wrapper.findAll('button').find(each => each.text() === label)
  return {
    wrapper,
    button,
    rows: () => wrapper.findAll('dt').map((term, i) => [term.text(), wrapper.findAll('dd')[i]!.text()]),
    titles: () => wrapper.findAll('li').map(item => item.text()),
    buttons: () => wrapper.findAll('button').map(each => each.text()),
    bar: () => wrapper.findAll('[role=progressbar] > *').map(cell =>
      ({ 'bg-done': 'done', 'bg-progress': 'current', 'bg-track': 'left' })[cell.classes().find(name => name.startsWith('bg-'))!]),
  }
}

describe('status 與 Updated', () => {
  it.each([
    [0, 0, 'Planning', 'empty'],
    [0, 8, 'Not started', 'todo'],
    [22, 37, 'In progress', 'part'],
    [25, 25, 'All tasks done', 'done'],
  ])('%i/%i 是 %s', async (completed, total, label, shape) => {
    useChangesStore().changes = [active('x', completed, total, NOW - 2 * 60 * 60_000)]
    const { wrapper, rows } = await open()
    expect(rows()).toEqual([['Status', label], ['Updated', '16:38']])
    expect(wrapper.get('dd svg').attributes('data-shape')).toBe(shape)
  })

  it.each([
    [NOW - 9 * DAY, '9d ago'],
    [null, 'time unknown'],
  ])('parked：第二行是 park 時間', async (at, label) => {
    useChangesStore().parked = [parked('x', at)]
    const { wrapper, rows } = await open('x', true)
    expect(rows()).toEqual([['Status', 'Parked'], ['Parked', label]])
    expect(wrapper.get('dd svg').classes()).toContain('text-ring-muted')
    expect(wrapper.get('time').attributes('datetime')).toBe(at === null ? undefined : new Date(at).toISOString())
  })

  it('任務數改變時沿用同一個圖示元素，扇形才補得出間距', async () => {
    useChangesStore().changes = [active('x', 3, 8)]
    const { wrapper } = await open()
    const before = wrapper.get('dd svg').element
    useChangesStore().changes = [active('x', 4, 8)]
    await nextTick()
    expect(wrapper.get('dd svg').element).toBe(before)
  })

  it('清單讀到全部勾完之後：狀態與圖示一起換成做完', async () => {
    useChangesStore().changes = [active('x', 7, 8)]
    const { wrapper, rows } = await open()
    expect(rows()[0]).toEqual(['Status', 'In progress'])
    useChangesStore().changes = [active('x', 8, 8)]
    await nextTick()
    expect(rows()[0]).toEqual(['Status', 'All tasks done'])
    expect(wrapper.get('dd svg').attributes('data-shape')).toBe('done')
  })

  it.each([
    { title: 'openspec 無法執行使清單清空', isParked: false, kind: 'cli-unavailable' },
    { title: '正在看的 Parked 已在外面移走、進行中清單讀取失敗', isParked: true, kind: 'call-failed' },
  ])('清單裡查不到（$title）：不顯示 Status 與 Updated，Progress 照常', async ({ isParked, kind }) => {
    if (isParked)
      useChangesStore().parked = [parked('x')]
    else
      useChangesStore().changes = [active('x')]
    const { wrapper, rows } = await open('x', isParked)
    expect(rows()).toHaveLength(2)

    gateway.listChanges.mockResolvedValue({ ok: false, targetPath: '/p', error: { kind, message: 'x' } })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    await useChangesStore().load()
    await flushPromises()

    expect(useDetailStore().changeName).toBe('x')
    expect(wrapper.find('dl').exists()).toBe(false)
    expect(wrapper.text()).not.toMatch(/Status|Updated/)
    expect(wrapper.get('#progress-heading').text()).toBe('Progress')
    expect(wrapper.find('[role=progressbar]').exists()).toBe(true)
  })

  it('時間隨著時間經過更新', async () => {
    useChangesStore().changes = [active('x', 1, 2, NOW)]
    const { rows } = await open()
    expect(rows()[1]).toEqual(['Updated', '18:38'])
    vi.advanceTimersByTime(5 * 60 * 60_000 + 23 * 60_000)
    await nextTick()
    expect(rows()[1]).toEqual(['Updated', '5h ago'])
  })
})

describe('時間欄位跨日', () => {
  const at = (day: number, hour: number, minute: number) => new Date(2026, 5, day, hour, minute).getTime()

  async function wake(time: number) {
    vi.setSystemTime(time)
    document.dispatchEvent(new Event('visibilitychange'))
    await nextTick()
  }

  it.each([false, true])('睡眠後視窗重新可見，立即從時刻改成相對寫法（parked：%s）', async (isParked) => {
    vi.setSystemTime(at(22, 18, 0))
    if (isParked)
      useChangesStore().parked = [parked('x', at(22, 17, 0))]
    else
      useChangesStore().changes = [active('x', 1, 2, at(22, 17, 0))]
    const { wrapper } = await open('x', isParked)
    expect(wrapper.get('time').text()).toBe('17:00')
    await wake(at(23, 9, 0))
    expect(wrapper.get('time').text()).toBe('16h ago')
  })

  it('前一日 23:58 的那一筆，跨日後分鐘數每分鐘增加', async () => {
    vi.setSystemTime(at(23, 0, 1))
    useChangesStore().changes = [active('x', 1, 2, at(22, 23, 58))]
    const { wrapper } = await open()
    const shown = [wrapper.get('time').text()]
    for (let minute = 0; minute < 2; minute++) {
      await vi.advanceTimersByTimeAsync(60_000)
      shown.push(wrapper.get('time').text())
    }
    expect(shown).toEqual(['3m ago', '4m ago', '5m ago'])
  })
})

describe('progress', () => {
  it('走到第 8 段：前 7 格綠、第 8 格整格黃、其餘未完成', async () => {
    gateway.getChangeDetail.mockImplementation(withTasks([tasksOf(...Array.from({ length: 7 }).fill([1, 1]) as [number, number][], [1, 5], [0, 1], [0, 1], [0, 1])]))
    const { wrapper, bar, titles, buttons } = await open()
    expect(wrapper.text()).toContain('Section 8 of 11')
    expect(bar()).toEqual([...Array.from({ length: 7 }).fill('done'), 'current', 'left', 'left', 'left'])
    expect(titles()).toEqual(['S8', 'S9', 'S10', 'S11'])
    expect(buttons()).toEqual(['7 sections done'])
    expect(wrapper.get('[aria-current=step]').text()).toBe('S8')
    expect(wrapper.get('[role=progressbar]').attributes()).toMatchObject({ 'aria-valuenow': '8', 'aria-valuemax': '15' })
  })

  it.each([
    ['進行中', 'active', 3, '3 sections'],
    ['只有一段', 'active', 1, '1 section'],
    ['Parked', 'parked', 3, '3 sections'],
    ['封存', 'archived', 3, '3 sections'],
  ])('還沒勾任何一項（%s）：沒有目前這段，只寫共有幾段', async (_, source, count, label) => {
    const files = withTasks([tasksOf(...Array.from({ length: count }).fill([0, 2]) as [number, number][])])
    gateway.getChangeDetail.mockImplementation(files)
    gateway.getParkedDetail.mockImplementation(files)
    gateway.getArchivedDetail.mockImplementation(files)
    if (source === 'active')
      useChangesStore().changes = [active('x', 0, count * 2)]
    if (source === 'parked')
      useChangesStore().parked = [parked('x')]
    if (source === 'archived')
      await useDetailStore().showArchived({ dir: '2026-06-22-x', name: 'x', stage: 'unpushed', archivedAt: '2026-06-22', completedTasks: 0, totalTasks: count * 2, status: 'in-progress', lastModified: NOW })
    else
      await useDetailStore().show('x', source === 'parked')
    const wrapper = mount(ChangeDetails)
    await flushPromises()

    expect(wrapper.get('section header span').text()).toBe(label)
    expect(wrapper.get('dd').text()).toBe({ active: 'Not started', parked: 'Parked', archived: 'Archived' }[source])
    expect(wrapper.findAll('li')).toHaveLength(count)
    expect(wrapper.find('section[aria-labelledby="progress-heading"] button').exists()).toBe(false)
    const cells = wrapper.findAll('[role=progressbar] > *')
    expect(cells).toHaveLength(count)
    for (const cell of cells) {
      expect(cell.classes()).toContain('bg-track')
      expect(cell.get<HTMLElement>('.bg-progress').element.style.width).toBe('0%')
    }
    expect(wrapper.find('[aria-current]').exists()).toBe(false)
    for (const item of wrapper.findAll('li')) {
      expect(item.classes()).not.toContain('font-semibold')
      expect(item.get('[aria-hidden]').classes()).toContain('shadow-[inset_0_0_0_1.5px_var(--sr-step-ring)]')
    }
  })

  it('勾第一項與取消：立即切換', async () => {
    gateway.getChangeDetail.mockImplementation(withTasks([tasksOf([0, 3], [0, 1], [0, 1])]))
    gateway.toggleTask.mockResolvedValue({ ok: true })
    const { wrapper, bar } = await open()
    const label = () => wrapper.get('section header span').text()
    expect(label()).toBe('3 sections')
    const written = useDetailStore().toggleTask(1)
    await nextTick()
    expect(label()).toBe('Section 1 of 3')
    expect(bar()).toEqual(['current', 'left', 'left'])
    await written
    void useDetailStore().toggleTask(1)
    await nextTick()
    expect(label()).toBe('3 sections')
    expect(bar()).toEqual(['left', 'left', 'left'])
    expect(wrapper.find('[aria-current]').exists()).toBe(false)
  })

  it.each([
    ['一次勾完第 1 段', [[3, 3], [0, 2], [0, 2]], 'Section 2 of 3', ['done', 'current', 'left'], 'S2', ['0%']],
    ['先勾了後面的分段', [[0, 3], [0, 2], [1, 2]], 'Section 1 of 3', ['current', 'left', 'left'], 'S1', ['0%', '50%']],
  ] as const)('還沒勾時外部工具%s', async (_, after, label, cells, step, widths) => {
    gateway.getChangeDetail.mockImplementation(withTasks([tasksOf([0, 3], [0, 2], [0, 2])]))
    const { wrapper, bar } = await open()
    expect(wrapper.get('section header span').text()).toBe('3 sections')

    gateway.getChangeDetail.mockImplementation(withTasks([tasksOf(...after.map(([done, total]): [number, number] => [done, total]))]))
    await useDetailStore().refresh()
    await flushPromises()

    expect(wrapper.get('section header span').text()).toBe(label)
    expect(bar()).toEqual(cells)
    expect(wrapper.get('[aria-current=step]').text()).toBe(step)
    expect(wrapper.findAll('[role=progressbar] > .bg-track .bg-progress').map(fill => (fill.element as HTMLElement).style.width)).toEqual(widths)
  })

  it('後面的分段先做了一部分：那一格依完成比例填黃色，目前這段仍是整格', async () => {
    gateway.getChangeDetail.mockImplementation(withTasks([tasksOf([1, 1], [1, 4], [2, 4], [0, 1])]))
    const { wrapper, bar } = await open()
    expect(wrapper.text()).toContain('Section 2 of 4')
    expect(bar()).toEqual(['done', 'current', 'left', 'left'])
    const fills = wrapper.findAll('[role=progressbar] > .bg-track').map(cell => cell.find<HTMLElement>('.bg-progress'))
    expect(fills.map(fill => fill.element.style.width)).toEqual(['50%', '0%'])
  })

  it('全部做完：不寫第幾段，只有一行，按下展開', async () => {
    gateway.getChangeDetail.mockImplementation(withTasks([tasksOf([1, 1], [2, 2], [1, 1], [1, 1])]))
    const { wrapper, bar, titles, button } = await open()
    expect(wrapper.find('section header span').exists()).toBe(false)
    expect(bar()).toEqual(['done', 'done', 'done', 'done'])
    expect(titles()).toEqual([])
    await button('All 4 sections done')!.trigger('click')
    expect(titles()).toEqual(['S1', 'S2', 'S3', 'S4'])
  })

  it.each([
    ['沒有 tasks 檔', []],
    ['tasks 檔裡沒有任務', ['## 1. S1\n']],
  ])('%s：只有 No tasks yet', async (_, files) => {
    gateway.getChangeDetail.mockImplementation(withTasks(files))
    const { wrapper, buttons } = await open()
    expect(wrapper.get('section').text().replace(/\s+/g, ' ')).toBe('Progress No tasks yet')
    expect(wrapper.find('[role=progressbar]').exists()).toBe(false)
    expect(buttons()).toEqual([])
  })

  it('內容還沒讀到：不寫 No tasks yet', async () => {
    gateway.getChangeDetail.mockReturnValue(new Promise(() => {}))
    useChangesStore().changes = [active('x')]
    void useDetailStore().show('x')
    const wrapper = mount(ChangeDetails)
    await flushPromises()
    expect(wrapper.text()).toContain('In progress')
    expect(wrapper.text()).not.toContain('Progress')
  })

  it('多個 tasks 檔依序接起來算', async () => {
    gateway.getChangeDetail.mockImplementation(withTasks([tasksOf([1, 1], [1, 1]), tasksOf([0, 1])]))
    expect((await open()).bar()).toEqual(['done', 'done', 'current'])
  })

  it('做完的可以展開再收合', async () => {
    gateway.getChangeDetail.mockImplementation(withTasks([tasksOf([1, 1], [0, 1])]))
    const { titles, button } = await open()
    const toggle = button('1 section done')!
    expect(toggle.attributes('aria-expanded')).toBe('false')
    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(titles()).toEqual(['S1', 'S2'])
    await toggle.trigger('click')
    expect(titles()).toEqual(['S2'])
  })

  it.each([4, 5, 8])('還有 %i 段沒做完：全部列出，沒有收合的按鈕', async (left) => {
    gateway.getChangeDetail.mockImplementation(withTasks([tasksOf([1, 1], ...Array.from({ length: left }).fill([0, 1]) as [number, number][])]))
    const { titles, buttons } = await open()
    expect(titles()).toEqual(Array.from({ length: left }, (_, i) => `S${i + 2}`))
    expect(buttons()).toEqual(['1 section done'])
  })

  describe('展開之後換到別筆', () => {
    const LONG = tasksOf([1, 1], ...Array.from({ length: 6 }).fill([0, 1]) as [number, number][])

    async function expanded(isParked = false) {
      gateway.getChangeDetail.mockImplementation(withTasks([LONG]))
      gateway.getParkedDetail.mockImplementation(withTasks([LONG]))
      const page = await open('x', isParked)
      await page.button('1 section done')!.trigger('click')
      expect(page.titles()).toHaveLength(7)
      return page
    }

    it.each([
      ['另一筆進行中的', 'y', false],
      ['同名的 Parked', 'x', true],
    ])('%s：做完的恢復收合，清單回到最上面', async (_, name, isParked) => {
      useChangesStore().changes = [active('x'), active('y')]
      useChangesStore().parked = [parked('x')]
      const { wrapper, titles } = await expanded()
      const scroller = wrapper.get('ol').element.parentElement!.parentElement!
      scroller.scrollTop = 80
      await useDetailStore().show(name, isParked)
      await flushPromises()
      expect(titles()).toEqual(['S2', 'S3', 'S4', 'S5', 'S6', 'S7'])
      expect(scroller.scrollTop).toBe(0)
    })

    it('名稱以日期開頭的被封存、再搬回進行中：維持展開', async () => {
      const name = '2026-05-28-typhoon-layer'
      const repo = (dirs: string[]) => ready({ ...onDev, openArchives: dirs.map(dir => ({ dir, stage: 'unpushed' as const })), archiveDirs: dirs })
      useProjectsStore().currentPath = '/p'
      gateway.getGitState.mockResolvedValue(repo([]))
      await useGitStore().refresh('/p')
      gateway.getChangeDetail.mockImplementation(withTasks([LONG]))
      gateway.getArchivedDetail.mockImplementation(withTasks([LONG]))
      const page = await open(name)
      await page.button('1 section done')!.trigger('click')

      gateway.getGitState.mockResolvedValue(repo([name]))
      useChangesStore().changes = []
      useDetailStore().reselect()
      await flushPromises()
      expect([useDetailStore().changeName, useDetailStore().source]).toEqual(['typhoon-layer', 'archived'])
      expect(page.titles()).toHaveLength(7)

      useChangesStore().changes = [active(name)]
      gateway.getGitState.mockResolvedValue(repo([]))
      await useGitStore().refresh('/p')
      await flushPromises()
      expect([useDetailStore().changeName, useDetailStore().source]).toEqual([name, 'active'])
      expect(page.titles()).toHaveLength(7)
    })

    it('restore 之後是同一筆：維持展開', async () => {
      useChangesStore().parked = [parked('x')]
      const { titles } = await expanded(true)
      useChangesStore().changes = [active('x')]
      useChangesStore().parked = []
      useDetailStore().reselect()
      await flushPromises()
      expect(useDetailStore().isParked).toBe(false)
      expect(titles()).toHaveLength(7)
    })
  })

  it('勾完目前這段的最後一項：不等寫入完成就移到下一段', async () => {
    gateway.getChangeDetail.mockImplementation(withTasks([tasksOf([1, 2], [0, 1])]))
    gateway.toggleTask.mockReturnValue(new Promise(() => {}))
    const { wrapper, bar } = await open()
    expect(wrapper.text()).toContain('Section 1 of 2')
    void useDetailStore().toggleTask(2)
    await nextTick()
    expect(wrapper.text()).toContain('Section 2 of 2')
    expect(bar()).toEqual(['done', 'current'])
  })
})

describe('分段清單的淡出', () => {
  let resized: () => void
  let observed: Element[]

  beforeEach(() => {
    observed = []
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resized = callback }
      observe(el: Element) { observed.push(el) }
      disconnect() {}
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  function listOf(wrapper: Awaited<ReturnType<typeof open>>['wrapper']) {
    const scroller = wrapper.get('ol').element.parentElement!.parentElement!
    const size = { scrollHeight: 300, clientHeight: 300, scrollTop: 0 }
    for (const name of Object.keys(size) as (keyof typeof size)[])
      Object.defineProperty(scroller, name, { get: () => size[name], set: value => (size[name] = Math.max(0, value)), configurable: true })
    const resize = async (scrollHeight: number) => {
      size.scrollHeight = scrollHeight
      resized()
      await nextTick()
    }
    const scroll = async (scrollTop: number) => {
      size.scrollTop = scrollTop
      scroller.dispatchEvent(new Event('scroll'))
      await nextTick()
    }
    return {
      scroller,
      resize,
      scroll,
      faded: () => Array.from(scroller.classList).some(each => each.startsWith('[mask:')),
      tabindex: () => scroller.getAttribute('tabindex'),
    }
  }

  it('放得下不淡出、Tab 不停；放不下才淡出、Tab 可停；捲到底與剩不到 1px 不淡出', async () => {
    const { wrapper } = await open()
    const { resize, scroll, faded, tabindex } = listOf(wrapper)
    await resize(300)
    expect([faded(), tabindex()]).toEqual([false, null])

    await resize(500)
    expect([faded(), tabindex()]).toEqual([true, '0'])

    for (const [scrollTop, expected] of [[200, false], [199.5, false], [198, true]] as const) {
      await scroll(scrollTop)
      expect([faded(), tabindex()], `${scrollTop}`).toEqual([expected, '0'])
    }
  })

  it('展開做完的分段後放不下才淡出、收起後不淡出：清單與整份內容的大小都有在看', async () => {
    gateway.getChangeDetail.mockImplementation(withTasks([tasksOf([1, 1], [1, 1], [0, 1])]))
    const { wrapper, button } = await open()
    const { scroller, resize, faded, tabindex } = listOf(wrapper)
    const content = scroller.firstElementChild!
    const toggle = button('2 sections done')!
    expect(observed).toEqual([scroller, content])
    await resize(300)
    expect(faded()).toBe(false)

    await toggle.trigger('click')
    const items = wrapper.findAll('li')
    expect(items).toHaveLength(3)
    for (const each of [toggle, ...items])
      expect(content.contains(each.element)).toBe(true)
    await resize(500)
    expect([faded(), tabindex()]).toEqual([true, '0'])

    await toggle.trigger('click')
    await resize(300)
    expect([faded(), tabindex()]).toEqual([false, null])
  })

  it('從沒有任務的 change 換到有任務的也會判斷', async () => {
    useChangesStore().changes = [active('x'), active('y')]
    gateway.getChangeDetail.mockImplementation(withTasks([]))
    const { wrapper } = await open('x')
    expect(observed).toEqual([])

    gateway.getChangeDetail.mockImplementation(withTasks([tasksOf([1, 2])]))
    await useDetailStore().show('y')
    await flushPromises()
    const { scroller, resize, faded } = listOf(wrapper)
    expect(observed).toEqual([scroller, scroller.firstElementChild])
    await resize(500)
    expect(faded()).toBe(true)
  })
})

describe('右欄的外觀', () => {
  it('寬 320px、1180px 以下 270px，卡片底色為右欄色', async () => {
    const { wrapper } = await open()
    const css = await generate(classesIn(wrapper.element))
    const narrow = /@media[^{]*1180px[^{]*\{(?:[^{}]*\{[^}]*\})*\s*\}/g
    const wide = css.replace(narrow, '')
    expect(resolve(wide, wrapper.element)).toMatchObject({ width: '320px' })
    for (const card of ['dl', 'section'])
      expect(resolve(wide, wrapper.get(card).element)['background-color']).toContain('var(--sr-aside)')
    expect(css.match(narrow)?.join('')).toMatch(/width:\s*270px/)
  })

  it('目前這段是黃色圓圈與粗體，接下來的分段不是；名稱換行、只有清單捲動、不列任務', async () => {
    gateway.getChangeDetail.mockImplementation(withTasks([tasksOf([1, 1], [1, 2], [0, 1], [0, 1])]))
    const { wrapper } = await open()
    const css = await generate(classesIn(wrapper.element))
    const [current, ...rest] = wrapper.findAll('li').map(item => ({
      item: resolve(css, item.element),
      circle: resolve(css, item.get('[aria-hidden]').element),
      name: resolve(css, item.findAll('span').at(-1)!.element),
    }))
    expect(current!.item['font-weight']).toContain('semibold')
    expect(JSON.stringify(current!.circle)).toContain('var(--sr-progress)')
    expect(rest).toHaveLength(2)
    for (const later of rest) {
      expect(later.item['font-weight']).toBeUndefined()
      expect(JSON.stringify(later.circle)).not.toContain('var(--sr-progress)')
    }
    for (const each of [current!, ...rest])
      expect(each.name['overflow-wrap']).toBe('anywhere')
    const scroller = resolve(css, wrapper.get('ol').element.parentElement!.parentElement!)
    expect(scroller['overflow-y']).toBe('auto')
    expect(scroller['scrollbar-width']).toBe('none')
    expect(resolve(css, wrapper.get('section').element)['min-height']).toBe('174px')
    expect(wrapper.text()).not.toContain('t0')
  })
})

describe('右欄裡的 Git 區', () => {
  async function withGit(...paths: string[]) {
    useProjectsStore().currentPath = paths[0]!
    useProjectsStore().projects = paths.map(path => ({ path, name: path.slice(1), current: path === paths[0], temporary: false, badge: null }))
    for (const path of paths)
      await useGitStore().refresh(path)
  }
  const headings = (wrapper: Awaited<ReturnType<typeof open>>['wrapper']) => wrapper.findAll('h2').map(each => each.text())
  const gitSection = (wrapper: Awaited<ReturnType<typeof open>>['wrapper']) =>
    wrapper.get('[data-test="git-card"]')

  beforeEach(() => gateway.getGitState.mockResolvedValue(ready()))

  it('是另一張卡片，排在 Progress 下面；標題是專案名稱', async () => {
    await withGit('/ds')
    const { wrapper } = await open()

    expect(headings(wrapper)).toEqual(['Progress', 'ds'])
    expect(wrapper.get('aside').element.lastElementChild).toBe(gitSection(wrapper).element)
    expect(wrapper.get('aside').classes()).not.toContain('bg-aside')
    for (const card of [wrapper.get('dl'), wrapper.get('section[aria-labelledby="progress-heading"]'), gitSection(wrapper)])
      expect(card.classes()).toContain('bg-aside')
    expect(gitSection(wrapper).classes()).toContain('shrink-0')
    expect(gitSection(wrapper).get('h2 .i-lucide-folder').attributes('aria-hidden')).toBe('true')
    expect(gitSection(wrapper).get('h2 [title]').attributes('title')).toBe('ds')
    expect(gitSection(wrapper).get('h2 [title]').classes()).toContain('truncate')
  })

  it('換到另一筆 change 或 Parked，下面的卡片不變', async () => {
    await withGit('/p')
    useChangesStore().changes = [active('x'), active('y')]
    useChangesStore().parked = [parked('z')]
    const { wrapper } = await open('x')
    const before = gitSection(wrapper).html()

    for (const [name, isParked] of [['y', false], ['z', true]] as const) {
      await useDetailStore().show(name, isParked)
      await flushPromises()
      expect(gitSection(wrapper).html()).toBe(before)
    }
  })

  it('沒有打開 change 時只有 Git 卡片', async () => {
    await withGit('/p')
    const { wrapper } = await open()

    useDetailStore().close()
    await flushPromises()

    expect(wrapper.get('aside').element.children).toHaveLength(1)
    expect(wrapper.get('aside').element.firstElementChild).toBe(gitSection(wrapper).element)
  })

  it.each([
    ['Not a git repository.', { kind: 'not-a-repo' }],
    ['Could not read git.', { kind: 'read-failed', output: 'boom' }],
  ])('%s 時 Progress 照常', async (line, result) => {
    gateway.getGitState.mockResolvedValue(result)
    await withGit('/p')
    const { wrapper, titles } = await open()

    expect(gitSection(wrapper).text()).toContain(line)
    expect(gitSection(wrapper).find('[data-test="actions"]').exists()).toBe(false)
    expect(headings(wrapper)).toContain('Progress')
    expect(titles()).not.toHaveLength(0)
  })

  it('推送途中切到別的專案照常可用，切回來看到原專案的結果', async () => {
    let done!: (result: unknown) => void
    gateway.pushBranch.mockReturnValueOnce(new Promise(resolve => (done = resolve)))
    gateway.getGitState.mockImplementation(async (path: string) => onDev(path === '/ds' ? 2 : 1))
    await withGit('/ds', '/ui')
    const { wrapper } = await open()
    const push = () => gitSection(wrapper).get('[data-test="push"]')
    const select = async (current: string) => {
      useProjectsStore().currentPath = current
      await flushPromises()
    }
    await push().trigger('click')
    await flushPromises()
    document.querySelector<HTMLButtonElement>('dialog [data-test="confirm"]')!.click()
    await flushPromises()
    expect(push().text()).toBe('Pushing…')

    await select('/ui')
    expect(push().text()).toBe('Push')
    expect(push().attributes('aria-disabled')).toBeUndefined()

    done({ ok: false, failure: { action: 'push', reason: 'Could not reach origin.', output: '' } })
    await flushPromises()
    expect(gitSection(wrapper).find('[data-test="failure"]').exists()).toBe(false)

    await select('/ds')
    expect(gitSection(wrapper).get('[data-test="failure"]').text()).toContain('Could not reach origin.')
  })

  it('合併彈窗開著時切到另一個專案：彈窗不帶過去，也不能合併到新專案', async () => {
    gateway.getGitState.mockResolvedValue(ready())
    await withGit('/ds', '/ui')
    const { wrapper } = await open()
    await gitSection(wrapper).get('[data-test="merge"]').trigger('click')
    await flushPromises()
    expect(document.querySelector('dialog')).not.toBeNull()

    useProjectsStore().currentPath = '/ui'
    await flushPromises()

    expect(document.querySelector('dialog')).toBeNull()
  })
})

describe('還沒推的封存', () => {
  it.each([
    [8, 8, 'done', 'text-done'],
    [7, 8, 'part', 'text-attention'],
    [0, 0, 'empty', 'text-ring'],
  ])('%i/%i：Status 寫 Archived，Updated 為封存前的修改時間', async (completedTasks, totalTasks, shape, tone) => {
    gateway.getArchivedDetail.mockImplementation(withTasks([tasksOf([1, 2])]))
    await useDetailStore().showArchived({ dir: '2026-06-22-x', name: 'x', stage: 'unpushed', archivedAt: '2026-06-22', completedTasks, totalTasks, status: 'complete', lastModified: NOW - 2 * DAY })
    const wrapper = mount(ChangeDetails, { attachTo: document.body })
    await flushPromises()
    expect(wrapper.findAll('dt').map(term => term.text())).toEqual(['Status', 'Updated'])
    expect(wrapper.findAll('dd').map(value => value.text())).toEqual(['Archived', '2d ago'])
    const icon = wrapper.get('dd svg')
    expect(icon.attributes('data-shape')).toBe(shape)
    expect(icon.classes()).toContain(tone)
    expect(wrapper.findAll('[role=progressbar] > *')).toHaveLength(1)
  })
})
