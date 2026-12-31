// @vitest-environment jsdom
import type { RoadmapSummary } from './api'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { watch } from 'vue'
import App from './App.vue'
import ArchivedPanel from './components/ArchivedPanel.vue'
import ArchivedView from './components/ArchivedView.vue'
import AskPage from './components/AskPage.vue'
import ChangesPage from './components/ChangesPage.vue'
import { branch, onDev, ready, uncommitted } from './components/git-fixture'
import { detail, graph, sha } from './components/history-fixture'
import RoadmapPanel from './components/RoadmapPanel.vue'
import RoadmapView from './components/RoadmapView.vue'
import SpecPanel from './components/SpecPanel.vue'
import SpecsView from './components/SpecsView.vue'
import { useArchivedStore } from './stores/archived'
import { useChangesStore } from './stores/changes'
import { useDetailStore } from './stores/detail'
import { useGitStore } from './stores/git'
import { useProjectsStore } from './stores/projects'
import { useRoadmapStore } from './stores/roadmap'
import { useSettingsStore } from './stores/settings'
import { useSpecsStore } from './stores/specs'
import { useViewStore } from './stores/view'
import { classesIn, generate, resolve } from './styles/uno-styles'

/**
 * App.vue 本批新接的 Roadmap 頁槽位（Requirement 鍵盤行為、切頁即關與重新載入，design D6）：
 * `onRoadmap`／`panelOpen` 的第四分支、`move()`／Esc 分派給 `roadmap` store、
 * `RoadmapPanel` 只在 `onRoadmap && roadmap.isOpen` 時掛載。其餘既有頁（Changes／Specs／
 * Archived）已由前面批次覆蓋，這裡只驗 Roadmap 這一路新分支，不重測既有三頁。
 *
 * 全掛載 App.vue：只在邊界 mock `gateway`（AppSidebar／ProjectSwitcher／各 store 在
 * onMounted 期間真的會呼叫到的那幾支），其餘走真實 import／真實 pinia，不自建替代設施。
 */

const gateway = vi.hoisted(() => ({
  getGitState: vi.fn(async () => ({ kind: 'not-a-repo' as const })),
  getGitHistory: vi.fn(),
  getGitCommit: vi.fn(),
  pushBranch: vi.fn(),
  previewMerge: vi.fn(),
  getUncommittedChanges: vi.fn(),
  draftCommitMessage: vi.fn(),
  getSelectedAiTool: vi.fn(),
  subscribeToChanges: vi.fn(() => () => {}),
  subscribeToGitChanges: vi.fn(() => () => {}),
  getDiagnostics: vi.fn(),
  listProjects: vi.fn(),
  listChanges: vi.fn(),
  listParked: vi.fn(),
  listRoadmap: vi.fn(),
  listSpecs: vi.fn(),
  listArchived: vi.fn(),
  getChangeDetail: vi.fn(),
  getParkedDetail: vi.fn(),
  getSpecContent: vi.fn(),
  getArchivedDetail: vi.fn(),
  parkChange: vi.fn(),
  unparkChange: vi.fn(),
  switchProject: vi.fn(),
  checkAppUpdate: vi.fn(async () => ({ status: 'current' })),
  checkAiTools: vi.fn(),
  listAskRecords: vi.fn(async () => ({ ok: true, records: [] })),
}))

vi.mock('./api', () => ({ gateway }))

function item(file: string, group: RoadmapSummary['group'], overrides: Partial<RoadmapSummary> = {}): RoadmapSummary {
  return {
    name: file.replace(/\.md$/, ''),
    file,
    title: file,
    statusText: '',
    group,
    progress: null,
    next: null,
    needs: null,
    partOf: null,
    updatedAt: 1,
    readFailed: false,
    body: '',
    ...overrides,
  }
}

let app: ReturnType<typeof mount>

async function mountOnRoadmap(items: RoadmapSummary[]) {
  gateway.listProjects.mockResolvedValue({ ok: true, snapshot: { projects: [], currentPath: null, badgesIncluded: true } })
  gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '', changes: [] })
  gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
  gateway.listRoadmap.mockResolvedValue({
    ok: true,
    targetPath: '/p',
    dirExists: true,
    offExists: false,
    items,
    refs: { specs: [], changes: [], archived: [], parked: [] },
  })

  useViewStore().currentView = 'roadmap'
  app = mount(App, { attachTo: document.body })
  await flushPromises()
  return app
}

// jsdom 沒有 matchMedia，品牌記號掛上時要用
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})

describe('app.vue：Roadmap 頁槽位與鍵盤分派', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    // jsdom 沒有實作 scrollIntoView；App.vue 的「鍵盤切到捲動範圍外的項目時帶進視野」
    // watcher 會真的呼叫到它，不 stub 會變成未處理的 rejection 污染其他測試
    Element.prototype.scrollIntoView = vi.fn()
  })
  afterEach(() => app.unmount())

  it('view.currentView 為 roadmap 時渲染 RoadmapView，不渲染其他三頁', async () => {
    const wrapper = await mountOnRoadmap([item('a.md', 'other')])

    expect(wrapper.findComponent({ name: 'RoadmapView' }).exists()).toBe(true)
    expect(wrapper.findComponent(ChangesPage).exists()).toBe(false)
    expect(wrapper.findComponent({ name: 'SpecsView' }).exists()).toBe(false)
    expect(wrapper.findComponent({ name: 'ArchivedView' }).exists()).toBe(false)
  })

  it('roadmap.isOpen 時掛載 RoadmapPanel；未開啟時不掛載', async () => {
    const wrapper = await mountOnRoadmap([item('a.md', 'other')])
    expect(wrapper.findComponent({ name: 'RoadmapPanel' }).exists()).toBe(false)

    useRoadmapStore().openFile('a.md')
    await wrapper.vm.$nextTick()

    expect(wrapper.findComponent({ name: 'RoadmapPanel' }).exists()).toBe(true)
  })

  it('在 Roadmap 頁面板開啟時按 ArrowDown／ArrowUp 呼叫 roadmap.move()，不呼叫 detail/specs/archived 的等價方法', async () => {
    await mountOnRoadmap([item('a.md', 'available'), item('b.md', 'other')])
    const roadmap = useRoadmapStore()
    roadmap.openFile('a.md')
    await flushPromises()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    await flushPromises()

    expect(roadmap.openFileName).toBe('b.md')
  })

  it('點面板內容裡的規劃檔引用：面板原地換成那一份，清單上只有它是選中的並捲進視野', async () => {
    await mountOnRoadmap([item('a.md', 'other', { body: '參見 `b.md` 的說明' }), item('b.md', 'other')])
    useRoadmapStore().openFile('a.md')
    const link = await vi.waitFor(() => {
      const found = document.querySelector<HTMLElement>('.md-ref')
      expect(found).not.toBeNull()
      return found!
    }, { timeout: 5000 })
    vi.mocked(Element.prototype.scrollIntoView).mockClear()

    link.click()
    await flushPromises()

    expect(useViewStore().currentView).toBe('roadmap')
    expect(useRoadmapStore().openFileName).toBe('b.md')
    const current = [...document.querySelectorAll('main [aria-current="true"]')]
    expect(current).toHaveLength(1)
    expect(current[0]!.textContent).toContain('b.md')
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toEqual(current)
  })

  it('在 Roadmap 頁面板開啟時按 Esc 收合面板（roadmap.close()）', async () => {
    await mountOnRoadmap([item('a.md', 'other')])
    const roadmap = useRoadmapStore()
    roadmap.openFile('a.md')
    await flushPromises()
    expect(roadmap.isOpen).toBe(true)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()

    expect(roadmap.isOpen).toBe(false)
  })

  it('在 Roadmap 頁面板未開啟時，↑↓／Esc 不對 roadmap store 產生作用（鍵盤不搶清單狀態下的行為）', async () => {
    await mountOnRoadmap([item('a.md', 'available'), item('b.md', 'other')])
    const roadmap = useRoadmapStore()
    expect(roadmap.isOpen).toBe(false)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()

    expect(roadmap.isOpen).toBe(false)
    expect(roadmap.openFileName).toBeNull()
  })
})

describe('app.vue：變動通知與 Roadmap 重讀', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
  })
  afterEach(() => app.unmount())

  function lastNotify(): () => Promise<void> {
    const calls = gateway.subscribeToChanges.mock.calls as unknown as Array<[() => Promise<void>]>
    return calls[calls.length - 1]![0]
  }

  it('停在 Roadmap 頁收到通知會再呼叫一次 listRoadmap', async () => {
    await mountOnRoadmap([item('a.md', 'other')])
    expect(gateway.listRoadmap).toHaveBeenCalledTimes(1)

    await lastNotify()()

    expect(gateway.listRoadmap).toHaveBeenCalledTimes(2)
  })

  it('停在 Changes 頁收到通知不呼叫 listRoadmap', async () => {
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot: { projects: [], currentPath: null, badgesIncluded: true } })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '', changes: [] })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    useViewStore().currentView = 'changes'
    app = mount(App, { attachTo: document.body })
    await flushPromises()

    await lastNotify()()

    expect(gateway.listRoadmap).not.toHaveBeenCalled()
  })
})

describe('app.vue：三頁的清單與詳情並排', () => {
  let wrapper: ReturnType<typeof mount>

  beforeEach(async () => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot: { projects: [{ path: '/p', name: 'p', current: true, temporary: false, badge: null }], currentPath: '/p', badgesIncluded: true } })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '', changes: [] })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    document.body.replaceChildren()
    gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '/p', specs: [] })
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [] })
    gateway.listRoadmap.mockResolvedValue({ ok: true, targetPath: '/p', dirExists: true, offExists: false, items: [item('a.md', 'other')], refs: { specs: [], changes: [], archived: [], parked: [] } })
    for (const content of [gateway.getChangeDetail, gateway.getSpecContent, gateway.getArchivedDetail])
      content.mockReturnValue(new Promise(() => {}))
    useViewStore().currentView = 'changes'
    wrapper = mount(App, { attachTo: document.body })
    await flushPromises()
  })

  afterEach(() => wrapper.unmount())

  const pages = [
    { view: 'specs', list: SpecsView, panel: SpecPanel, open: () => void useSpecsStore().open('a') },
    { view: 'archived', list: ArchivedView, panel: ArchivedPanel, open: () => void useArchivedStore().open('a') },
    { view: 'roadmap', list: RoadmapView, panel: RoadmapPanel, open: () => useRoadmapStore().openFile('a.md') },
  ] as const

  const stage = () => document.querySelector('aside')!.nextElementSibling as HTMLElement
  const pane = () => stage().querySelector<HTMLElement>('main')!
  const listBox = () => pane().parentElement!
  // @vue/test-utils 預設把 <Transition> 換成 <transition-stub> 元素，真實 DOM 沒有這一層
  const detailPane = () => stage().querySelector<HTMLElement>(':scope > transition-stub > section')

  it('changes 頁一塊佔滿主區，切到別頁時面板的位置與大小不變', async () => {
    expect(wrapper.findComponent(ChangesPage).exists()).toBe(true)
    expect([...stage().children]).toEqual([pane()])
    const style = await styles()
    expect(style(pane()).flex).toBe('1 1 0%')
    expect(style(pane()).height).toBe('100%')
    expect(style(pane())['background-color']).toContain('var(--sr-panel)')
    expect(style(pane())['border-radius']).toBe('var(--radius-lg)')
  })

  async function goTo(page: (typeof pages)[number]) {
    useViewStore().show(page.view)
    await flushPromises()
    expect(wrapper.findComponent(page.list).exists(), page.view).toBe(true)
  }

  async function press(key: string) {
    window.dispatchEvent(new KeyboardEvent('keydown', { key }))
    await flushPromises()
  }

  async function styles() {
    const css = await generate(classesIn(document.body))
    const wideWindow = css.replace(/@media \(max-width: 960px\)\{[\s\S]*?\n\}/g, '')
    return (el: Element) => resolve(wideWindow, el)
  }

  it('主區與視窗的上右下緣各留 8px、左側貼齊側欄，超出範圍的部分裁掉', async () => {
    const style = (await styles())(stage())
    expect(stage().previousElementSibling?.tagName).toBe('ASIDE')
    expect([style['margin-block'], style['margin-right'], style['margin-left']]).toEqual(['8px', '8px', undefined])
    expect(style.overflow).toBe('clip')
  })

  it('沒有詳情時三頁的清單都佔滿主區，切頁不換外層元素', async () => {
    const boxes = new Set<Element>()
    for (const page of pages) {
      await goTo(page)
      const style = await styles()
      boxes.add(listBox())
      expect(style(listBox()).width, page.view).toBe('100%')
      expect(style(pane()).height, page.view).toBe('100%')
      expect(detailPane(), page.view).toBeNull()
    }
    expect(boxes.size).toBe(1)
  })

  it.each(pages)('$view：打開後清單與詳情並排成兩塊同底色的圓角面板，中間 8px、沒有線；收合後恢復', async (page) => {
    await goTo(page)
    const list = pane()
    expect(list.dataset.narrow).toBeUndefined()

    page.open()
    await flushPromises()
    expect(wrapper.findComponent(page.panel).exists()).toBe(true)
    expect(pane()).toBe(list)
    expect(list.dataset.narrow).toBe('')

    const style = await styles()
    const detail = detailPane()!
    expect(style(stage()).gap).toBe('8px')
    const width = (el: Element) => style(el).width!.replace(/\s/g, '')
    expect(width(listBox())).toBe('min(320px,40%)')
    expect(width(detail)).toBe('calc(100%-min(320px,40%)-8px)')
    expect(style(detail).position).toBeUndefined()
    for (const el of [list, detail]) {
      expect(style(el)['background-color']).toContain('var(--sr-panel)')
      expect(style(el)['border-radius']).toBe('var(--radius-lg)')
      expect(Object.keys(style(el)).filter(key => /^border-.*width$|shadow/.test(key))).toEqual([])
    }

    await press('Escape')
    expect(detailPane()).toBeNull()
    expect(pane()).toBe(list)
    expect(list.dataset.narrow).toBeUndefined()
  })

  it('清單的寬度有補間，減少動態效果時立即到位', async () => {
    await goTo(pages[0])
    const css = await generate(classesIn(document.body))
    const style = resolve(css.replace(/@media[^{]*\{[\s\S]*?\n\}/g, ''), listBox())
    expect(style['transition-property']).toBe('width')
    expect(style['transition-duration']).toBe('280ms')
    expect(listBox().className).toContain('motion-reduce:transition-none')
  })

  describe('打開的那一筆在清單上看不看得到', () => {
    const archivedItem = (dir: string) => ({ dir, name: dir, archivedAt: null, completedTasks: 1, totalTasks: 2, status: 'in-progress' as const })
    const rows = () => [...stage().querySelectorAll<HTMLElement>('main article')]
    const scroller = () => pane().lastElementChild as HTMLElement

    beforeEach(async () => {
      gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: ['a', 'b', 'c'].map(archivedItem) })
      await goTo(pages[1])
      vi.mocked(Element.prototype.scrollIntoView).mockClear()
    })

    function visibleAt(row: HTMLElement, top: number) {
      scroller().getBoundingClientRect = () => ({ top: 0, bottom: 100 }) as DOMRect
      row.getBoundingClientRect = () => ({ top, bottom: top + 60 }) as DOMRect
    }

    it('打開一筆只露出一半的項目不捲動清單，收合後捲動位置不變', async () => {
      scroller().scrollTop = 120
      visibleAt(rows()[2]!, 80)
      rows()[2]!.click()
      await flushPromises()
      expect(useArchivedStore().openDir).toBe('c')
      expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()

      await press('Escape')
      expect(scroller().scrollTop).toBe(120)
    })

    it('打開的項目在捲動範圍外時捲進視野', async () => {
      visibleAt(rows()[2]!, 400)
      void useArchivedStore().open('c')
      await flushPromises()
      expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toEqual([rows()[2]])
    })
  })
})

describe('app.vue：清單的 Refresh、收合鈕、鍵盤與開合過場（三頁接線）', () => {
  let wrapper: ReturnType<typeof mount>
  let version: string

  const change = (name: string) => ({ name, completedTasks: 1, totalTasks: 2, status: 'in-progress' as const, lastModified: 1, createdAt: null, summary: '' })
  const archivedItem = (dir: string) => ({ dir, name: dir, archivedAt: null, completedTasks: 1, totalTasks: 2, status: 'in-progress' as const })
  const artifactsOf = (content: string) => ({ ok: true, detail: { name: 'a', artifacts: [{ id: 'proposal', missing: false, files: [{ path: 'proposal.md', content }] }] } })
  const failed = { ok: false, targetPath: '/p', error: { kind: 'call-failed', message: 'x' } }

  function serve(names: string[]) {
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: names.map(change) })
    gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '/p', specs: names.map(id => ({ id, requirementCount: 1 })) })
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: names.map(archivedItem) })
    gateway.listRoadmap.mockImplementation(async () => ({ ok: true, targetPath: '/p', dirExists: true, offExists: false, items: names.map(name => item(name, 'other', { body: version })), refs: { specs: [], changes: [], archived: [], parked: [] } }))
  }

  const contents = [
    { view: 'specs', read: gateway.getSpecContent, answer: (content: string) => ({ ok: true, id: 'a', content }) },
    { view: 'archived', read: gateway.getArchivedDetail, answer: artifactsOf },
    { view: 'roadmap', read: null, answer: null },
  ] as const

  beforeEach(async () => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
    version = 'old body'
    gateway.subscribeToChanges.mockReturnValue(() => {})
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot: { projects: [{ path: '/p', name: 'p', current: true, temporary: false, badge: null }], currentPath: '/p', badgesIncluded: true } })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    serve(['a', 'b'])
    gateway.getChangeDetail.mockResolvedValue(artifactsOf('old body'))
    gateway.getSpecContent.mockResolvedValue({ ok: true, id: 'a', content: 'old body' })
    gateway.getArchivedDetail.mockResolvedValue(artifactsOf('old body'))
    document.body.replaceChildren()
    useViewStore().currentView = 'changes'
  })

  afterEach(() => wrapper.unmount())

  const rows = () => [...document.querySelectorAll<HTMLElement>('main article')]
  const section = () => document.querySelector<HTMLElement>('section[aria-label="Detail"]')
  const scroller = () => section()!.querySelector('header')!.nextElementSibling as HTMLElement
  const body = () => section()!.querySelector('.md-body')?.textContent?.trim()
  const refresh = () => document.querySelector<HTMLButtonElement>('main button[aria-label="Refresh"]')!
  const notRefreshed = () => section()!.querySelector('[data-status]')!.textContent!.includes('Not refreshed')

  async function settle() {
    await flushPromises()
    await new Promise(resolve => setTimeout(resolve))
    await flushPromises()
  }

  async function opened(view: (typeof contents)[number]['view'], options: Parameters<typeof mount>[1] = {}) {
    useViewStore().currentView = view
    wrapper = mount(App, { attachTo: document.body, ...options })
    await settle()
    rows()[0]!.click()
    await settle()
  }

  it.each(contents)('$view：按清單的 Refresh，詳情一起更新，取得前舊內容留著、捲動位置不變', async ({ view, read, answer }) => {
    await opened(view)
    expect(body()).toBe('old body')
    scroller().scrollTop = 200

    version = 'new body'
    let arrive = () => {}
    if (read) {
      read.mockReturnValue(new Promise((resolve) => {
        arrive = () => resolve(answer('new body'))
      }))
      refresh().click()
      await settle()
      expect(body()).toBe('old body')
      expect(section()!.querySelector('.animate-pulse')).toBeNull()
      expect(refresh().getAttribute('aria-busy')).toBe('true')
      arrive()
    }
    else {
      refresh().click()
    }
    await settle()

    expect(body()).toBe('new body')
    expect(scroller().scrollTop).toBe(200)
    expect(refresh().getAttribute('aria-busy')).toBe('false')
  })

  it.each(contents)('$view：按 Refresh 時開啟中的項目已不在清單，詳情收合、不顯示錯誤', async ({ view }) => {
    await opened(view)
    serve(['b'])
    refresh().click()
    await settle()

    expect(section()).toBeNull()
    expect(rows()).toHaveLength(1)
    expect(document.body.textContent).not.toMatch(/Could not/)
  })

  it.each(contents)('$view：Refresh 讀取失敗時詳情內容留著，狀態列多出 Not refreshed', async ({ view, read }) => {
    await opened(view)
    if (read) {
      read.mockResolvedValue(failed)
    }
    else {
      gateway.listRoadmap.mockResolvedValue(failed)
    }
    refresh().click()
    await settle()

    expect(body()).toBe('old body')
    expect(notRefreshed()).toBe(true)
  })

  it.each(contents)('$view：收合鈕收合詳情，清單恢復全寬、捲動位置不變', async ({ view }) => {
    await opened(view)
    const pane = document.querySelector('main')!
    const list = pane.lastElementChild as HTMLElement
    list.scrollTop = 90
    section()!.querySelector<HTMLButtonElement>('button[aria-label^="Collapse"]')!.click()
    await settle()

    expect(section()).toBeNull()
    expect(document.querySelector('main')).toBe(pane)
    expect(pane.dataset.narrow).toBeUndefined()
    expect(list.scrollTop).toBe(90)
  })

  it.each(contents)('$view：↑↓ 換到相鄰一筆，詳情原地換、選中標示跟著走並捲進視野', async ({ view }) => {
    await opened(view)
    const pane = section()
    vi.mocked(Element.prototype.scrollIntoView).mockClear()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    await settle()

    expect(section()).toBe(pane)
    expect(rows().map(row => row.getAttribute('aria-current'))).toEqual([null, 'true'])
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toContain(rows()[1])
  })

  it.each(contents)('$view：打開時詳情從右移入並淡入；收合時立即移除', async ({ view }) => {
    useViewStore().currentView = view
    wrapper = mount(App, { attachTo: document.body, global: { stubs: { transition: false } } })
    await settle()
    rows()[0]!.click()
    await wrapper.vm.$nextTick()
    expect([...section()!.classList]).toEqual(expect.arrayContaining(['detail-enter', 'sr-motion', 'translate-x-[24px]', 'opacity-0']))
    await settle()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await wrapper.vm.$nextTick()
    expect(section()).toBeNull()
  })
})

describe('app.vue：Changes 頁接著看同一筆', () => {
  let wrapper: ReturnType<typeof mount>
  const change = (name: string) => ({ name, completedTasks: 1, totalTasks: 2, status: 'in-progress' as const, lastModified: 1, createdAt: null, summary: '' })

  beforeEach(async () => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
    gateway.subscribeToChanges.mockReturnValue(() => {})
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot: { projects: [{ path: '/p', name: 'p', current: true, temporary: false, badge: null }], currentPath: '/p', badgesIncluded: true } })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: ['a', 'b'].map(change) })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '/p', specs: [{ id: 's', requirementCount: 1 }] })
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [] })
    gateway.listRoadmap.mockResolvedValue({ ok: true, targetPath: '/p', dirExists: true, offExists: false, items: [], refs: { specs: [], changes: [], archived: [], parked: [] } })
    gateway.getChangeDetail.mockReturnValue(new Promise(() => {}))
    gateway.getSpecContent.mockReturnValue(new Promise(() => {}))
    document.body.replaceChildren()
    wrapper = mount(App, { attachTo: document.body })
    await flushPromises()
  })
  afterEach(() => wrapper.unmount())

  it('啟動後打開第一筆，它的內容最先取得，而且只取一次', () => {
    expect([useDetailStore().changeName, useDetailStore().isParked]).toEqual(['a', false])
    expect(gateway.getChangeDetail.mock.calls).toEqual([['a']])
  })

  it('記著 Changes 的那一筆時，在 Specs 點開只露出一半的項目，清單仍不捲動', async () => {
    useViewStore().show('specs')
    await flushPromises()
    vi.mocked(Element.prototype.scrollIntoView).mockClear()
    const row = document.querySelector<HTMLElement>('main article, main [role="button"]')!
    const list = document.querySelector('main')!.lastElementChild!
    list.getBoundingClientRect = () => ({ top: 0, bottom: 100 }) as DOMRect
    row.getBoundingClientRect = () => ({ top: 80, bottom: 140 }) as DOMRect
    row.click()
    await flushPromises()
    expect(useSpecsStore().openId).toBe('s')
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
  })
})

describe('app.vue：Changes 頁的鍵盤、捲動位置與切回視窗', () => {
  let wrapper: ReturnType<typeof mount>
  const change = (name: string) => ({ name, completedTasks: 1, totalTasks: 2, status: 'in-progress' as const, lastModified: 1, createdAt: null, summary: '' })
  const parkedChange = (name: string) => ({ name, completedTasks: 1, totalTasks: 2, status: 'in-progress' as const, parkedAt: 1, currentSection: null, createdAt: null, summary: '' })
  const answer = (content: string) => ({ ok: true, detail: { name: 'a', artifacts: ['proposal', 'design'].map(id => ({ id, missing: false, files: [{ path: `${id}.md`, content }] })) } })

  function serve(active: string[], parked: string[] = []) {
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: active.map(change) })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: parked.map(parkedChange) })
  }

  async function settle() {
    await flushPromises()
    await new Promise(resolve => setImmediate(resolve))
    await flushPromises()
  }

  async function start(active: string[], parked: string[] = []) {
    serve(active, parked)
    wrapper = mount(App, { attachTo: document.body })
    await settle()
  }

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-25T10:00:00'))
    Element.prototype.scrollIntoView = vi.fn()
    gateway.subscribeToChanges.mockReturnValue(() => {})
    gateway.checkAppUpdate.mockResolvedValue({ status: 'current' })
    gateway.getDiagnostics.mockResolvedValue({ projectPath: '/p', watching: true })
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot: { projects: [{ path: '/p', name: 'p', current: true, temporary: false, badge: null }], currentPath: '/p', badgesIncluded: true } })
    gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '/p', specs: [] })
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [] })
    gateway.listRoadmap.mockResolvedValue({ ok: true, targetPath: '/p', dirExists: true, offExists: false, items: [], refs: { specs: [], changes: [], archived: [], parked: [] } })
    gateway.getChangeDetail.mockResolvedValue(answer('內文'))
    gateway.getParkedDetail.mockResolvedValue(answer('停放的內文'))
    document.body.replaceChildren()
  })
  afterEach(() => {
    wrapper.unmount()
    vi.useRealTimers()
  })

  const scroller = () => document.querySelector<HTMLElement>('main .md-body')!.closest<HTMLElement>('.overflow-y-auto')!
  const shown = () => [useDetailStore().changeName, useDetailStore().isParked]

  async function press(key: string, target: EventTarget = window) {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    target.dispatchEvent(event)
    await flushPromises()
    return event.defaultPrevented
  }

  async function focusWindow() {
    window.dispatchEvent(new Event('focus'))
    await settle()
  }

  it('↑↓ 捲動內容，不換到另一筆', async () => {
    await start(['a', 'b'])
    await press('ArrowDown')
    await press('ArrowDown')
    expect(scroller().scrollTop).toBe(160)
    await press('ArrowUp')
    expect(scroller().scrollTop).toBe(80)
    expect(shown()).toEqual(['a', false])
  })

  it('選單展開時 ↑↓ 不捲內容、Esc 只收起選單', async () => {
    await start([], ['p', 'q'])
    void useDetailStore().show('p', true)
    await settle()
    const trigger = document.querySelector<HTMLElement>('header [aria-expanded][aria-controls]')!
    trigger.click()
    await flushPromises()

    await press('ArrowDown', trigger)
    expect(scroller().scrollTop).toBe(0)
    await press('Escape', trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(shown()).toEqual(['p', true])
  })

  it('焦點在右欄自己會捲的清單時不搶 ↑↓；那份清單沒有東西可捲時照樣捲內容', async () => {
    await start(['a'])
    const list = document.createElement('div')
    list.style.overflowY = 'auto'
    list.innerHTML = '<button type="button">x</button>'
    document.querySelector('aside[aria-label="Details"]')!.append(list)
    const button = list.querySelector('button')!
    Object.defineProperty(list, 'scrollHeight', { value: 300, configurable: true })

    expect(await press('ArrowDown', button)).toBe(false)
    expect(scroller().scrollTop).toBe(0)

    Object.defineProperty(list, 'scrollHeight', { value: 0 })
    await press('ArrowDown', button)
    expect(scroller().scrollTop).toBe(80)
  })

  const emptyBody = () => {
    const body = document.querySelector<HTMLElement>('[aria-labelledby="parked-heading"]')!.parentElement!.parentElement!
    body.style.overflowY = 'auto'
    Object.defineProperty(body, 'scrollHeight', { value: 900, configurable: true })
    return body
  }

  it('在 No active changes：↑↓ 捲動主區，焦點在 Parked 的項目上也一樣', async () => {
    await start([], ['p'])
    const body = emptyBody()
    const item = body.querySelector('[aria-labelledby="parked-heading"] button')!

    expect(await press('ArrowDown')).toBe(true)
    expect(body.scrollTop).toBe(80)
    expect(await press('ArrowDown', item)).toBe(true)
    expect(body.scrollTop).toBe(160)
    await press('ArrowUp', item)
    expect(body.scrollTop).toBe(80)
    expect(shown()).toEqual([null, false])
  })

  it('在 No active changes 開著推送彈窗：彈窗裡的 ↑↓ 不捲背後的主區', async () => {
    HTMLDialogElement.prototype.showModal ??= function () {
      this.open = true
    }
    gateway.getGitState.mockResolvedValue(onDev(2) as never)
    await start([], ['p'])
    const body = emptyBody()
    body.querySelector<HTMLElement>('[data-test="push"]')!.click()
    await settle()
    const confirm = document.querySelector('dialog [data-test="confirm"]')!

    for (const key of ['ArrowDown', 'ArrowUp'])
      expect(await press(key, confirm)).toBe(false)
    expect(body.scrollTop).toBe(0)
  })

  it('沒有進行中、打開著 Parked：Esc 回到 No active changes', async () => {
    await start([], ['p'])
    void useDetailStore().show('p', true)
    await settle()
    expect(await press('Escape')).toBe(true)
    expect(shown()).toEqual([null, false])
    expect(document.querySelector('main')!.textContent).toContain('No active changes')
  })

  it.each([
    { title: '看著進行中的', parked: [] as string[], open: ['a', false] as [string, boolean] },
    { title: '還有進行中的、看著 Parked', parked: ['p'], open: ['p', true] as [string, boolean] },
  ])('$title：Esc 沒有作用', async ({ parked, open }) => {
    await start(['a'], parked)
    void useDetailStore().show(...open)
    await settle()
    expect(await press('Escape')).toBe(false)
    expect(shown()).toEqual(open)
  })

  it('settings 開著時 ↑↓ 與 Esc 都不作用在 Changes 頁', async () => {
    await start([], ['p'])
    void useDetailStore().show('p', true)
    await settle()
    useSettingsStore().isOpen = true
    await press('ArrowDown')
    await press('Escape')
    expect(scroller().scrollTop).toBe(0)
    expect(shown()).toEqual(['p', true])
  })

  describe('切回 App 時檢查 AI 工具', () => {
    async function openTab(tab: 'updates' | 'connection' | 'ai-tools') {
      const settings = useSettingsStore()
      settings.isOpen = true
      settings.tab = tab
      await settle()
    }

    beforeEach(() => {
      gateway.checkAiTools.mockResolvedValue({ ok: true, statuses: { claude: { state: 'logged-in' }, codex: { state: 'logged-out' } }, selected: null })
    })

    it('停在 AI tools：每次切回來都檢查，狀態自己更新', async () => {
      await start(['a'])
      await openTab('ai-tools')
      expect(gateway.checkAiTools).toHaveBeenCalledTimes(1)
      const codex = () => document.querySelector('[data-testid="ai-tool-codex"]')!.textContent
      expect(codex()).toContain('Not logged in')

      await focusWindow()
      gateway.checkAiTools.mockResolvedValue({ ok: true, statuses: { claude: { state: 'logged-in' }, codex: { state: 'logged-in' } }, selected: null })
      await focusWindow()
      expect(gateway.checkAiTools).toHaveBeenCalledTimes(3)
      expect(codex()).toContain('Codex: Logged in')
    })

    it('沒打開 Settings、停在別的分頁、或關掉 Settings 後都不檢查', async () => {
      await start(['a'])
      await focusWindow()
      await openTab('updates')
      await focusWindow()
      await openTab('connection')
      await focusWindow()
      expect(gateway.checkAiTools).not.toHaveBeenCalled()

      await openTab('ai-tools')
      useSettingsStore().isOpen = false
      await settle()
      await focusWindow()
      expect(gateway.checkAiTools).toHaveBeenCalledTimes(1)
    })
  })

  describe('從別頁回來', () => {
    async function leaveAndReturn(whileAway: () => unknown = () => {}) {
      useViewStore().show('specs')
      await settle()
      await whileAway()
      await settle()
      useViewStore().show('changes')
      await settle()
    }

    it('同一筆同一個分頁：捲動位置與離開前相同', async () => {
      await start(['a', 'b'])
      await useDetailStore().show('b')
      useDetailStore().selectTab('design')
      await settle()
      scroller().scrollTop = 320
      await leaveAndReturn()
      expect([useDetailStore().changeName, useDetailStore().currentTab]).toEqual(['b', 'design'])
      expect(scroller().scrollTop).toBe(320)

      useDetailStore().selectTab('proposal')
      await settle()
      expect(scroller().scrollTop).toBe(0)
    })

    it('離開期間那一筆不見了：新打開的那一筆從最上面開始', async () => {
      await start(['a', 'b'])
      scroller().scrollTop = 320
      await leaveAndReturn(() => {
        serve(['b'])
        return useChangesStore().loadSilently()
      })
      expect(shown()).toEqual(['b', false])
      expect(scroller().scrollTop).toBe(0)
    })
  })

  const names = () => document.querySelector<HTMLElement>('main header [title]')!.title
  const switcher = () => document.querySelector<HTMLElement>('main header [aria-expanded][aria-controls]')!

  async function notified() {
    const [onChange] = gateway.subscribeToChanges.mock.calls[0] as unknown as [() => Promise<void>]
    await onChange()
    await settle()
  }

  it('啟動途中從頭到尾沒有出現過 No active changes，停下來時是第一筆的 proposal', async () => {
    let flashed = false
    const observer = new MutationObserver(() => {
      flashed ||= document.body.textContent!.includes('No active changes')
    })
    observer.observe(document.body, { childList: true, subtree: true, characterData: true })
    await start(['a', 'b'])
    observer.disconnect()
    expect(flashed).toBe(false)
    expect([names(), useDetailStore().currentTab]).toEqual(['a', 'proposal'])
  })

  it('別的 change 更新、順序改變：正在看的與捲動位置不變；正在看的被封存才換，從最上面開始', async () => {
    await start(['a', 'b'])
    scroller().scrollTop = 200
    serve(['b', 'a', 'c'])
    await notified()
    expect(names()).toBe('a')
    expect(scroller().scrollTop).toBe(200)
    expect(switcher().textContent).toContain('3')

    serve(['b', 'c'])
    await notified()
    expect(names()).toBe('b')
    expect(scroller().scrollTop).toBe(0)
    expect(document.querySelector('main')!.textContent).not.toContain('Could not')
    expect(useChangesStore().toasts).toEqual([])
  })

  it('看著 Parked 時出現第一筆進行中的：仍是那一筆 Parked，切換按鈕寫 1 active', async () => {
    await start([], ['p'])
    void useDetailStore().show('p', true)
    await settle()
    serve(['x'], ['p'])
    await notified()
    expect(shown()).toEqual(['p', true])
    expect(switcher().textContent).toContain('1 active')
  })

  it('啟動時監看沒接上：建立途中不寫 Not live，1.5 秒後仍沒接上才出現', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    gateway.getDiagnostics.mockResolvedValue({ projectPath: '/p', watching: false })
    await start(['a'])
    const header = () => document.querySelector('main header')!.textContent
    await vi.advanceTimersByTimeAsync(1499)
    expect(header()).not.toContain('Not live')
    await vi.advanceTimersByTimeAsync(1)
    await flushPromises()
    expect(header()).toContain('Not live')
  })

  it('焦點在輸入框、或按著組合鍵：↑↓ 與 Esc 不作用在 Changes 頁', async () => {
    await start([], ['p'])
    void useDetailStore().show('p', true)
    await settle()
    const input = document.body.appendChild(document.createElement('input'))
    expect(await press('ArrowDown', input)).toBe(false)
    expect(await press('Escape', input)).toBe(false)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', metaKey: true }))
    expect(scroller().scrollTop).toBe(0)
    expect(shown()).toEqual(['p', true])
  })

  it('焦點在橫向捲動的分頁列上：↓ 仍捲內容', async () => {
    await start(['a'])
    const tabs = document.querySelector<HTMLElement>('main header [role="tablist"]')!
    tabs.style.overflowY = 'auto'
    Object.defineProperty(tabs, 'scrollHeight', { value: 300, configurable: true })
    await press('ArrowDown', tabs.querySelector('[role="tab"]')!)
    expect(scroller().scrollTop).toBe(80)
    expect(shown()).toEqual(['a', false])
  })

  it('由連結跳到另一筆：打開連結指的那一筆，從最上面開始', async () => {
    await start(['a', 'b'])
    scroller().scrollTop = 320
    useViewStore().show('roadmap')
    await settle()
    useViewStore().openOn('changes', 'b')
    await settle()
    expect(shown()).toEqual(['b', false])
    expect(scroller().scrollTop).toBe(0)
  })

  it('連結指的 Specs 頁清單讀取失敗：停在 Specs 頁顯示讀取錯誤，不開面板也不提示找不到', async () => {
    await start(['a'])
    gateway.listSpecs.mockResolvedValue({ ok: false, targetPath: '/p', error: { kind: 'call-failed', message: 'x' } })
    useViewStore().show('roadmap')
    await settle()

    useViewStore().openOn('specs', 's')
    await settle()

    expect(useViewStore().currentView).toBe('specs')
    expect(useSpecsStore().listError?.kind).toBe('call-failed')
    expect(document.querySelector('main')!.textContent).toContain('Try again')
    expect([useSpecsStore().isOpen, useChangesStore().toasts]).toEqual([false, []])
  })

  it('連結指的 Specs 頁還沒載入完就切到 Changes：晚到的清單不打開它，之後進 Specs 也不打開、不提示', async () => {
    await start(['a'])
    const found = { ok: true, targetPath: '/p', specs: [{ id: 's', requirementCount: 1 }] }
    let arrive!: (result: unknown) => void
    gateway.listSpecs.mockReturnValue(new Promise(resolve => (arrive = resolve)))
    useViewStore().show('roadmap')
    await settle()
    useViewStore().openOn('specs', 's')
    await settle()

    useViewStore().show('changes')
    await settle()
    arrive(found)
    await settle()
    gateway.listSpecs.mockResolvedValue(found)
    useViewStore().show('specs')
    await settle()

    expect(useSpecsStore().count).toBe(1)
    expect([useSpecsStore().openId, gateway.getSpecContent.mock.calls, useChangesStore().toasts]).toEqual([null, [], []])
  })

  it('從 Specs 頁點側欄的目前專案：回到 Changes 接著看剛才那一筆', async () => {
    await start(['a', 'b'])
    await useDetailStore().show('b')
    useViewStore().show('specs')
    await settle()
    vi.advanceTimersByTime(1)
    document.querySelector<HTMLElement>('button[data-project-path="/p"]')!.click()
    await settle()
    expect(useViewStore().currentView).toBe('changes')
    expect(names()).toBe('b')
  })

  describe('切回視窗', () => {
    it('重新讀取進行中、Parked、正在看的內容與監看狀態；捲動位置不變', async () => {
      await start(['a'])
      scroller().scrollTop = 200
      gateway.getChangeDetail.mockResolvedValue(answer('改過的內文'))
      serve(['a', 'b'], ['p'])
      gateway.getDiagnostics.mockClear()
      await focusWindow()

      expect([useChangesStore().activeCount, useChangesStore().parkedCount]).toEqual([2, 1])
      expect(document.querySelector('.md-body')!.textContent).toContain('改過的內文')
      expect(scroller().scrollTop).toBe(200)
      expect(gateway.getDiagnostics).toHaveBeenCalledTimes(1)
    })

    it('正在看 Parked 時一起重新讀取它的內容', async () => {
      await start([], ['p'])
      void useDetailStore().show('p', true)
      await settle()
      gateway.getParkedDetail.mockResolvedValue(answer('改過的停放內文'))
      await focusWindow()
      expect(document.querySelector('.md-body')!.textContent).toContain('改過的停放內文')
    })

    it('正在看的 Parked 已在外面刪除：換到第一筆進行中的', async () => {
      await start(['a'], ['p'])
      void useDetailStore().show('p', true)
      await settle()
      serve(['a'])
      await focusWindow()
      expect(shown()).toEqual(['a', false])
    })

    it.each([['a'], []])('正在看的 Parked 在外面被 Restore、進行中清單讀取失敗：留在同一筆（其他進行中：%j）', async (...others: string[]) => {
      await start(others, ['p'])
      void useDetailStore().show('p', true)
      await settle()
      serve(others)
      gateway.listChanges.mockResolvedValue({ ok: false, targetPath: '/p', error: { kind: 'call-failed', message: 'x' } })
      gateway.getParkedDetail.mockResolvedValue({ ok: false, error: { kind: 'call-failed', message: 'x' } })
      await focusWindow()
      expect(shown()).toEqual(['p', true])
      expect(document.querySelector('.md-body')!.textContent).toContain('停放的內文')

      serve([...others, 'p'])
      vi.advanceTimersByTime(3000)
      await focusWindow()
      expect(shown()).toEqual(['p', false])
      expect(document.querySelector('.md-body')!.textContent).toContain('內文')
    })

    it('3 秒內多次只重讀一次，滿 3 秒後再重讀', async () => {
      await start(['a'])
      gateway.listChanges.mockClear()
      gateway.listProjects.mockClear()
      await focusWindow()
      vi.advanceTimersByTime(1000)
      await focusWindow()
      vi.advanceTimersByTime(1999)
      await focusWindow()
      expect(gateway.listChanges).toHaveBeenCalledTimes(1)
      expect(gateway.listProjects).toHaveBeenCalledTimes(1)
      vi.advanceTimersByTime(1)
      await focusWindow()
      expect(gateway.listChanges).toHaveBeenCalledTimes(2)
      expect(gateway.listProjects).toHaveBeenCalledTimes(2)
    })

    it('切回視窗更新其他專案的徽章；徽章還沒回來不擋目前專案的重讀', async () => {
      await start(['a'])
      const projects = useProjectsStore()
      const other = { path: '/ui', name: 'ui', current: false, temporary: false, badge: [{ completedTasks: 3, totalTasks: 8 }] }
      projects.projects = [...projects.projects, other]
      let answer: (value: unknown) => void = () => {}
      gateway.listProjects.mockReturnValue(new Promise(resolve => answer = resolve))
      gateway.listChanges.mockClear()

      await focusWindow()
      expect(gateway.listChanges).toHaveBeenCalledTimes(1)
      expect(projects.projects.at(-1)!.badge).toEqual(other.badge)

      const done = [{ completedTasks: 8, totalTasks: 8 }]
      answer({ ok: true, snapshot: { projects: [{ ...other, badge: done }], currentPath: '/p', badgesIncluded: true } })
      await settle()
      expect(projects.projects.at(-1)!.badge).toEqual(done)
    })

    it('停在 Roadmap 時一併重讀規劃檔，不取正在看的內容', async () => {
      await start(['a'])
      useViewStore().show('roadmap')
      await settle()
      gateway.listRoadmap.mockClear()
      gateway.getChangeDetail.mockClear()
      await focusWindow()
      expect(gateway.listRoadmap).toHaveBeenCalledTimes(1)
      expect(gateway.getChangeDetail).not.toHaveBeenCalled()
    })

    it('重讀失敗：內容留著，沒有提示', async () => {
      await start(['a'])
      const failed = { ok: false, targetPath: '/p', error: { kind: 'call-failed', message: 'x' } }
      for (const read of [gateway.listChanges, gateway.listParked, gateway.getChangeDetail])
        read.mockResolvedValue(failed)
      gateway.getDiagnostics.mockRejectedValue(new Error('x'))
      await focusWindow()
      expect(document.querySelector('.md-body')!.textContent).toContain('內文')
      expect(useChangesStore().toasts).toEqual([])
      expect(document.querySelector('header')!.textContent).not.toContain('Not refreshed')
    })

    it('第一次載入還沒完成時不重讀；卸載後不再重讀', async () => {
      gateway.listChanges.mockReturnValue(new Promise(() => {}))
      gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
      wrapper = mount(App, { attachTo: document.body })
      await settle()
      await focusWindow()
      expect(gateway.listChanges).toHaveBeenCalledTimes(1)

      wrapper.unmount()
      useChangesStore().firstLoadPending = false
      await focusWindow()
      expect(gateway.listChanges).toHaveBeenCalledTimes(1)
      wrapper = mount({ render: () => null })
    })
  })
})

describe('app.vue：拖動視窗的範圍', () => {
  let wrapper: ReturnType<typeof mount>

  beforeEach(async () => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot: { projects: [{ path: '/p', name: 'p', current: true, temporary: false, badge: null }], currentPath: '/p', badgesIncluded: true } })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '', changes: [{ name: 'a', completedTasks: 0, totalTasks: 1, status: 'in-progress', lastModified: 1, createdAt: null, summary: '' }] })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '/p', specs: [] })
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [] })
    gateway.listRoadmap.mockResolvedValue({ ok: true, targetPath: '/p', dirExists: true, offExists: false, items: [], refs: { specs: [], changes: [], archived: [], parked: [] } })
    gateway.getChangeDetail.mockResolvedValue({
      ok: true,
      detail: { name: 'a', artifacts: ['proposal', 'tasks'].map(id => ({ id, missing: false, files: [{ path: `${id}.md`, content: '- [ ] 1.1 x' }] })) },
    })
    useViewStore().currentView = 'changes'
    wrapper = mount(App, { attachTo: document.body })
    await flushPromises()
    await useDetailStore().show('a')
    await flushPromises()
  })

  afterEach(() => wrapper.unmount())

  async function openArchived() {
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [{ dir: 'a', name: 'a', archivedAt: null, completedTasks: 1, totalTasks: 2, status: 'in-progress' }] })
    gateway.getArchivedDetail.mockImplementation(gateway.getChangeDetail.getMockImplementation()!)
    useViewStore().show('archived')
    await flushPromises()
    await useArchivedStore().open('a')
    await flushPromises()
  }

  const draggable = (el: Element) => el.getAttribute('data-tauri-drag-region') === ''
  const hasOwnText = (el: Element) => [...el.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent!.trim())

  it('頁首、詳情按鈕那一排與品牌列：只負責排版的每一層都能拖，文字與按鈕都不能', async () => {
    await openArchived()
    const [listHeader, detailHeader] = wrapper.findAll('header').map(header => header.element)
    const brand = wrapper.get('aside').element.firstElementChild!
    expect(detailHeader!.querySelectorAll('[role="tab"]')).toHaveLength(2)

    for (const row of [listHeader!, detailHeader!, brand]) {
      for (const el of [row, ...row.querySelectorAll<HTMLElement>('*')]) {
        const layoutOnly = !el.closest('button, [aria-hidden="true"]') && !hasOwnText(el)
        expect(draggable(el), el.outerHTML.slice(0, 120)).toBe(layoutOnly)
      }
    }
  })

  it('面板上緣與兩塊面板之間的留白能拖；清單、詳情內文與側欄清單裡沒有任何拖動範圍', async () => {
    await openArchived()
    const stage = wrapper.get('aside').element.nextElementSibling!
    expect(draggable(stage)).toBe(true)
    expect(draggable(stage.parentElement!)).toBe(true)

    for (const body of [...wrapper.findAll('header').map(header => header.element.nextElementSibling!), wrapper.get('nav').element]) {
      expect(draggable(body)).toBe(false)
      expect(body.querySelector('[data-tauri-drag-region]')).toBeNull()
    }
  })
})

describe('app.vue：App 新版檢查', () => {
  const HOUR = 60 * 60_000

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.useFakeTimers()
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot: { projects: [], currentPath: null, badgesIncluded: true } })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '', changes: [] })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    useViewStore().currentView = 'changes'
  })

  afterEach(() => vi.useRealTimers())

  it('啟動時查一次，查詢沒回來也照常載入清單', async () => {
    gateway.checkAppUpdate.mockReturnValueOnce(new Promise(() => {}))
    const wrapper = mount(App)
    await vi.advanceTimersByTimeAsync(0)

    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(1)
    expect(gateway.listChanges).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('卸載後不再定時查', async () => {
    const wrapper = mount(App)
    await vi.advanceTimersByTimeAsync(0)
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(24 * HOUR)

    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(1)
  })
})

describe('app.vue：Changes 清單第一次載入完成前點了 Roadmap 的 change 連結', () => {
  let wrapper: ReturnType<typeof mount>
  let arrive: (result: unknown) => void
  const change = (name: string) => ({ name, completedTasks: 1, totalTasks: 2, status: 'in-progress' as const, lastModified: 1, createdAt: null, summary: '' })
  const loaded = { ok: true, targetPath: '/p', changes: ['a', 'b'].map(change) }
  const messages = () => useChangesStore().toasts.map(toast => toast.message)
  const opened = () => [useViewStore().currentView, useDetailStore().changeName]

  beforeEach(async () => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
    gateway.subscribeToChanges.mockReturnValue(() => {})
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot: { projects: [{ path: '/p', name: 'p', current: true, temporary: false, badge: null }], currentPath: '/p', badgesIncluded: true } })
    gateway.listChanges.mockReturnValue(new Promise(resolve => (arrive = resolve)))
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '/p', specs: [] })
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [] })
    gateway.listRoadmap.mockResolvedValue({ ok: true, targetPath: '/p', dirExists: true, offExists: false, items: [], refs: { specs: [], changes: [], archived: [], parked: [] } })
    gateway.getChangeDetail.mockReturnValue(new Promise(() => {}))
    document.body.replaceChildren()
    useViewStore().currentView = 'roadmap'
    wrapper = mount(App, { attachTo: document.body })
    await flushPromises()
  })
  afterEach(() => wrapper.unmount())

  async function click(name: string) {
    useViewStore().openOn('changes', name)
    await flushPromises()
  }

  async function finish(result: unknown = loaded) {
    arrive(result)
    await flushPromises()
  }

  it('載入完成前不提示找不到，載入完成後打開連結指的那一筆', async () => {
    await click('b')
    expect(messages()).toEqual([])
    await finish()
    expect(opened()).toEqual(['changes', 'b'])
    expect(messages()).toEqual([])
  })

  it('載入完成後找不到：照平常打開第一筆，這時才提示一次', async () => {
    await click('ghost')
    expect(messages()).toEqual([])
    await finish()
    expect(opened()).toEqual(['changes', 'a'])
    expect(messages()).toEqual(['Could not find "ghost". It may have been moved or removed.'])
  })

  it('清單讀取失敗：不出現找不到的提示', async () => {
    await click('b')
    await finish({ ok: false, targetPath: '/p', error: { kind: 'call-failed', message: 'x' } })
    expect(opened()).toEqual(['changes', null])
    expect(messages()).toEqual([])
  })

  it('載入完成前就切到別頁：放棄開啟且不提示，之後回來打開第一筆', async () => {
    await click('b')
    useViewStore().show('specs')
    await finish()
    expect(messages()).toEqual([])
    useViewStore().show('changes')
    await flushPromises()
    expect(useDetailStore().changeName).not.toBe('b')
    expect(messages()).toEqual([])
  })

  it.each([
    { title: '新專案沒有同名的', names: ['x', 'y'] },
    { title: '新專案剛好有同名的', names: ['x', 'b'] },
  ])('載入完成前就切換專案（$title）：放棄連結目標，打開新專案最近修改的那一筆', async ({ names }) => {
    await click('b')
    const arriveOld = arrive
    const snapshot = { projects: [{ path: '/q', name: 'q', current: true, temporary: false, badge: null }], currentPath: '/q', badgesIncluded: true }
    gateway.switchProject.mockResolvedValue({ ok: true, snapshot })
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot })

    gateway.listChanges.mockReturnValue(new Promise(resolve => (arrive = resolve)))

    void useProjectsStore().switchTo('/q')
    await flushPromises()
    arriveOld(loaded)
    await flushPromises()
    await finish({ ok: true, targetPath: '/q', changes: names.map(change) })

    expect(opened()).toEqual(['changes', 'x'])
    expect(messages()).toEqual([])
  })

  async function finishFirstLoadWhileRereading() {
    const arriveFirst = arrive
    let arriveReread!: (result: unknown) => void
    gateway.listChanges.mockReturnValue(new Promise(resolve => (arriveReread = resolve)))
    const [notify] = gateway.subscribeToChanges.mock.lastCall as unknown as [() => void]
    notify()
    await flushPromises()
    arriveFirst(loaded)
    await flushPromises()
    return async (result: unknown) => {
      arriveReread(result)
      await flushPromises()
    }
  }

  it('第一次載入途中收到變動通知：重讀回來之前不提示找不到，回來後打開連結指的那一筆', async () => {
    await click('b')
    const finishReread = await finishFirstLoadWhileRereading()
    expect(messages()).toEqual([])

    await finishReread(loaded)
    expect(opened()).toEqual(['changes', 'b'])
    expect(messages()).toEqual([])
  })

  it.each([
    { title: '重讀成功', reread: loaded },
    { title: '重讀失敗', reread: { ok: false, targetPath: '/p', error: { kind: 'call-failed', message: 'x' } } },
  ])('第一次載入途中收到變動通知（$title）：從頭到尾不顯示 No active changes', async ({ reread }) => {
    useViewStore().show('changes')
    await flushPromises()
    const finishReread = await finishFirstLoadWhileRereading()
    expect(document.body.textContent).not.toContain('No active changes')

    await finishReread(reread)
    expect(document.body.textContent).not.toContain('No active changes')
  })
})

describe('app.vue：Git 狀態的讀取時機', () => {
  let wrapper: ReturnType<typeof mount>
  const change = { name: 'a', completedTasks: 1, totalTasks: 2, status: 'in-progress' as const, lastModified: 1, createdAt: null, summary: '' }
  const gitReads = () => gateway.getGitState.mock.calls.map(call => (call as unknown[])[0])

  async function settle() {
    await flushPromises()
    await new Promise(resolve => setImmediate(resolve))
    await flushPromises()
  }

  async function start() {
    wrapper = mount(App, { attachTo: document.body })
    await settle()
  }

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
    useViewStore().currentView = 'changes'
    gateway.getGitState.mockResolvedValue({ kind: 'not-a-repo' })
    gateway.subscribeToChanges.mockReturnValue(() => {})
    gateway.checkAppUpdate.mockResolvedValue({ status: 'current' })
    gateway.getDiagnostics.mockResolvedValue({ projectPath: '/p', watching: true })
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot: { projects: [{ path: '/p', name: 'p', current: true, temporary: false, badge: null }], currentPath: '/p', badgesIncluded: true } })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: [change] })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '/p', specs: [] })
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [] })
    gateway.listRoadmap.mockResolvedValue({ ok: true, targetPath: '/p', dirExists: true, offExists: false, items: [], refs: { specs: [], changes: [], archived: [], parked: [] } })
    gateway.getChangeDetail.mockResolvedValue({ ok: true, detail: { name: 'a', artifacts: [] } })
    document.body.replaceChildren()
  })
  afterEach(() => wrapper.unmount())

  it('啟動時讀目前專案一次', async () => {
    await start()
    expect(gitReads()).toEqual(['/p'])
  })

  it.each([
    ['openspec 檔案變動', async () => {
      const [notify] = gateway.subscribeToChanges.mock.lastCall as unknown as [() => Promise<void>]
      await notify()
    }],
    ['切回視窗', async () => {
      window.dispatchEvent(new Event('focus'))
    }],
  ])('%s時重讀，只讀取不做任何改動', async (_, trigger) => {
    await start()
    await trigger()
    await settle()
    expect(gitReads()).toEqual(['/p', '/p'])
  })

  function gitChanged() {
    const [onChange] = gateway.subscribeToGitChanges.mock.lastCall as unknown as [() => void]
    onChange()
  }

  it('git 變動通知：只重讀 git，不重讀 change 清單', async () => {
    await start()
    gateway.listChanges.mockClear()

    gitChanged()
    await settle()

    expect(gitReads()).toEqual(['/p', '/p'])
    expect(gateway.listChanges).not.toHaveBeenCalled()
  })

  it('沒有目前專案時收到 git 變動通知不讀取也不出錯', async () => {
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot: { projects: [], currentPath: null, badgesIncluded: true } })
    await start()

    gitChanged()
    await settle()

    expect(gitReads()).toEqual([])
  })

  it('打開著 History 時，git 變動通知連樹狀圖一起重讀', async () => {
    gateway.getGitHistory.mockResolvedValue({ kind: 'read-failed', output: 'boom' })
    await start()
    await useGitStore().openHistory('/p')
    gateway.getGitHistory.mockClear()

    gitChanged()
    await settle()

    expect(gateway.getGitHistory).toHaveBeenCalledTimes(1)
  })

  it('自己推送進行中收到 git 變動通知：不重讀，仍是推送中', async () => {
    gateway.pushBranch.mockReturnValue(new Promise(() => {}))
    await start()
    void useGitStore().push('/p', { branch: 'main', destination: { remote: 'origin', branch: 'main' } } as never)
    gateway.getGitState.mockClear()

    gitChanged()
    await settle()

    expect(gitReads()).toEqual([])
    expect(useGitStore().runningOf('/p')).toBe('push')
  })

  it('卸載時取消 git 變動的訂閱', async () => {
    const unsubscribe = vi.fn()
    gateway.subscribeToGitChanges.mockReturnValue(unsubscribe)
    await start()
    wrapper.unmount()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
    await start()
  })

  it('3 秒內再次切回視窗：只重讀 git，不重讀 change 清單', async () => {
    await start()
    window.dispatchEvent(new Event('focus'))
    await settle()
    gateway.getGitState.mockClear()
    gateway.listChanges.mockClear()

    window.dispatchEvent(new Event('focus'))
    await settle()
    expect(gitReads()).toEqual(['/p'])
    expect(gateway.listChanges).not.toHaveBeenCalled()
  })

  it.each([
    ['讀取失敗', () => Promise.resolve({ kind: 'read-failed', output: 'boom' })],
    ['讀取一直沒回來', () => new Promise(() => {})],
  ])('git %s時，啟動與檔案變動的 change 清單照常載入，最多 3 秒後打開一筆', async (title, answer) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    onTestFinished(() => void vi.useRealTimers())
    gateway.getGitState.mockImplementation(answer as never)
    wrapper = mount(App, { attachTo: document.body })
    await flushPromises()
    await vi.advanceTimersByTimeAsync(2999)
    expect(useDetailStore().changeName).toBe(title === '讀取失敗' ? 'a' : null)
    await vi.advanceTimersByTimeAsync(1)
    await flushPromises()
    expect(useChangesStore().changes.map(each => each.name)).toEqual(['a'])
    expect(useDetailStore().changeName).toBe('a')

    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: [change, { ...change, name: 'b' }] })
    const [notify] = gateway.subscribeToChanges.mock.lastCall as unknown as [() => Promise<void>]
    await notify()
    expect(useChangesStore().changes.map(each => each.name)).toEqual(['a', 'b'])
  })
})

describe('app.vue：還沒推的封存跟著 git 狀態更新', () => {
  let wrapper: ReturnType<typeof mount>

  const gitWith = (...dirs: string[]) => ({
    kind: 'ready',
    state: {
      branch: 'main',
      head: 'abc',
      branches: [],
      remotes: [],
      remoteDefaultBranches: [],
      mergeTarget: null,
      uncommittedCount: 0,
      uncommittedFiles: [],
      conflicts: [],
      operation: null,
      operationBranch: null,
      openArchives: dirs.map(dir => ({ dir, stage: 'uncommitted' })),
      archiveDirs: dirs,
    },
  })

  const listed = (...dirs: string[]) => ({
    ok: true,
    targetPath: '/p',
    items: dirs.map(dir => ({ dir, name: dir, archivedAt: null, completedTasks: 1, totalTasks: 1, status: 'complete', lastModified: 1 })),
  })

  const snapshot = (currentPath: string) => ({
    ok: true,
    snapshot: {
      projects: ['/p', '/q'].map(path => ({ path, name: path, current: path === currentPath, temporary: false, badge: null })),
      currentPath,
      badgesIncluded: true,
    },
  })

  const shown = () => useChangesStore().archived.map(each => each.dir)

  async function settle() {
    await flushPromises()
    await new Promise(resolve => setImmediate(resolve))
    await flushPromises()
  }

  async function notify() {
    const [changed] = gateway.subscribeToChanges.mock.lastCall as unknown as [() => Promise<void>]
    await changed()
    await settle()
  }

  async function start() {
    wrapper = mount(App, { attachTo: document.body })
    await settle()
  }

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
    useViewStore().currentView = 'changes'
    gateway.getGitState.mockResolvedValue(gitWith('a', 'b') as never)
    gateway.subscribeToChanges.mockReturnValue(() => {})
    gateway.checkAppUpdate.mockResolvedValue({ status: 'current' })
    gateway.getDiagnostics.mockResolvedValue({ projectPath: '/p', watching: true })
    gateway.listProjects.mockResolvedValue(snapshot('/p'))
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: [] })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    gateway.listArchived.mockResolvedValue(listed('a', 'b', 'old'))
    gateway.getArchivedDetail.mockResolvedValue({ ok: true, detail: { name: 'a', artifacts: [] } })
    gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '/p', specs: [] })
    gateway.listRoadmap.mockResolvedValue({ ok: true, targetPath: '/p', dirExists: true, offExists: false, items: [], refs: { specs: [], changes: [], archived: [], parked: [] } })
    document.body.replaceChildren()
  })
  afterEach(() => wrapper.unmount())

  it('啟動時讀出 git 列出的封存', async () => {
    await start()
    expect(shown()).toEqual(['a', 'b'])
  })

  it('檔案變動後重讀 git，推上去的就清掉', async () => {
    await start()
    gateway.getGitState.mockResolvedValue(gitWith() as never)

    await notify()

    expect(shown()).toEqual([])
  })

  it('切換專案後換成新專案的封存', async () => {
    await start()
    gateway.switchProject.mockResolvedValue(snapshot('/q'))
    gateway.getGitState.mockResolvedValue(gitWith('c') as never)
    gateway.listArchived.mockResolvedValue(listed('a', 'c'))

    await useProjectsStore().switchTo('/q')
    await settle()

    expect(shown()).toEqual(['c'])
  })

  it('清單清場但 git 狀態沒變時（換 CLI 執行檔）重新讀出', async () => {
    await start()

    useChangesStore().invalidate()
    await settle()

    expect(shown()).toEqual(['a', 'b'])
  })
})

describe('app.vue：正在看哪一筆與 git、清單回來的先後', () => {
  let wrapper: ReturnType<typeof mount>
  let project: string
  let active: [string, number][]
  let archive: { name: string, at: number, open: boolean } | null

  const dir = (name: string) => `2026-12-26-${name}`
  const artifacts = (...ids: string[]) => ids.map(id => ({ id, missing: false, files: [{ path: `${id}.md`, content: id }] }))
  const snapshot = () => ({
    ok: true,
    snapshot: {
      projects: ['/p', '/q'].map(path => ({ path, name: path, current: path === project, temporary: false, badge: null })),
      currentPath: project,
      badgesIncluded: true,
    },
  })
  const shown = () => [useDetailStore().changeName, useDetailStore().source]
  const text = () => document.querySelector('main')!.textContent
  const scroller = () => document.querySelector<HTMLElement>('main .md-body')!.closest<HTMLElement>('.overflow-y-auto')!

  async function settle() {
    for (let i = 0; i < 3; i++) {
      await flushPromises()
      await new Promise(resolve => setImmediate(resolve))
    }
  }

  function hold(mock: { getMockImplementation: () => any, mockImplementation: (impl: any) => unknown }) {
    const answer = mock.getMockImplementation()
    const waiting: (() => void)[] = []
    mock.mockImplementation((...args: unknown[]) => new Promise(resolve => waiting.push(() => resolve(answer(...args)))))
    return async () => {
      mock.mockImplementation(answer)
      waiting.splice(0).forEach(release => release())
      await settle()
    }
  }

  const holdAll = () => ({ git: hold(gateway.getGitState), list: hold(gateway.listChanges), archived: hold(gateway.listArchived) })

  function recordNames() {
    const names: (string | null)[] = []
    watch(() => useDetailStore().changeName, name => names.push(name), { flush: 'sync' })
    return names
  }

  async function start() {
    wrapper = mount(App, { attachTo: document.body })
    await settle()
  }

  function changed() {
    const [onChange] = gateway.subscribeToChanges.mock.lastCall as unknown as [() => Promise<void>]
    return onChange()
  }

  async function gitChanged() {
    const [onChange] = gateway.subscribeToGitChanges.mock.lastCall as unknown as [() => void]
    onChange()
    await settle()
  }

  async function goTo(page: 'specs' | 'changes') {
    useViewStore().show(page)
    await settle()
  }

  async function switchTo(path: string) {
    await useProjectsStore().switchTo(path)
    await settle()
  }

  function archiveAddReport(at = 3) {
    active = active.filter(([name]) => name !== 'add-report')
    archive = { name: 'add-report', at, open: true }
  }

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    Element.prototype.scrollIntoView = vi.fn()
    useViewStore().currentView = 'changes'
    project = '/p'
    active = [['add-report', 2], ['fix-login', 1]]
    archive = null
    const mine = () => project === '/p'
    gateway.getGitState.mockImplementation((async (path: string) => {
      const found = path === '/p' ? archive : null
      return {
        kind: 'ready',
        state: {
          branch: 'main',
          head: 'abc',
          branches: [],
          remotes: ['origin'],
          remoteDefaultBranches: [],
          mergeTarget: null,
          uncommittedCount: 0,
          uncommittedFiles: [],
          conflicts: [],
          operation: null,
          operationBranch: null,
          openArchives: found?.open ? [{ dir: dir(found.name), stage: 'unpushed' }] : [],
          archiveDirs: found ? [dir(found.name)] : [],
        },
      }
    }) as never)
    gateway.subscribeToChanges.mockReturnValue(() => {})
    gateway.checkAppUpdate.mockResolvedValue({ status: 'current' })
    gateway.getDiagnostics.mockResolvedValue({ projectPath: '/p', watching: true })
    gateway.listProjects.mockImplementation(async () => snapshot())
    gateway.switchProject.mockImplementation(async (path: string) => {
      project = path
      return snapshot()
    })
    gateway.listChanges.mockImplementation(async () => ({
      ok: true,
      targetPath: project,
      changes: (mine() ? [...active].sort((a, b) => b[1] - a[1]) : [['other', 1] as const])
        .map(([name, at]) => ({ name, completedTasks: 0, totalTasks: 1, status: 'in-progress', lastModified: at, createdAt: null, summary: '' })),
    }))
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    gateway.listArchived.mockImplementation(async () => ({
      ok: true,
      targetPath: project,
      items: archive ? [{ dir: dir(archive.name), name: archive.name, archivedAt: null, completedTasks: 1, totalTasks: 1, status: 'complete', lastModified: archive.at }] : [],
    }))
    gateway.getChangeDetail.mockImplementation(async (name: string) => ({ ok: true, detail: { name, artifacts: artifacts('proposal', 'design', 'tasks') } }))
    gateway.getArchivedDetail.mockImplementation(async (name: string) => ({ ok: true, detail: { name, artifacts: artifacts('proposal', 'design', 'tasks') } }))
    gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '/p', specs: [] })
    gateway.listRoadmap.mockResolvedValue({ ok: true, targetPath: '/p', dirExists: true, offExists: false, items: [], refs: { specs: [], changes: [], archived: [], parked: [] } })
    document.body.replaceChildren()
  })
  afterEach(() => {
    wrapper.unmount()
    vi.useRealTimers()
  })

  it.each([
    ['git', 'archived', 'list'],
    ['list', 'git', 'archived'],
  ] as const)('封存，回來順序 %s、%s、%s：每一步都是同一筆，分頁與捲動位置不變', async (...order) => {
    await start()
    useDetailStore().selectTab('design')
    await settle()
    scroller().scrollTop = 200
    const names = recordNames()
    archiveAddReport()
    const release = holdAll()
    void changed()
    await settle()
    expect(shown()).toEqual(['add-report', 'active'])

    const seen = new Set<string>()
    for (const step of order) {
      await release[step]()
      seen.add(step)
      expect(shown()).toEqual(['add-report', seen.has('git') && seen.has('list') ? 'archived' : 'active'])
      expect([useDetailStore().currentTab, scroller().scrollTop, text().includes('fix-login design')]).toEqual(['design', 200, false])
    }
    expect(names).toEqual([])
  })

  it.each([
    ['list', 'git', 'archived'],
    ['git', 'archived', 'list'],
    ['git', 'list', 'archived'],
  ] as const)('啟動，回來順序 %s、%s、%s：到齊前不打開，打開後只有最近修改的封存', async (...order) => {
    archiveAddReport()
    const release = holdAll()
    const names = recordNames()
    await start()

    for (const step of order.slice(0, -1)) {
      await release[step]()
      expect([shown()[0], text().includes('No active changes')]).toEqual([null, false])
    }
    await release[order[2]]()

    expect([shown(), names, useDetailStore().currentTab]).toEqual([['add-report', 'archived'], ['add-report'], 'proposal'])
  })

  it('只剩封存、git 超過 3 秒：先顯示 No active changes，回來後打開封存', async () => {
    active = []
    archive = { name: 'add-report', at: 1, open: true }
    const release = hold(gateway.getGitState)
    await start()
    expect(text()).not.toContain('No active changes')
    await vi.advanceTimersByTimeAsync(3000)
    await settle()
    expect(text()).toContain('No active changes')

    await release()

    expect(shown()).toEqual(['add-report', 'archived'])
  })

  it('切換專案再切回來：打開最近修改的那一筆，不是離開前看的', async () => {
    active = [['fix-login', 2], ['add-report', 1]]
    await start()
    await useDetailStore().show('add-report')
    await switchTo('/q')
    expect(shown()).toEqual(['other', 'active'])

    await switchTo('/p')

    expect(shown()).toEqual(['fix-login', 'active'])
  })

  it.each([
    ['封存比較舊', 0, true, ['fix-login', 'active']],
    ['封存最近修改', 3, true, ['add-report', 'archived']],
    ['離開期間推上去了', 3, false, ['fix-login', 'active']],
  ] as const)('切回有封存的專案（%s）：git 回來前不打開任何一筆', async (_, at, open, expected) => {
    archiveAddReport(at)
    await start()
    await switchTo('/q')
    archive!.open = open
    const release = hold(gateway.getGitState)
    const names = recordNames()
    await switchTo('/p')
    expect(shown()[0]).toBeNull()

    await release()

    expect(shown()).toEqual(expected)
    expect(names.filter(Boolean)).toEqual([expected[0]])
  })

  it('看著封存的離開再回來：同一筆、同分頁、同捲動位置，即使別筆較晚改過', async () => {
    archiveAddReport()
    await start()
    useDetailStore().selectTab('design')
    await settle()
    scroller().scrollTop = 250
    await goTo('specs')
    active = [['fix-login', 9]]
    await changed()
    await goTo('changes')

    expect([shown(), useDetailStore().currentTab, scroller().scrollTop]).toEqual([['add-report', 'archived'], 'design', 250])
  })

  it.each([
    ['還有進行中的', ['fix-login'], 'fix-login'],
    ['沒有別筆', [], null],
  ])('看著封存的離開、期間推上去了（%s）：回來換掉', async (_, names, expected) => {
    active = names.map(name => [name, 1])
    archive = { name: 'add-report', at: 3, open: true }
    await start()
    expect(shown()).toEqual(['add-report', 'archived'])
    await goTo('specs')
    archive.open = false
    window.dispatchEvent(new Event('focus'))
    await settle()
    await goTo('changes')

    expect(shown()[0]).toBe(expected)
    expect(text().includes('No active changes')).toBe(expected === null)
  })

  it('沒有 focus 事件，正在看的封存被推上去後收到 git 變動通知：換走並提示，不重讀清單', async () => {
    archiveAddReport()
    await start()
    expect(shown()).toEqual(['add-report', 'archived'])
    archive!.open = false
    gateway.listChanges.mockClear()

    await gitChanged()

    expect(shown()).toEqual(['fix-login', 'active'])
    expect(document.body.textContent).toContain('add-report pushed')
    expect(gateway.listChanges).not.toHaveBeenCalled()
  })

  it('沒有 focus 事件，分兩次推送：每次換走並提示那一筆', async () => {
    let unpushed = ['add-report', 'fix-login']
    const at: Record<string, number> = { 'add-report': 3, 'fix-login': 4 }
    active = [['older', 1]]
    const answer = gateway.getGitState.getMockImplementation() as unknown as (path: string) => Promise<{ state: object }>
    gateway.getGitState.mockImplementation((async (path: string) => {
      const { state } = await answer(path)
      return { kind: 'ready', state: { ...state, openArchives: unpushed.map(name => ({ dir: dir(name), stage: 'unpushed' })), archiveDirs: ['add-report', 'fix-login'].map(dir) } }
    }) as never)
    gateway.listArchived.mockImplementation(async () => ({
      ok: true,
      targetPath: '/p',
      items: ['add-report', 'fix-login'].map(name => ({ dir: dir(name), name, archivedAt: null, completedTasks: 1, totalTasks: 1, status: 'complete', lastModified: at[name] })),
    }))
    await start()
    void useDetailStore().showArchived(useChangesStore().archived.find(each => each.name === 'add-report')!)
    await settle()
    expect(shown()).toEqual(['add-report', 'archived'])

    unpushed = ['fix-login']
    await gitChanged()

    expect(shown()).toEqual(['fix-login', 'archived'])
    expect(document.body.textContent).toContain('add-report pushed')
    expect(document.body.textContent).not.toContain('fix-login pushed')

    unpushed = []
    await gitChanged()

    expect(shown()).toEqual(['older', 'active'])
    expect(document.body.textContent).toContain('fix-login pushed')
  })

  it('還沒封存就推送：收到 git 變動通知後仍是同一筆，分頁與捲動位置不變', async () => {
    active = [['add-report', 2], ['fix-login', 1]]
    await start()
    useDetailStore().selectTab('design')
    await settle()
    scroller().scrollTop = 200
    const names = recordNames()

    await gitChanged()

    expect([shown(), names, useDetailStore().currentTab, scroller().scrollTop]).toEqual([['add-report', 'active'], [], 'design', 200])
    expect(document.body.textContent).not.toContain('add-report pushed')
  })

  it('收到通知後這次讀不到 git：留著，下一次讀到已經推上去才換走', async () => {
    archiveAddReport()
    await start()
    archive!.open = false
    gateway.getGitState.mockResolvedValueOnce({ kind: 'read-failed', output: 'boom' } as never)

    await gitChanged()

    expect(shown()).toEqual(['add-report', 'archived'])
    expect(document.body.textContent).not.toContain('add-report pushed')

    await gitChanged()

    expect(shown()).toEqual(['fix-login', 'active'])
    expect(document.body.textContent).toContain('add-report pushed')
  })

  it('切換專案後的 git 變動通知讀的是新專案', async () => {
    await start()
    await switchTo('/q')
    gateway.getGitState.mockClear()

    await gitChanged()

    expect((gateway.getGitState.mock.calls as unknown as [string][]).map(([path]) => path)).toEqual(['/q'])
  })

  it('切換選單：封存 commit 後收到通知，從還沒 commit 那一組移到還沒推那一組', async () => {
    archiveAddReport()
    let stage = 'uncommitted'
    const answer = gateway.getGitState.getMockImplementation() as unknown as (path: string) => Promise<{ state: object }>
    gateway.getGitState.mockImplementation((async (path: string) => {
      const { state } = await answer(path)
      return { kind: 'ready', state: { ...state, openArchives: [{ dir: dir('add-report'), stage }] } }
    }) as never)
    await start()
    document.querySelector<HTMLElement>('main header [title]')!.click()
    await settle()
    const titles = () => [...document.querySelectorAll('[aria-label="Switch change"] [role="group"] > h2')].map(each => each.textContent!.trim())
    expect(titles()).toEqual(['Active', 'Archived, not committed'])

    stage = 'unpushed'
    await gitChanged()

    expect(titles()).toEqual(['Active', 'Archived, not pushed'])
  })

  describe('彈窗開著時收到 git 變動通知', () => {
    const dialog = () => document.querySelector('dialog')

    async function openDialog(action: 'merge' | 'commit') {
      gateway.getGitState.mockImplementation((async () => ready({ branches: [branch('dev'), branch('main'), branch('feat/x')], ...uncommitted('src/a.ts') })) as never)
      await start()
      document.querySelector<HTMLElement>(`[data-test="${action}"]`)!.click()
      await settle()
      expect(dialog()).not.toBeNull()
      gateway.getGitState.mockClear()
    }

    beforeEach(() => {
      HTMLDialogElement.prototype.showModal = function () {
        this.open = true
      }
      HTMLDialogElement.prototype.close = function () {
        this.open = false
        this.dispatchEvent(new Event('close'))
      }
    })

    it('合併的彈窗與選好的目標都留著', async () => {
      gateway.previewMerge.mockResolvedValue({ kind: 'unknown' })
      await openDialog('merge')
      const into = () => dialog()!.querySelector('select')!
      into().value = 'main'
      into().dispatchEvent(new Event('change'))
      await settle()
      const opened = dialog()

      await gitChanged()

      expect(gateway.getGitState).toHaveBeenCalledTimes(1)
      expect(dialog()).toBe(opened)
      expect(into().value).toBe('main')
    })

    it('commit 的彈窗：收到一次通知只重讀一次檔案', async () => {
      const files = [{ path: 'src/a.ts', status: 'M', id: 'a', otherRepo: false }]
      gateway.getSelectedAiTool.mockResolvedValue('claude')
      gateway.draftCommitMessage.mockResolvedValue({ kind: 'written', tool: 'claude', branch: 'feat/x', message: 'feat: one', files: files.map(file => ({ ...file, leftOut: null, partlyRead: false })) })
      gateway.getUncommittedChanges.mockResolvedValue({ kind: 'ready', files })
      await openDialog('commit')
      gateway.getUncommittedChanges.mockClear()

      await gitChanged()
      await settle()

      expect(gateway.getGitState).toHaveBeenCalledTimes(1)
      expect(gateway.getUncommittedChanges).toHaveBeenCalledTimes(1)
      expect(dialog()).not.toBeNull()
    })
  })

  describe('離開期間沒有 focus 事件，切回時先重讀 git', () => {
    const title = () => document.querySelector<HTMLElement>('main header [title]')?.title ?? null

    function recordTitles() {
      const titles: (string | null)[] = []
      const observer = new MutationObserver(() => titles.push(title()))
      observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
      onTestFinished(() => observer.disconnect())
      return titles
    }

    async function leaveArchived() {
      archiveAddReport()
      await start()
      useDetailStore().selectTab('design')
      await settle()
      scroller().scrollTop = 250
      await goTo('specs')
    }

    it.each([
      ['還有進行中的', [['fix-login', 1]], 'fix-login'],
      ['沒有別筆', [], null],
    ] as const)('期間推上去了（%s）：換掉，中途沒有畫出那筆封存', async (_, rest, expected) => {
      await leaveArchived()
      active = rest.map(([name, at]) => [name, at])
      await changed()
      archive!.open = false
      const release = hold(gateway.getGitState)
      const titles = recordTitles()

      await goTo('changes')
      expect([title(), text().includes('No active changes')]).toEqual([null, false])
      await release()

      expect([shown()[0], title()]).toEqual([expected, expected])
      expect(text().includes('No active changes')).toBe(expected === null)
      expect(titles).not.toContain('add-report')
      if (expected)
        expect(scroller().scrollTop).toBe(0)
    })

    it('期間封存資料夾不見了：換掉的那一筆從最上面開始', async () => {
      await leaveArchived()
      archive = null

      await goTo('changes')

      expect([shown(), title(), scroller().scrollTop]).toEqual([['fix-login', 'active'], 'fix-login', 0])
    })

    it('git 還沒回來時自己選了別筆：從最上面開始，晚到的 git 不蓋掉', async () => {
      await leaveArchived()
      archive!.open = false
      const release = hold(gateway.getGitState)
      await goTo('changes')
      expect(title()).toBeNull()

      void useDetailStore().show('fix-login')
      await settle()
      expect([shown(), scroller().scrollTop]).toEqual([['fix-login', 'active'], 0])
      await release()

      expect([shown(), scroller().scrollTop]).toEqual([['fix-login', 'active'], 0])
    })

    it('還沒推：回來仍是同一筆，分頁與捲動位置不變', async () => {
      await leaveArchived()
      const release = hold(gateway.getGitState)

      await goTo('changes')
      expect(title()).toBeNull()
      await release()

      expect([shown(), useDetailStore().currentTab, scroller().scrollTop]).toEqual([['add-report', 'archived'], 'design', 250])
    })

    it('git 一直沒回來：3 秒後留在原本那一筆', async () => {
      await leaveArchived()
      archive!.open = false
      hold(gateway.getGitState)
      await goTo('changes')

      await vi.advanceTimersByTimeAsync(2999)
      await settle()
      expect(title()).toBeNull()
      await vi.advanceTimersByTimeAsync(1)
      await settle()

      expect([shown(), title(), useDetailStore().currentTab, scroller().scrollTop]).toEqual([['add-report', 'archived'], 'add-report', 'design', 250])
    })

    it('git 還沒回來時從連結跳過來：不等，打開連結指的那一筆', async () => {
      await leaveArchived()
      archive!.open = false
      hold(gateway.getGitState)

      useViewStore().openOn('changes', 'fix-login')
      await settle()

      expect([shown(), title(), scroller().scrollTop]).toEqual([['fix-login', 'active'], 'fix-login', 0])
    })

    it('等待途中離開，再從連結跳回來：以連結為準，晚到的 git 不蓋掉', async () => {
      await leaveArchived()
      archive!.open = false
      const release = hold(gateway.getGitState)
      await goTo('changes')
      expect(title()).toBeNull()
      await goTo('specs')

      useViewStore().openOn('changes', 'fix-login')
      await settle()
      expect(shown()).toEqual(['fix-login', 'active'])
      await release()
      await vi.advanceTimersByTimeAsync(3000)
      await settle()

      expect([shown(), title(), scroller().scrollTop]).toEqual([['fix-login', 'active'], 'fix-login', 0])
    })
  })
})

describe('app.vue：收到 git 變動通知後 Git 區與 History 更新', () => {
  let wrapper: ReturnType<typeof mount>

  const find = (test: string) => document.querySelector<HTMLElement>(`[data-test="${test}"]`)
  const card = () => find('git-card')!.textContent
  const panelRows = () => [...document.querySelectorAll('[data-row]')].map(row => row.getAttribute('data-row'))

  async function settle() {
    for (let i = 0; i < 3; i++) {
      await flushPromises()
      await new Promise(resolve => setImmediate(resolve))
    }
  }

  async function gitChanged() {
    const [onChange] = gateway.subscribeToGitChanges.mock.lastCall as unknown as [() => void]
    onChange()
    await settle()
  }

  async function start(state = ready()) {
    gateway.getGitState.mockResolvedValue(state as never)
    wrapper = mount(App, { attachTo: document.body })
    await settle()
  }

  const serve = (value: ReturnType<typeof graph>) =>
    gateway.getGitHistory.mockResolvedValue({ kind: 'ready', graph: value, fetchedAt: Date.now() })

  async function openHistory() {
    find('history')!.click()
    await settle()
  }

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
    useViewStore().currentView = 'changes'
    gateway.subscribeToChanges.mockReturnValue(() => {})
    gateway.subscribeToGitChanges.mockReturnValue(() => {})
    gateway.checkAppUpdate.mockResolvedValue({ status: 'current' })
    gateway.getDiagnostics.mockResolvedValue({ projectPath: '/p', watching: true })
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot: { projects: [{ path: '/p', name: 'p', current: true, temporary: false, badge: null }], currentPath: '/p', badgesIncluded: true } })
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: [{ name: 'a', completedTasks: 1, totalTasks: 2, status: 'in-progress', lastModified: 1, createdAt: null, summary: '' }] })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [] })
    gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '/p', specs: [] })
    gateway.listRoadmap.mockResolvedValue({ ok: true, targetPath: '/p', dirExists: true, offExists: false, items: [], refs: { specs: [], changes: [], archived: [], parked: [] } })
    gateway.getChangeDetail.mockResolvedValue({ ok: true, detail: { name: 'a', artifacts: [] } })
    serve(graph())
    document.body.replaceChildren()
  })
  afterEach(() => wrapper.unmount())

  it('沒有 focus 事件：commit、推送、切換分支後 Git 區跟著換，鍵盤焦點不動', async () => {
    await start(onDev(0, 0, uncommitted('src/a.ts', 'src/b.ts', 'src/c.ts')))
    expect(card()).toContain('3 uncommitted')
    const held = find('history')!
    held.focus()

    gateway.getGitState.mockResolvedValue(onDev(1, 0) as never)
    await gitChanged()
    expect(card()).not.toContain('uncommitted')
    expect(card()).not.toContain('Everything is committed and pushed')

    gateway.getGitState.mockResolvedValue(onDev(0, 0) as never)
    await gitChanged()
    expect(card()).toContain('Everything is committed and pushed')

    gateway.getGitState.mockResolvedValue(ready() as never)
    await gitChanged()
    expect(find('branch')!.textContent).toContain('feat/x')
    expect(find('history')).toBe(held)
    expect(document.activeElement).toBe(held)
  })

  it('自己推送進行中收到通知：畫面維持 Pushing…', async () => {
    gateway.pushBranch.mockReturnValue(new Promise(() => {}))
    await start(onDev(2, 0))
    void useGitStore().push('/p', { branch: 'dev', sha: 'dev-sha', destination: { remote: 'origin', branch: 'dev', setUpstream: false } })
    await settle()
    expect(card()).toContain('Pushing…')
    const before = card()
    gateway.getGitState.mockResolvedValue(onDev(0, 0) as never)

    await gitChanged()

    expect(card()).toBe(before)
  })

  it('沒打開或已經收起 History 時不讀樹狀圖', async () => {
    await start()
    await gitChanged()
    expect(gateway.getGitHistory).not.toHaveBeenCalled()

    await openHistory()
    find('close')!.click()
    await settle()
    gateway.getGitHistory.mockClear()

    await gitChanged()
    expect(gateway.getGitHistory).not.toHaveBeenCalled()
  })

  it('開著 History 時 commit：出現新的 commit，展開的部分與捲動位置不變', async () => {
    serve(graph({}, 5))
    await start()
    await openHistory()
    expect(panelRows()).toEqual([sha(5)])
    document.querySelector<HTMLElement>('[data-test="gap"] button')!.click()
    await settle()
    expect(panelRows()).toEqual([5, 4, 3, 2, 1].map(sha))
    const list = document.querySelector<HTMLElement>('[data-row]')!.parentElement!
    const scrolled = list.closest<HTMLElement>('.overflow-y-auto')!
    scrolled.scrollTop = 120

    serve(graph({}, 6))
    await gitChanged()

    expect(panelRows()).toEqual([6, 4, 3, 2, 1].map(sha))
    expect(scrolled.isConnected).toBe(true)
    expect(scrolled.scrollTop).toBe(120)
  })

  it('在別處合併並刪掉分支：分支從樹狀圖消失，正在看的 commit 內容留著', async () => {
    const at = (name: string, n: number) => ({ name, sha: sha(n), kind: 'local' as const, upstream: null })
    serve(graph({ branches: [at('jay', 3), at('feat/x', 3)] }))
    gateway.getGitCommit.mockResolvedValue({ kind: 'ready', commit: detail(3) })
    await start()
    await openHistory()
    document.querySelector<HTMLElement>('[data-test="subject"]')!.click()
    await settle()
    const labels = () => [...document.querySelectorAll('[data-test="branch-label"]')].map(each => each.textContent).join(' ')
    expect(labels()).toContain('feat/x')

    const moved = graph({ head: sha(9), branches: [at('jay', 9)] })
    serve({ ...moved, commits: [{ ...moved.commits[0]!, sha: sha(9), parents: [] }] })
    await gitChanged()

    expect(labels()).not.toContain('feat/x')
    expect(panelRows()).toEqual([sha(9)])
    expect(find('commit-subject')!.textContent).toContain('feat: commit 3')
  })
})

describe('app.vue：Ask 頁', () => {
  const files = ['a.md', 'b.md'].map(file => item(file, 'other'))

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
  })
  afterEach(() => app.unmount())

  it('啟動時讀一次問過的問題；換到 Ask 只有 Ask 頁，打的字離開再回來還在', async () => {
    const wrapper = await mountOnRoadmap(files)
    expect(gateway.listAskRecords).toHaveBeenCalledTimes(1)
    useViewStore().show('ask')
    await flushPromises()
    expect(wrapper.findComponent(AskPage).exists()).toBe(true)
    expect(wrapper.findComponent(RoadmapView).exists()).toBe(false)
    await wrapper.get('textarea').setValue('還沒送出')
    useViewStore().show('changes')
    await flushPromises()
    expect(wrapper.findComponent(AskPage).exists()).toBe(false)
    useViewStore().show('ask')
    await flushPromises()
    expect(wrapper.get<HTMLTextAreaElement>('textarea').element.value).toBe('還沒送出')
    expect(gateway.listAskRecords).toHaveBeenCalledTimes(1)
  })

  it('從詳情開著的頁換到 Ask：詳情收合，↑↓ 與 Esc 不作用在其他頁，回去後照常', async () => {
    const wrapper = await mountOnRoadmap(files)
    const roadmap = useRoadmapStore()
    roadmap.openFile('a.md')
    await flushPromises()
    useViewStore().show('ask')
    await flushPromises()
    expect(wrapper.findComponent(RoadmapPanel).exists()).toBe(false)
    const move = vi.spyOn(roadmap, 'move')
    for (const key of ['ArrowDown', 'Escape'])
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    expect(move).not.toHaveBeenCalled()
    useViewStore().show('roadmap')
    await flushPromises()
    roadmap.openFile('a.md')
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(roadmap.openFileName).toBe('b.md')
  })
})
