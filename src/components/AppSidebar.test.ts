// @vitest-environment jsdom
import type { ProjectEntry } from '../api'
import type { OpenSpecGateway } from '../api/types'
import type { State } from '../styles/uno-styles'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App.vue'
import { useAppUpdateStore } from '../stores/app-update'
import { useAskStore } from '../stores/ask'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { useSpecsStore } from '../stores/specs'
import { useViewStore } from '../stores/view'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import AppSidebar from './AppSidebar.vue'
import { askRecord } from './ask-fixture'

const gateway = vi.hoisted(() => ({
  getGitState: vi.fn(async () => ({ kind: 'not-a-repo' as const })),
  checkAppUpdate: vi.fn(async () => ({ status: 'current' })),
  listAskRecords: vi.fn(async () => ({ ok: true, records: [] })),
  listChanges: vi.fn(),
  listParked: vi.fn(),
  listProjects: vi.fn(),
  switchProject: vi.fn(),
  listSpecs: vi.fn(),
  listArchived: vi.fn(),
  listRoadmap: vi.fn(),
  getChangeDetail: vi.fn(),
  getSpecContent: vi.fn(),
  getArchivedDetail: vi.fn(),
  subscribeToChanges: vi.fn(),
  subscribeToGitChanges: vi.fn(),
  pickFolder: vi.fn<OpenSpecGateway['pickFolder']>(),
  addProject: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)

const counted = (length: number) => Array.from({ length }, () => ({ completedTasks: 1, totalTasks: 2 }))
const project = (name: string, current = false): ProjectEntry => ({ path: `/${name}`, name, current, temporary: false, badge: counted(3) })
const change = (name: string) => ({ name, completedTasks: 1, totalTasks: 2, status: 'in-progress' as const, lastModified: 1, createdAt: null, summary: '' })

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  // jsdom 沒有 matchMedia，品牌記號掛上時要用
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
  gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '', changes: ['a', 'b'].map(change) })
  gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
  gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '', specs: Array.from({ length: 12 }, (_, i) => ({ id: `${i}`, requirementCount: 1 })) })
  gateway.listArchived.mockResolvedValue({ ok: false, targetPath: '', error: { kind: 'cli-outdated', message: 'x' } })
  gateway.listRoadmap.mockResolvedValue({ ok: true, targetPath: '', items: [] })
  gateway.getChangeDetail.mockReturnValue(new Promise(() => {}))
})
afterEach(() => document.body.replaceChildren())

async function sidebar(...entries: ProjectEntry[]) {
  const projects = useProjectsStore()
  projects.projects = entries
  projects.currentPath = entries.find(each => each.current)?.path ?? null
  projects.loaded = true
  const wrapper = mount(AppSidebar, { attachTo: document.body })
  await useChangesStore().load()
  await flushPromises()
  const item = (name: string) => wrapper.findAll('li').find(li => li.attributes('data-project-path') === `/${name}`)!
  const pages = () => wrapper.findAll('[aria-label="Pages"] button')
  return { wrapper, item, pages }
}

const words = (text: string) => text.replace(/\s+/g, ' ').trim()

describe('側欄：四頁列在目前專案底下', () => {
  it('只有目前專案底下有四頁，依序附數量、沒有圖示，取不到的留空；目前的頁讀得出來', async () => {
    const { item, pages } = await sidebar(project('demo', true), project('side'))
    expect(item('side').find('[aria-label="Pages"]').exists()).toBe(false)
    expect(item('demo').findAll('[aria-label="Pages"] button').map(page => words(page.text()))).toEqual(['Changes2', 'Specs12', 'Archived', 'Roadmap0'])
    for (const page of pages())
      expect(page.find('[class*="i-lucide-"]').exists()).toBe(false)
    expect(pages().map(page => page.attributes('aria-current'))).toEqual(['page', undefined, undefined, undefined])
  })

  it('離開 Changes 時留著正在看的那一筆、標示跟著移動、焦點留在該項', async () => {
    const { pages } = await sidebar(project('demo', true))
    void useDetailStore().show('a')
    const roadmap = pages()[3]!
    ;(roadmap.element as HTMLElement).focus()
    await roadmap.trigger('click')
    expect(useViewStore().currentView).toBe('roadmap')
    expect(useDetailStore().changeName).toBe('a')
    expect(pages().map(page => page.attributes('aria-current'))).toEqual([undefined, undefined, undefined, 'page'])
    expect(document.activeElement).toBe(roadmap.element)
  })

  it('點目前的頁沒有反應：不重新載入，詳情維持開啟', async () => {
    const { pages } = await sidebar(project('demo', true))
    await pages()[1]!.trigger('click')
    const specs = useSpecsStore()
    specs.openId = 'one'
    gateway.listSpecs.mockClear()
    await pages()[1]!.trigger('click')
    await flushPromises()
    expect(specs.openId).toBe('one')
    expect(gateway.listSpecs).not.toHaveBeenCalled()
  })

  it('點另一個專案：四頁移到它底下，主區回到 Changes', async () => {
    const { item, pages } = await sidebar(project('demo', true), project('side'))
    await pages()[1]!.trigger('click')
    const snapshot = { projects: [project('demo'), project('side', true)], currentPath: '/side', badgesIncluded: true }
    gateway.switchProject.mockResolvedValue({ ok: true, snapshot })
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot })
    await item('side').get('button').trigger('click')
    await flushPromises()
    expect(item('demo').find('[aria-label="Pages"]').exists()).toBe(false)
    expect(item('side').findAll('[aria-label="Pages"] button')).toHaveLength(4)
    expect(useViewStore().currentView).toBe('changes')
  })

  it('目前專案那一行沒有圖示，其他專案有', async () => {
    const { item } = await sidebar(project('demo', true), project('side'))
    expect(item('demo').get('button').text()).toBe('demo')
    expect(words(item('side').get('button').text())).toBe('side3 active changes')
  })

  it('openspec 有新版時，Settings 關著的側欄不提示', async () => {
    const { wrapper } = await sidebar(project('demo', true))
    const settings = useSettingsStore()
    settings.settings = { mode: 'auto', bin: 'openspec', version: '1.14.1', message: null }
    const before = wrapper.html()
    settings.updateCheck = { status: 'available', latest: '9.9.9', command: 'pnpm add -g openspec' }
    await flushPromises()
    expect(wrapper.html()).toBe(before)
  })

  it('沒有專案時不列出四頁，仍可加入專案與打開 Settings', async () => {
    const { wrapper } = await sidebar()
    expect(wrapper.find('[aria-label="Pages"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('No projects yet.')
    const buttons = wrapper.findAll('button')
    expect(buttons.map(button => button.attributes('aria-label') ?? button.text())).toEqual(['Add project', 'Settings'])
    vi.spyOn(useSettingsStore(), 'open').mockResolvedValue()
    await buttons[1]!.trigger('click')
    expect(useSettingsStore().open).toHaveBeenCalledExactlyOnceWith()
  })
})

describe('側欄：Ask AI', () => {
  it('在 Projects 上方、不跟著清單捲動、沒有數量；點了換到 Ask，四頁都不是灰底，目前專案不變', async () => {
    const { wrapper, pages } = await sidebar(project('demo', true))
    const button = wrapper.get('[data-test="ask"]')
    expect(words(button.text())).toBe('Ask AIAbout your projects')
    expect(button.element.closest('nav')).toBeNull()
    expect(button.element.compareDocumentPosition(wrapper.get('nav').element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await pages()[1]!.trigger('click')
    await button.trigger('click')
    expect(useViewStore().currentView).toBe('ask')
    expect(button.attributes('aria-current')).toBe('page')
    expect(pages().every(page => page.attributes('aria-current') === undefined)).toBe(true)
    expect(useProjectsStore().currentPath).toBe('/demo')
  })

  it('從 Ask 點目前專案或 Changes，回到 Changes 接著看離開前的那一筆', async () => {
    const { wrapper, item, pages } = await sidebar(project('demo', true))
    void useDetailStore().show('b')
    for (const back of [() => item('demo').get('button'), () => pages()[0]!]) {
      await wrapper.get('[data-test="ask"]').trigger('click')
      await back().trigger('click')
      expect(useViewStore().currentView).toBe('changes')
      expect(useDetailStore().changeName).toBe('b')
    }
  })

  it('沒有專案時不列出', async () => {
    const { wrapper } = await sidebar()
    expect(wrapper.find('[data-test="ask"]').exists()).toBe(false)
  })

  it('還有題目在查就顯示進行中；都查完而有還沒看過的才是圓點；兩種都讀得出來', async () => {
    const { wrapper } = await sidebar(project('demo', true))
    const ask = useAskStore()
    const label = () => words(wrapper.get('[data-test="ask"]').text())
    ask.records = [askRecord('a', 'done'), askRecord('b', 'running')]
    ask.unseen.add('a')
    await flushPromises()
    expect(label()).toBe('Ask AIAbout your projectsLooking things up')
    ask.records = [askRecord('a', 'done'), askRecord('b', 'done')]
    await flushPromises()
    expect(label()).toBe('Ask AIAbout your projectsNew result')
    ask.unseen.clear()
    await flushPromises()
    expect(label()).toBe('Ask AIAbout your projects')
  })
  it('有專案但還沒有目前專案時不列出', async () => {
    const { wrapper } = await sidebar(project('demo'), project('side'))
    expect(wrapper.findAll('li')).toHaveLength(2)
    expect(wrapper.find('[data-test="ask"]').exists()).toBe(false)
  })

  it('名稱與專案名稱左緣相同，圖示是星星、有淡色底；滑過或目前的頁時那層底消失', async () => {
    const { wrapper, item } = await sidebar(project('demo', true))
    const css = await generate(classesIn(document.body))
    const of = (el: Element) => resolve(css, el)
    const px = (value: string | undefined) => Number.parseFloat(value!)
    const button = wrapper.get('[data-test="ask"]')
    const icon = wrapper.get('[data-test="ask-icon"]')
    const outer = px(of(button.element.parentElement!)['padding-inline'])
    const left = px(of(button.element)['padding-left'])
    const row = of(item('demo').get('button').element)
    const folder = item('demo').get('[data-side-icon]').element
    const projectNameLeft = px(of(wrapper.get('nav').element)['padding-inline']) + px(row['padding-inline']) + px(of(folder).width) + px(row.gap)
    expect(projectNameLeft).toBe(48)
    expect(outer + left + px(of(icon.element).width) + px(of(button.element).gap)).toBe(projectNameLeft)
    expect(left + px(of(icon.element).width) / 2).toBe(px(row['padding-inline']) + px(of(folder).width) / 2)
    expect(icon.find('.i-lucide-sparkles').exists()).toBe(true)
    expect(button.find('[class*="question"]').exists()).toBe(false)
    expect(of(icon.element)['background-color']).toContain('var(--sr-side-plus)')

    expect(resolve(css, icon.element, ['hover'])['background-color']).toContain('transparent')
    await button.trigger('click')
    expect(resolve(css, icon.element)['background-color']).toContain('transparent')
  })

  it('尺寸與顏色照 design D1、D3', async () => {
    const { wrapper } = await sidebar(project('demo', true))
    const css = await generate(classesIn(document.body))
    const of = (el: Element) => resolve(css, el)
    const size = (el: Element) => css.match(new RegExp(`${of(el)['font-size']!.match(/var\((--[\w-]+)\)/)![1]}:\\s*([\\d.]+px)`))![1]
    const button = wrapper.get('[data-test="ask"]').element
    const icon = wrapper.get('[data-test="ask-icon"]').element
    const glyph = icon.firstElementChild!
    const name = wrapper.get('.ask-ai-name').element
    const about = wrapper.get('.ask-ai-about').element
    expect([of(button).height, of(button)['border-radius']]).toEqual(['42px', expect.stringMatching(/10px|radius-row/)])
    expect([of(icon).width, of(icon).height, of(icon)['border-radius']]).toEqual(['30px', '30px', '9px'])
    expect([of(glyph).width, of(glyph).height]).toEqual(['16px', '16px'])
    expect([size(name), of(name)['line-height'], of(name)['font-weight'], of(name).color]).toEqual(['14.5px', '20px', expect.stringContaining('medium'), expect.stringContaining('var(--sr-text)')])
    expect([size(about), of(about)['line-height'], of(about).color]).toEqual(['12px', '16px', expect.stringContaining('var(--sr-text-3)')])
    expect(of(icon)['transition-duration']).toBe('150ms')
  })

  it('整項的底色：滑過、按下、目前的頁各一種；目前的頁在滑過與按下時維持選取色', async () => {
    const { wrapper } = await sidebar(project('demo', true))
    const button = wrapper.get('[data-test="ask"]')
    const background = async (states: State[] = []) => resolve(await generate(classesIn(document.body)), button.element, states)['background-color'] ?? 'transparent'
    expect(await background()).toBe('transparent')
    expect(await background(['hover'])).toContain('var(--sr-side-hover)')
    expect(await background(['hover', 'active'])).toContain('var(--sr-panel)')
    await button.trigger('click')
    for (const states of [[], ['hover'], ['hover', 'active']] as State[][])
      expect(await background(states)).toContain('var(--sr-side-selected)')
  })

  describe('說明的出現與收起', () => {
    const source = readFileSync(join(import.meta.dirname, '../styles/interactions.css'), 'utf8')

    interface Env { finePointer?: boolean, reducedMotion?: boolean }

    function sheetFor({ finePointer = true, reducedMotion = false }: Env): string {
      const applies: Record<string, boolean> = {
        '(hover: hover) and (pointer: fine)': finePointer,
        '(prefers-reduced-motion: reduce)': reducedMotion,
      }
      const style = document.createElement('style')
      style.textContent = source
      document.head.append(style)
      const longhands = (body: string) => body.replace(/(?<![-\w])transition:\s*([^;]+);?/g, (_, value: string) => {
        const [property, duration = '0s', easing = 'ease', delay = '0s'] = value.trim().split(/\s+/)
        return `transition-property: ${property}; transition-duration: ${duration}; transition-timing-function: ${easing}; transition-delay: ${delay};`
      })
      const flatten = (rules: CSSRuleList): string[] => [...rules].flatMap((rule) => {
        if (rule instanceof CSSStyleRule)
          return rule.selectorText.includes('.ask-ai') ? [`${rule.selectorText} { ${longhands(rule.style.cssText)} }`] : []
        if (rule instanceof CSSMediaRule)
          return applies[rule.media.mediaText] ? flatten(rule.cssRules) : []
        return []
      })
      const css = flatten(style.sheet!.cssRules).join('\n')
      style.remove()
      return css
    }

    async function parts() {
      const { wrapper } = await sidebar(project('demo', true))
      const name = wrapper.get('.ask-ai-name').element
      const about = wrapper.get('.ask-ai-about').element
      const utilities = await generate(classesIn(document.body))
      const look = (el: Element, states: State[] = [], env: Env = {}) => resolve(`${utilities}\n${sheetFor(env)}`, el, states)
      return { wrapper, name, about, look }
    }

    const motion = (property: string, duration: string, delay: string) => ({
      'transition-property': property,
      'transition-duration': duration,
      'transition-timing-function': 'var(--sr-ease-out)',
      'transition-delay': delay,
    })

    it('平常名稱下移 8px、說明透明但輔助工具讀得到；停在 Ask 頁也一樣', async () => {
      const { wrapper, name, about, look } = await parts()
      const button = wrapper.get('[data-test="ask"]')
      for (const current of [false, true]) {
        if (current)
          await button.trigger('click')
        expect(look(name).transform).toBe('translateY(8px)')
        expect(look(about).opacity).toBe('0')
        expect(look(about).display).not.toBe('none')
        expect(look(about).visibility).toBeUndefined()
        expect(about.textContent).toBe('About your projects')
        expect(about.closest('[aria-hidden]')).toBeNull()
        expect(button.element.contains(about)).toBe(true)
      }
    })

    it('滑鼠停留等一下才動（滑鼠只是經過就不出現），離開不等', async () => {
      const { name, about, look } = await parts()
      expect(look(name, ['hover'])).toMatchObject({ transform: 'none', ...motion('transform', '180ms', '100ms') })
      expect(look(about, ['hover'])).toMatchObject({ opacity: '1', ...motion('opacity', '150ms', '140ms') })
      expect(look(name)).toMatchObject(motion('transform', '120ms', '0s'))
      expect(look(about)).toMatchObject(motion('opacity', '100ms', '0s'))
    })

    it('沒有滑鼠停留能力的裝置，停留樣式不套用', async () => {
      const { name, about, look } = await parts()
      const env = { finePointer: false }
      expect(look(name, ['hover'], env).transform).toBe('translateY(8px)')
      expect(look(about, ['hover'], env).opacity).toBe('0')
    })

    it('鍵盤選到直接到位、直接出現，滑鼠同時停在上面也一樣', async () => {
      const { name, about, look } = await parts()
      for (const states of [['focus-visible'], ['focus-visible', 'hover']] as State[][]) {
        for (const finePointer of [true, false]) {
          expect(look(name, states, { finePointer })).toMatchObject({ 'transform': 'none', 'transition-property': 'none', 'transition-duration': '0s', 'transition-delay': '0s' })
          expect(look(about, states, { finePointer })).toMatchObject({ 'opacity': '1', 'transition-property': 'none', 'transition-duration': '0s', 'transition-delay': '0s' })
        }
      }
    })

    it('減少動態時名稱出現與收起都沒有移動的過程，說明仍淡入', async () => {
      const { name, about, look } = await parts()
      const env = { reducedMotion: true }
      expect(look(name, [], env)['transition-duration']).toBe('0s')
      expect(look(name, ['hover'], env)).toMatchObject({ 'transform': 'none', 'transition-duration': '0s' })
      expect(look(about, ['hover'], env)).toMatchObject({ opacity: '1', ...motion('opacity', '150ms', '140ms') })
    })

    it('出現前後這一項的高度與 Projects 標題的版面不變：只有透明度、位移、顏色在變', async () => {
      const { wrapper, look } = await parts()
      const block = wrapper.get('[data-test="ask"]').element.parentElement!
      const title = wrapper.findAll('p').find(each => each.text() === 'Projects')!.element
      const elements = [block, ...block.querySelectorAll('*'), title]
      const paintOnly = /^(?:--|opacity$|transform$|transition|color$|background-color$|outline)/
      const layout = (el: Element, states: State[]) => Object.fromEntries(Object.entries(look(el, states)).filter(([property]) => !paintOnly.test(property)))
      for (const states of [['hover'], ['focus-visible'], ['hover', 'active']] as State[][]) {
        for (const el of elements)
          expect(layout(el, states)).toEqual(layout(el, []))
      }
      expect(look(block.firstElementChild!).height).toBe('42px')
    })
  })
})

describe('側欄：版面', () => {
  it('專案很多時只有清單捲動：標題、Add project、Settings 都在捲動範圍外且不縮', async () => {
    const { wrapper } = await sidebar(project('demo', true), ...Array.from({ length: 10 }, (_, i) => project(`p${i}`)))
    const css = await generate(classesIn(document.body))
    const scrollers = [wrapper.element, ...wrapper.element.querySelectorAll('*')].filter(el => resolve(css, el)['overflow-y'] === 'auto')
    expect(scrollers).toHaveLength(1)
    expect(scrollers[0]!.querySelectorAll('li')).toHaveLength(11)
    expect(scrollers[0]!.textContent).not.toMatch(/Projects|Add project|Settings/)
    const box = wrapper.get('button[aria-label="Settings"]').element.parentElement!.parentElement!
    expect(box.textContent).toContain('Add project')
    expect(resolve(css, box)['flex-shrink']).toBe('0')
  })

  it('尺寸照 design D3：專案列、四頁與品牌列', async () => {
    const { wrapper, item, pages } = await sidebar(project('demo', true))
    const css = await generate(classesIn(document.body))
    const of = (el: Element) => resolve(css, el)
    const size = (el: Element) => css.match(new RegExp(`${of(el)['font-size']!.match(/var\((--[\w-]+)\)/)![1]}:\\s*([\\d.]+px)`))![1]
    const row = item('demo').get('button').element
    expect([of(row).height, of(row)['padding-inline'], of(row).gap, size(row)]).toEqual(['36px', '10px', '12px', '14.5px'])
    const page = pages()[0]!.element
    expect([of(page).height, of(page)['padding-left'], of(page)['padding-right'], size(page), size(page.lastElementChild!)]).toEqual(['34px', '8px', '10px', '14px', '12px'])
    const brand = of(wrapper.element.firstElementChild!)
    expect([brand['padding-top'], brand['padding-right'], brand['padding-bottom'], brand['padding-left'], brand.gap]).toEqual(['6px', '14px', '12px', '14px', '8px'])
  })

  it('記號 38×38，置中在 50px 高的位置，品牌列總高 68px 且不換行', async () => {
    const { wrapper } = await sidebar(project('demo', true))
    const css = await generate(classesIn(document.body))
    const of = (el: Element) => resolve(css, el)
    const row = wrapper.element.firstElementChild!
    const mark = row.firstElementChild!
    const svg = mark.querySelector('svg')!

    expect([of(mark).height, of(mark).width, of(mark)['flex-shrink'], of(mark)['align-items']]).toEqual(['50px', '38px', '0', 'center'])
    expect([of(svg).height, of(svg).width]).toEqual(['38px', '38px'])
    expect([of(row)['padding-top'], of(row)['padding-bottom'], of(row)['align-items'], of(row)['flex-shrink']]).toEqual(['6px', '12px', 'center', '0'])
    expect(of(row)['flex-wrap']).toBeUndefined()
    expect([...row.children]).toEqual([mark, row.querySelector('span')])
  })
})

describe('側欄：明暗', () => {
  const token = (name: string) => expect.stringContaining(`var(--sr-${name})`)

  async function look(...entries: ProjectEntry[]) {
    const context = await sidebar(...entries)
    const css = await generate(classesIn(document.body))
    return { ...context, of: (el: Element, states: ('hover' | 'active')[] = []) => resolve(css, el, states) }
  }

  it('側欄的 Projects 標題是最暗的一階、比專案名稱小，滑過沒有任何變化', async () => {
    const { wrapper, item, of } = await look(project('demo', true), project('side'))
    const title = wrapper.findAll('p').find(p => p.text() === 'Projects')!.element
    expect(of(title).color).toEqual(token('side-quiet'))
    expect(of(title, ['hover'])).toEqual(of(title))
    expect(of(title)['font-size']).toContain('ui-menu')
    expect(of(item('side').get('button').element)['font-size']).toContain('ui-side')
  })

  it('目前的專案與目前的頁最亮，其他專案次亮，其他三頁再暗一階', async () => {
    const { item, pages, of } = await look(project('demo', true), project('side'), project('other'))
    expect(of(item('demo').get('button').element).color).toEqual(token('text'))
    for (const name of ['side', 'other'])
      expect(of(item(name).get('button').element).color, name).toEqual(token('text-2'))
    const [current, ...rest] = pages().map(page => of(page.element))
    expect([current!.color, current!['background-color']]).toEqual([token('text'), token('side-selected')])
    for (const page of rest) {
      expect(page.color).toEqual(token('text-3'))
      expect(page['background-color'] ?? 'transparent').toBe('transparent')
    }
  })

  it('其他每個專案的圖示比名稱暗，滑過時跟名稱一起變亮並出現底色；目前專案的圖示跟名稱同色', async () => {
    const { item, of } = await look(project('demo', true), project('side'), project('other'))
    for (const name of ['side', 'other']) {
      const row = item(name).get('button').element
      const icon = row.querySelector('[data-side-icon]')!
      expect(of(icon).color, name).toEqual(token('side-icon'))
      expect(of(icon, ['hover']).color, name).toBe('inherit')
      expect([of(row, ['hover']).color, of(row, ['hover'])['background-color']], name).toEqual([token('text'), token('side-hover')])
    }
    expect(of(item('demo').get('[data-side-icon]').element).color).toBe('inherit')
  })

  it('四頁的數量平常是最暗的一階，滑過換成 text-3，目前的頁換成 text-2', async () => {
    const { pages, of } = await look(project('demo', true))
    const counts = pages().map(page => page.element.lastElementChild!)
    expect(of(counts[0]!).color).toEqual(token('text-2'))
    for (const count of counts.slice(1)) {
      expect(of(count).color).toEqual(token('side-quiet'))
      expect(of(count, ['hover']).color).toEqual(token('text-3'))
    }
  })

  it('每個暫時項的 temp 是最暗的一階，所在的列有底色時換成 text-3', async () => {
    const temporary = (name: string) => ({ ...project(name), temporary: true })
    const { item, of } = await look(temporary('one'), temporary('two'), project('demo', true))
    for (const name of ['one', 'two']) {
      const mark = item(name).findAll('span').find(span => span.text() === 'temp')!.element
      expect(of(mark).color, name).toEqual(token('side-quiet'))
      expect(of(mark, ['hover']).color, name).toEqual(token('text-3'))
    }
  })

  it('切換途中其他專案變淡、游標表示不能按，按下的底色不變', async () => {
    const { item, of } = await look(project('demo', true), project('side'), project('other'))
    useProjectsStore().busy = true
    await flushPromises()
    for (const name of ['side', 'other']) {
      const style = of(item(name).get('button').element, ['hover', 'active'])
      expect([style.opacity, style.cursor, style['background-color']], name).toEqual(['55%', 'not-allowed', token('side-hover')])
    }
    expect(of(item('demo').get('button').element).opacity).not.toBe('55%')
  })
})

describe('側欄：分支線與左緣', () => {
  async function look(...entries: ProjectEntry[]) {
    const context = await sidebar(...entries)
    const css = await generate(classesIn(document.body))
    return {
      ...context,
      of: (el: Element) => resolve(css, el),
      line: (sheet = css) => context.pages().map(page => resolve(sheet, page.element, [], 'before')),
    }
  }

  const px = (value: string | undefined) => Number.parseFloat(value!)

  it('每一頁各有一段線：左與下兩邊、左下圓角、由透明漸漸變清楚，停在灰底左邊、不超出自己那一頁的下緣', async () => {
    const { line } = await look(project('demo', true), project('side'))
    expect(line()).toHaveLength(4)
    for (const each of line()) {
      expect([each['border-left-width'], each['border-bottom-width'], each['border-top-width'], each['border-right-width']]).toEqual(['1px', '1px', undefined, undefined])
      expect(Object.values(each).join(' ')).toContain('var(--sr-side-branch)')
      expect(each['border-bottom-left-radius']).toContain('radius')
      expect(each.mask).toMatch(/linear-gradient\(transparent,\s*#000 55%\)/)
      expect(each['-webkit-mask']).toMatch(/linear-gradient\(transparent,\s*#000 55%\)/)
      expect(px(each.left) + px(each['border-left-width']) + px(each.width)).toBe(0)
      expect(px(each.top) + px(each.height) + px(each['border-bottom-width'])).toBeLessThan(34)
    }
  })

  it('目前專案出現移除確認時，第一段線從確認框下緣開始；取消後回到圖示下方', async () => {
    const { item, line, of } = await look(project('demo', true))
    const groupTop = () => px(of(item('demo').get('[aria-label="Pages"]').element)['padding-top'])
    await item('demo').get('[data-remove]').trigger('click')
    expect(item('demo').text()).toContain('Nothing on disk is deleted')
    const confirming = line(await generate(classesIn(document.body)))
    expect(-px(confirming[0]!.top)).toBe(groupTop())
    expect(confirming.slice(1).map(each => each.top)).toEqual(['-18px', '-18px', '-18px'])
    expect(px(confirming[0]!.top) + px(confirming[0]!.height)).toBe(17.5)

    await item('demo').findAll('button').find(button => button.text() === 'Cancel')!.trigger('click')
    expect(line()[0]!.top).toBe('-11px')
  })

  it('專案名稱、四頁名稱與 Show n more 的左緣都距離側欄 48px，四頁的灰底從 40px 開始', async () => {
    const { wrapper, item, pages, of } = await look(project('demo', true), ...Array.from({ length: 12 }, (_, i) => project(`p${i}`)))
    const nav = px(of(wrapper.get('nav').element)['padding-inline'])
    const row = of(item('p0').get('button').element)
    expect(nav + px(row['padding-inline']) + px(of(item('p0').get('[data-side-icon]').element).width) + px(row.gap)).toBe(48)

    const grey = nav + px(of(item('demo').get('[aria-label="Pages"]').element)['padding-left'])
    expect(grey).toBe(40)
    expect(grey + px(of(pages()[0]!.element)['padding-left'])).toBe(48)

    const more = wrapper.findAll('button').find(button => button.text().startsWith('Show'))!
    expect(nav + px(of(more.element)['padding-left'])).toBe(48)
  })

  it('沒有 Ask AI 時 Projects 標題上方是 8px', async () => {
    const { wrapper, of } = await look()
    const title = wrapper.findAll('p').find(p => p.text() === 'Projects')!.element
    expect(of(title)['padding-top']).toBe('8px')
  })

  it('清單第一列的焦點框不會被捲動區切掉', async () => {
    const { wrapper, item, of } = await look(project('demo', true))
    const css = await generate(classesIn(document.body))
    const ring = resolve(css, item('demo').get('button').element, ['focus-visible'])
    const nav = of(wrapper.get('nav').element)
    expect(nav['overflow-y']).toBe('auto')
    const room = px(nav['padding-top'] ?? nav['padding-block'] ?? '0px')
    expect(room).toBeGreaterThanOrEqual(px(ring['outline-width']) + px(ring['outline-offset']))
  })
})

describe('側欄：組成與各專案的數量', () => {
  it('由上到下為品牌、Projects、清單、貼底的一排；Add project 有圖示與文字，Settings 只有齒輪', async () => {
    const { wrapper } = await sidebar(project('demo', true), project('side'))
    const text = words(wrapper.text())
    const order = ['Specrun', 'Projects', 'demo', 'Changes', 'Roadmap', 'side', 'Add project'].map(label => text.indexOf(label))
    expect(order).not.toContain(-1)
    expect(order).toEqual([...order].sort((a, b) => a - b))

    const settings = wrapper.get('button[aria-label="Settings"]')
    expect([settings.text(), settings.attributes('title')]).toEqual(['', 'Settings'])
    const add = wrapper.findAll('button').find(button => button.text() === 'Add project')!
    expect(add.element.nextElementSibling).toBe(settings.element)
    const css = await generate(classesIn(document.body))
    for (const button of [add, settings]) {
      expect(resolve(css, button.element)['background-color'] ?? 'transparent').toBe('transparent')
      expect(resolve(css, button.element)['--un-border-style']).toBeUndefined()
      expect(button.find('[class*="i-lucide-"]').exists()).toBe(true)
    }
  })

  it('滑過齒輪與 Add project：一起變亮並出現圓形底色；加號在淡色圓底裡；各段之間沒有分隔線', async () => {
    const { wrapper } = await sidebar(project('demo', true))
    const css = await generate(classesIn(document.body))
    const gear = wrapper.get('button[aria-label="Settings"]').element
    const add = gear.previousElementSibling!
    const look = (el: Element, states: ('hover' | 'active')[] = []) => resolve(css, el, states)

    expect(look(gear).color).toContain('var(--sr-side-icon)')
    expect(look(add).color).toContain('var(--sr-text-3)')
    for (const button of [gear, add]) {
      expect(look(button, ['hover']).color).toContain('var(--sr-text)')
      expect(look(button, ['hover'])['background-color']).toContain('var(--sr-side-foot-hover)')
      expect(look(button, ['hover', 'active'])['background-color']).toContain('var(--sr-side-foot-active)')
      expect(look(button)['border-radius']).toContain('infinity')
      expect(look(button)['transition-property']?.split(',')).toEqual(expect.arrayContaining(['background-color', 'scale']))
      expect(look(button)['--un-scale-x']).toBe('1')
      expect([look(button, ['hover', 'active'])['--un-scale-x'], look(button, ['hover', 'active'])['--un-scale-y']]).toEqual(['0.96', '0.96'])
    }
    add.setAttribute('disabled', '')
    expect(look(add, ['hover', 'active'])['--un-scale-x']).toBe('100%')
    add.removeAttribute('disabled')
    const circle = add.firstElementChild!
    expect([look(circle).width, look(circle).height]).toEqual(['24px', '24px'])
    expect(look(circle)['background-color']).toContain('var(--sr-side-plus)')
    expect(look(circle, ['hover'])['background-color']).toContain('var(--sr-side-plus-hover)')
    expect(look(circle)['border-radius']).toContain('infinity')

    const bottom = gear.parentElement!.parentElement!
    for (const section of [...wrapper.element.children, bottom, wrapper.get('nav').element])
      expect(Object.entries(look(section)).filter(([name, value]) => name.startsWith('border') && !/^0(?:px)? solid$/.test(value))).toEqual([])
    expect(wrapper.find('hr').exists()).toBe(false)
  })

  it('沒有專案時底部與更新卡片照常', async () => {
    const { wrapper } = await sidebar()
    useAppUpdateStore().state = { kind: 'available', version: '0.8.0' }
    await flushPromises()
    expect(wrapper.findAll('button').map(button => button.attributes('aria-label') ?? button.text())).toEqual(['Update', 'Add project', 'Settings'])
  })

  it('鍵盤順序為更新、Add project、Settings', async () => {
    const { wrapper } = await sidebar(project('demo', true))
    useAppUpdateStore().state = { kind: 'available', version: '0.8.0' }
    await flushPromises()
    const last = wrapper.findAll('button').slice(-3)
    expect(last.map(button => button.attributes('aria-label') ?? button.text())).toEqual(['Update', 'Add project', 'Settings'])
    for (const button of last)
      expect(button.attributes('tabindex')).toBeUndefined()
  })

  it('切換專案途中 Add project 不能按；按 Add project 會收掉開著的移除確認', async () => {
    const { wrapper, item } = await sidebar(project('demo', true), project('side'))
    const add = () => wrapper.findAll('button').find(button => button.text() === 'Add project')!
    useProjectsStore().busy = true
    await flushPromises()
    expect(add().attributes('disabled')).toBeDefined()

    useProjectsStore().busy = false
    await flushPromises()
    await item('side').get('[data-remove]').trigger('click')
    gateway.pickFolder.mockResolvedValue({ status: 'canceled' })
    await add().trigger('click')
    await flushPromises()
    expect(item('side').text()).not.toContain('Nothing on disk is deleted')
  })

  it('其他每個專案各讀得到自己的筆數，沒有或取不到的空白', async () => {
    const { item } = await sidebar(
      project('demo', true),
      { ...project('side'), badge: counted(5) },
      { ...project('other'), badge: [] },
      { ...project('gone'), badge: null },
    )
    expect(['side', 'other', 'gone'].map(name => words(item(name).get('button').text()))).toEqual(['side5 active changes', 'other', 'gone'])
  })

  it('在 Specs 頁打開 Settings：頁不變、底色仍在 Specs，Settings 沒有底色', async () => {
    const { wrapper, pages } = await sidebar(project('demo', true))
    await pages()[1]!.trigger('click')
    const settings = wrapper.get('button[aria-label="Settings"]')
    vi.spyOn(useSettingsStore(), 'open').mockResolvedValue()
    await settings.trigger('click')

    const css = await generate(classesIn(document.body))
    expect(useViewStore().currentView).toBe('specs')
    expect(pages()[1]!.attributes('aria-current')).toBe('page')
    expect(resolve(css, settings.element)['background-color'] ?? 'transparent').toBe('transparent')
    expect(settings.attributes('aria-current')).toBeUndefined()
  })

  it('從空清單加入專案後：出現該專案與四頁，主區為 Changes 頁', async () => {
    const { wrapper, item } = await sidebar()
    const snapshot = { projects: [project('demo', true)], currentPath: '/demo', badgesIncluded: true }
    gateway.pickFolder.mockResolvedValue({ status: 'picked', path: '/demo' })
    gateway.addProject.mockResolvedValue({ ok: true, snapshot })
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot })
    await wrapper.findAll('button').find(button => button.text() === 'Add project')!.trigger('click')
    await flushPromises()

    expect(item('demo').findAll('[aria-label="Pages"] button')).toHaveLength(4)
    expect(useViewStore().currentView).toBe('changes')
  })

  it('尺寸照 design D3：標題、四頁的左緣與下一個專案的間距、底部', async () => {
    const { wrapper, item, pages } = await sidebar(project('demo', true), project('side'))
    const css = await generate(classesIn(document.body))
    const of = (el: Element) => resolve(css, el)
    const title = wrapper.findAll('p').find(p => p.text() === 'Projects')!.element
    expect([of(title)['padding-top'], of(title)['padding-bottom'], of(title)['padding-inline'], of(title)['font-weight']]).toEqual(['26px', '8px', '20px', expect.stringContaining('medium')])
    expect(of(title)['text-transform']).toBeUndefined()

    const group = item('demo').get('[aria-label="Pages"]').element
    expect([of(group).gap, of(group)['padding-left'], of(group)['padding-top'], of(group)['padding-bottom'], of(item('demo').element.parentElement!).gap]).toEqual(['2px', '30px', '3px', '16px', '2px'])
    const line = pages().map(page => resolve(css, page.element, [], 'before'))
    expect(line.map(each => [each.top, each.height])).toEqual([['-11px', '28.5px'], ['-18px', '35.5px'], ['-18px', '35.5px'], ['-18px', '35.5px']])
    expect([line[0]!.left, line[0]!.width, line[0]!['box-sizing'], line[0]!['pointer-events']]).toEqual(['-12.5px', '11.5px', 'content-box', 'none'])
    const gear = wrapper.get('button[aria-label="Settings"]').element
    const bottom = gear.parentElement!.parentElement!
    expect([of(bottom)['padding-top'], of(bottom)['padding-bottom'], of(bottom)['padding-inline']]).toEqual(['12px', '14px', '12px'])
    const add = gear.previousElementSibling!
    expect([of(add).height, of(add)['padding-left'], of(add).gap, of(add.firstElementChild!).width, of(gear).width, of(gear).height]).toEqual(['32px', '4px', '8px', '24px', '32px', '32px'])
  })
})

describe('側欄：整個 App 裡的四頁', () => {
  async function app(entries = [project('demo', true)]) {
    Element.prototype.scrollIntoView = vi.fn()
    const list = (length: number) => Array.from({ length }, (_, i) => i)
    const snapshot = { projects: entries, currentPath: '/demo', badgesIncluded: true }
    gateway.subscribeToChanges.mockReturnValue(() => {})
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '', changes: list(6).map(i => change(`c${i}`)) })
    gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '', specs: list(12).map(i => ({ id: `s${i}`, requirementCount: 1 })) })
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '', items: list(46).map(i => ({ dir: `d${i}`, name: `d${i}`, archivedAt: null, completedTasks: 1, totalTasks: 1, status: 'complete' })) })
    gateway.listRoadmap.mockResolvedValue({
      ok: true,
      targetPath: '',
      dirExists: true,
      offExists: false,
      items: list(7).map(i => ({ name: `r${i}`, file: `r${i}.md`, title: `r${i}`, statusText: '', group: 'other', progress: null, next: null, needs: null, partOf: null, updatedAt: null, readFailed: false, body: '' })),
      refs: { specs: [], changes: [], archived: [], parked: [] },
    })
    gateway.getSpecContent.mockReturnValue(new Promise(() => {}))
    gateway.getArchivedDetail.mockReturnValue(new Promise(() => {}))
    const wrapper = mount(App, { attachTo: document.body })
    await flushPromises()
    const pages = () => wrapper.findAll('aside [aria-label="Pages"] button')
    const goTo = async (index: number) => {
      await pages()[index]!.trigger('click')
      await flushPromises()
    }
    const open = async () => {
      await wrapper.get('main article, main [role="button"]').trigger('click')
      await flushPromises()
    }
    return { wrapper, pages, goTo, open }
  }

  it('啟動後停在 Changes 頁：不必進入各頁就依序顯示 6、12、46、7', async () => {
    const { wrapper, pages } = await app()
    expect(wrapper.get('main header').text()).toContain('c0')
    expect(pages().map(page => words(page.text()))).toEqual(['Changes6', 'Specs12', 'Archived46', 'Roadmap7'])
    expect(useViewStore().currentView).toBe('changes')
  })

  it('每一頁的詳情開啟時四頁都在，點另一頁就換成全寬清單，回到 Changes 接著看原本那一筆；四頁之間的數字不掉', async () => {
    const { wrapper, pages, goTo, open } = await app()
    for (const from of [0, 1, 2, 3]) {
      await goTo(from)
      if (from > 0) {
        await open()
        expect(wrapper.get('main').attributes('data-narrow'), `${from}`).toBe('')
      }
      expect(wrapper.findAll('main'), `${from}`).toHaveLength(1)
      expect(pages()).toHaveLength(4)

      const next = (from + 1) % 4
      await goTo(next)
      expect(wrapper.get('main').attributes('data-narrow'), `${from}`).toBeUndefined()
      expect(wrapper.find('[data-status]').exists(), `${from}`).toBe(false)
      expect(wrapper.find('main header [title="c0"]').exists(), `${from}`).toBe(next === 0)
      expect(pages().map(page => words(page.text()))).toEqual(['Changes6', 'Specs12', 'Archived46', 'Roadmap7'])
    }
  })

  async function switching() {
    const context = await app([project('demo', true), project('side'), project('other')])
    await context.goTo(1)
    const button = (name: string) => context.wrapper.get<HTMLButtonElement>(`aside button[data-project-path="/${name}"]`)
    let settle!: (result: unknown) => void
    gateway.switchProject.mockReturnValue(new Promise(resolve => settle = resolve))
    button('side').element.focus()
    const pressed = button('side').element
    await button('side').trigger('click')
    await flushPromises()
    return { ...context, button, pressed, settle }
  }

  it('鍵盤切換專案：途中焦點留在按下的那一顆，按第三個沒有反應也沒有提示；完成後仍在該專案上', async () => {
    const { wrapper, pages, button, pressed, settle } = await switching()
    expect(document.activeElement).toBe(pressed)
    for (const name of ['side', 'other']) {
      expect(button(name).element.disabled, name).toBe(false)
      expect(button(name).attributes('aria-disabled'), name).toBe('true')
    }

    useViewStore().currentView = 'specs'
    const toasts = () => useChangesStore().toasts.length
    const before = toasts()
    await button('other').trigger('click')
    await flushPromises()
    expect(gateway.switchProject).toHaveBeenCalledExactlyOnceWith('/side')
    expect(useViewStore().currentView).toBe('specs')
    expect(toasts()).toBe(before)
    expect(document.activeElement).toBe(pressed)

    const snapshot = { projects: [project('demo'), project('side', true), project('other')], currentPath: '/side', badgesIncluded: true }
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot })
    settle({ ok: true, snapshot })
    await flushPromises()
    expect(useProjectsStore().currentPath).toBe('/side')
    expect(useViewStore().currentView).toBe('changes')
    expect(pages()).toHaveLength(4)
    expect(document.activeElement).toBe(pressed)
    expect(button('side').element).toBe(pressed)
    expect(wrapper.findAll('aside [aria-disabled]')).toHaveLength(0)
  })

  it('鍵盤切換專案失敗：出現失敗的提示，焦點仍在剛才按下的專案上', async () => {
    const { wrapper, button, pressed, settle } = await switching()
    expect(pressed.disabled).toBe(false)
    settle({ ok: false, message: 'switch went wrong' })
    await flushPromises()
    expect(document.body.textContent).toContain('switch went wrong')
    expect(useProjectsStore().currentPath).toBe('/demo')
    expect(document.activeElement).toBe(pressed)
    expect(button('side').element).toBe(pressed)
    expect(wrapper.findAll('aside [aria-disabled]')).toHaveLength(0)
  })

  it('側欄寬 224', async () => {
    const { wrapper } = await app()
    const root = wrapper.get('aside').element.parentElement!
    const css = await generate(classesIn(root))
    expect(resolve(css, root)['grid-template-columns']).toBe('224px 1fr')
  })
})

describe('側欄：名稱寫法', () => {
  it('品牌列的 App 名是 Specrun，叫 specrun-app 的專案維持原名', async () => {
    const { wrapper, item } = await sidebar(project('specrun-app', true))
    expect(wrapper.element.firstElementChild!.textContent!.trim()).toBe('Specrun')
    expect(item('specrun-app').text()).toContain('specrun-app')
    expect(item('specrun-app').text()).not.toContain('Specrun')
  })
})

describe('側欄：macOS 視窗按鈕的位置', () => {
  const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)'
  const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Edg/130.0.0.0'

  async function top(tauri: boolean, userAgent: string) {
    if (tauri)
      vi.stubGlobal('__TAURI_INTERNALS__', {})
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent)
    const { wrapper } = await sidebar()
    const first = wrapper.get('aside').element.firstElementChild!
    return { first, style: resolve(await generate(classesIn(wrapper.element)), first) }
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('macOS 桌面版：品牌列上方留 32px，是空的而且可以拖動視窗', async () => {
    const { first, style } = await top(true, MAC)
    expect(style.height).toBe('32px')
    expect(style['flex-shrink']).toBe('0')
    expect(first.childNodes).toHaveLength(0)
    expect(first.getAttribute('data-tauri-drag-region')).toBe('')
    expect(first.nextElementSibling!.textContent).toContain('Specrun')
  })

  it.each([
    ['macOS 的瀏覽器', false, MAC],
    ['Windows 桌面版', true, WINDOWS],
  ])('%s：最上方直接是品牌列', async (_, tauri, userAgent) => {
    const { first } = await top(tauri, userAgent)
    expect(first.textContent).toContain('Specrun')
  })
})
