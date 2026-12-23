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
import { useChangesStore } from './stores/changes'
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
  getParkedDetail: vi.fn(),
  getSpecContent: vi.fn(),
  getArchivedDetail: vi.fn(),
  parkChange: vi.fn(),
  unparkChange: vi.fn(),
  checkAppUpdate: vi.fn(async () => ({ status: 'current' })),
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

describe('app.vue：清單與詳情並排', () => {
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
    { view: 'changes', list: ChangeList, panel: ArtifactPanel, open: () => void useDetailStore().show('a') },
    { view: 'specs', list: SpecsView, panel: SpecPanel, open: () => void useSpecsStore().open('a') },
    { view: 'archived', list: ArchivedView, panel: ArchivedPanel, open: () => void useArchivedStore().open('a') },
    { view: 'roadmap', list: RoadmapView, panel: RoadmapPanel, open: () => useRoadmapStore().openFile('a.md') },
  ] as const

  const stage = () => document.querySelector('aside')!.nextElementSibling as HTMLElement
  const pane = () => stage().querySelector<HTMLElement>('main')!
  const listBox = () => pane().parentElement!
  // @vue/test-utils 預設把 <Transition> 換成 <transition-stub> 元素，真實 DOM 沒有這一層
  const detailPane = () => stage().querySelector<HTMLElement>(':scope > transition-stub > section')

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

  it('沒有詳情時四頁的清單都佔滿主區，切頁不換外層元素', async () => {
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
    const css = await generate(classesIn(document.body))
    const style = resolve(css.replace(/@media[^{]*\{[\s\S]*?\n\}/g, ''), listBox())
    expect(style['transition-property']).toBe('width')
    expect(style['transition-duration']).toBe('280ms')
    expect(listBox().className).toContain('motion-reduce:transition-none')
  })

  describe('changes 頁的開合與切換', () => {
    const change = (name: string) => ({ name, completedTasks: 1, totalTasks: 2, status: 'in-progress' as const, lastModified: 1, createdAt: null, summary: '' })
    const rows = () => [...stage().querySelectorAll<HTMLElement>('main article')]
    const scroller = () => pane().lastElementChild as HTMLElement
    const detail = () => useDetailStore()

    beforeEach(async () => {
      useChangesStore().changes = ['a', 'b', 'c'].map(change)
      await flushPromises()
      vi.mocked(Element.prototype.scrollIntoView).mockClear()
    })

    function visibleAt(row: HTMLElement, top: number) {
      scroller().getBoundingClientRect = () => ({ top: 0, bottom: 100 }) as DOMRect
      row.getBoundingClientRect = () => ({ top, bottom: top + 60 }) as DOMRect
    }

    it('點一筆打開、再點同一筆收合、點另一筆原地換', async () => {
      rows()[0]!.click()
      await flushPromises()
      const section = detailPane()
      expect(detail().changeName).toBe('a')

      rows()[1]!.click()
      await flushPromises()
      expect(detail().changeName).toBe('b')
      expect(detailPane()).toBe(section)

      rows()[1]!.click()
      await flushPromises()
      expect(detail().isOpen).toBe(false)
      expect(detailPane()).toBeNull()
    })

    it('↑↓ 依清單順序切換並捲進視野，到頭就停', async () => {
      rows()[0]!.click()
      await flushPromises()
      vi.mocked(Element.prototype.scrollIntoView).mockClear()

      await press('ArrowDown')
      expect(detail().changeName).toBe('b')
      expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toEqual([rows()[1]])
      await press('ArrowUp')
      await press('ArrowUp')
      expect(detail().changeName).toBe('a')
    })

    describe('↑↓ 跨 Active 與 Parked', () => {
      const parkedChange = (name: string) => {
        const { lastModified, ...rest } = change(name)
        return { ...rest, parkedAt: lastModified }
      }
      const opened = () => [detail().changeName, detail().isParked]
      const rowNames = (root: ParentNode = pane()) => [...root.querySelectorAll<HTMLElement>('article h3')].map(name => name.title)

      async function loadLists(active: string[], parked: string[]) {
        serveLists(active, parked)
        await useChangesStore().load()
        await flushPromises()
      }

      function serveLists(active: string[], parked: string[]) {
        gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: active.map(change) })
        gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: parked.map(parkedChange) })
      }

      beforeEach(async () => {
        gateway.getParkedDetail.mockImplementation(async (name: string) => ({
          ok: true,
          detail: { name, artifacts: [{ id: 'tasks', missing: false, files: [{ path: 'tasks.md', content: '- [ ] 1.1 x' }] }] },
        }))
        await loadLists(['a', 'b'], ['p', 'q'])
      })

      it('active 最後一筆按 ↓ 進到 parked 第一筆的唯讀詳情，按 ↑ 回到 active 最後一筆', async () => {
        rows()[1]!.click()
        await flushPromises()
        const section = detailPane()
        vi.mocked(Element.prototype.scrollIntoView).mockClear()

        await press('ArrowDown')
        expect(opened()).toEqual(['p', true])
        expect(detailPane()).toBe(section)
        expect(gateway.getParkedDetail).toHaveBeenCalledWith('p')
        expect(gateway.getChangeDetail).not.toHaveBeenCalledWith('p')
        expect(section!.textContent).toContain('Parked, read-only')
        await vi.waitFor(() => expect(section!.querySelector<HTMLInputElement>('input[type="checkbox"]')?.disabled).toBe(true))
        expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toContain(rows()[2])

        await press('ArrowUp')
        expect(opened()).toEqual(['b', false])
        expect(section!.textContent).not.toContain('Parked, read-only')
      })

      it('在 parked 內上下移動，最後一筆再按 ↓ 不動也不收合', async () => {
        rows()[2]!.click()
        await flushPromises()

        await press('ArrowDown')
        expect(opened()).toEqual(['q', true])
        await press('ArrowDown')
        expect(opened()).toEqual(['q', true])
        expect(detailPane()).not.toBeNull()
        await press('ArrowUp')
        expect(opened()).toEqual(['p', true])
      })

      it.each([
        { action: 'unpark', name: 'q', key: 'ArrowDown', order: ['q', 'a', 'b', 'c', 'p'], expected: 'a' },
        { action: 'unpark', name: 'q', key: 'ArrowUp', order: ['q', 'a', 'b', 'c', 'p'], expected: 'q' },
        { action: 'park', name: 'b', key: 'ArrowDown', order: ['a', 'c', 'b', 'p', 'q'], expected: 'p' },
        { action: 'park', name: 'b', key: 'ArrowUp', order: ['a', 'c', 'b', 'p', 'q'], expected: 'c' },
      ] as const)('開著的 $name 正在 $action、還沒完成時按 $key，從它的新位置起算換到 $expected', async ({ action, name, key, order, expected }) => {
        await loadLists(['a', 'b', 'c'], ['p', 'q'])
        void detail().show(name, action === 'unpark')
        await flushPromises()
        gateway[`${action}Change`].mockReturnValue(new Promise(() => {}))
        void useChangesStore()[action](name)
        await flushPromises()
        expect(rowNames()).toEqual(order)
        expect(opened()).toEqual([name, action === 'unpark'])

        await press(key)
        expect(detail().changeName).toBe(expected)
        expect(detailPane()).not.toBeNull()
      })

      const selected = () => rows().map(row => row.getAttribute('aria-current') === 'true')

      it('active 與 parked 同名：只有開著的那一筆選中，點另一筆換過去而不收合', async () => {
        gateway.getChangeDetail.mockImplementation(gateway.getParkedDetail.getMockImplementation()!)
        await loadLists(['a'], ['a'])
        rows()[0]!.click()
        await flushPromises()
        const section = detailPane()!
        expect(selected()).toEqual([true, false])
        const scroll = section.querySelector('h2')!.closest<HTMLElement>('.overflow-y-auto')!
        scroll.scrollTop = 50
        vi.mocked(Element.prototype.scrollIntoView).mockClear()

        rows()[1]!.click()
        await flushPromises()
        expect(opened()).toEqual(['a', true])
        expect(detailPane()).toBe(section)
        expect(section.textContent).toContain('Parked, read-only')
        expect(selected()).toEqual([false, true])
        expect(scroll.scrollTop).toBe(0)
        expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toContain(rows()[1])

        rows()[0]!.click()
        await flushPromises()
        expect(opened()).toEqual(['a', false])
        expect(selected()).toEqual([true, false])
      })

      it.each([
        { action: 'park', name: 'b', from: false, index: 1 },
        { action: 'unpark', name: 'q', from: true, index: 0 },
      ] as const)('開著的 $name 正在 $action：新位置維持選中，點它換成新那一組的那一筆，再點才收合', async ({ action, name, from, index }) => {
        void detail().show(name, from)
        await flushPromises()
        gateway[`${action}Change`].mockReturnValue(new Promise(() => {}))
        void useChangesStore()[action](name)
        await flushPromises()
        expect(selected()).toEqual([0, 1, 2, 3].map(i => i === index))

        rows()[index]!.click()
        await flushPromises()
        expect(opened()).toEqual([name, !from])
        expect(selected()).toEqual([0, 1, 2, 3].map(i => i === index))

        rows()[index]!.click()
        await flushPromises()
        expect(detail().isOpen).toBe(false)
      })

      it('開著的 parked 項目 restore 完成後詳情關閉，清單恢復全寬，那一筆在 Active', async () => {
        rows()[2]!.click()
        await flushPromises()
        expect(opened()).toEqual(['p', true])
        expect(pane().dataset.narrow).toBe('')
        expect((await styles())(listBox()).width).not.toBe('100%')

        gateway.unparkChange.mockResolvedValue({ ok: true })
        serveLists(['p', 'a', 'b'], ['q'])
        await useChangesStore().unpark('p')
        await flushPromises()

        expect(detailPane()).toBeNull()
        expect(pane().dataset.narrow).toBeUndefined()
        expect((await styles())(listBox()).width).toBe('100%')
        const [active, parked] = [...pane().querySelectorAll('section')]
        expect(rowNames(active)).toEqual(['p', 'a', 'b'])
        expect(rowNames(parked)).toEqual(['q'])
      })
    })

    it('打開一筆只露出一半的項目不捲動清單，收合後捲動位置不變', async () => {
      scroller().scrollTop = 120
      visibleAt(rows()[2]!, 80)
      rows()[2]!.click()
      await flushPromises()
      expect(detail().changeName).toBe('c')
      expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()

      await press('Escape')
      expect(scroller().scrollTop).toBe(120)
    })

    it('打開的項目在捲動範圍外時捲進視野', async () => {
      visibleAt(rows()[2]!, 400)
      void detail().show('c')
      await flushPromises()
      expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toEqual([rows()[2]])
    })
  })
})

describe('app.vue：清單的 Refresh、收合鈕、鍵盤與開合過場（四頁接線）', () => {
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
    { view: 'changes', read: gateway.getChangeDetail, answer: artifactsOf },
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

  const draggable = (el: Element) => el.getAttribute('data-tauri-drag-region') === ''
  const hasOwnText = (el: Element) => [...el.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent!.trim())

  it('頁首、詳情按鈕那一排與品牌列：只負責排版的每一層都能拖，文字與按鈕都不能', () => {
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

  it('面板上緣與兩塊面板之間的留白能拖；清單、詳情內文與側欄清單裡沒有任何拖動範圍', () => {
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
