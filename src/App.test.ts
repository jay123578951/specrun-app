// @vitest-environment jsdom
import type { RoadmapSummary } from './api'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.vue'
import ArchivedPanel from './components/ArchivedPanel.vue'
import ArchivedView from './components/ArchivedView.vue'
import ArtifactPanel from './components/ArtifactPanel.vue'
import ChangeList from './components/ChangeList.vue'
import RoadmapPanel from './components/RoadmapPanel.vue'
import RoadmapView from './components/RoadmapView.vue'
import SpecPanel from './components/SpecPanel.vue'
import SpecsView from './components/SpecsView.vue'
import { useArchivedStore } from './stores/archived'
import { useDetailStore } from './stores/detail'
import { useRoadmapStore } from './stores/roadmap'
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
  subscribeToChanges: vi.fn(() => () => {}),
  listProjects: vi.fn(),
  listChanges: vi.fn(),
  listParked: vi.fn(),
  listRoadmap: vi.fn(),
  listSpecs: vi.fn(),
  listArchived: vi.fn(),
  getChangeDetail: vi.fn(),
  getSpecContent: vi.fn(),
  getArchivedDetail: vi.fn(),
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
  const wrapper = mount(App, { attachTo: document.body })
  await flushPromises()
  return wrapper
}

describe('app.vue：Roadmap 頁槽位與鍵盤分派', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    // jsdom 沒有實作 scrollIntoView；App.vue 的「鍵盤切到捲動範圍外的項目時帶進視野」
    // watcher 會真的呼叫到它，不 stub 會變成未處理的 rejection 污染其他測試
    Element.prototype.scrollIntoView = vi.fn()
  })

  it('view.currentView 為 roadmap 時渲染 RoadmapView，不渲染其他三頁', async () => {
    const wrapper = await mountOnRoadmap([item('a.md', 'other')])

    expect(wrapper.findComponent({ name: 'RoadmapView' }).exists()).toBe(true)
    expect(wrapper.findComponent({ name: 'ChangeList' }).exists()).toBe(false)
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
    mount(App, { attachTo: document.body })
    await flushPromises()

    await lastNotify()()

    expect(gateway.listRoadmap).not.toHaveBeenCalled()
  })
})

describe('app.vue：主區圓角面板與詳情面板的範圍', () => {
  let wrapper: ReturnType<typeof mount>

  beforeEach(async () => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
    gateway.listProjects.mockResolvedValue({ ok: true, snapshot: { projects: [], currentPath: null, badgesIncluded: true } })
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
    { view: 'changes', list: ChangeList, panel: ArtifactPanel, open: () => void useDetailStore().show('a') },
    { view: 'specs', list: SpecsView, panel: SpecPanel, open: () => void useSpecsStore().open('a') },
    { view: 'archived', list: ArchivedView, panel: ArchivedPanel, open: () => void useArchivedStore().open('a') },
    { view: 'roadmap', list: RoadmapView, panel: RoadmapPanel, open: () => useRoadmapStore().openFile('a.md') },
  ] as const

  const mainPanel = () => document.querySelector('aside')!.nextElementSibling as HTMLElement

  async function goTo(page: (typeof pages)[number]) {
    useViewStore().show(page.view)
    await flushPromises()
    expect(wrapper.findComponent(page.list).exists(), page.view).toBe(true)
    return mainPanel().querySelector<HTMLElement>(':scope > main')!
  }

  async function styles() {
    const css = await generate(classesIn(document.body))
    return (el: Element) => resolve(css, el)
  }

  it('主區是 panel 底的 12px 圓角面板，上右下 8px、左側貼齊側欄、沒有框線，超出圓角的內容裁掉', async () => {
    await goTo(pages[0])
    const panel = mainPanel()
    const css = await generate(classesIn(document.body))
    const style = resolve(css, panel)

    expect(panel.previousElementSibling?.tagName).toBe('ASIDE')
    expect(style['background-color']).toContain('var(--sr-panel)')
    expect(style['border-radius']).toBe('var(--radius-lg)')
    expect(css).toMatch(/--radius-lg:\s*12px/)
    expect(style['margin-block']).toBe('8px')
    expect(style['margin-right']).toBe('8px')
    expect(style['margin-left']).toBeUndefined()
    expect(style.border).toBe('0 solid')
    expect(Object.keys(style).filter(key => /^border-.*width$|shadow/.test(key))).toEqual([])
    expect(style.overflow).toBe('hidden')
    expect(style.position).toBe('relative')
  })

  it('四頁共用同一個面板元素與外觀；每一頁自己在面板內捲動，不另鋪底色', async () => {
    const seen: { panel: Element, className: string }[] = []
    for (const page of pages) {
      const list = await goTo(page)
      const panel = list.parentElement!
      seen.push({ panel, className: panel.className })
      const style = (await styles())(list)
      expect(style['overflow-y'], page.view).toBe('auto')
      expect(style.height, page.view).toBe('100%')
      expect(style['background-color'], page.view).toBeUndefined()
    }

    expect(seen).toHaveLength(4)
    for (const { panel, className } of seen) {
      expect(panel).toBe(seen[0]!.panel)
      expect(className).toBe(seen[0]!.className)
    }
  })

  it.each(pages)('$view 的詳情面板在主區之內，上下右切齊；左側兩角圓角，左緣與標題列下方有線', async (page) => {
    await goTo(page)
    page.open()
    await flushPromises()
    expect(wrapper.findComponent(page.panel).exists()).toBe(true)
    const container = mainPanel()
    // @vue/test-utils 預設把 <Transition> 換成 <transition-stub> 元素，真實 DOM 沒有這一層
    const section = container.querySelector<HTMLElement>(':scope > transition-stub > section')!
    const style = await styles()
    const own = style(section)

    expect(own.position).toBe('absolute')
    expect(own['inset-block']).toBe('calc(var(--spacing) * 0)')
    expect(own.right).toBe('calc(var(--spacing) * 0)')
    expect(Object.entries(own).filter(([key, value]) => key.startsWith('margin') && value !== '0')).toEqual([])
    expect(section.style.maxWidth).toBe('100%')

    expect(own['border-top-left-radius']).toBe('var(--radius-lg)')
    expect(own['border-bottom-left-radius']).toBe('var(--radius-lg)')
    expect(own['border-left-width']).toBe('1px')
    expect(own['border-color']).toContain('var(--sr-line)')
    expect(style(section.querySelector('header')!)['border-bottom-width']).toBe('1px')
  })
})
