// @vitest-environment jsdom
import type { State, Styles } from './uno-styles'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import ChangeCard from '../components/ChangeCard.vue'
import RoadmapView from '../components/RoadmapView.vue'
import { useChangesStore } from '../stores/changes'
import { useProjectsStore } from '../stores/projects'
import { useViewStore } from '../stores/view'
import { classesIn, contrast, element, generate, resolve, token, tokensCss } from './uno-styles'

const gateway = vi.hoisted(() => ({ listRoadmap: vi.fn() }))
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

  it.each([...BUTTONS, 'btn-sm btn-danger'])('%s 停用時移上去與按下維持停用靜止的樣子，仍與一般狀態分得出來', (name) => {
    const el = element(name)
    const enabled = resolve(css, el)
    el.setAttribute('disabled', '')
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
  it.each(['btn-inline', 'side-action', 'menu-item', 'tab-item'])('%s 靜止時沒有按鈕底色與淡邊', async (name) => {
    const css = await generate([name])
    const rest = resolve(css, element(name))
    expect(rest['background-color'] ?? 'transparent').not.toContain('--sr-control')
    expect(rest['--un-shadow']).toBeUndefined()
  })

  it('list-row 沒有外框，圓角 8px；面板級圓角 12px', async () => {
    const css = await generate(['list-row', 'rounded', 'rounded-lg'])
    const row = resolve(css, element('list-row'))
    expect(row['border-width']).toBeUndefined()
    expect(row.border).toBe('0 solid')
    expect(row['border-radius']).toBe('var(--radius-DEFAULT)')
    expect(resolve(css, element('rounded-lg'))['border-radius']).toBe('var(--radius-lg)')
    expect(css).toMatch(/--radius-DEFAULT:\s*8px/)
    expect(css).toMatch(/--radius-lg:\s*12px/)
  })

  it('新的色票名稱都接得到 tokens.css 裡有定義的值', async () => {
    const names = ['panel', 'selected', 'progress', 'attention', 'control', 'control-hover', 'control-active']
    const css = await generate(names.map(name => `bg-${name}`))
    for (const name of names) {
      expect(resolve(css, element(`bg-${name}`))['background-color'], name).toEqual(fill(name))
      expect(tokensCss, name).toMatch(new RegExp(`--sr-${name}:`))
    }
  })
})

describe('卡片上的按鈕', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => document.body.replaceChildren())

  const change = { name: 'a', completedTasks: 1, totalTasks: 2, status: 'in-progress' as const, lastModified: 0, createdAt: null, summary: '' }

  async function expectCardButton(button: Element, root: Element) {
    const css = await generate(classesIn(root))
    const rest = resolve(css, button)
    const hover = resolve(css, button, ['hover'])
    const active = resolve(css, button, ['hover', 'active'])
    expect([rest.width, rest.height]).toEqual(['26px', '26px'])
    expect(resolve(css, button, [], 'before').inset).toBe('-9px')
    expect(rest['--un-shadow']).toBe('var(--sr-shadow-control)')
    expect(rest['background-color']).toEqual(fill('control'))
    expect(hover['background-color']).toEqual(fill('control-hover'))
    expect(active['background-color']).toEqual(fill('control-active'))
    expect(rest.opacity).toBe('0%')
    expect(hover.opacity).toBe('100%')
    expect(sizeOf(hover)).toEqual(sizeOf(rest))
    expect(sizeOf(active)).toEqual(sizeOf(rest))
  }

  it('changeCard 的複製與 Park 兩顆', async () => {
    useChangesStore().parkAvailable = true
    const wrapper = mount(ChangeCard, { props: { change }, attachTo: document.body })
    const buttons = wrapper.element.querySelectorAll('button')
    expect(buttons).toHaveLength(2)
    for (const button of buttons)
      await expectCardButton(button, wrapper.element)
  })

  it('不能 park 時：移上去與按下維持停用的樣子，仍有說明', async () => {
    const wrapper = mount(ChangeCard, { props: { change }, attachTo: document.body })
    const park = wrapper.element.querySelector('button[aria-disabled="true"]')!
    expect(park.getAttribute('title')).toBeTruthy()

    const css = await generate(classesIn(wrapper.element))
    const rest = resolve(css, park)
    expect(rest.color).toEqual(fill('text-3'))
    expect(rest.cursor).toBe('not-allowed')
    for (const states of [['hover'], ['hover', 'active']] as State[][]) {
      const styles = resolve(css, park, states)
      expect(styles['background-color']).toEqual(fill('control'))
      expect(styles.color).toEqual(fill('text-3'))
    }
  })

  it('roadmapView 卡片的複製鈕（每一張）', async () => {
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
      await expectCardButton(button, wrapper.element)
  })
})
