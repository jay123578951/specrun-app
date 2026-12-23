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
import ArtifactPanel from '../components/ArtifactPanel.vue'
import ArtifactTabs from '../components/ArtifactTabs.vue'
import BrandMark from '../components/BrandMark.vue'
import ChangeCard from '../components/ChangeCard.vue'
import ChangeCardSkeleton from '../components/ChangeCardSkeleton.vue'
import ChangeList from '../components/ChangeList.vue'
import PageHeader from '../components/PageHeader.vue'
import ProjectSwitcher from '../components/ProjectSwitcher.vue'
import RoadmapPanel from '../components/RoadmapPanel.vue'
import RoadmapView from '../components/RoadmapView.vue'
import SettingsModal from '../components/SettingsModal.vue'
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
import { classesIn, generate, resolve } from './uno-styles'

const gateway = vi.hoisted(() => ({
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
  return { ...rest, parkedAt: lastModified }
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

describe('change 卡片的狀態顏色', () => {
  const card = async (value: ChangeSummary | ParkedSummary) => {
    const wrapper = await mounted(ChangeCard, { change: value })
    const root = wrapper.element as HTMLElement
    return {
      root,
      bar: root.querySelector<HTMLElement>('div.bg-line > div')!,
      number: byText(root, value.totalTasks ? `${value.completedTasks}/${value.totalTasks}` : value.name),
      name: root.querySelector('h3')!,
      time: root.querySelector('time')!.parentElement!,
    }
  }

  it('做到一半黃、做完綠、還沒開始灰，各有數字可讀', async () => {
    const half = await card(change('half', 1, 2))
    const done = await card(change('done', 2, 2))
    const fresh = await card(change('fresh', 0, 2))
    const style = await look()

    expect(background(style(half.bar))).toEqual(token('progress'))
    expect(background(style(done.bar))).toEqual(token('done'))
    expect(style(done.number).color).toEqual(token('done'))
    expect(fresh.bar.style.transform).toBe('scaleX(0)')
    for (const el of all(fresh.root)) {
      if (el !== fresh.bar)
        expect(colors(style(el))).not.toMatch(VIVID)
    }
  })

  it('沒有任務的 change 不出現任何鮮明顏色', async () => {
    const empty = await card(change('empty', 0, 0))
    const style = await look()

    expect(empty.bar.style.transform).toBe('scaleX(0)')
    for (const el of all(empty.root)) {
      if (el !== empty.bar)
        expect(colors(style(el))).not.toMatch(VIVID)
    }
  })

  it('parked：做到一半與做完的進度、時間都是灰，名稱比進行中的暗', async () => {
    const active = await card(change('active', 1, 2))
    const items = [await card(parked('half', 1, 2)), await card(parked('done', 2, 2))]
    const style = await look()

    expect(style(active.name).color).toEqual(token('text'))
    for (const item of items) {
      expect(background(style(item.bar))).toEqual(token('text-3'))
      expect(style(item.number).color).toEqual(token('text-2'))
      expect(style(item.time).color).toEqual(token('text-3'))
      expect(style(item.name).color).toEqual(token('text-2'))
      for (const el of all(item.root))
        expect(colors(style(el))).not.toMatch(VIVID)
    }
  })
})

describe('詳情開啟中的那一筆：中性灰底，比滑鼠移上去明顯', () => {
  function expectSelection(style: Look, current: Element, other: Element) {
    for (const states of [[], ['hover']] as State[][]) {
      expect(background(style(current, states))).toEqual(token('selected'))
      expect(colors(style(current, states))).not.toMatch(VIVID)
    }
    expect(background(style(other))).toEqual(token('surface'))
    expect(background(style(other, ['hover']))).toEqual(token('surface-hover'))
    for (const row of [current, other])
      expect(borders(style(row))).toEqual([])
  }

  it('changes', async () => {
    void useDetailStore().show('a')
    const a = await mounted(ChangeCard, { change: change('a', 1, 2) })
    const b = await mounted(ChangeCard, { change: change('b', 1, 2) })
    const rows = [a, b].map(w => w.element.querySelector('article')!)
    expectSelection(await look(), rows[0]!, rows[1]!)
  })

  const pages: { view: 'specs' | 'archived' | 'roadmap', component: typeof SpecsView, items: Parameters<typeof listsReturn>[0], open: () => void, rows: string }[] = [
    {
      view: 'specs',
      component: SpecsView,
      items: { specs: [{ id: 'a', requirementCount: 1 }, { id: 'b', requirementCount: 1 }] as SpecSummary[] },
      open: () => void useSpecsStore().open('a'),
      rows: 'button.list-row',
    },
    {
      view: 'archived',
      component: ArchivedView,
      items: { archived: [archivedItem('a', 1, 1), archivedItem('b', 1, 1)] },
      open: () => void useArchivedStore().open('2026-01-01-a'),
      rows: 'button.list-row',
    },
    {
      view: 'roadmap',
      component: RoadmapView,
      items: { roadmap: [roadmapItem('a.md', 'other'), roadmapItem('b.md', 'other')] },
      open: () => useRoadmapStore().openFile('a.md'),
      rows: 'article',
    },
  ]

  it.each(pages)('$view', async (page) => {
    useProject(page.view)
    listsReturn(page.items)
    const wrapper = await mounted(page.component)
    page.open()
    await flushPromises()

    const rows = wrapper.element.querySelectorAll(page.rows)
    expect(rows).toHaveLength(2)
    expectSelection(await look(), rows[0]!, rows[1]!)
  })
})

describe('骨架卡片沒有外框', () => {
  it('changes', async () => {
    const wrapper = await mounted(ChangeCardSkeleton)
    expect(borders((await look())(wrapper.element))).toEqual([])
  })

  it.each([
    { view: 'specs', component: SpecsView },
    { view: 'archived', component: ArchivedView },
    { view: 'roadmap', component: RoadmapView },
  ] as const)('$view', async ({ view, component }) => {
    useProject(view)
    for (const list of [gateway.listSpecs, gateway.listArchived, gateway.listRoadmap])
      list.mockImplementation(never)
    const wrapper = await mounted(component)
    const style = await look()

    const cards = wrapper.element.querySelectorAll('div[aria-hidden="true"].bg-surface')
    expect(cards.length).toBeGreaterThan(1)
    for (const card of cards)
      expect(borders(style(card))).toEqual([])
  })
})

describe('roadmap 的狀態顏色與標籤', () => {
  const items = [
    roadmapItem('run.md', 'in-progress', { progress: { completed: 1, total: 4 } }),
    roadmapItem('stuck.md', 'blocked'),
    roadmapItem('child.md', 'other', { partOf: 'parent' }),
  ]

  function expectAttentionText(style: Look, el: Element) {
    expect(style(el).color).toEqual(token('attention'))
    expect(background(style(el))).toBe('transparent')
    expect(borders(style(el))).toEqual([])
  }

  function expectNeutralChip(style: Look, el: Element) {
    expect(background(style(el))).toEqual(token('control'))
    expect(borders(style(el))).toEqual([])
    expect(colors(style(el))).not.toMatch(VIVID)
  }

  it('清單：進度條黃、Blocked 橘字、part of 灰底無框', async () => {
    useProject('roadmap')
    listsReturn({ roadmap: items })
    const wrapper = await mounted(RoadmapView)
    const style = await look()
    const bars = wrapper.element.querySelectorAll('span.origin-left')

    expect(bars).toHaveLength(1)
    expect(background(style(bars[0]!))).toEqual(token('progress'))
    expect(wrapper.text()).toContain('1/4')
    expectAttentionText(style, byText(wrapper.element.querySelector('article span.text-attention')!.parentElement!, 'Blocked'))
    expectNeutralChip(style, [...wrapper.element.querySelectorAll('article span')].find(el => el.textContent!.trim().startsWith('part of'))!)
  })

  async function panel(file: string) {
    const store = useRoadmapStore()
    store.items = items
    store.firstLoadPending = false
    store.openFile(file)
    return (await mounted(RoadmapPanel)).element.parentElement!
  }

  it('詳情：進行中的進度條黃', async () => {
    const root = await panel('run.md')
    const bar = root.querySelector('header span.origin-left')!
    expect(background((await look())(bar))).toEqual(token('progress'))
  })

  it('詳情：Blocked 橘字', async () => {
    const root = await panel('stuck.md')
    expectAttentionText(await look(), byText(root.querySelector('header')!, 'Blocked'))
  })

  it('詳情：Other 灰底無框', async () => {
    const root = await panel('child.md')
    expectNeutralChip(await look(), byText(root.querySelector('header')!, 'Other'))
  })
})

describe('封存頁', () => {
  it('只有 7/8 那一筆是橘色且不加底，開啟詳情後仍是橘色；其餘為灰', async () => {
    useProject('archived')
    listsReturn({ archived: [archivedItem('short', 7, 8), archivedItem('full', 8, 8), archivedItem('other', 3, 3)] })
    const wrapper = await mounted(ArchivedView)

    for (const opened of [false, true]) {
      if (opened) {
        void useArchivedStore().open('2026-01-01-short')
        await flushPromises()
      }
      const style = await look()
      const short = byText(wrapper.element, '7/8')
      expect(style(short).color).toEqual(token('attention'))
      expect(background(style(short))).toBe('transparent')
      for (const count of ['8/8', '3/3'])
        expect(style(byText(wrapper.element, count)).color).toEqual(token('text-3'))
      const vivid = all(wrapper.element).filter(el => VIVID.test(colors(style(el))))
      expect(vivid).toEqual([short])
    }
  })
})

describe('詳情的 Parked 標籤與流程檔', () => {
  it('parked · read-only 是次要文字色加灰底', async () => {
    const detail = useDetailStore()
    void detail.show('a', true)
    const wrapper = await mounted(ArtifactPanel)
    const label = byText(wrapper.element.parentElement!, 'Parked · read-only')
    const style = await look()

    expect(style(label).color).toEqual(token('text-2'))
    expect(background(style(label))).toEqual(token('control'))
  })

  it('流程檔落後是橘色、最新是綠色，兩者旁邊都有文字', async () => {
    for (const [status, color, text] of [['behind', 'attention', 'Behind CLI'], ['current', 'done', 'Up to date']] as const) {
      const entry: WorkflowFilesEntry = { path: `/w/${status}`, version: '1.0.0', status }
      const wrapper = await mounted(WorkflowFileRow, { entry })
      const icon = wrapper.element.querySelector('span[aria-hidden="true"]')!

      expect((await look())(icon).color).toEqual(token(color))
      expect(wrapper.text()).toContain(text)
    }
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
    projects.projects = ['a', 'b', 'c'].map(name => ({ path: `/${name}`, name, current: name === 'b', temporary: false, badge: 3 }))
    await mounted(AppSidebar)
    const aside = document.querySelector('aside')!
    const wrapper = { element: aside }
    const rows = [...wrapper.element.querySelectorAll('button.project-item')] as HTMLElement[]
    return { wrapper, rows }
  }

  it('底色同視窗底，除了 Add project 的虛線框以外沒有任何線', async () => {
    const { wrapper } = await sidebar()
    const style = await look()

    expect(background(style(wrapper.element))).toEqual(token('bg'))
    const lined = all(wrapper.element).filter(el => borders(style(el)).length > 0)
    expect(lined.map(el => el.textContent?.trim())).toEqual(['Add project'])
    expect(style(lined[0]!)['--un-border-style']).toBe('dashed')
  })

  it('目前的專案灰底亮字且比移上去明顯；另外兩個沒有底色、字較暗', async () => {
    const { rows } = await sidebar()
    const style = await look()

    expect(rows).toHaveLength(3)
    const [a, current, c] = rows as [HTMLElement, HTMLElement, HTMLElement]
    for (const states of [[], ['hover']] as State[][]) {
      expect(background(style(current, states))).toEqual(token('surface-hover'))
      expect(style(current, states).color).toEqual(token('text'))
    }
    for (const other of [a, c]) {
      expect(background(style(other))).toBe('transparent')
      expect(style(other).color).toEqual(token('text-2'))
      expect(background(style(other, ['hover']))).toEqual(token('panel'))
    }
    for (const row of rows) {
      const badge = byText(row, '3')
      expect(background(style(badge))).toEqual(token('control'))
      expect(colors(style(badge))).not.toMatch(VIVID)
    }
  })

  it('每個專案旁的移除鈕：靜止、移上去、按下都不用紅色，移上去與按下的底色跟靜止不同', async () => {
    const projects = useProjectsStore()
    projects.loaded = true
    projects.currentPath = '/alpha'
    projects.projects = ['alpha', 'beta'].map((name, index) => ({ path: `/${name}`, name, current: index === 0, temporary: false, badge: 3 }))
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

describe('拖曳落點是灰底虛線框', () => {
  async function list(active: ChangeSummary[], parkedItems: ParkedSummary[]) {
    useProject('changes')
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: active })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: parkedItems })
    const wrapper = mount(ChangeList, { attachTo: document.body })
    await useChangesStore().load()
    await flushPromises()
    return wrapper
  }

  const marked = (root: Element) => all(root).filter(el => el.classList.contains('bg-control') && (el.classList.contains('outline-dashed') || el.classList.contains('border-dashed')))

  it.each([
    { title: '拖往非空的 Parked', from: 'active', active: 1, parkedCount: 1 },
    { title: '拖往空的 Parked', from: 'active', active: 1, parkedCount: 0 },
    { title: '拖往非空的 Active', from: 'parked', active: 1, parkedCount: 1 },
    { title: '拖往空的 Active', from: 'parked', active: 0, parkedCount: 1 },
  ] as const)('$title', async ({ from, active, parkedCount }) => {
    const wrapper = await list(
      Array.from({ length: active }, (_, i) => change(`a${i}`, 1, 2)),
      Array.from({ length: parkedCount }, (_, i) => parked(`p${i}`, 1, 2)),
    )
    const source = wrapper.findAllComponents(ChangeCard).find(card => ('parkedAt' in card.props('change')) === (from === 'parked'))!
    expect(marked(wrapper.element)).toEqual([])

    source.vm.$emit('dragStart', { name: source.props('change').name, from })
    await nextTick()

    const targets = marked(wrapper.element)
    expect(targets).toHaveLength(1)
    const style = await look()
    const target = style(targets[0]!)
    expect(background(target)).toEqual(token('control'))
    expect([target['outline-style'], target['--un-border-style']]).toContain('dashed')
    expect(colors(target)).not.toMatch(VIVID)
  })
})

describe('目前的頁與 tab 不用強調色', () => {
  it('頁面選單：目前的頁灰底（移上去不變），其餘沒有底色', async () => {
    useProject('specs')
    const wrapper = await mounted(PageHeader)
    await wrapper.get('.crumb-page').trigger('click')
    const items = wrapper.findAll('[role="menuitem"]').map(item => item.element)
    const style = await look()

    expect(items).toHaveLength(4)
    for (const item of items) {
      const current = item.getAttribute('aria-current') === 'page'
      expect(background(style(item))).toEqual(current ? token('selected') : 'transparent')
      expect(background(style(item, ['hover']))).toEqual(token(current ? 'selected' : 'surface-hover'))
      expect(colors(style(item))).not.toMatch(VIVID)
    }
  })

  it('詳情 tab 的底線是亮灰', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    const wrapper = await mounted(ArtifactTabs, { items: [{ id: 'proposal' }, { id: 'design' }], current: 'design', identity: 'a', idPrefix: '' })
    const bar = wrapper.element.querySelector('.tab-indicator')!

    expect(background((await look())(bar))).toEqual(token('text-2'))
    vi.unstubAllGlobals()
  })
})

describe('settings 的線條與單選鈕', () => {
  it('區段之間沒有橫線；外框與標題列下方的線保留；單選鈕是灰色', async () => {
    useSettingsStore().isOpen = true
    await mounted(SettingsModal)
    const dialog = document.querySelector('[role="dialog"]')!
    const style = await look()
    const sections = dialog.querySelectorAll('section')
    const radios = dialog.querySelectorAll('input[type="radio"]')

    expect(sections).toHaveLength(3)
    for (const section of sections)
      expect(borders(style(section))).toEqual([])
    expect(style(dialog)['border-width']).toBe('1px')
    expect(style(dialog.querySelector('header')!)['border-bottom-width']).toBe('1px')
    expect(radios).toHaveLength(2)
    for (const radio of radios)
      expect(style(radio)['accent-color']).toEqual(token('text-2'))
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

  it('打勾的底是 done 混黑 78%、白色的勾；沒打勾的不用 done', async () => {
    const host = await rendered('- [x] a\n- [x] b\n- [ ] c\n', {})
    const sheet = document.createElement('style')
    sheet.textContent = read('markdown.css')
    document.head.append(sheet)
    const css = read('markdown.css')
    const boxes = [...host.querySelectorAll('input')]

    expect(boxes).toHaveLength(3)
    for (const box of boxes.slice(0, 2)) {
      expect(resolve(css, box)['background-color']).toBe('color-mix(in srgb, var(--sr-done) 78%, black)')
      const tick = decodeURIComponent(getComputedStyle(box).backgroundImage)
      expect(tick).toContain('stroke=\'#fff\'')
    }
    expect(resolve(css, boxes[2]!)['background-color']).toEqual(token('bg'))
    sheet.remove()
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
  it('收合、複製、刷新都是圓形、有灰底與淡邊', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    void useDetailStore().show('a')
    const wrapper = await mounted(ArtifactPanel)
    const buttons = [...wrapper.element.parentElement!.querySelectorAll('button[aria-label]')]
    const style = await look()

    expect(buttons.map(b => b.getAttribute('aria-label'))).toEqual(
      expect.arrayContaining([expect.stringMatching(/collapse/i), 'Copy change name', 'Refresh changes']),
    )
    for (const button of buttons) {
      const own = style(button)
      expect(background(own)).toEqual(token('control'))
      expect(own['--un-shadow']).toBe('var(--sr-shadow-control)')
      expect(own['border-radius']).toBe('calc(infinity * 1px)')
      expect(own.width).toBe(own.height)
    }
    vi.unstubAllGlobals()
  })
})
