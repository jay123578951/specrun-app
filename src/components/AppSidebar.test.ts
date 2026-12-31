// @vitest-environment jsdom
import type { ProjectEntry } from '../api'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App.vue'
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
  pickFolder: vi.fn(),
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
  it('只有目前專案底下有四頁，依序附圖示與數量，取不到的留空；目前的頁讀得出來', async () => {
    const { item, pages } = await sidebar(project('demo', true), project('side'))
    expect(item('side').find('[aria-label="Pages"]').exists()).toBe(false)
    expect(item('demo').findAll('[aria-label="Pages"] button').map(page => words(page.text()))).toEqual(['Changes2', 'Specs12', 'Archived', 'Roadmap0'])
    for (const page of pages())
      expect(page.find('[class*="i-lucide-"]').exists()).toBe(true)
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
    expect(buttons.map(button => button.text())).toEqual(['Add project', 'Settings'])
    vi.spyOn(useSettingsStore(), 'open').mockResolvedValue()
    await buttons[1]!.trigger('click')
    expect(useSettingsStore().open).toHaveBeenCalledExactlyOnceWith()
  })
})

describe('側欄：Ask', () => {
  it('在 Projects 上方、不跟著清單捲動、沒有數量；點了換到 Ask，四頁都不是灰底，目前專案不變', async () => {
    const { wrapper, pages } = await sidebar(project('demo', true))
    const button = wrapper.get('[data-test="ask"]')
    expect(words(button.text())).toBe('Ask')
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
    expect(label()).toBe('AskLooking things up')
    ask.records = [askRecord('a', 'done'), askRecord('b', 'done')]
    await flushPromises()
    expect(label()).toBe('AskNew result')
    ask.unseen.clear()
    await flushPromises()
    expect(label()).toBe('Ask')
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
    for (const label of ['Add project', 'Settings']) {
      const box = wrapper.findAll('button').find(button => button.text() === label)!.element.parentElement!
      expect(resolve(css, box)['flex-shrink'], label).toBe('0')
    }
  })

  it('尺寸照 design D1', async () => {
    const { wrapper, item, pages } = await sidebar(project('demo', true))
    const css = await generate(classesIn(document.body))
    const of = (el: Element) => resolve(css, el)
    const size = (el: Element) => css.match(new RegExp(`${of(el)['font-size']!.match(/var\((--[\w-]+)\)/)![1]}:\\s*([\\d.]+px)`))![1]
    const row = item('demo').get('button').element
    expect([of(row)['padding-block'], of(row)['padding-inline'], of(row).gap, size(row)]).toEqual(['7px', '10px', '10px', '14.5px'])
    const page = pages()[0]!.element
    expect([of(page)['padding-block'], of(page)['padding-left'], of(page)['padding-right'], size(page), size(page.lastElementChild!)]).toEqual(['7px', '22px', '10px', '14px', '12px'])
    const brand = of(wrapper.element.firstElementChild!)
    expect([brand['padding-top'], brand['padding-right'], brand['padding-bottom'], brand['padding-left'], brand.gap]).toEqual(['6px', '14px', '14px', '14px', '8px'])
  })

  it('記號 38×38，置中在 50px 高的位置，品牌列總高 70px 且不換行', async () => {
    const { wrapper } = await sidebar(project('demo', true))
    const css = await generate(classesIn(document.body))
    const of = (el: Element) => resolve(css, el)
    const row = wrapper.element.firstElementChild!
    const mark = row.firstElementChild!
    const svg = mark.querySelector('svg')!

    expect([of(mark).height, of(mark).width, of(mark)['flex-shrink'], of(mark)['align-items']]).toEqual(['50px', '38px', '0', 'center'])
    expect([of(svg).height, of(svg).width]).toEqual(['38px', '38px'])
    expect([of(row)['padding-top'], of(row)['padding-bottom'], of(row)['align-items'], of(row)['flex-shrink']]).toEqual(['6px', '14px', 'center', '0'])
    expect(of(row)['flex-wrap']).toBeUndefined()
    expect([...row.children]).toEqual([mark, row.querySelector('span')])
  })
})

describe('側欄：組成與各專案的數量', () => {
  it('由上到下為品牌、Projects、清單、Add project、Settings，後兩者外觀相同且沒有虛線框', async () => {
    const { wrapper } = await sidebar(project('demo', true), project('side'))
    const text = words(wrapper.text())
    const order = ['Specrun', 'Projects', 'demo', 'Changes', 'Roadmap', 'side', 'Add project', 'Settings'].map(label => text.indexOf(label))
    expect(order).not.toContain(-1)
    expect(order).toEqual([...order].sort((a, b) => a - b))

    const css = await generate(classesIn(document.body))
    const [add, settings] = ['Add project', 'Settings'].map(label => wrapper.findAll('button').find(button => button.text() === label)!)
    expect(resolve(css, add!.element)).toEqual(resolve(css, settings!.element))
    expect(resolve(css, add!.element)['--un-border-style']).toBeUndefined()
    for (const button of [add!, settings!])
      expect(button.find('[class*="i-lucide-"]').exists()).toBe(true)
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
    const settings = wrapper.findAll('button').find(button => button.text() === 'Settings')!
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

  it('尺寸照 design D1：標題、四頁與下一個專案的間距、圖示、底部', async () => {
    const { wrapper, item, pages } = await sidebar(project('demo', true), project('side'))
    const css = await generate(classesIn(document.body))
    const of = (el: Element) => resolve(css, el)
    const title = wrapper.findAll('p').find(p => p.text() === 'Projects')!.element
    expect([of(title)['padding-top'], of(title)['padding-inline'], of(title)['font-weight']]).toEqual(['4px', '18px', expect.stringContaining('medium')])
    expect(of(title)['text-transform']).toBeUndefined()

    const group = item('demo').get('[aria-label="Pages"]').element
    expect([of(group).gap, of(group)['padding-bottom'], of(item('demo').element.parentElement!).gap]).toEqual(['1px', '11px', undefined])
    const icon = of(pages()[0]!.element.firstElementChild!)
    expect([icon.width, icon.height]).toEqual(['15px', '15px'])
    const bottom = wrapper.findAll('button').find(button => button.text() === 'Settings')!.element.parentElement!
    expect([of(bottom)['padding-bottom'], of(bottom)['padding-inline']]).toEqual(['12px', '10px'])
  })
})

describe('側欄：整個 App 裡的四頁', () => {
  async function app() {
    Element.prototype.scrollIntoView = vi.fn()
    const list = (length: number) => Array.from({ length }, (_, i) => i)
    const snapshot = { projects: [project('demo', true)], currentPath: '/demo', badgesIncluded: true }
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
