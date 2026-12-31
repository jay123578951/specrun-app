// @vitest-environment jsdom
import type { State, Styles } from './uno-styles'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import ChangesPage from '../components/ChangesPage.vue'
import ParkButton from '../components/ParkButton.vue'
import RoadmapView from '../components/RoadmapView.vue'
import SettingsModal from '../components/SettingsModal.vue'
import SpecPanel from '../components/SpecPanel.vue'
import SpecsView from '../components/SpecsView.vue'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
import { useProjectsStore } from '../stores/projects'
import { useRoadmapStore } from '../stores/roadmap'
import { useSettingsStore } from '../stores/settings'
import { useSpecsStore } from '../stores/specs'
import { useViewStore } from '../stores/view'
import { classesIn, contrast, element, generate, resolve, token, tokensCss } from './uno-styles'

const gateway = vi.hoisted(() => ({
  listRoadmap: vi.fn(),
  listChanges: vi.fn(),
  listParked: vi.fn(),
  getChangeDetail: vi.fn(),
  listSpecs: vi.fn(),
  getSpecContent: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)

const PILL = 'calc(infinity * 1px)'
const fill = (name: string) => expect.stringContaining(`var(--sr-${name})`)
const sizeOf = (s: Styles) => [s.width, s.height, s.padding, s['padding-inline'], s['border-width'], s.border]

const BUTTONS = ['btn', 'btn-sm', 'icon-btn']
const ratio = (value: string) => value.endsWith('%') ? Number.parseFloat(value) / 100 : Number(value)

describe('按鈕看得出是按鈕', () => {
  let css: string
  beforeAll(async () => {
    css = await generate([...BUTTONS, 'btn-danger'])
  })
  afterEach(() => document.body.replaceChildren())

  it.each(BUTTONS)('%s 靜止時有底色與淡邊，形狀為圓／兩端半圓', (name) => {
    const rest = resolve(css, element(name))
    expect(rest['background-color']).toEqual(fill('control'))
    expect(rest['box-shadow']).toContain('var(--un-shadow)')
    expect(rest['--un-shadow']).toBe('var(--sr-shadow-control)')
    expect(rest['border-radius']).toBe(PILL)
  })

  it.each(BUTTONS)('%s 移上去、按下、停用、鍵盤選取分得出來，且大小不變', (name) => {
    const el = element(name)
    const rest = resolve(css, el)
    const hover = resolve(css, el, ['hover'])
    const active = resolve(css, el, ['hover', 'active'])
    const focus = resolve(css, el, ['focus-visible'])
    el.setAttribute('disabled', '')
    const disabled = resolve(css, el)

    expect(hover['background-color']).toEqual(fill('control-hover'))
    expect(active['background-color']).toEqual(fill('control-active'))
    expect(focus['outline-style']).toBe('solid')
    expect(focus['outline-color']).toContain('var(--sr-accent-bright)')
    expect(rest['outline-style']).toBeUndefined()
    expect(disabled.opacity).toBe('55%')
    expect(disabled.cursor).toBe('not-allowed')
    for (const state of [hover, active, focus, disabled])
      expect(sizeOf(state)).toEqual(sizeOf(rest))
  })

  it.each([...BUTTONS, 'btn-sm btn-danger'].flatMap(name => [[name, 'disabled'], [name, 'aria-disabled']] as const))('%s 以 %s 停用時移上去與按下維持停用靜止的樣子，仍與一般狀態分得出來', (name, attribute) => {
    const el = element(name)
    const enabled = resolve(css, el)
    el.setAttribute(attribute, 'true')
    const rest = resolve(css, el)

    for (const states of [['hover'], ['hover', 'active']] as State[][]) {
      const styles = resolve(css, el, states)
      expect(styles['background-color']).toBe(rest['background-color'])
      expect(styles.color).toBe(rest.color)
      expect(ratio(styles['--un-scale-x']!)).toBe(1)
      expect(ratio(styles['--un-scale-y']!)).toBe(1)
    }
    expect(rest.opacity).toBe('55%')
    expect(rest.opacity).not.toBe(enabled.opacity)
    expect(rest.cursor).toBe('not-allowed')
  })

  it('文字按鈕移上去時文字跟底色一起變亮', () => {
    for (const name of ['btn', 'btn-sm']) {
      expect(resolve(css, element(name)).color, name).toEqual(fill('text-2'))
      expect(resolve(css, element(name), ['hover']).color, name).toEqual(fill('text'))
    }
  })

  it('圓形按鈕轉圈時不能按但不變淡，移上去也不變色；文字按鈕照樣變淡', () => {
    const busy = (name: string) => {
      const el = element(name)
      el.setAttribute('aria-disabled', 'true')
      el.setAttribute('aria-busy', 'true')
      return el
    }
    expect(resolve(css, busy('icon-btn')).opacity).toBe('100%')
    expect(resolve(css, busy('icon-btn'), ['hover'])['background-color']).toEqual(fill('control'))
    expect(resolve(css, busy('btn')).opacity).toBe('55%')
  })

  it('壓在圖上的按鈕不透明，移上去與按下各亮一階', () => {
    const levels = ['control-solid', 'control-solid-hover', 'control-solid-active'].map(name => contrast(token(name), token('bg')))
    expect(levels).toEqual([...levels].sort((a, b) => a - b))
    expect(new Set(levels).size).toBe(3)
  })

  it('btn-primary 是亮底深字、沒有淡邊；移上去、按下各換一階底色，停用時維持靜止的底色', async () => {
    const primary = await generate(['btn', 'btn-primary'])
    const el = element('btn btn-primary')
    const styles = [[], ['hover'], ['hover', 'active']].map(states => resolve(primary, el, states as State[]))

    expect(styles.map(s => s['background-color'])).toEqual([fill('primary'), fill('primary-hover'), fill('primary-active')])
    for (const style of styles) {
      expect(style.color).toEqual(fill('primary-ink'))
      expect(style['--un-shadow']).not.toContain('--sr-shadow-control')
      expect(sizeOf(style)).toEqual(sizeOf(styles[0]!))
    }
    for (const name of ['primary', 'primary-hover', 'primary-active'])
      expect(contrast(token('primary-ink'), token(name)), name).toBeGreaterThanOrEqual(4.5)

    el.setAttribute('disabled', '')
    for (const states of [[], ['hover'], ['hover', 'active']] as State[][])
      expect(resolve(primary, el, states)['background-color']).toEqual(fill('primary'))
    expect(resolve(primary, el).opacity).toBe('55%')
  })

  it('btn-ghost 靜止時沒有底色與淡邊，移上去、按下才出現，大小不變', async () => {
    const ghost = await generate(['btn', 'btn-ghost'])
    const el = element('btn btn-ghost')
    const styles = [[], ['hover'], ['hover', 'active']].map(states => resolve(ghost, el, states as State[]))

    expect(styles[0]!['background-color']).toBe('transparent')
    expect(new Set(styles.map(s => JSON.stringify(s['background-color']))).size).toBe(3)
    for (const style of styles) {
      expect(style['--un-shadow']).not.toContain('--sr-shadow-control')
      expect(sizeOf(style)).toEqual(sizeOf(styles[0]!))
    }
  })

  it('btn 沒停用時按下會縮小', () => {
    expect(resolve(css, element('btn'), ['hover', 'active'])['--un-scale-x']).toBe('0.96')
  })

  it('icon-btn 是 32px 見方，點擊範圍 44px', () => {
    const el = element('icon-btn')
    const rest = resolve(css, el)
    expect([rest.width, rest.height]).toEqual(['32px', '32px'])
    expect(resolve(css, el, [], 'before').inset).toBe('-6px')
  })

  it('btn-danger：紅字，底色 10%／14%／18% 遞深，在移除確認框的 panel 底上文字不低於 4.5:1', () => {
    const el = element('btn-sm btn-danger')
    const error = token('error')
    const panel = token('panel')

    const states: State[][] = [[], ['hover'], ['hover', 'active']]
    const percents = states.map((state) => {
      const styles = resolve(css, el, state)
      expect(styles.color).toEqual(fill('error'))
      const percent = Number(styles['background-color']!.match(/var\(--sr-error\) (\d+)%/)![1])
      const mix = (k: 'r' | 'g' | 'b') => error[k] * percent / 100 + panel[k] * (1 - percent / 100)
      const background = { r: mix('r'), g: mix('g'), b: mix('b') }
      expect(contrast(error, background)).toBeGreaterThanOrEqual(4.5)
      return percent
    })
    expect(percents).toEqual([10, 14, 18])
  })

  it('按鈕底色是半透明的白且逐階加亮，疊在任何底色（含選中）上都比周圍亮', () => {
    const alphas = ['control', 'control-hover', 'control-active'].map((name) => {
      const match = tokensCss.match(new RegExp(`--sr-${name}:\\s*rgb\\(255 255 255 / ([\\d.]+)\\)`))
      return Number(match![1])
    })
    expect(alphas[0]).toBeGreaterThan(0)
    expect(alphas[1]).toBeGreaterThan(alphas[0]!)
    expect(alphas[2]).toBeGreaterThan(alphas[1]!)
  })
})

describe('不算獨立按鈕的控制項與清單列', () => {
  it.each(['side-action', 'page-item', 'side-foot'])('%s 靜止時沒有按鈕底色與淡邊', async (name) => {
    const css = await generate([name])
    const rest = resolve(css, element(name))
    expect(rest['background-color'] ?? 'transparent').not.toContain('--sr-control')
    expect(rest['--un-shadow']).toBeUndefined()
  })

  it('一般圓角 8px；面板級圓角 12px', async () => {
    const css = await generate(['rounded', 'rounded-lg'])
    expect(resolve(css, element('rounded'))['border-radius']).toBe('var(--radius-DEFAULT)')
    expect(resolve(css, element('rounded-lg'))['border-radius']).toBe('var(--radius-lg)')
    expect(css).toMatch(/--radius-DEFAULT:\s*8px/)
    expect(css).toMatch(/--radius-lg:\s*12px/)
  })

  it('新的色票名稱都接得到 tokens.css 裡有定義的值', async () => {
    const names = ['panel', 'selected', 'progress', 'attention', 'control', 'control-hover', 'control-active', 'side-hover', 'side-selected', 'row-hover', 'tab', 'tab-hover', 'tab-active', 'ring', 'ring-muted', 'ring-done-old', 'ring-tick', 'ring-tick-old', 'ring-bar']
    const css = await generate(names.map(name => `bg-${name}`))
    for (const name of names) {
      expect(resolve(css, element(`bg-${name}`))['background-color'], name).toEqual(fill(name))
      expect(tokensCss, name).toMatch(new RegExp(`--sr-${name}:`))
    }
  })
})

describe('清單上的按鈕', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => document.body.replaceChildren())

  const change = { name: 'a', completedTasks: 1, totalTasks: 2, status: 'in-progress' as const, lastModified: 0, createdAt: null, summary: '' }

  async function expectRowButton(button: Element, root: Element) {
    const css = await generate(classesIn(root))
    const rest = resolve(css, button)
    const hover = resolve(css, button, ['hover'])
    const active = resolve(css, button, ['hover', 'active'])
    expect([rest.width, rest.height]).toEqual(['26px', '26px'])
    const area = resolve(css, button, [], 'before')
    expect([area['inset-block'], area['inset-inline']]).toEqual(['-9px', '-2px'])
    expect(rest['--un-shadow']).toBe('var(--sr-shadow-control)')
    expect(rest['background-color']).toEqual(fill('control'))
    expect(hover['background-color']).toEqual(fill('control-hover'))
    expect(active['background-color']).toEqual(fill('control-active'))
    const holder = button.parentElement!
    expect(resolve(css, holder).opacity).toBe('0%')
    expect(resolve(css, holder, ['hover']).opacity).toBe('100%')
    expect(Number.parseFloat(resolve(css, holder).gap!)).toBeGreaterThanOrEqual(2 * 2)
    expect(sizeOf(hover)).toEqual(sizeOf(rest))
    expect(sizeOf(active)).toEqual(sizeOf(rest))
  }

  it('不能 park 時：移上去與按下維持停用的樣子，仍有說明', async () => {
    const { element: park } = mount(ParkButton, { props: { change }, attachTo: document.body }).get('button')
    expect(park.getAttribute('aria-disabled')).toBe('true')
    expect(park.getAttribute('title')).toBeTruthy()

    const css = await generate(classesIn(park))
    const rest = resolve(css, park)
    expect(rest.color).toEqual(fill('icon'))
    expect(rest.opacity).toBe('55%')
    expect(rest.cursor).toBe('not-allowed')
    for (const states of [['hover'], ['hover', 'active']] as State[][]) {
      const styles = resolve(css, park, states)
      expect(styles['background-color']).toEqual(fill('control'))
      expect(styles.color).toEqual(fill('icon'))
    }
  })

  it('roadmapView 的複製鈕（每一筆）', async () => {
    const item = (file: string) => ({ name: file, file, title: file, statusText: '', group: 'available' as const, progress: null, next: null, needs: null, partOf: null, updatedAt: 0, readFailed: false, body: '' })
    gateway.listRoadmap.mockResolvedValue({ ok: true, targetPath: '/p', dirExists: true, offExists: false, items: [item('a.md'), item('b.md')], refs: { specs: [], changes: [], archived: [], parked: [] } })
    const projects = useProjectsStore()
    projects.loaded = true
    projects.currentPath = '/p'
    projects.projects = [{ path: '/p', name: 'p', current: true, temporary: false, badge: null }]
    useViewStore().currentView = 'roadmap'
    const wrapper = mount(RoadmapView, { attachTo: document.body })
    await flushPromises()

    const buttons = wrapper.element.querySelectorAll('button[aria-label="Copy title"]')
    expect(buttons).toHaveLength(2)
    for (const button of buttons)
      await expectRowButton(button, wrapper.element)
  })
})

type Rgba = [number, number, number, number]

function parseColor(value: string): Rgba {
  const hex = value.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)
  if (hex)
    return [Number.parseInt(hex[1]!, 16), Number.parseInt(hex[2]!, 16), Number.parseInt(hex[3]!, 16), 1]
  const rgb = value.match(/^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/)
  if (rgb)
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), Number(rgb[4])]
  throw new Error(`讀不懂的顏色：${value}`)
}

/** 沿祖先找最近一個定義，讓 .settings-panel 與各階對 --sr-control* 的覆寫生效 */
function variable(css: string, el: Element, name: string): Rgba {
  for (let node: Element | null = el; node; node = node.parentElement) {
    const value = resolve(css, node)[`--sr-${name}`]
    if (value) {
      const reference = value.match(/^var\(--sr-([\w-]+)\)$/)
      return reference ? variable(css, node, reference[1]!) : parseColor(value)
    }
  }
  throw new Error(`沒有定義 --sr-${name}`)
}

function fillOf(css: string, el: Element, states: State[]): Rgba | null {
  const name = resolve(css, el, states)['background-color']?.match(/var\(--sr-([\w-]+)\)/)?.[1]
  return name ? variable(css, el, name) : null
}

/** 把元素的底色疊在它祖先的實際底色上；ancestors 是祖先當下的狀態（例如滑鼠在那一列上） */
function painted(css: string, el: Element, states: State[] = [], ancestors: State[] = []): Rgba {
  const own = fillOf(css, el, states)
  const layers: Rgba[] = []
  for (let node = el.parentElement; node && layers.at(-1)?.[3] !== 1; node = node.parentElement) {
    const fill = fillOf(css, node, ancestors)
    if (fill)
      layers.push(fill)
  }
  const under = layers.reduceRight<Rgba | null>((below, top) => below
    ? [0, 1, 2].map(i => top[i]! * top[3] + below[i]! * (1 - top[3])).concat(below[3]) as Rgba
    : top, null)
  if (!own || !under || under[3] !== 1)
    throw new Error(`疊不出顏色：${el.outerHTML.slice(0, 80)}`)
  const mix = (i: 0 | 1 | 2) => own[i] * own[3] + under[i] * (1 - own[3])
  return [mix(0), mix(1), mix(2), 1]
}

function beneath(css: string, el: Element, ancestors: State[] = []): Rgba {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const found = fillOf(css, node, ancestors)
    if (found)
      return found
  }
  throw new Error('祖先都沒有底色')
}

function expectClose(actual: Rgba, hex: string, label: string) {
  const expected = parseColor(hex)
  for (const i of [0, 1, 2] as const)
    expect(Math.abs(actual[i] - expected[i]), `${label}：${actual.slice(0, 3).map(Math.round)} vs ${hex}`).toBeLessThanOrEqual(3)
}

describe('按鈕底色疊在實際底色上的結果（design D1）', () => {
  const CIRCLE = ['#2a2a2e', '#38383d'] as const
  const TEXT = ['#323237', '#3f3f45'] as const
  const ROW = ['#35353a', '#45454b'] as const

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
  })
  afterEach(() => document.body.replaceChildren())

  const change = (name: string) => ({ name, completedTasks: 1, totalTasks: 2, status: 'in-progress' as const, lastModified: 0, createdAt: null, summary: '' })

  function useProject(view: 'changes' | 'specs' | 'roadmap') {
    const projects = useProjectsStore()
    projects.loaded = true
    projects.currentPath = '/p'
    projects.projects = [{ path: '/p', name: 'p', current: true, temporary: false, badge: null }]
    useViewStore().currentView = view
  }

  async function sheetFor() {
    return `${tokensCss}\n${await generate(classesIn(document.body))}`
  }

  async function changesPage() {
    useProject('changes')
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: [change('a')] })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    gateway.getChangeDetail.mockResolvedValue({ ok: true, detail: { name: 'a', artifacts: [{ id: 'tasks', missing: false, files: [{ path: 'tasks.md', content: '- [ ] one' }] }] } })
    await useChangesStore().load()
    await useDetailStore().show('a')
    const wrapper = mount(ChangesPage, { attachTo: document.body })
    await flushPromises()
    return wrapper
  }

  async function roadmapList() {
    const item = (file: string) => ({ name: file, file, title: file, statusText: '', group: 'other' as const, progress: null, next: null, needs: null, partOf: 'parent', updatedAt: 0, readFailed: false, body: '' })
    gateway.listRoadmap.mockResolvedValue({ ok: true, targetPath: '/p', dirExists: true, offExists: false, items: [item('a.md'), item('b.md')], refs: { specs: [], changes: [], archived: [], parked: [] } })
    useProject('roadmap')
    const wrapper = mount(RoadmapView, { attachTo: document.body })
    await flushPromises()
    return wrapper
  }

  function expectPair(css: string, el: Element, [rest, hover]: readonly [string, string], label: string, ancestors: State[] = []) {
    expectClose(painted(css, el, [], ancestors), rest, `${label} 靜止`)
    expectClose(painted(css, el, ['hover'], ancestors), hover, `${label} 移上去`)
  }

  it('面板上的圓形按鈕：頁首 Refresh、詳情的收合與複製、Changes 標題列的複製與 Park', async () => {
    useProject('specs')
    gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '/p', specs: [{ id: 'a', requirementCount: 1 }] })
    gateway.getSpecContent.mockReturnValue(new Promise(() => {}))
    const list = mount(SpecsView, { attachTo: document.body })
    void useSpecsStore().open('a')
    const detail = mount(SpecPanel, { attachTo: document.body })
    const changes = await changesPage()
    const css = await sheetFor()
    const buttons = [
      list.get('header button').element,
      ...detail.element.querySelectorAll('header button.icon-btn'),
      ...changes.element.querySelectorAll('header button.icon-btn:not([aria-expanded])'),
    ]

    expect(buttons).toHaveLength(5)
    for (const button of buttons)
      expectPair(css, button, CIRCLE, button.getAttribute('aria-label')!)
  })

  it('面板上的文字按鈕：讀取失敗的 Try again 與標題列的 Check all', async () => {
    useProject('specs')
    gateway.listSpecs.mockResolvedValue({ ok: false, targetPath: '/p', error: { kind: 'call-failed', message: 'x' } })
    const list = mount(SpecsView, { attachTo: document.body })
    const changes = await changesPage()
    const css = await sheetFor()
    const buttons = [
      ...list.element.querySelectorAll('button.btn'),
      ...changes.element.querySelectorAll('header button.btn-sm'),
    ]

    expect(buttons.map(el => el.textContent!.trim())).toEqual(['Try again', 'Check all'])
    for (const button of buttons)
      expectPair(css, button, TEXT, button.textContent!.trim())
  })

  it('清單列上的動作：滑鼠在那一列上時', async () => {
    const list = await roadmapList()
    const css = await sheetFor()
    const buttons = list.element.querySelectorAll('article button')

    expect(buttons).toHaveLength(2)
    for (const button of buttons)
      expectPair(css, button, ROW, button.getAttribute('aria-label')!, ['hover'])
  })

  it('選中的那一筆上的按鈕仍比選中的灰底亮', async () => {
    const list = await roadmapList()
    useRoadmapStore().openFile('a.md')
    await flushPromises()
    const css = await sheetFor()
    const buttons = list.element.querySelectorAll('article[aria-current="true"] button')
    const luma = ([r, g, b]: Rgba) => 0.2126 * r + 0.7152 * g + 0.0722 * b

    expect(buttons).toHaveLength(1)
    for (const button of buttons) {
      const under = beneath(css, button)
      expectClose(under, '#35353b', '選中的底色')
      for (const states of [[], ['hover']] as State[][])
        expect(luma(painted(css, button, states))).toBeGreaterThan(luma(under) + 3)
    }
  })

  it('每個 part of 標籤', async () => {
    const wrapper = await roadmapList()
    const css = await sheetFor()
    const tags = [...wrapper.element.querySelectorAll('article span')].filter(el => el.classList.contains('bg-control'))

    expect(tags).toHaveLength(2)
    for (const tag of tags)
      expectClose(painted(css, tag), '#2b2b30', 'part of')
  })

  it('settings 每組淡底色上的圓形與文字按鈕', async () => {
    const settings = useSettingsStore()
    settings.isOpen = true
    settings.tab = 'openspec'
    settings.diagnostics = { configPath: '/c.json', projectPath: '/p', watching: true, appVersion: '1', canReveal: true }
    mount(SettingsModal, { attachTo: document.body })
    await flushPromises()
    const css = await sheetFor()
    const texts = document.querySelectorAll('[role="dialog"] button.btn')
    expect(texts).toHaveLength(1)
    for (const button of texts)
      expectPair(css, button, ['#3a3a3e', '#47474a'], button.textContent!.trim())

    settings.tab = 'about'
    await flushPromises()
    const about = await sheetFor()
    const circles = document.querySelectorAll('[role="dialog"] button.icon-btn')
    expect(circles).toHaveLength(3)
    for (const button of circles)
      expectPair(about, button, button.closest('[data-testid="environment"]') ? ['#323236', '#404044'] : CIRCLE, button.getAttribute('aria-label')!)
  })
})
