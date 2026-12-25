// @vitest-environment jsdom
import type { ArchivedSummary, ChangeSummary, ParkedSummary, RoadmapSummary, SpecSummary, WorkflowFilesEntry } from '../api'
import type { State, Styles } from './uno-styles'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import AppSidebar from '../components/AppSidebar.vue'
import ArchivedView from '../components/ArchivedView.vue'
import ArtifactSkeleton from '../components/ArtifactSkeleton.vue'
import ArtifactTabs from '../components/ArtifactTabs.vue'
import BrandMark from '../components/BrandMark.vue'
import ChangeDetails from '../components/ChangeDetails.vue'
import ChangesPage from '../components/ChangesPage.vue'
import ChangeSwitcher from '../components/ChangeSwitcher.vue'
import ListSkeleton from '../components/ListSkeleton.vue'
import NoActiveChanges from '../components/NoActiveChanges.vue'
import ProjectSwitcher from '../components/ProjectSwitcher.vue'
import RoadmapPanel from '../components/RoadmapPanel.vue'
import RoadmapView from '../components/RoadmapView.vue'
import SettingsModal from '../components/SettingsModal.vue'
import SpecPanel from '../components/SpecPanel.vue'
import SpecsView from '../components/SpecsView.vue'
import WorkflowFileRow from '../components/WorkflowFileRow.vue'
import { renderMarkdown } from '../markdown/render'
import { useArchivedStore } from '../stores/archived'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
import { useProjectsStore } from '../stores/projects'
import { useRoadmapStore } from '../stores/roadmap'
import { useSettingsStore } from '../stores/settings'
import { useSpecsStore } from '../stores/specs'
import { useViewStore } from '../stores/view'
import { classesIn, generate, resolve, tokensCss } from './uno-styles'

const gateway = vi.hoisted(() => ({
  checkAppUpdate: vi.fn(async () => ({ status: 'current' })),
  listChanges: vi.fn(),
  listParked: vi.fn(),
  listRoadmap: vi.fn(),
  listSpecs: vi.fn(),
  listArchived: vi.fn(),
  getChangeDetail: vi.fn(),
  getParkedDetail: vi.fn(),
  getSpecContent: vi.fn(),
  getArchivedDetail: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)

const read = (file: string) => readFileSync(join(import.meta.dirname, file), 'utf8')
const interactions = read('interactions.css')

const never = () => new Promise<never>(() => {})
const token = (name: string) => expect.stringContaining(`var(--sr-${name})`)
const VIVID = /--sr-(?:progress|done|attention|error|accent)/

type Look = (el: Element, states?: State[]) => Styles

async function look(): Promise<Look> {
  const css = `${await generate(classesIn(document.body))}\n${interactions}`
  return (el, states = []) => resolve(css, el, states)
}

const background = (s: Styles) => s['background-color'] ?? 'transparent'
const borders = (s: Styles) => Object.keys(s).filter(key => /^border(?:-\w+)?-width$/.test(key))
const colors = (s: Styles) => [s.color, background(s), s['border-color'], s['outline-color']].join(' ')
const all = (root: Element) => [root, ...root.querySelectorAll('*')]

function byText(root: Element, text: string): Element {
  const found = all(root).filter(el => el.textContent?.trim() === text).at(-1)
  if (!found)
    throw new Error(`找不到文字：${text}`)
  return found
}

function useProject(view: 'changes' | 'specs' | 'archived' | 'roadmap') {
  const projects = useProjectsStore()
  projects.loaded = true
  projects.currentPath = '/p'
  projects.projects = [{ path: '/p', name: 'p', current: true, temporary: false, badge: null }]
  useViewStore().currentView = view
}

function change(name: string, completed: number, total: number): ChangeSummary {
  return {
    name,
    completedTasks: completed,
    totalTasks: total,
    status: total === 0 ? 'no-tasks' : completed === total ? 'complete' : 'in-progress',
    lastModified: Date.now(),
    createdAt: null,
    summary: '',
  }
}

function parked(name: string, completed: number, total: number): ParkedSummary {
  const { lastModified, ...rest } = change(name, completed, total)
  return { ...rest, parkedAt: lastModified, currentSection: null }
}

function roadmapItem(file: string, group: RoadmapSummary['group'], extra: Partial<RoadmapSummary> = {}): RoadmapSummary {
  return {
    name: file,
    file,
    title: file,
    statusText: '',
    group,
    progress: null,
    next: null,
    needs: null,
    partOf: null,
    updatedAt: 0,
    readFailed: false,
    body: '',
    ...extra,
  }
}

function archivedItem(name: string, completed: number, total: number): ArchivedSummary {
  return {
    dir: `2026-01-01-${name}`,
    name,
    archivedAt: '2026-01-01',
    completedTasks: completed,
    totalTasks: total,
    status: completed === total ? 'complete' : 'incomplete',
  } as ArchivedSummary
}

function listsReturn(items: { roadmap?: RoadmapSummary[], specs?: SpecSummary[], archived?: ArchivedSummary[] }) {
  gateway.listRoadmap.mockResolvedValue({ ok: true, targetPath: '/p', dirExists: true, offExists: false, items: items.roadmap ?? [], refs: { specs: [], changes: [], archived: [], parked: [] } })
  gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '/p', specs: items.specs ?? [] })
  gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: items.archived ?? [] })
}

async function mounted(component: Parameters<typeof mount>[0], props: Record<string, unknown> = {}) {
  const wrapper = mount(component, { props, attachTo: document.body })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
  for (const content of [gateway.getChangeDetail, gateway.getParkedDetail, gateway.getSpecContent, gateway.getArchivedDetail])
    content.mockImplementation(never)
})

afterEach(() => document.body.replaceChildren())

async function switcherRows(changes: ChangeSummary[], parkedItems: ParkedSummary[] = []) {
  useChangesStore().changes = changes
  useChangesStore().parked = parkedItems
  void useDetailStore().show(changes[0]!.name)
  const wrapper = await mounted(ChangeSwitcher)
  await wrapper.get('[aria-expanded]').trigger('click')
  return [...changes, ...parkedItems].map(({ name, completedTasks, totalTasks }, index) => {
    const root = wrapper.findAll('.group')[index]!.element
    return {
      root,
      icon: root.querySelector('svg')!,
      number: byText(root, totalTasks ? `${completedTasks}/${totalTasks}` : 'No tasks'),
      name: root.querySelector(`[title="${name}"]`)!,
      time: root.querySelector('time')!,
    }
  })
}

describe('切換選單與 Parked 清單的狀態顏色', () => {
  it('做到一半黃、做完綠，還沒開始與沒有任務都是灰，各有數字可讀', async () => {
    const [half, done, ...quiet] = await switcherRows([change('half', 1, 2), change('done', 2, 2), change('fresh', 0, 2), change('empty', 0, 0)])
    const style = await look()

    expect(style(half!.icon).color).toEqual(token('progress'))
    expect(style(half!.number).color).toEqual(token('text-3'))
    expect(style(done!.icon).color).toEqual(token('done'))
    expect(style(done!.number).color).toEqual(token('done'))
    expect(quiet).toHaveLength(2)
    for (const { root } of quiet) {
      for (const el of all(root))
        expect(colors(style(el))).not.toMatch(VIVID)
    }
  })

  it('選單裡的 Parked：圖示、進度、時間都是灰，名稱比進行中的暗', async () => {
    const [active, ...items] = await switcherRows([change('active', 1, 2)], [parked('half', 1, 2), parked('done', 2, 2)])
    const style = await look()

    expect(style(active!.root.querySelector('button')!).color).toEqual(token('text'))
    expect(style(active!.name).color).toBeUndefined()
    expect(items).toHaveLength(2)
    for (const item of items) {
      expect(style(item.number).color).toEqual(token('text-3'))
      expect(style(item.time).color).toEqual(token('text-3'))
      expect(style(item.name).color).toEqual(token('text-2'))
      for (const el of all(item.root))
        expect(colors(style(el))).not.toMatch(VIVID)
    }
  })

  it('沒有進行中的 change 時列出的 Parked：做到一半與做完都是灰的', async () => {
    useChangesStore().parked = [parked('half', 1, 2), parked('done', 2, 2)]
    const wrapper = await mounted(NoActiveChanges)
    const style = await look()
    const section = wrapper.get('section').element

    expect([...section.querySelectorAll('svg')].map(icon => style(icon).color)).toEqual([token('ring-muted'), token('ring-done-old')])
    for (const el of all(section))
      expect(colors(style(el))).not.toMatch(VIVID)
  })
})

describe('選中的那一筆：中性灰底，比滑鼠移上去明顯', () => {
  function expectSelection(style: Look, current: Element, other: Element, hover = 'row-hover') {
    for (const states of [[], ['hover']] as State[][]) {
      expect(background(style(current, states))).toEqual(token('selected'))
      expect(colors(style(current, states))).not.toMatch(VIVID)
    }
    expect(background(style(other))).toBe('transparent')
    expect(background(style(other, ['hover']))).toEqual(token(hover))
    for (const row of [current, other])
      expect(borders(style(row))).toEqual([])
  }

  it('changes 的切換選單', async () => {
    const [a, b] = (await switcherRows([change('a', 1, 2), change('b', 1, 2)])).map(row => row.root.querySelector('button')!)
    expectSelection(await look(), a!, b!, 'menu-hover')
  })

  const pages: { view: 'specs' | 'archived' | 'roadmap', component: typeof SpecsView, items: Parameters<typeof listsReturn>[0], open: () => void }[] = [
    {
      view: 'specs',
      component: SpecsView,
      items: { specs: [{ id: 'a', requirementCount: 1 }, { id: 'b', requirementCount: 1 }] as SpecSummary[] },
      open: () => void useSpecsStore().open('a'),
    },
    {
      view: 'archived',
      component: ArchivedView,
      items: { archived: [archivedItem('a', 1, 1), archivedItem('b', 1, 1)] },
      open: () => void useArchivedStore().open('2026-01-01-a'),
    },
    {
      view: 'roadmap',
      component: RoadmapView,
      items: { roadmap: [roadmapItem('a.md', 'other'), roadmapItem('b.md', 'other')] },
      open: () => useRoadmapStore().openFile('a.md'),
    },
  ]

  it.each(pages)('$view', async (page) => {
    useProject(page.view)
    listsReturn(page.items)
    const wrapper = await mounted(page.component)
    page.open()
    await flushPromises()

    const rows = wrapper.element.querySelectorAll('article')
    expect(rows).toHaveLength(2)
    expectSelection(await look(), rows[0]!, rows[1]!)
  })
})

describe('佔位列', () => {
  it.each([
    { view: 'specs', component: SpecsView, dots: 0 },
    { view: 'archived', component: ArchivedView, dots: 6 },
    { view: 'roadmap', component: RoadmapView, dots: 6 },
  ] as const)('$view：6 筆、沒有外框，頁名與 Refresh 照常顯示', async ({ view, component, dots }) => {
    useProject(view)
    for (const list of [gateway.listSpecs, gateway.listArchived, gateway.listRoadmap])
      list.mockImplementation(never)
    const wrapper = await mounted(component)
    const style = await look()

    const rows = [...wrapper.element.querySelectorAll('[data-skeleton-row]')]
    expect(rows).toHaveLength(6)
    expect(rows.filter(row => row.querySelector(':scope > span')).length).toBe(dots)
    for (const row of rows)
      expect(borders(style(row))).toEqual([])
    expect(wrapper.get('h1').text().toLowerCase()).toBe(view)
    expect(wrapper.find('button[aria-label="Refresh"]').exists()).toBe(true)
  })
})

describe('不是 change 的清單：沒有可抓取的游標，按住拖動不選取文字', () => {
  it.each([
    { view: 'specs', component: SpecsView, items: { specs: [{ id: 'a', requirementCount: 1 }, { id: 'b', requirementCount: 1 }] as SpecSummary[] } },
    { view: 'archived', component: ArchivedView, items: { archived: [archivedItem('a', 1, 1), archivedItem('b', 1, 1)] } },
    { view: 'roadmap', component: RoadmapView, items: { roadmap: [roadmapItem('a.md', 'other'), roadmapItem('b.md', 'other')] } },
  ] as const)('$view', async ({ view, component, items }) => {
    useProject(view)
    listsReturn(items as Parameters<typeof listsReturn>[0])
    const wrapper = await mounted(component)
    const style = await look()

    const rows = wrapper.element.querySelectorAll('article')
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(style(row)['user-select']).toBe('none')
      for (const el of all(row))
        expect(style(el).cursor ?? '').not.toMatch(/grab/)
    }
  })
})

describe('四頁的空狀態', () => {
  async function empty(view: 'changes' | 'specs' | 'archived' | 'roadmap', component: typeof SpecsView) {
    useProject(view)
    listsReturn({})
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: [] })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    if (view === 'changes')
      await useChangesStore().load()
    return mounted(component)
  }

  it.each([
    { view: 'changes', component: ChangesPage },
    { view: 'specs', component: SpecsView },
    { view: 'archived', component: ArchivedView },
    { view: 'roadmap', component: RoadmapView },
  ] as const)('$view 的圖示是 inbox', async ({ view, component }) => {
    const wrapper = await empty(view, component as typeof SpecsView)
    const icons = [...wrapper.element.querySelectorAll('[class*="i-lucide-"]')]
      .filter(el => !el.closest('header, aside'))
      .flatMap(el => [...el.classList].filter(name => name.startsWith('i-lucide-')))

    expect(icons).toEqual(['i-lucide-inbox'])
  })
})

describe('佔位的閃爍', () => {
  it.each([
    { name: '清單的佔位列', component: ListSkeleton },
    { name: '內容的佔位行', component: ArtifactSkeleton },
  ])('$name：1.4 秒、最低不透明度 0.45；減少動態效果時停用', async ({ component }) => {
    const wrapper = await mounted(component)
    const css = await generate(classesIn(wrapper.element))
    const reduced = interactions.slice(interactions.indexOf('@media (prefers-reduced-motion: reduce)'))
    const bars = [...wrapper.element.querySelectorAll('.animate-pulse')]

    expect(bars.length).toBeGreaterThan(1)
    for (const bar of bars) {
      expect(resolve(css, bar).animation).toBe('pulse 1.4s ease-in-out infinite')
      expect(resolve(`${css}\n${reduced}`, bar).animation).toBe('none')
    }
    expect(css).toMatch(/@keyframes pulse\{50%\{opacity:\.45\}\}/)
  })
})

describe('roadmap 的狀態顏色與標籤', () => {
  const items = [
    roadmapItem('run.md', 'in-progress', { progress: { completed: 1, total: 4 } }),
    roadmapItem('stuck.md', 'blocked'),
    roadmapItem('child.md', 'other', { partOf: 'parent' }),
  ]

  function expectNeutralChip(style: Look, el: Element) {
    expect(background(style(el))).toEqual(token('control'))
    expect(borders(style(el))).toEqual([])
    expect(colors(style(el))).not.toMatch(VIVID)
  }

  it('清單：進行中的圖示黃、Blocked 圖示橘、part of 灰底無框', async () => {
    useProject('roadmap')
    listsReturn({ roadmap: items })
    const wrapper = await mounted(RoadmapView)
    const style = await look()
    const icons = [...wrapper.element.querySelectorAll('article svg')]

    expect(icons.map(icon => style(icon).color)).toEqual([token('progress'), token('attention')])
    expect(wrapper.text()).toContain('1/4')
    expectNeutralChip(style, [...wrapper.element.querySelectorAll('article span')].find(el => el.textContent!.trim().startsWith('part of'))!)
  })

  async function panel(file: string) {
    const store = useRoadmapStore()
    store.items = items
    store.firstLoadPending = false
    store.openFile(file)
    return (await mounted(RoadmapPanel)).element.parentElement!
  }

  it.each([
    ['run.md', '1 of 4 done', 'progress'],
    ['stuck.md', 'Blocked', 'attention'],
  ])('詳情 %s：圖示有顏色，旁邊的文字 %s 不用鮮明顏色', async (file, text, color) => {
    const status = (await panel(file)).querySelector('[data-status]')!
    const style = await look()
    const label = status.querySelector('svg')!.parentElement!
    expect(label.textContent).toContain(text)
    expect(style(status.querySelector('svg')!).color).toEqual(token(color))
    expect(style(label).color).toEqual(token('text-2'))
  })

  it('詳情：沒有進度也沒有卡住的項目不出現鮮明顏色', async () => {
    const status = (await panel('child.md')).querySelector('[data-status]')!
    const style = await look()
    for (const el of all(status))
      expect(colors(style(el))).not.toMatch(VIVID)
  })
})

describe('封存頁', () => {
  it('只有 7/8 那一筆的圖示是橘色，開啟詳情後仍是橘色；其餘為灰', async () => {
    useProject('archived')
    listsReturn({ archived: [archivedItem('short', 7, 8), archivedItem('full', 8, 8), archivedItem('other', 3, 3)] })
    const wrapper = await mounted(ArchivedView)

    for (const opened of [false, true]) {
      if (opened) {
        void useArchivedStore().open('2026-01-01-short')
        await flushPromises()
      }
      const style = await look()
      const vivid = all(wrapper.element).filter(el => VIVID.test(colors(style(el))))
      expect(vivid).toEqual([wrapper.element.querySelector('article svg')])
      expect(style(vivid[0]!).color).toEqual(token('attention'))
      for (const count of ['7/8', '8/8', '3/3'])
        expect(style(byText(wrapper.element, count)).color).toEqual(token('text-2'))
    }
  })
})

describe('右欄的 Parked 與流程檔', () => {
  it('右欄的 Parked：圖示與文字都是灰的', async () => {
    useChangesStore().parked = [parked('a', 1, 2)]
    void useDetailStore().show('a', true)
    const wrapper = await mounted(ChangeDetails)
    const status = wrapper.get('dl').element
    const style = await look()

    expect(status.querySelector('dd')!.textContent!.trim()).toBe('Parked')
    expect(style(status.querySelector('svg')!).color).toEqual(token('ring-muted'))
    for (const el of all(status))
      expect(colors(style(el))).not.toMatch(VIVID)
  })

  it.each([
    ['behind', 'attention', 'Behind CLI'],
    ['current', 'done', 'Up to date'],
    ['ahead', 'text-3', 'Newer than CLI'],
    ['unset', 'text-3', 'Not set up'],
    ['missing', 'error', 'Folder not found'],
  ] as const)('流程檔 %s：狀態文字是 %s 色，接在專案名稱後面', async (status, color, text) => {
    const entry: WorkflowFilesEntry = { path: `/w/repo`, version: '1.0.0', status }
    const wrapper = await mounted(WorkflowFileRow, { entry })
    const label = byText(wrapper.element, text)

    expect((await look())(label).color).toEqual(token(color))
    expect(label.previousElementSibling!.textContent!.trim()).toBe('repo')
  })

  it('整個 Settings 只有落後那一列的 Update 是實心按鈕', async () => {
    const settings = useSettingsStore()
    settings.isOpen = true
    settings.workflowFiles = [
      { path: '/p', version: '1.0.0', status: 'behind' },
      { path: '/q', version: '1.0.0', status: 'current' },
    ]
    settings.workflowOthersOpen = true
    useProject('changes')
    await mounted(SettingsModal)
    const style = await look()
    const solid = [...document.querySelectorAll('[role="dialog"] button')].filter(button => background(style(button)).includes('--sr-primary'))

    expect(solid.map(button => button.getAttribute('aria-label'))).toEqual(['Update p'])
    expect(style(solid[0]!).color).toEqual(token('primary-ink'))

    settings.tab = 'connection'
    await nextTick()
    const connection = await look()
    expect([...document.querySelectorAll('[role="dialog"] button')].filter(button => background(connection(button)).includes('--sr-primary'))).toEqual([])
  })

  it('拆分表：卡著是 attention、✅ 是完成色、接下來是 accent', async () => {
    const source = '## 拆分與進度\n\n| 範圍 | 狀態 |\n| --- | --- |\n| a | ⬅ 接下來 |\n| b | ✅ |\n| c | 卡著 |\n'
    const host = document.createElement('div')
    host.className = 'md-body'
    host.innerHTML = await renderMarkdown(source, { roadmap: { resolveRef: () => null, splitTable: true } })
    document.body.append(host)
    const css = read('markdown.css')
    const icon = (name: string) => resolve(css, host.querySelector(`.md-status-icon-${name}`)!)

    expect(icon('blocked').color).toEqual(token('attention'))
    expect(icon('blocked')['background-color']).toEqual(token('attention'))
    expect(icon('done').color).toEqual(token('done'))
    expect(icon('next')['background-color']).toEqual(token('accent'))
  })

  it('內文的外部連結仍是藍綠強調色', async () => {
    const host = document.createElement('div')
    host.className = 'md-body'
    host.innerHTML = await renderMarkdown('[docs](https://example.com)', {})
    document.body.append(host)

    expect(resolve(read('markdown.css'), host.querySelector('a')!).color).toEqual(token('accent-bright'))
  })
})

describe('側欄', () => {
  // jsdom 沒有 canvas；品牌記號拿不到 context 就不畫
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  })
  afterEach(() => vi.restoreAllMocks())

  async function sidebar() {
    const projects = useProjectsStore()
    projects.loaded = true
    projects.currentPath = '/b'
    projects.projects = ['a', 'b', 'c'].map(name => ({ path: `/${name}`, name, current: name === 'b', temporary: false, badge: Array.from({ length: 3 }, () => ({ completedTasks: 1, totalTasks: 2 })) }))
    await mounted(AppSidebar)
    const aside = document.querySelector('aside')!
    const wrapper = { element: aside }
    const rows = [...wrapper.element.querySelectorAll('button[data-project-path]')] as HTMLElement[]
    return { wrapper, rows }
  }

  it('底色同視窗底，沒有任何線', async () => {
    const { wrapper } = await sidebar()
    const style = await look()

    expect(background(style(wrapper.element))).toEqual(token('bg'))
    expect(all(wrapper.element).filter(el => borders(style(el)).some(key => style(el)[key]!.split(/\s+/).some(width => Number.parseFloat(width) !== 0)))).toEqual([])
  })

  it('目前的專案字最亮且較粗、沒有底色；另外兩個字較暗，各顯示自己的圖示', async () => {
    const { rows } = await sidebar()
    const style = await look()

    expect(rows).toHaveLength(3)
    const [a, current, c] = rows as [HTMLElement, HTMLElement, HTMLElement]
    for (const row of rows) {
      expect(background(style(row))).toBe('transparent')
      expect(background(style(row, ['hover']))).toEqual(token('side-hover'))
    }
    expect(style(current).color).toEqual(token('text'))
    expect(style(current)['font-weight']).toContain('semibold')
    expect(current.querySelectorAll('svg')).toHaveLength(0)
    for (const other of [a, c]) {
      expect(style(other).color).toEqual(token('text-3'))
      expect(style(other)['font-weight']).toBeUndefined()
      expect(other.querySelectorAll('svg')).toHaveLength(3)
    }
  })

  it('專案旁的圖示 15px、間距 4px；滑過時淡出讓給同一側的移除鈕，不改版面', async () => {
    const { rows } = await sidebar()
    const style = await look()

    for (const row of [rows[0]!, rows[2]!]) {
      const icons = [...row.querySelectorAll('svg')]
      for (const icon of icons) {
        expect(style(icon).width).toBe('15px')
        expect(style(icon).height).toBe('15px')
      }
      const group = icons[0]!.parentElement!
      expect(style(group).gap).toBe('4px')
      expect(style(group).opacity).toBeUndefined()
      const hovered = style(group, ['hover'])
      expect(Number.parseFloat(hovered.opacity!)).toBe(0)
      expect({ ...hovered, opacity: undefined }).toEqual({ ...style(group), opacity: undefined })

      const remove = row.parentElement!.querySelector('button[data-remove]')!
      expect(style(remove).position).toBe('absolute')
      expect(Number.parseFloat(style(remove).opacity!)).toBe(0)
      expect(Number.parseFloat(style(remove, ['hover']).opacity!)).toBe(100)
    }
  })

  it('拖曳中每個專案的 temp 與圖示滑過也不淡出；放開後恢復淡出', async () => {
    const projects = useProjectsStore()
    projects.loaded = true
    projects.currentPath = '/current'
    const badge = [{ completedTasks: 1, totalTasks: 2 }]
    projects.projects = ['temp', 'current', 'one', 'two'].map(name => ({ path: `/${name}`, name, current: name === 'current', temporary: name === 'temp', badge }))
    const wrapper = await mounted(ProjectSwitcher)
    const items = [...wrapper.element.querySelectorAll('li')]
    items.forEach((li, index) => {
      li.getBoundingClientRect = () => ({ top: index * 34, height: 30 }) as DOMRect
    })
    const fire = async (type: string, clientY: number) => {
      const event = new MouseEvent(type, { bubbles: true, clientY })
      Object.defineProperty(event, 'pointerId', { value: 1 })
      items[3]!.dispatchEvent(event)
      await nextTick()
    }
    const marks = () => [
      byText(wrapper.element, 'temp'),
      ...['temp', 'one', 'two'].map(name => wrapper.element.querySelector(`button[data-project-path="/${name}"] svg`)!.parentElement!),
    ]
    const faded = async () => {
      const style = await look()
      return marks().map(mark => style(mark, ['hover']).opacity !== undefined)
    }

    await fire('pointerdown', 110)
    await fire('pointermove', 40)
    expect(wrapper.element.querySelectorAll('[data-remove]')).toHaveLength(0)
    expect(await faded()).toEqual([false, false, false, false])

    await fire('pointerup', 110)
    expect(await faded()).toEqual([true, true, true, true])
  })

  it('沒有 change 與取不到的專案都預留移除鈕的 20px，有圖示的不預留', async () => {
    const projects = useProjectsStore()
    projects.loaded = true
    projects.currentPath = '/current'
    const badges = { current: null, none: [], failed: null, busy: [{ completedTasks: 1, totalTasks: 2 }] }
    projects.projects = Object.entries(badges).map(([name, badge]) => ({ path: `/${name}`, name, current: name === 'current', temporary: false, badge }))
    const wrapper = await mounted(ProjectSwitcher)
    const style = await look()

    const reserved = (name: string) => [...wrapper.element.querySelector(`button[data-project-path="/${name}"]`)!.children]
      .filter(el => style(el).width === '20px')
      .length
    expect(['none', 'failed', 'busy'].map(reserved)).toEqual([1, 1, 0])
  })

  it('每個專案旁的移除鈕：靜止、移上去、按下都不用紅色，移上去與按下的底色跟靜止不同', async () => {
    const projects = useProjectsStore()
    projects.loaded = true
    projects.currentPath = '/alpha'
    projects.projects = ['alpha', 'beta'].map((name, index) => ({ path: `/${name}`, name, current: index === 0, temporary: false, badge: Array.from({ length: 3 }, () => ({ completedTasks: 1, totalTasks: 2 })) }))
    const wrapper = await mounted(ProjectSwitcher)
    const style = await look()

    const buttons = wrapper.element.querySelectorAll('button[data-remove]')
    expect(buttons).toHaveLength(2)
    for (const button of buttons) {
      const rest = style(button)
      const hover = style(button, ['hover'])
      const active = style(button, ['hover', 'active'])
      for (const states of [[], ['hover'], ['hover', 'active']] as State[][]) {
        for (const el of all(button))
          expect(Object.values(style(el, states)).join(' ')).not.toMatch(/--(?:sr|colors)-error|\bred\b/)
      }
      expect(background(hover)).not.toBe(background(rest))
      expect(background(active)).not.toBe(background(rest))
    }
  })

  it('移除確認框是 panel 底並保留外框', async () => {
    const { wrapper } = await sidebar()
    const remove = wrapper.element.querySelector<HTMLButtonElement>('button[aria-label^="Remove"]')!
    remove.click()
    await nextTick()
    const box = byText(wrapper.element, 'Cancel').parentElement!.parentElement!
    const style = await look()

    expect(background(style(box))).toEqual(token('panel'))
    expect(style(box)['border-width']).toBe('1px')
  })

  it('品牌記號的點染色讀 --sr-bg', async () => {
    const fills: string[] = []
    const context = new Proxy({} as Record<string, unknown>, {
      get: (_, key) => key === 'fill' || key === 'arc' || key === 'beginPath' || key === 'clearRect' || key === 'setTransform' ? () => {} : undefined,
      set: (_, key, value) => {
        if (key === 'fillStyle')
          fills.push(String(value).replace(/,[^,]*\)$/, ')'))
        return true
      },
    })
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(context as never)
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
    const root = document.documentElement.style
    root.setProperty('--sr-bg', '#640000')
    root.setProperty('--sr-accent-bright', '#640000')
    root.setProperty('--sr-surface', '#006400')

    await mounted(BrandMark)

    expect(fills.length).toBeGreaterThan(1)
    expect(new Set(fills)).toEqual(new Set(['rgba(100, 0, 0)']))
    vi.unstubAllGlobals()
    root.cssText = ''
  })
})

describe('目前的頁與 tab 不用強調色', () => {
  it('側欄的四頁：目前的頁灰底（移上去不變），其餘沒有底色', async () => {
    useProject('specs')
    const wrapper = await mounted(ProjectSwitcher)
    const items = wrapper.findAll('[data-pages] button').map(item => item.element)
    const style = await look()

    expect(items).toHaveLength(4)
    for (const item of items) {
      const current = item.getAttribute('aria-current') === 'page'
      expect(background(style(item))).toEqual(current ? token('side-selected') : 'transparent')
      expect(background(style(item, ['hover']))).toEqual(token(current ? 'side-selected' : 'side-hover'))
      expect(colors(style(item))).not.toMatch(VIVID)
    }
  })

  it('詳情的分頁：三種外觀都不用強調色', async () => {
    const wrapper = await mounted(ArtifactTabs, { items: [{ id: 'proposal', missing: false }, { id: 'design', missing: false }, { id: 'tasks', missing: true }], current: 'design', idPrefix: '' })
    const style = await look()
    for (const tab of wrapper.element.querySelectorAll('[role="tab"]')) {
      for (const states of [[], ['hover'], ['hover', 'active']] as State[][])
        expect(colors(style(tab, states))).not.toMatch(VIVID)
    }
  })
})

describe('settings 開啟檔案位置的按鈕', () => {
  it('靜止時就有灰底與淡邊、圓形；不能按時移上去與按下維持原樣', async () => {
    const settings = useSettingsStore()
    settings.isOpen = true
    settings.tab = 'connection'
    settings.diagnostics = { configPath: '/c.json', projectPath: null, watching: true, appVersion: '1', canReveal: true }
    await mounted(SettingsModal)
    const style = await look()
    const reveals = [...document.querySelectorAll('dl button')]
    expect(reveals.map(button => button.getAttribute('aria-label'))).toEqual(['Open current project folder', 'Show config file in its folder'])
    const [project, config] = reveals

    for (const button of [config!, project!]) {
      expect(background(style(button))).toEqual(token('control'))
      expect(style(button)['--un-shadow']).toBe('var(--sr-shadow-control)')
      expect(style(button)['border-radius']).toBe('calc(infinity * 1px)')
      expect(style(button).width).toBe(style(button).height)
    }
    expect(background(style(config!, ['hover']))).toEqual(token('control-hover'))
    expect(project!.getAttribute('aria-disabled')).toBe('true')
    for (const states of [['hover'], ['hover', 'active']] as State[][]) {
      expect(background(style(project!, states))).toEqual(token('control'))
      expect(style(project!, states).color).toEqual(token('icon'))
    }
  })
})

describe('settings 的線條與單選鈕', () => {
  it('區段之間、標題列下方與 CLI 狀態都沒有線；只有外框；單選鈕是灰色', async () => {
    const settings = useSettingsStore()
    settings.isOpen = true
    await mounted(SettingsModal)
    const dialog = document.querySelector('[role="dialog"]')!
    const updates = await look()
    const updatesSections = dialog.querySelectorAll('section')
    expect(updatesSections).toHaveLength(3)
    for (const section of updatesSections)
      expect(borders(updates(section))).toEqual([])

    settings.tab = 'connection'
    await nextTick()
    const style = await look()
    const sections = dialog.querySelectorAll('section')
    const radios = dialog.querySelectorAll('input[type="radio"]')

    expect(sections).toHaveLength(2)
    for (const section of sections)
      expect(borders(style(section))).toEqual([])
    expect(borders(style(dialog.querySelector('[role="tablist"]')!))).toEqual([])
    expect(borders(style(dialog))).toEqual([])
    expect(style(dialog)['--un-shadow']).toContain('0 0 0 1px var(--un-shadow-color, var(--sr-line),')
    expect(borders(style(dialog.querySelector('header')!))).toEqual([])
    expect(borders(style(dialog.querySelector('[data-testid="cli-status"]')!))).toEqual([])
    expect(radios).toHaveLength(2)
    for (const radio of radios)
      expect(style(radio)['accent-color']).toEqual(token('text-2'))
  })
})

describe('settings 的尺寸', () => {
  async function opened(tab: 'updates' | 'connection' = 'updates') {
    const settings = useSettingsStore()
    settings.isOpen = true
    settings.tab = tab
    settings.diagnostics = { configPath: '/c.json', projectPath: '/p', watching: true, appVersion: '1', canReveal: true }
    settings.workflowFiles = [
      { path: '/p', version: '1.0.0', status: 'behind' },
      { path: '/q', version: '1.0.0', status: 'current' },
    ]
    settings.workflowOthersOpen = true
    useProject('changes')
    await mounted(SettingsModal)
    const dialog = document.querySelector('[role="dialog"]')!
    const css = await generate(classesIn(document.body))
    const style = await look()
    return { settings, dialog, css, style }
  }

  it('寬 560、圓角 14、標題 19／600，遮罩 53% 黑、陰影 0 24px 60px', async () => {
    const { dialog, css, style } = await opened()
    const title = dialog.querySelector('h2')!

    expect(style(dialog)['max-width']).toBe('560px')
    expect(style(dialog)['border-radius']).toBe('var(--radius-modal)')
    expect(css).toMatch(/--radius-modal:\s*14px/)
    expect(style(title)['font-size']).toContain('--text-ui-page-fontSize')
    expect(css).toMatch(/--text-ui-page-fontSize:\s*19px/)
    expect(style(title)['font-weight']).toContain('semibold')
    expect(style(dialog)['--un-shadow']).toContain('var(--sr-shadow-modal)')
    expect(tokensCss).toMatch(/--sr-shadow-modal:\s*0 24px 60px /)
    expect(background(style(dialog.previousElementSibling!))).toEqual(token('overlay'))
    expect(tokensCss).toMatch(/--sr-overlay:\s*rgb\(0 0 0 \/ 0\.53\)/)
  })

  it('每個區段標題 13／600；每一列最小高 42', async () => {
    const { settings, dialog, css, style } = await opened()
    function expectHeadings(look: typeof style, count: number): void {
      const headings = [...dialog.querySelectorAll('section > h3')]
      expect(headings).toHaveLength(count)
      for (const heading of headings) {
        expect(look(heading)['font-size']).toContain('--text-ui-sm-fontSize')
        expect(look(heading)['font-weight']).toContain('semibold')
      }
    }
    function expectRows(look: typeof style, rows: Element[], count: number): void {
      expect(rows).toHaveLength(count)
      for (const row of rows)
        expect(look(row)['min-height']).toBe('42px')
    }

    expectHeadings(style, 1)
    expect(css).toMatch(/--text-ui-sm-fontSize:\s*13px/)
    expectRows(style, [
      dialog.querySelector('[data-testid="app-update"]')!.firstElementChild!,
      dialog.querySelector('[data-testid="openspec"]')!.firstElementChild!,
      ...[...dialog.querySelectorAll('[data-testid="workflow-row"]')].map(row => row.firstElementChild!),
    ], 4)

    settings.tab = 'connection'
    await nextTick()
    const connection = await look()
    expectHeadings(connection, 2)
    expectRows(connection, [
      ...dialog.querySelectorAll('dl > div'),
      dialog.querySelector('[data-testid="cli-status"]')!,
      dialog.querySelector('input[type="radio"]')!.closest('label')!.parentElement!,
    ], 5)
  })

  it('開啟位置的兩顆都是 26px，點擊範圍 42px', async () => {
    const { dialog, css, style } = await opened('connection')
    const buttons = [...dialog.querySelectorAll('dl button')]

    expect(buttons).toHaveLength(2)
    for (const button of buttons) {
      expect([style(button).width, style(button).height]).toEqual(['26px', '26px'])
      expect(resolve(css, button, [], 'before').inset).toBe('-8px')
    }
  })

  it('文字按鈕高 32、左右 14、字 13／500、圖示與字相距 7', async () => {
    const { settings, dialog, css, style } = await opened()
    function expectTextButtons(look: typeof style, labels: string[]): void {
      const buttons = [...dialog.querySelectorAll('button.btn')]
      expect(buttons.map(b => b.textContent!.trim())).toEqual(labels)
      for (const button of buttons) {
        const own = look(button)
        expect(own.height).toBe('32px')
        expect(own['padding-inline']).toBe('14px')
        expect(own.gap).toBe('7px')
        expect(own['font-size']).toContain('--text-ui-sm-fontSize')
        expect(own['font-weight']).toContain('medium')
      }
    }

    expectTextButtons(style, ['Update'])
    settings.tab = 'connection'
    await nextTick()
    expectTextButtons(await look(), ['Detect again'])
    expect(css).toMatch(/--fontWeight-medium:\s*500/)
  })

  it.each([
    ['auto', 'Detect again'],
    ['override', 'Verify & apply'],
  ] as const)('%s 模式忙碌中：%s 停用，移上去維持停用靜止的樣子', async (mode, label) => {
    const settings = useSettingsStore()
    settings.isOpen = true
    settings.tab = 'connection'
    settings.mode = mode
    settings.detecting = true
    await mounted(SettingsModal)
    const button = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')]
      .find(b => b.textContent!.trim() === label)!
    const style = await look()

    expect(button.disabled).toBe(true)
    for (const states of [['hover'], ['hover', 'active']] as State[][]) {
      expect(background(style(button, states))).toBe(background(style(button)))
      expect(style(button, states).color).toBe(style(button).color)
    }
  })

  it('流程檔的專案名稱不撐滿整列，狀態文字才會接在名稱旁', async () => {
    const wrapper = await mounted(WorkflowFileRow, { entry: { path: '/w/repo', version: '1.0.0', status: 'behind' } })
    const name = byText(wrapper.element, 'repo')
    const style = await look()

    expect(style(name).flex).toBeUndefined()
    expect(style(name)['flex-grow']).toBeUndefined()
  })
})

describe('文件內容的勾選框與拆分表', () => {
  async function rendered(source: string, options: Parameters<typeof renderMarkdown>[1]) {
    const host = document.createElement('div')
    host.className = 'md-body'
    host.innerHTML = await renderMarkdown(source, options)
    document.body.append(host)
    return host
  }

  it('打勾的底是 check（#2b9c63）、白色的勾；沒打勾的不用', async () => {
    const host = await rendered('- [x] a\n- [x] b\n- [ ] c\n', {})
    const sheet = document.createElement('style')
    sheet.textContent = read('markdown.css')
    document.head.append(sheet)
    const css = read('markdown.css')
    const boxes = [...host.querySelectorAll('input')]

    expect(tokensCss).toMatch(/--sr-check:\s*#2b9c63;/)
    expect(boxes).toHaveLength(3)
    for (const box of boxes.slice(0, 2)) {
      expect(resolve(css, box)['background-color']).toBe('var(--sr-check)')
      const tick = decodeURIComponent(getComputedStyle(box).backgroundImage)
      expect(tick).toContain('stroke=\'#fff\'')
    }
    expect(resolve(css, boxes[2]!)['background-color']).toBeUndefined()
    expect(resolve(css, boxes[2]!).border).toEqual(token('text-3'))
    sheet.remove()
  })

  it('唯讀的勾選框較淡，可以勾選的不淡', async () => {
    const css = read('markdown.css')
    const opacity = async (options: Parameters<typeof renderMarkdown>[1]) => {
      const host = await rendered('- [x] a\n- [ ] b\n', options)
      return [...host.querySelectorAll('input')].map(box => resolve(css, box).opacity)
    }

    expect(await opacity({})).toEqual(['0.6', '0.6'])
    expect(await opacity({ interactive: true })).toEqual([undefined, undefined])
  })

  it('標題上 1.8em 下 0.6em；任務每一項上下 5、行高 1.65；勾選框 17px、框線 1.5px', async () => {
    const css = read('markdown.css')
    const host = await rendered('## 標題\n\n- [ ] a\n- [ ] b\n', {})

    for (const level of ['h1', 'h2', 'h3', 'h4']) {
      const heading = host.appendChild(document.createElement(level))
      expect(resolve(css, heading).margin, level).toBe('1.8em 0 0.6em')
    }
    const items = [...host.querySelectorAll('li')]
    expect(items).toHaveLength(2)
    for (const item of items) {
      const own = resolve(css, item)
      expect(own.padding).toMatch(/^5px 0 5px /)
      expect(own['line-height']).toBe('1.65')
      expect(own['margin-top']).toBe('0')
      const box = resolve(css, item.querySelector('input')!)
      expect([box.width, box.height]).toEqual(['17px', '17px'])
      expect(box.border).toBe('1.5px solid var(--sr-text-3)')
    }
  })

  it('粗體 700、h4 用主文字色、清單項目之間沒有額外間距', async () => {
    const css = read('markdown.css')
    const host = await rendered('#### 小標\n\n**一** 與 **二**\n\n- a\n- b\n\n1. c\n2. d\n', {})
    const bold = [...host.querySelectorAll('strong')]
    const items = [...host.querySelectorAll('li')]

    expect(bold).toHaveLength(2)
    for (const el of bold)
      expect(resolve(css, el)['font-weight']).toBe('700')
    expect(resolve(css, host.querySelector('h4')!).color).toEqual(token('text'))
    expect(items).toHaveLength(4)
    for (const item of items) {
      const own = resolve(css, item)
      expect([own.margin, own['margin-top'], own['margin-bottom'], own.padding]).toEqual([undefined, undefined, undefined, undefined])
    }
  })

  it('表格：表頭 700、主文字色，每一列含最後一列都有底線', async () => {
    const css = read('markdown.css')
    const host = await rendered('| a | b |\n| - | - |\n| 1 | 2 |\n| 3 | 4 |\n', {})
    const heads = [...host.querySelectorAll('th')]
    const cells = [...host.querySelectorAll('th, td')]

    expect(heads).toHaveLength(2)
    for (const head of heads) {
      expect(resolve(css, head)['font-weight']).toBe('700')
      expect(resolve(css, head).color ?? resolve(css, host).color).toEqual(token('text'))
    }
    expect(cells).toHaveLength(6)
    for (const cell of cells)
      expect(resolve(css, cell)['border-bottom']).toBe('1px solid var(--sr-line)')
  })

  it('表格第一欄貼齊內文左緣', async () => {
    const css = read('markdown.css')
    const host = await rendered('| a | b |\n| - | - |\n| 1 | 2 |\n', {})
    const first = [...host.querySelectorAll('tr > :first-child')]

    expect(first).toHaveLength(2)
    for (const cell of first)
      expect(resolve(css, cell).padding).toMatch(/ 0$/)
  })

  it('拆分表：完成列降一階、接下來列加重、卡著列不變，狀態欄不折行', async () => {
    const source = '## 拆分與進度\n\n| 範圍 | 狀態 |\n| --- | --- |\n| a | ⬅ 接下來 |\n| b | ✅ |\n| c | 卡著 |\n'
    const host = await rendered(source, { roadmap: { resolveRef: () => null, splitTable: true } })
    const css = read('markdown.css')
    const [next, done, blocked] = [...host.querySelectorAll('tbody tr')].map(row => resolve(css, row.querySelector('td')!))

    expect(next!['font-weight']).toBe('500')
    expect(next!.color).toEqual(token('text'))
    expect(done!.color).toEqual(token('text-3'))
    expect(blocked!['font-weight']).toBeUndefined()
    expect(blocked!.color).toBeUndefined()
    for (const cell of host.querySelectorAll('.md-status-col'))
      expect(resolve(css, cell)['white-space']).toBe('nowrap')
  })
})

describe('詳情面板的圖示按鈕', () => {
  it('收合與複製都是圓形、有灰底與淡邊', async () => {
    void useSpecsStore().open('a')
    const wrapper = await mounted(SpecPanel)
    const buttons = [...wrapper.element.parentElement!.querySelectorAll('button[aria-label]')]
    const style = await look()

    expect(buttons.map(b => b.getAttribute('aria-label'))).toEqual([expect.stringMatching(/collapse/i), 'Copy spec name'])
    for (const button of buttons) {
      const own = style(button)
      expect(background(own)).toEqual(token('control'))
      expect(own['--un-shadow']).toBe('var(--sr-shadow-control)')
      expect(own['border-radius']).toBe('calc(infinity * 1px)')
      expect(own.width).toBe(own.height)
    }
  })
})
