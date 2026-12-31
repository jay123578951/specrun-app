// @vitest-environment jsdom
import type { ArtifactView, ChangeSummary, GatewayErrorKind, ParkedSummary } from '../api'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { renderMarkdown } from '../markdown/render'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
import { useGitStore } from '../stores/git'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { useViewStore } from '../stores/view'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import ChangesPage from './ChangesPage.vue'
import { branch, onDev, ready, uncommitted, upstream } from './git-fixture'
import ProjectSwitcher from './ProjectSwitcher.vue'

const gateway = vi.hoisted(() => ({
  listChanges: vi.fn(),
  listParked: vi.fn(),
  getChangeDetail: vi.fn(),
  getParkedDetail: vi.fn(),
  getArchivedDetail: vi.fn(),
  toggleTask: vi.fn(),
  parkChange: vi.fn(),
  unparkChange: vi.fn(),
  pickFolder: vi.fn(),
  getDiagnostics: vi.fn(),
  getGitState: vi.fn(),
  pushBranch: vi.fn(),
  getSelectedAiTool: vi.fn(),
  checkAiTools: vi.fn(),
  getUncommittedChanges: vi.fn(),
  draftCommitMessage: vi.fn(),
  getGitHistory: vi.fn(),
  listSpecs: vi.fn(),
  listArchived: vi.fn(),
  listRoadmap: vi.fn(),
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
beforeAll(async () => {
  await renderMarkdown('warmup', {})
})
beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  vi.resetAllMocks()
  gateway.getDiagnostics.mockResolvedValue(null)
  Element.prototype.scrollIntoView = vi.fn()
  document.body.replaceChildren()
  const projects = useProjectsStore()
  projects.loaded = true
  projects.currentPath = '/p'
  projects.projects = [{ path: '/p', name: 'proj', current: true, temporary: false, badge: null }]
})

const base = { completedTasks: 1, totalTasks: 2, status: 'in-progress' as const, createdAt: null, summary: '' }
const active = (name: string): ChangeSummary => ({ ...base, name, lastModified: 1 })
const parked = (name: string, extra: Partial<ParkedSummary> = {}): ParkedSummary => ({ ...base, name, parkedAt: 1, currentSection: null, ...extra })
const artifact = (id: string, content: string): ArtifactView => ({ id, missing: false, files: [{ path: `${id}.md`, content }] })
const TASKS = '- [x] one\n- [ ] two\n- [ ] three\n'
function answer(content = '內文') {
  return {
    ok: true,
    detail: { name: 'a', artifacts: [artifact('proposal', content), artifact('design', '設計'), artifact('specs', '規格'), artifact('tasks', TASKS)] },
  }
}
const failed = (kind: GatewayErrorKind = 'call-failed', detail = 'why') => ({ ok: false, targetPath: '/p', error: { kind, message: 'x', detail } })

function serve(changes: ChangeSummary[], items: ParkedSummary[] = []) {
  gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes })
  gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items })
}

async function settle() {
  await flushPromises()
  await new Promise(resolve => setTimeout(resolve))
  await flushPromises()
}

async function page(changes: ChangeSummary[], items: ParkedSummary[] = []) {
  serve(changes, items)
  if (!gateway.getChangeDetail.getMockImplementation())
    gateway.getChangeDetail.mockResolvedValue(answer())
  gateway.getParkedDetail.mockResolvedValue(answer('停放的內文'))
  useDetailStore()
  await useChangesStore().load()
  const wrapper = mount(ChangesPage, { attachTo: document.body })
  await settle()
  return wrapper
}

type Wrapper = Awaited<ReturnType<typeof page>>

const label = (el: Element) => el.getAttribute('aria-label') ?? el.textContent!.trim()
const header = (wrapper: Wrapper) => [...wrapper.get('header').element.querySelectorAll('button')].map(label)
const button = (wrapper: Wrapper, name: string) => wrapper.findAll('button').find(el => label(el.element) === name)!
const text = (wrapper: Wrapper) => wrapper.element.textContent!.replace(/\s+/g, ' ')
const focused = () => document.activeElement && label(document.activeElement)

describe('右欄開關上的 Git 失敗紅點', () => {
  const fail = () => useGitStore().entries['/p'] = { state: null, running: null, failure: { action: 'push', reason: 'r', output: 'o', branch: 'dev', seenAt: null } }

  it('右欄收起才有紅點，說明寫出失敗；展開或訊息消失後沒有', async () => {
    const wrapper = await page([active('a')])
    fail()
    await settle()
    expect(wrapper.find('[data-test="git-dot"]').exists()).toBe(false)

    useViewStore().toggleDetails()
    await settle()
    expect(wrapper.find('[data-test="git-dot"]').exists()).toBe(true)
    expect(button(wrapper, 'Details').attributes('title')).toBe('Show details (Push failed)')

    useGitStore().dismiss('/p')
    await settle()
    expect(wrapper.find('[data-test="git-dot"]').exists()).toBe(false)
    expect(button(wrapper, 'Details').attributes('title')).toBe('Show details')
  })
})

describe('看不到 Git 區時的失敗記號', () => {
  const failure = (action: 'merge' | 'push' | 'delete-branch') => ({ action, reason: 'r', output: 'o', branch: 'dev', seenAt: null })

  it.each([
    ['merge', 'Merge failed'],
    ['push', 'Push failed'],
    ['delete-branch', 'Branch not deleted'],
  ] as const)('%s：紅點在右欄的開關上，說明寫 %s', async (action, title) => {
    useViewStore().toggleDetails()
    const wrapper = await page([active('a')])
    useGitStore().entries['/p'] = { state: null, running: null, failure: failure(action) }
    await settle()
    const toggle = button(wrapper, 'Details')
    const dot = toggle.get('[data-test="git-dot"]').element
    expect(toggle.attributes('title')).toBe(`Show details (${title})`)
    const css = await generate(classesIn(wrapper.element))
    expect(resolve(css, dot)['background-color']).toContain('var(--sr-error)')
  })

  it('推送途中切換專案後失敗：側欄標出那個專案；切回後 Git 區有完整訊息；分支有新 commit 後記號一起消失；重開不保留', async () => {
    const git = useGitStore()
    const projects = useProjectsStore()
    const select = (path: string) => {
      projects.projects = ['/p', '/q'].map(each => ({ path: each, name: each.slice(1), current: each === path, temporary: false, badge: null }))
      projects.currentPath = path
    }
    select('/p')
    for (const list of [gateway.listSpecs, gateway.listArchived, gateway.listRoadmap])
      list.mockResolvedValue({ ok: false })
    gateway.getGitState.mockResolvedValue(onDev(2))
    await git.refresh('/p')
    const wrapper = await page([active('a')])
    const sidebar = mount(ProjectSwitcher, { attachTo: document.body })
    const marks = () => sidebar.findAll('[data-test="git-failure"]').map(mark => mark.attributes('title'))

    let finish!: (value: unknown) => void
    gateway.pushBranch.mockReturnValue(new Promise(done => finish = done))
    await wrapper.get('[data-test="push"]').trigger('click')
    await settle()
    document.querySelector<HTMLButtonElement>('dialog [data-test="confirm"]')!.click()
    select('/q')
    await settle()
    finish({ ok: false, failure: { action: 'push', reason: 'The remote has new commits.', output: 'rejected' } })
    await settle()
    expect(marks()).toEqual(['Push failed'])
    expect(sidebar.get('button[data-project-path="/p"]').find('[data-test="git-failure"]').exists()).toBe(true)

    select('/p')
    await settle()
    expect(marks()).toEqual([])
    expect(wrapper.get('[data-test="failure"]').text()).toContain('The remote has new commits.')

    useViewStore().toggleDetails()
    await settle()
    expect(wrapper.find('aside').exists()).toBe(false)
    expect(wrapper.find('[data-test="git-dot"]').exists()).toBe(true)
    useViewStore().toggleDetails()
    await settle()
    expect(wrapper.get('[data-test="failure"]').text()).toContain('Push failed')

    useViewStore().toggleDetails()
    gateway.getGitState.mockResolvedValue(onDev(3, 0, { head: 'new-head' }))
    await git.refresh('/p')
    await settle()
    expect(wrapper.find('[data-test="git-dot"]').exists()).toBe(false)
    select('/q')
    await settle()
    expect(marks()).toEqual([])

    setActivePinia(createPinia())
    expect(useGitStore().failureOf('/p')).toBeNull()
    expect(JSON.stringify({ ...localStorage })).not.toContain('The remote has new commits.')
  })

  it('再試一次進行中，訊息收起時紅點一起收起', async () => {
    useViewStore().toggleDetails()
    const wrapper = await page([active('a')])
    useGitStore().entries['/p'] = { state: null, running: 'push', failure: failure('push') }
    await settle()
    expect(wrapper.find('[data-test="git-dot"]').exists()).toBe(false)
    expect(button(wrapper, 'Details').attributes('title')).toBe('Show details')
  })
})

describe('標題列', () => {
  it('左起為名稱、四個分頁，右邊為複製、Park、右欄的開關；內容區不重複名稱、沒有頁名', async () => {
    const wrapper = await page([active('add-report')])
    expect(header(wrapper)).toEqual(['proposal', 'design', 'specs', 'tasks', 'Copy change name', 'Park this change', 'Details'])
    expect(wrapper.get('header').text().replace(/\s+/g, '')).toMatch(/^add-reportproposal/)
    const body = wrapper.get('header').element.nextElementSibling!
    expect(body.textContent!.trim()).toMatch(/^內文/)
    expect(wrapper.text()).not.toContain('Changes')
    expect(wrapper.find('header .overflow-y-auto, .overflow-y-auto header').exists()).toBe(false)
  })

  it('check all 只在可以勾選的 tasks 分頁，排在複製左邊', async () => {
    const wrapper = await page([active('a')], [parked('p')])
    expect(header(wrapper)).not.toContain('Check all')
    useDetailStore().selectTab('tasks')
    await settle()
    expect(header(wrapper).slice(-4)).toEqual(['Check all', 'Copy change name', 'Park this change', 'Details'])

    await useDetailStore().show('p', true)
    await settle()
    expect(useDetailStore().currentTab).toBe('tasks')
    expect(header(wrapper)).not.toContain('Check all')
    expect(wrapper.find('input[data-line]').exists()).toBe(false)
  })

  it('看著 tasks 時被封存：分頁與捲動位置不變，沒有 Check all，勾選框不能按', async () => {
    const state = ready({ openArchives: [], archiveDirs: [] })
    gateway.getGitState.mockResolvedValue(state)
    useGitStore().entries['/p'] = { state, running: null, failure: null }
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [] })
    const wrapper = await page([active('a')])
    useDetailStore().selectTab('tasks')
    await settle()
    const scroller = wrapper.get('header + div > div').element
    scroller.scrollTop = 120

    const dir = '2026-12-26-a'
    gateway.getGitState.mockResolvedValue(ready({ openArchives: [{ dir, stage: 'uncommitted' }], archiveDirs: [dir] }))
    gateway.getArchivedDetail.mockResolvedValue({ ok: true, detail: { name: dir, artifacts: answer().detail.artifacts } })
    serve([])
    await useChangesStore().loadSilently()
    await useDetailStore().syncWithChanges()
    await settle()

    expect([useDetailStore().source, useDetailStore().currentTab, scroller.scrollTop]).toEqual(['archived', 'tasks', 120])
    expect(header(wrapper)).toEqual(['proposal', 'design', 'specs', 'tasks', 'Copy change name', 'Details'])
    const boxes = wrapper.findAll('input[type="checkbox"]')
    expect([boxes.length, boxes.every(box => box.attributes('disabled') !== undefined)]).toEqual([3, true])
  })

  describe('用鍵盤按 Check all', () => {
    async function onTasks() {
      const wrapper = await page([active('a')])
      useDetailStore().selectTab('tasks')
      await settle()
      const checkAll = button(wrapper, 'Check all')
      const element = checkAll.element as HTMLButtonElement
      element.focus()
      return { wrapper, checkAll, element }
    }

    it.each([
      { title: '寫入成功、全部勾完', result: { ok: true }, disabled: 'true', reason: 'Every task is already checked' },
      { title: '寫入失敗、彈回', result: { ok: false, kind: 'failed', message: 'x' }, disabled: 'false', reason: 'Mark every remaining task as done' },
    ])('$title：寫入中與之後焦點都留在這顆按鈕上，停用時按下不寫入', async ({ result, disabled, reason }) => {
      const { checkAll, element } = await onTasks()
      let finish!: (value: unknown) => void
      gateway.toggleTask.mockReturnValue(new Promise(done => finish = done))
      element.click()
      await settle()
      expect(checkAll.attributes()).toMatchObject({ 'aria-disabled': 'true', 'aria-busy': 'true', 'title': 'Waiting for the current task update' })
      expect(element.disabled).toBe(false)
      expect(document.activeElement).toBe(element)
      element.click()
      expect(gateway.toggleTask).toHaveBeenCalledTimes(1)

      finish(result)
      await settle()
      expect(checkAll.attributes()).toMatchObject({ 'aria-disabled': disabled, 'aria-busy': 'false', 'title': reason })
      expect(document.activeElement).toBe(element)
      if (disabled === 'true') {
        element.click()
        expect(gateway.toggleTask).toHaveBeenCalledTimes(1)
      }
    })
  })

  it('右欄的開關：收起後右欄消失，按鈕只換圖示，大小與底色一直跟旁邊的相同', async () => {
    const wrapper = await page([active('a')])
    const toggle = button(wrapper, 'Details')
    expect(wrapper.find('aside').exists()).toBe(true)
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(toggle.text()).toBe('')
    expect(toggle.find('.i-lucide-panel-right-close').exists()).toBe(true)

    const { element } = toggle
    const look = async () => {
      const css = await generate(classesIn(wrapper.element))
      return [element, button(wrapper, 'Copy change name').element].map((el) => {
        const style = resolve(css, el)
        return [style.width, style.height, style['background-color'], style.color]
      })
    }
    const [expanded, copyBefore] = await look()
    expect(expanded).toEqual(copyBefore)
    expect(expanded!.slice(0, 2)).toEqual(['32px', '32px'])

    await toggle.trigger('click')
    expect(wrapper.find('aside').exists()).toBe(false)
    expect(button(wrapper, 'Details').element).toBe(element)
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(toggle.text()).toBe('')
    expect(toggle.find('.i-lucide-panel-right-open').exists()).toBe(true)
    expect(await look()).toEqual([expanded, copyBefore])
  })

  it('沒有進行中的、打開著 Parked：最左邊有關閉鈕，按下回到 No active changes；還有進行中的就沒有', async () => {
    const wrapper = await page([], [parked('p')])
    await useDetailStore().show('p', true)
    await settle()
    expect(header(wrapper)[0]).toBe('Close')
    await button(wrapper, 'Close').trigger('click')
    expect(wrapper.find('header').exists()).toBe(false)
    expect(text(wrapper)).toContain('No active changes')

    serve([active('a')], [parked('p')])
    await useChangesStore().load()
    await useDetailStore().show('p', true)
    await settle()
    expect(header(wrapper)).not.toContain('Close')
  })

  it.each([
    { title: '名稱只是文字', names: ['a'] },
    { title: '名稱是切換按鈕', names: ['a', 'b'] },
  ])('空白處可以拖動視窗，名稱、文字與按鈕不行（$title）', async ({ names }) => {
    const wrapper = await page(names.map(active))
    useChangesStore().live = false
    await settle()
    const row = wrapper.get('header').element
    const drags = (el: Element) => el.hasAttribute('data-tauri-drag-region')
    expect(drags(row)).toBe(true)
    const spacer = [...row.children].find(el => el.childElementCount === 0 && !el.textContent)!
    expect(drags(spacer)).toBe(true)
    for (const el of row.querySelectorAll('*')) {
      if (el.closest('button') || [...el.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent!.trim()))
        expect(drags(el), el.outerHTML.slice(0, 80)).toBe(false)
    }
    const name = [...row.querySelectorAll('[title="a"]')]
    expect(name).toHaveLength(1)
    expect(name[0]!.closest('[data-tauri-drag-region]')).toBe(row)
  })
})

describe('標題列的 Park／Restore 搬移中', () => {
  it.each([
    { action: 'Park this change', call: gateway.parkChange, changes: ['a', 'b'], items: [], viewing: 'a', viewingParked: false },
    { action: 'Restore to openspec/changes', call: gateway.unparkChange, changes: [], items: ['p'], viewing: 'p', viewingParked: true },
  ])('按下 $action：同一顆按鈕顯示進行中的圖示', async ({ action, call, changes, items, viewing, viewingParked }) => {
    const wrapper = await page(changes.map(active), items.map(name => parked(name)))
    await useDetailStore().show(viewing, viewingParked)
    await settle()
    call.mockReturnValue(new Promise(() => {}))
    const inHeader = () => wrapper.get('header').findAll('.animate-spin')
    const target = button(wrapper, action).element
    expect(inHeader()).toHaveLength(0)

    await button(wrapper, action).trigger('click')
    await settle()
    expect(inHeader()).toHaveLength(1)
    expect(inHeader()[0]!.element.parentElement).toBe(target)
    expect(useDetailStore().changeName).toBe(viewing)
  })
})

describe('內容', () => {
  it('換到另一筆從最上面開始；Restore 完成後留在同一筆同一分頁，內容與捲動位置不變', async () => {
    const wrapper = await page([active('a')], [parked('p')])
    const scroller = () => wrapper.get('.md-body').element.closest<HTMLElement>('.overflow-y-auto')!
    scroller().scrollTop = 200
    await useDetailStore().show('p', true)
    useDetailStore().selectTab('tasks')
    await settle()
    expect(scroller().scrollTop).toBe(0)
    scroller().scrollTop = 150

    gateway.unparkChange.mockResolvedValue({ ok: true })
    serve([active('p'), active('a')])
    let blank = false
    const observer = new MutationObserver(() => {
      blank ||= !wrapper.find('.md-body').exists()
    })
    observer.observe(wrapper.element, { childList: true, subtree: true })
    await button(wrapper, 'Restore to openspec/changes').trigger('click')
    await settle()
    observer.disconnect()

    expect([useDetailStore().changeName, useDetailStore().isParked, useDetailStore().currentTab]).toEqual(['p', false, 'tasks'])
    expect(blank).toBe(false)
    expect(scroller().scrollTop).toBe(150)
    expect(wrapper.find('input[data-line]').exists()).toBe(true)
  })

  it('同名的 Active 與 Parked 互換：視為另一筆，從最上面開始', async () => {
    const wrapper = await page([active('a')], [parked('a')])
    const scroller = () => wrapper.get('.md-body').element.closest<HTMLElement>('.overflow-y-auto')!
    scroller().scrollTop = 200
    await useDetailStore().show('a', true)
    await settle()
    expect(wrapper.get('.md-body').text()).toBe('停放的內文')
    expect(scroller().scrollTop).toBe(0)
  })

  it('單筆讀取失敗：只有內容區顯示說明，名稱與切換按鈕還在，可以重試', async () => {
    gateway.getChangeDetail.mockResolvedValue(failed())
    const wrapper = await page([active('a'), active('b')])
    expect(text(wrapper)).toContain('Could not load this change')
    expect(wrapper.find('header [aria-controls]').exists()).toBe(true)
    expect(wrapper.find('aside').exists()).toBe(true)

    gateway.getChangeDetail.mockResolvedValue(answer())
    const retry = button(wrapper, 'Try again').element as HTMLElement
    retry.focus()
    retry.click()
    await settle()
    expect(wrapper.get('.md-body').text()).toBe('內文')
    expect(document.activeElement).toBe(wrapper.element)
  })
})

describe('分段清單的鍵盤捲動', () => {
  it('焦點在放不下的分段清單上按 ↑↓：不攔下按鍵，內文不動', async () => {
    const wrapper = await page([active('a')])
    const list = wrapper.get('aside ol').element.parentElement!.parentElement!
    const body = wrapper.get('.md-body').element.closest<HTMLElement>('.overflow-y-auto')!
    const style = document.head.appendChild(document.createElement('style'))
    style.textContent = await generate(classesIn(list))
    onTestFinished(() => style.remove())
    Object.defineProperty(list, 'scrollHeight', { value: 500, configurable: true })
    Object.defineProperty(list, 'clientHeight', { value: 300, configurable: true })
    const { handleKey } = wrapper.vm as unknown as { handleKey: (event: KeyboardEvent) => void }
    list.addEventListener('keydown', handleKey)

    for (const key of ['ArrowDown', 'ArrowUp']) {
      body.scrollTop = 100
      const event = new KeyboardEvent('keydown', { key, cancelable: true })
      list.dispatchEvent(event)
      expect([event.defaultPrevented, body.scrollTop], key).toEqual([false, 100])
    }
  })
})

describe('換內容時的淡入', () => {
  afterEach(() => vi.restoreAllMocks())

  it('換另一筆與換分頁都短淡入；連續快速切換不淡入，直接呈現最新一筆', async () => {
    let now = 10_000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const wrapper = await page([active('a'), active('b')])
    const classes = () => wrapper.get('header').element.nextElementSibling!.firstElementChild!.classList
    const frames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))))

    for (const [change, duration] of [[() => void useDetailStore().show('b'), 'duration-180'], [() => useDetailStore().selectTab('design'), 'duration-160']] as const) {
      now += 1000
      change()
      await wrapper.vm.$nextTick()
      expect(classes()).toContain('opacity-0')
      await frames()
      expect(classes()).not.toContain('opacity-0')
      expect(classes()).toContain(duration)
    }

    now += 50
    useDetailStore().selectTab('specs')
    await wrapper.vm.$nextTick()
    expect(classes()).not.toContain('opacity-0')
    await settle()
    expect(wrapper.get('.md-body').text()).toBe('規格')
  })
})

describe('沒有 change 可以顯示時', () => {
  const NONE = 'header, aside'

  it('第一次載入：佔位的文字行，沒有 No active changes', async () => {
    gateway.listChanges.mockReturnValue(new Promise(() => {}))
    gateway.listParked.mockReturnValue(new Promise(() => {}))
    void useChangesStore().load()
    const wrapper = mount(ChangesPage)
    await settle()
    expect(wrapper.findAll('.animate-pulse')).toHaveLength(5)
    expect(wrapper.text()).toBe('')
    expect(wrapper.find(NONE).exists()).toBe(false)
  })

  it('還沒有專案：說明與 Add project', async () => {
    useProjectsStore().currentPath = null
    const wrapper = await page([])
    expect(text(wrapper)).toContain('No project yet')
    expect(wrapper.find(NONE).exists()).toBe(false)
    const startAdd = vi.spyOn(useProjectsStore(), 'startAdd').mockResolvedValue()
    await button(wrapper, 'Add project').trigger('click')
    expect(startAdd).toHaveBeenCalledTimes(1)
  })

  it('不是 openspec 專案：說明，沒有標題列與右欄，正在看的也不留', async () => {
    const wrapper = await page([active('a')])
    gateway.listChanges.mockResolvedValue(failed('not-openspec-project'))
    await useChangesStore().load()
    await settle()
    expect(text(wrapper)).toContain('Not an OpenSpec project')
    expect(text(wrapper)).toContain('Specrun found no openspec/ directory at this path.')
    expect(wrapper.find(NONE).exists()).toBe(false)
    expect(useViewStore().asideVisible).toBe(false)
  })

  it('第一次載入失敗：說明與原因，Try again 成功後打開第一筆，焦點留在主區', async () => {
    gateway.listChanges.mockResolvedValue(failed())
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [parked('p')] })
    gateway.getChangeDetail.mockResolvedValue(answer())
    useDetailStore()
    await useChangesStore().load()
    const wrapper = mount(ChangesPage, { attachTo: document.body })
    expect(text(wrapper)).toContain('Could not load changes')
    expect(text(wrapper)).toContain('why')
    expect(text(wrapper)).not.toContain('Parked')
    expect(wrapper.find(NONE).exists()).toBe(false)

    serve([active('a')])
    const retry = button(wrapper, 'Try again').element as HTMLElement
    retry.focus()
    retry.click()
    await settle()
    expect(wrapper.get('.md-body').text()).toBe('內文')
    expect(document.activeElement).toBe(wrapper.element)
  })

  it('openspec 無法執行：橫幅在最上方，已載入的內容留在下面，Open settings 停在 Connection', async () => {
    const wrapper = await page([active('a')])
    gateway.listChanges.mockResolvedValue(failed('cli-unavailable'))
    await useChangesStore().load()
    await settle()
    expect(wrapper.element.firstElementChild!.textContent).toContain('openspec CLI not available')
    expect(wrapper.element.firstElementChild!.textContent).toContain('Specrun could not run the openspec command.')
    expect(wrapper.get('.md-body').text()).toBe('內文')

    const open = vi.spyOn(useSettingsStore(), 'open').mockResolvedValue()
    await button(wrapper, 'Open settings').trigger('click')
    expect(open).toHaveBeenCalledExactlyOnceWith('connection')

    useDetailStore().close()
    await settle()
    expect(text(wrapper)).toContain('openspec CLI not available')
    expect(text(wrapper)).not.toContain('No active changes')
    expect(wrapper.find('aside').exists()).toBe(false)
  })
})

describe('no active changes', () => {
  it('什麼都沒有：內容區只有說明，沒有 Parked 標題，不提拖曳；下面只有 Git 區', async () => {
    const wrapper = await page([])
    const content = wrapper.get('aside').element.previousElementSibling!
    expect(content.textContent!.trim()).toBe('No active changesCreate one with the openspec CLI and it shows up here.')
    expect(content.querySelector('header, section, [class*="i-lucide-"]')).toBeNull()
    expect(wrapper.find('[aria-labelledby="parked-heading"]').exists()).toBe(false)
    expect(wrapper.find('header').exists()).toBe(false)
    expect(wrapper.get('aside').findAll('h2').map(heading => heading.text())).toEqual(['proj'])
  })

  it('右欄原本收起：沒有 change 時中間照樣有 Git 卡片，打開一筆時恢復收起', async () => {
    useViewStore().toggleDetails()
    const wrapper = await page([], [parked('p')])
    expect(wrapper.find('aside').exists()).toBe(true)
    await useDetailStore().show('p', true)
    await settle()
    expect(wrapper.find('aside').exists()).toBe(false)
  })

  async function pushViewedArchive(changes: ChangeSummary[]) {
    const dir = '2026-12-26-add-report'
    const before = onDev(2, 0, { openArchives: [{ dir, stage: 'unpushed' }], archiveDirs: [dir] })
    gateway.getGitState.mockResolvedValue(before)
    await useGitStore().refresh('/p')
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [{ dir, name: 'add-report', archivedAt: '2026-12-26', completedTasks: 1, totalTasks: 1, status: 'complete', lastModified: 9 }] })
    gateway.getArchivedDetail.mockResolvedValue({ ok: true, detail: { name: dir, artifacts: answer().detail.artifacts } })
    gateway.pushBranch.mockImplementation(async () => {
      gateway.getGitState.mockResolvedValue(onDev(0, 0, { openArchives: [], archiveDirs: [dir] }))
      return { ok: true }
    })
    const wrapper = await page(changes)
    await useChangesStore().loadArchived(before)
    await useDetailStore().showArchived(useChangesStore().archived[0]!)
    await settle()
    const card = wrapper.get('aside [data-test="git-card"]').element
    const push = wrapper.get('aside [data-test="push"]')
    expect(push.text()).toBe('Push')

    await push.trigger('click')
    await settle()
    document.querySelector<HTMLButtonElement>('dialog [data-test="confirm"]')!.click()
    expect(document.activeElement).toBe(push.element)
    await settle()

    expect(gateway.pushBranch).toHaveBeenCalledTimes(1)
    expect(push.element.isConnected).toBe(false)
    expect(wrapper.get('aside [data-test="git-card"]').element).toBe(card)
    return { wrapper, card }
  }

  const toasts = () => useChangesStore().toasts.map(each => [each.message, each.tone])

  it('推送唯一一筆封存的：換成 No active changes，Git 區還在，焦點留在 Git 區', async () => {
    const { wrapper, card } = await pushViewedArchive([])
    expect(toasts()).toEqual([['add-report pushed', 'success']])
    expect(text(wrapper)).toContain('No active changes')
    expect(wrapper.find('header').exists()).toBe(false)
    expect(document.activeElement).toBe(card)
  })

  it('推送正在看的封存、另有一筆進行中：換到它，Git 區不重新載入', async () => {
    const { wrapper, card } = await pushViewedArchive([active('next')])
    expect(toasts()).toEqual([['add-report pushed', 'success']])
    expect([useDetailStore().changeName, useDetailStore().source]).toEqual(['next', 'active'])
    expect(card.textContent).not.toContain('Loading…')
    expect(document.activeElement).toBe(card)
    expect(text(wrapper)).not.toContain('No active changes')
  })

  it('只推了開發分支：換到最近修改的、從最上面開始，Git 區仍是那條分支且 Merge 能按，選單不再列出它', async () => {
    const dir = '2026-12-26-add-report'
    const onFeature = (ahead: number, openArchives: { dir: string, stage: 'unpushed' }[]) => ready({
      branch: 'feat/add-report',
      branches: [branch('dev', { upstream: upstream('dev'), comparison: { onlyBranch: 0, onlyHead: 1 } }), branch('feat/add-report', { upstream: upstream('feat/add-report', ahead) })],
      mergeTarget: 'dev',
      openArchives,
      archiveDirs: [dir],
    })
    const before = onFeature(1, [{ dir, stage: 'unpushed' }])
    gateway.getGitState.mockResolvedValue(before)
    useGitStore().entries['/p'] = { state: before, running: null, failure: null }
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [{ dir, name: 'add-report', archivedAt: '2026-12-26', completedTasks: 1, totalTasks: 1, status: 'complete', lastModified: 9 }] })
    gateway.getArchivedDetail.mockResolvedValue({ ok: true, detail: { name: dir, artifacts: answer().detail.artifacts } })
    const wrapper = await page([active('fix-login'), active('other')])
    await useChangesStore().loadArchived(before)
    await useDetailStore().showArchived(useChangesStore().archived[0]!)
    await settle()
    const scroller = () => wrapper.get('.md-body').element.closest<HTMLElement>('.overflow-y-auto')!
    scroller().scrollTop = 200

    gateway.getGitState.mockResolvedValue(onFeature(0, []))
    await useGitStore().refresh('/p')
    await settle()

    expect([useDetailStore().changeName, useDetailStore().source]).toEqual(['fix-login', 'active'])
    expect(scroller().scrollTop).toBe(0)
    expect(wrapper.get('aside [data-test="branch"]').text()).toBe('feat/add-report')
    const merge = wrapper.get('aside [data-test="merge"]')
    expect(merge.text()).toBe('Merge')
    expect(merge.attributes('disabled')).toBeUndefined()
    expect(merge.attributes('aria-disabled')).toBeUndefined()

    await wrapper.get('header [aria-expanded]').trigger('click')
    const menu = wrapper.get('[aria-label="Switch change"]')
    expect(menu.findAll('[title]:not(button)').map(name => name.attributes('title'))).toEqual(['fix-login', 'other'])
    expect(menu.findAll('h2').map(title => title.text())).toEqual(['Active'])
  })

  it.each(['not-a-repo', 'not-installed'] as const)('git 是 %s：沒有卡片，有收件匣圖示', async (kind) => {
    useGitStore().entries['/p'] = { state: { kind }, running: null, failure: null }
    const wrapper = await page([])
    expect(wrapper.find('aside').exists()).toBe(false)
    expect(wrapper.find('.i-lucide-inbox').exists()).toBe(true)
  })

  it('由上到下為標題與說明、Git 區的卡片、Parked', async () => {
    const wrapper = await page([], [parked('p')])
    const card = wrapper.get('aside').element
    expect(card.previousElementSibling!.textContent).toContain('No active changes')
    expect(card.nextElementSibling!.querySelector('h2')!.textContent!.trim()).toBe('Parked')
    expect(wrapper.find('.i-lucide-inbox').exists()).toBe(false)
  })

  const wideOnly = (css: string) => css.replace(/@media \(max-width: \d+px\)\{[\s\S]*?\n\}/g, '')

  it('卡片在中間：標題上方高度固定、整組一起捲動，卡片不隨視窗變窄；打開一筆後同一張卡片回到右欄的尺寸', async () => {
    const wrapper = await page([], [parked('p')])
    const card = wrapper.get('aside').element
    const container = card.parentElement!
    const title = card.previousElementSibling!
    const rest = card.nextElementSibling!
    const list = rest.querySelector('section')!
    let css = await generate(classesIn(wrapper.element))

    expect(resolve(css, container)).toMatchObject({ 'flex-direction': 'column', 'overflow-y': 'auto', 'padding-top': 'max(44px,26vh)', 'padding-bottom': '44px' })
    expect(resolve(css, container)['justify-content']).toBeUndefined()
    for (const each of [title, card, rest]) {
      const style = resolve(css, each)
      expect([style['margin-top'], style['margin-bottom']]).not.toContain('auto')
    }
    expect(resolve(css, card).width).toMatch(/^min\(320px, ?100% ?- ?32px\)$/)
    expect(resolve(css, card).width).toBe(resolve(wideOnly(css), card).width)
    expect(resolve(css, card)).toMatchObject({ 'margin-inline': 'auto', 'margin-top': '24px' })
    expect(resolve(css, card).overflow).toBeUndefined()
    expect(resolve(css, list)['margin-top']).toBe('35px')
    expect(resolve(css, list).width).toMatch(/^min\(620px, ?70vw, ?100% ?- ?32px\)$/)

    await useDetailStore().show('p', true)
    await settle()
    expect(wrapper.get('aside').element).toBe(card)
    css = await generate(classesIn(wrapper.element))
    expect(resolve(css, card).overflow).toBe('auto')
    expect(resolve(css, card)).toMatchObject({ 'margin-top': '4px', 'margin-right': '12px', 'margin-bottom': '12px' })
    expect(resolve(css, card)['margin-inline']).toBeUndefined()
    expect([resolve(wideOnly(css), card).width, resolve(css, card).width]).toEqual(['320px', '270px'])
  })

  it('沒有用 git 而有 Parked：圖示、說明、Parked 整組在主區中間', async () => {
    useGitStore().entries['/p'] = { state: { kind: 'not-a-repo' }, running: null, failure: null }
    const wrapper = await page([], [parked('p')])
    const rest = wrapper.get('[aria-labelledby="parked-heading"]').element.parentElement!
    const container = rest.parentElement!
    const title = container.firstElementChild!
    const css = await generate(classesIn(wrapper.element))
    expect(title.textContent).toContain('No active changes')
    expect(title.querySelector('.i-lucide-inbox')).not.toBeNull()
    expect(title.nextElementSibling).toBe(rest)
    expect(resolve(css, title)['margin-top']).toBe('auto')
    expect(resolve(css, rest)['margin-bottom']).toBe('auto')
    expect(resolve(css, container)).toMatchObject({ 'overflow-y': 'auto', 'padding-top': '44px', 'padding-bottom': '44px' })
  })

  it('中間的卡片寫分支與 21 uncommitted，按鈕與打開 change 時相同', async () => {
    const files = Array.from({ length: 21 }, (_, index) => `f${index}`)
    gateway.getGitState.mockResolvedValue(onDev(0, 0, uncommitted(...files)))
    const wrapper = await page([])
    await useGitStore().refresh('/p')
    await settle()
    const card = () => wrapper.get('[data-test="git-card"]')
    const actions = () => card().findAll('[data-test="actions"] button').map(each => each.text())
    expect(card().get('[data-test="branch"]').text()).toBe('dev')
    expect(card().get('[data-test="status"]').text()).toBe('21 uncommitted')
    const centered = actions()
    expect(centered).toEqual(['Commit'])

    serve([active('a')])
    await useChangesStore().load()
    await useDetailStore().show('a')
    await settle()
    expect(wrapper.find('header').exists()).toBe(true)
    expect(actions()).toEqual(centered)
  })

  it('捲到底後打開一筆 Parked 再回來，從最上面開始', async () => {
    const wrapper = await page([], [parked('p')])
    const container = wrapper.get('aside').element.parentElement!
    container.scrollTop = 300
    await useDetailStore().show('p', true)
    await settle()
    useDetailStore().close()
    await settle()
    expect(wrapper.get('aside').element.parentElement!.scrollTop).toBe(0)
  })

  it('commit 彈窗改了訊息後多出一筆 change：彈窗與訊息都還在，卡片是同一個', async () => {
    gateway.getGitState.mockResolvedValue(onDev(0, 0, uncommitted('a')))
    const file = { path: 'a', status: 'M' as const, id: 'a-1', otherRepo: false }
    const claude = { state: 'logged-in' as const }
    gateway.getSelectedAiTool.mockResolvedValue('claude')
    gateway.checkAiTools.mockResolvedValue({ ok: true, statuses: { claude, codex: claude }, selected: 'claude' })
    gateway.getUncommittedChanges.mockResolvedValue({ kind: 'ready', files: [file] })
    gateway.draftCommitMessage.mockResolvedValue({ kind: 'written', tool: 'claude', branch: 'dev', message: 'feat: one', files: [{ ...file, leftOut: null, partlyRead: false }] })
    const wrapper = await page([])
    await useGitStore().refresh('/p')
    await settle()
    const card = wrapper.get('[data-test="git-card"]').element
    await wrapper.get('[data-test="commit"]').trigger('click')
    await settle()
    const message = document.querySelector<HTMLTextAreaElement>('dialog [data-test="message"]')!
    message.value = '改過的訊息'
    message.dispatchEvent(new Event('input'))

    serve([active('new')])
    await useChangesStore().loadSilently()
    await useDetailStore().syncWithChanges()
    await useDetailStore().show('new')
    await settle()

    expect(wrapper.find('header').exists()).toBe(true)
    expect(wrapper.get('[data-test="git-card"]').element).toBe(card)
    expect(document.querySelector('dialog [data-test="message"]')).toBe(message)
    expect(message.value).toBe('改過的訊息')
  })

  it('換位置時開著的 History 面板不收起', async () => {
    gateway.getGitHistory.mockResolvedValue({ kind: 'read-failed', output: 'boom' })
    const wrapper = await page([active('a')])
    useViewStore().historyPath = '/p'
    await settle()
    const panel = () => document.querySelector('[role="dialog"][aria-label="History"]')
    const before = panel()
    expect(before).not.toBeNull()
    serve([])
    await useChangesStore().load()
    useDetailStore().close()
    await settle()
    expect(text(wrapper)).toContain('No active changes')
    expect(panel()).toBe(before)
  })

  it('最後一筆被封存：Git 區是同一個，沒有重建', async () => {
    const wrapper = await page([active('a')])
    const git = wrapper.get('[data-test="git-card"]').element
    serve([])
    await useChangesStore().load()
    useDetailStore().close()
    await settle()
    expect(text(wrapper)).toContain('No active changes')
    expect(wrapper.get('[data-test="git-card"]').element).toBe(git)
  })

  it('在開發分支封存並 commit 唯一一筆、還沒推：仍是那一筆，右欄的 Git 按鈕為 Merge', async () => {
    const at = (dirs: string[]) => ready({
      branch: 'feat/add-report',
      branches: [
        branch('dev', { upstream: upstream('dev'), comparison: { onlyBranch: 0, onlyHead: 1 } }),
        branch('feat/add-report'),
      ],
      openArchives: dirs.map(dir => ({ dir, stage: 'unpushed' })),
      archiveDirs: dirs,
    })
    const dir = '2026-12-26-add-report'
    gateway.getGitState.mockResolvedValue(at([]))
    useGitStore().entries['/p'] = { state: at([]), running: null, failure: null }
    const wrapper = await page([active('add-report')])

    gateway.getGitState.mockResolvedValue(at([dir]))
    gateway.getArchivedDetail.mockResolvedValue({ ok: true, detail: { name: dir, artifacts: answer().detail.artifacts } })
    serve([])
    await useChangesStore().loadSilently()
    await useDetailStore().syncWithChanges()
    await settle()

    expect([useDetailStore().changeName, useDetailStore().source]).toEqual(['add-report', 'archived'])
    expect(text(wrapper)).not.toContain('No active changes')
    expect(wrapper.get('aside [data-test="git-card"]').findAll('button').map(each => each.text())).toContain('Merge')
  })

  it('唯一一筆被刪除之後：右欄原本收起，中間照樣有卡片，只有 Git 區，按鈕為 Merge；再打開一筆恢復收起', async () => {
    const state = ready({
      branch: 'feat/add-report',
      branches: [
        branch('dev', { upstream: upstream('dev'), comparison: { onlyBranch: 0, onlyHead: 1 } }),
        branch('feat/add-report'),
      ],
    })
    gateway.getGitState.mockResolvedValue(state)
    useGitStore().entries['/p'] = { state, running: null, failure: null }
    useViewStore().toggleDetails()
    const wrapper = await page([active('add-report')])
    expect(wrapper.find('aside').exists()).toBe(false)

    serve([])
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await useChangesStore().loadSilently()
    await useDetailStore().syncWithChanges()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(1500)
    vi.useRealTimers()
    await settle()
    expect(text(wrapper)).toContain('No active changes')
    const aside = wrapper.get('aside')
    expect(aside.findAll('h2').map(heading => heading.text())).toEqual(['proj'])
    expect(aside.find('dl').exists()).toBe(false)
    expect(aside.get('[data-test="merge"]').text()).toBe('Merge')

    serve([active('next')])
    await useChangesStore().loadSilently()
    await useDetailStore().syncWithChanges()
    await useDetailStore().show('next')
    await settle()
    expect(wrapper.find('header').exists()).toBe(true)
    expect(wrapper.find('aside').exists()).toBe(false)
  })

  it('第一次讀取 git 期間中間的卡片已在；讀到不是 git repo 後卡片消失，讀取失敗則留著說明', async () => {
    const wrapper = await page([])
    expect(wrapper.get('aside').text()).toContain('Loading…')

    gateway.getGitState.mockResolvedValue({ kind: 'read-failed', output: 'boom' })
    await useGitStore().refresh('/p')
    await settle()
    expect(wrapper.get('aside').text()).toContain('Could not read git.')

    gateway.getGitState.mockResolvedValue({ kind: 'not-a-repo' })
    await useGitStore().refresh('/p')
    await settle()
    expect(wrapper.find('aside').exists()).toBe(false)
    expect(text(wrapper)).toContain('No active changes')
  })

  it('沒接上自動更新：Not live 在捲動區外面，不隨內容捲動', async () => {
    const wrapper = await page([])
    useChangesStore().live = false
    await settle()
    const scrolling = wrapper.get('aside').element.parentElement!
    expect(scrolling.textContent).not.toContain('Not live')
    expect(wrapper.text()).toContain('Not live')
  })

  it('有 Parked：列出圖示、名稱、摘要、進度、時間與一直看得到的 Restore，不自動打開', async () => {
    const wrapper = await page([], [
      parked('old-idea', { summary: '一段摘要', completedTasks: 3, totalTasks: 8 }),
      parked('no-tasks', { completedTasks: 0, totalTasks: 0, parkedAt: null }),
    ])
    expect(useDetailStore().isOpen).toBe(false)
    expect(wrapper.get('#parked-heading').text()).toBe('Parked')
    const [first, second] = wrapper.findAll('[aria-labelledby="parked-heading"] > div')
    expect(first!.get('svg').attributes('data-shape')).toBe('part')
    expect(text(first as unknown as Wrapper).trim()).toMatch(/^old-idea ?一段摘要 ?3\/8 ?\d+y ago$/)
    expect(text(second as unknown as Wrapper).trim()).toMatch(/^no-tasks ?No tasks ?time unknown$/)

    const css = await generate(classesIn(wrapper.element))
    const restore = first!.findAll('button')[1]!.element
    expect(label(restore)).toBe('Restore to openspec/changes')
    expect(resolve(css, restore).opacity ?? '1').toBe('1')

    first!.findAll('button')[0]!.element.focus()
    await first!.findAll('button')[0]!.trigger('click')
    await settle()
    expect([useDetailStore().changeName, useDetailStore().isParked]).toEqual(['old-idea', true])
    expect(document.activeElement).toBe(wrapper.element)
  })

  it('只寫 park 的時點，不寫建立時刻；視窗切回來時依當下重算，從 11d ago 變成 12d ago', async () => {
    const day = 24 * 60 * 60_000
    const wrapper = await page([], [parked('p', { parkedAt: 0, createdAt: new Date(2020, 0, 2, 3, 4).getTime() })])
    vi.useFakeTimers()
    try {
      vi.setSystemTime(11 * day + 60_000)
      document.dispatchEvent(new Event('visibilitychange'))
      await wrapper.vm.$nextTick()
      expect(wrapper.findAll('section time').map(el => el.text())).toEqual(['11d ago'])
      vi.setSystemTime(12 * day + 1000)
      document.dispatchEvent(new Event('visibilitychange'))
      await wrapper.vm.$nextTick()
      expect(wrapper.findAll('section time').map(el => el.text())).toEqual(['12d ago'])
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('按 Restore：不打開，搬移中那一筆留在原位顯示進行中，完成後打開它', async () => {
    const wrapper = await page([], [parked('p'), parked('q')])
    const names = () => wrapper.findAll('section [title]').map(el => el.attributes('title')).filter(title => title === 'p' || title === 'q')
    let finish!: (value: unknown) => void
    gateway.unparkChange.mockReturnValue(new Promise(done => finish = done))
    const restore = wrapper.findAll('section .icon-btn')[1]!
    ;(restore.element as HTMLElement).focus()
    await restore.trigger('click')
    expect(useDetailStore().isOpen).toBe(false)
    expect(names()).toEqual(['p', 'q'])
    expect(wrapper.findAll('section .icon-btn')[1]!.find('.animate-spin').exists()).toBe(true)

    serve([active('q')], [parked('p')])
    finish({ ok: true })
    await settle()
    expect([useDetailStore().changeName, useDetailStore().isParked]).toEqual(['q', false])
    expect(document.activeElement).toBe(wrapper.element)
  })

  it('restore 失敗：那一筆留著，可以再按', async () => {
    const wrapper = await page([], [parked('p')])
    gateway.unparkChange.mockResolvedValue({ ok: false, message: 'x' })
    await wrapper.get('section .icon-btn').trigger('click')
    await settle()
    expect(wrapper.get('section .icon-btn').attributes('aria-disabled')).toBe('false')
    expect(useDetailStore().isOpen).toBe(false)
  })

  it('park 最後一筆：搬移完成後才換成這個畫面，那一筆列在 Parked', async () => {
    const wrapper = await page([active('a')])
    let finish!: (value: unknown) => void
    gateway.parkChange.mockReturnValue(new Promise(done => finish = done))
    await button(wrapper, 'Park this change').trigger('click')
    await settle()
    expect(wrapper.get('.md-body').text()).toBe('內文')
    expect(header(wrapper)).not.toContain('Close')

    serve([], [parked('a')])
    finish({ ok: true })
    await settle()
    expect(text(wrapper)).toContain('No active changes')
    expect(wrapper.get('section [title="a"]').text()).toBe('a')
  })
})

describe('沒有自動更新時的提醒', () => {
  const notice = (wrapper: Wrapper) => ['Not live', 'Not refreshed'].filter(word => wrapper.text().includes(word))

  it('平常都沒有', async () => {
    const wrapper = await page([active('a')])
    expect(notice(wrapper)).toEqual([])
    expect(button(wrapper, 'Refresh')).toBeUndefined()
  })

  it('各自出現在標題列右邊並說明原因；同時成立只寫 Not refreshed', async () => {
    const wrapper = await page([active('a')])
    const changes = useChangesStore()
    const detail = useDetailStore()
    changes.live = false
    await settle()
    expect(notice(wrapper)).toEqual(['Not live'])
    expect(header(wrapper).slice(-4)).toEqual(['Refresh', 'Copy change name', 'Park this change', 'Details'])
    expect(wrapper.findAll('header [title]').find(el => el.text() === 'Not live')!.attributes('title')).toMatch(/^Specrun is not receiving file changes for this project, so this page does not update on its own\./)

    detail.staleWarning = true
    await settle()
    expect(notice(wrapper)).toEqual(['Not refreshed'])
    changes.live = true
    await settle()
    expect(notice(wrapper)).toEqual(['Not refreshed'])
  })

  it('no active changes 時在主區右上角，有底色', async () => {
    const wrapper = await page([])
    useChangesStore().live = false
    await settle()
    expect(notice(wrapper)).toEqual(['Not live'])
    const css = await generate(classesIn(wrapper.element))
    const corner = button(wrapper, 'Refresh').element.parentElement!
    expect(resolve(css, corner)).toMatchObject({ position: 'absolute', right: '16px', top: '14px' })
    expect(resolve(css, corner)['background-color']).toContain('var(--sr-panel)')
  })

  it('按下後清單、Parked、內容都重新取得；過程中內容與文字都留著，成功後消失、焦點留在主區', async () => {
    const wrapper = await page([active('a')])
    useDetailStore().staleWarning = true
    await settle()
    serve([active('a'), active('b')], [parked('p')])
    let arrive!: (value: unknown) => void
    gateway.getChangeDetail.mockReturnValue(new Promise(done => arrive = done))
    const refresh = button(wrapper, 'Refresh').element as HTMLButtonElement
    refresh.focus()
    refresh.click()
    await settle()
    expect(notice(wrapper)).toEqual(['Not refreshed'])
    expect(refresh.getAttribute('aria-busy')).toBe('true')
    expect(focused()).toBe('Refresh')
    expect(wrapper.get('.md-body').text()).toBe('內文')
    refresh.click()
    expect(gateway.listChanges).toHaveBeenCalledTimes(2)

    arrive(answer('新內文'))
    await settle()
    expect([useChangesStore().activeCount, useChangesStore().parkedCount]).toEqual([2, 1])
    expect(wrapper.get('.md-body').text()).toBe('新內文')
    expect(notice(wrapper)).toEqual([])
    expect(document.activeElement).toBe(wrapper.element)
  })
})

describe('內文區的各種內容', () => {
  const serveArtifacts = (...artifacts: ArtifactView[]) =>
    gateway.getChangeDetail.mockResolvedValue({ ok: true, detail: { name: 'a', artifacts } })
  const files = (id: string, ...paths: string[]): ArtifactView => ({ id, missing: false, files: paths.map(path => ({ path, content: TASKS })) })

  async function onTab(id: string) {
    const wrapper = await page([active('a')])
    useDetailStore().selectTab(id)
    await settle()
    return wrapper
  }

  it('還沒產生的 artifact：說明 Not created yet，不當成讀取失敗', async () => {
    serveArtifacts({ id: 'design', missing: true, files: [] })
    const wrapper = await page([active('a')])
    expect(text(wrapper)).toContain('Not created yet')
    expect(text(wrapper)).toContain('This change has no design file yet.')
    expect(wrapper.find('[role="tabpanel"]').exists()).toBe(false)
    expect(text(wrapper)).not.toContain('Try again')
  })

  it('specs 每一份前面都掛檔名', async () => {
    serveArtifacts(files('specs', 'specs/x/spec.md', 'specs/y/spec.md'))
    const wrapper = await onTab('specs')
    expect(wrapper.findAll('article h3').map(el => el.text())).toEqual(['specs/x/spec.md', 'specs/y/spec.md'])
  })

  it('tasks 有多個檔案：唯讀，沒有 Check all', async () => {
    serveArtifacts(files('tasks', 'one.md', 'two.md'))
    const wrapper = await onTab('tasks')
    const boxes = wrapper.findAll<HTMLInputElement>('input[type="checkbox"]')
    expect(boxes).toHaveLength(6)
    for (const box of boxes)
      expect(box.element.disabled).toBe(true)
    expect(header(wrapper)).not.toContain('Check all')
  })

  it('已經全部勾完：Check all 留在原位呈停用，按下不寫入', async () => {
    serveArtifacts(artifact('tasks', '- [x] one\n- [x] two\n'))
    const wrapper = await onTab('tasks')
    const checkAll = button(wrapper, 'Check all')
    expect(checkAll.attributes('aria-disabled')).toBe('true')
    await checkAll.trigger('click')
    expect(gateway.toggleTask).not.toHaveBeenCalled()
  })

  it('視窗窄時 Check all 只留圖示、仍有名稱與說明；右欄排在內容右邊且變窄', async () => {
    const wrapper = await onTab('tasks')
    const checkAll = button(wrapper, 'Check all')
    const css = await generate(classesIn(wrapper.element))
    const wide = css.replace(/@media \(max-width: \d+px\)\{[\s\S]*?\n\}/g, '')
    const word = checkAll.findAll('span').at(-1)!.element
    expect([resolve(wide, word).display, resolve(css, word).display]).toEqual([undefined, 'none'])
    expect(resolve(css, checkAll.element).width).toBe('32px')
    expect(checkAll.attributes()).toMatchObject({ 'aria-label': 'Check all', 'title': 'Mark every remaining task as done' })

    const aside = wrapper.get('aside').element
    expect(aside.previousElementSibling!.querySelector('.md-body')).not.toBeNull()
    expect([resolve(wide, aside).width, resolve(css, aside).width]).toEqual(['320px', '270px'])
  })
})

describe('不能 Park 的專案', () => {
  it.each([
    ['not-git-repo', 'Parking needs a git repository — this project has no .git directory'],
    ['git-worktree', 'Parking is not supported in a git worktree'],
  ])('%s：標題列與選單裡的每一顆 Park 都停用，說明對應的原因', async (reason, title) => {
    serve([active('a'), active('b')])
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: false, reason, items: [] })
    gateway.getChangeDetail.mockResolvedValue(answer())
    useDetailStore()
    await useChangesStore().load()
    const wrapper = mount(ChangesPage, { attachTo: document.body })
    await settle()
    await wrapper.get('header [aria-controls]').trigger('click')

    const inHeader = wrapper.findAll('header .icon-btn').filter(el => el.find('.i-specrun-park').exists())
    expect(inHeader).toHaveLength(3)
    expect(inHeader.map(el => el.attributes('title'))).toEqual([title, title, title])
    for (const park of inHeader) {
      expect(park.attributes('aria-disabled')).toBe('true')
      await park.trigger('click')
    }
    expect(gateway.parkChange).not.toHaveBeenCalled()
  })
})

describe('refresh 沒拿到最新內容', () => {
  async function refreshWhileNotLive() {
    const wrapper = await page([active('a')])
    useChangesStore().live = false
    await settle()
    return { wrapper, press: async () => {
      await button(wrapper, 'Refresh').trigger('click')
      await settle()
    } }
  }

  it('內容讀取失敗：舊內容留著，改寫 Not refreshed', async () => {
    const { wrapper, press } = await refreshWhileNotLive()
    gateway.getChangeDetail.mockResolvedValue(failed())
    await press()
    expect(wrapper.get('.md-body').text()).toBe('內文')
    expect(wrapper.get('header').text()).toContain('Not refreshed')
    expect(wrapper.get('header').text()).not.toContain('Not live')
    expect(button(wrapper, 'Refresh').attributes('aria-busy')).toBe('false')
  })

  it('清單讀取失敗：正在看的那一筆留著', async () => {
    const { wrapper, press } = await refreshWhileNotLive()
    gateway.listChanges.mockResolvedValue(failed())
    await press()
    expect(useDetailStore().changeName).toBe('a')
    expect(wrapper.get('.md-body').text()).toBe('內文')
    expect(useChangesStore().toasts.map(toast => toast.message)).toEqual(['Refresh failed.'])
  })
})

describe('no active changes：Restore 途中', () => {
  it('parked 清單先回來：畫面不動、那一筆不消失，進行中清單到了才打開它', async () => {
    const wrapper = await page([], [parked('p'), parked('q')])
    const listed = () => wrapper.findAll('section [title]').map(el => el.attributes('title')!).filter(title => title === 'p' || title === 'q')
    let arrive!: (value: unknown) => void
    gateway.unparkChange.mockResolvedValue({ ok: true })
    gateway.listChanges.mockReturnValue(new Promise(done => arrive = done))
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [parked('p')] })
    await wrapper.findAll('section .icon-btn')[1]!.trigger('click')
    await settle()
    expect(useDetailStore().isOpen).toBe(false)
    expect(text(wrapper)).toContain('No active changes')
    expect(listed()).toEqual(['p', 'q'])

    arrive({ ok: true, targetPath: '/p', changes: [active('q')] })
    await settle()
    expect([useDetailStore().changeName, useDetailStore().isParked]).toEqual(['q', false])
    expect(wrapper.get('.md-body').text()).toBe('內文')
  })
})

describe('只剩一筆、切換按鈕消失時的鍵盤焦點', () => {
  const trigger = (wrapper: Wrapper) => wrapper.find<HTMLElement>('header [aria-expanded][aria-controls]')

  async function dropToOne() {
    serve([active('a')])
    await useChangesStore().load()
    await settle()
  }

  it('焦點在切換按鈕：移到主區', async () => {
    const wrapper = await page([active('a'), active('b')])
    trigger(wrapper).element.focus()
    await dropToOne()
    expect(trigger(wrapper).exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.element)
  })

  it.each(['a', 'b'])('焦點在選單裡 %s 那一筆：移到主區', async (name) => {
    const wrapper = await page([active('a'), active('b')])
    await trigger(wrapper).trigger('click')
    const row = wrapper.get<HTMLElement>(`[aria-label="Switch change"] [title="${name}"]`).element.closest('button')!
    row.focus()
    expect(document.activeElement).toBe(row)
    await dropToOne()
    expect(wrapper.find('[aria-label="Switch change"]').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.element)
  })

  it('焦點在標題列的其他按鈕或頁面外：不搶', async () => {
    for (const where of ['copy', 'outside']) {
      setActivePinia(createPinia())
      useProjectsStore().loaded = true
      useProjectsStore().currentPath = '/p'
      const wrapper = await page([active('a'), active('b')])
      const target = where === 'copy'
        ? button(wrapper, 'Copy change name').element as HTMLElement
        : document.body.appendChild(document.createElement('input'))
      target.focus()
      await dropToOne()
      expect(trigger(wrapper).exists()).toBe(false)
      expect(document.activeElement, where).toBe(target)
      wrapper.unmount()
      target.remove()
    }
  })
})

describe('refresh 按鈕的說明與按下之後', () => {
  afterEach(() => vi.useRealTimers())

  const status = (wrapper: Wrapper) => wrapper.findAll('[role="status"]').map(el => el.text()).filter(word => word.startsWith('Not '))
  const description = (wrapper: Wrapper) => button(wrapper, 'Refresh').attributes('aria-describedby')!.split(' ').map(id => document.getElementById(id)!.textContent!.trim()).join(' ')

  it.each([[[active('a')]], [[]]])('原因接在按鈕的說明，文字是 status（進行中：%j）', async (changes) => {
    const wrapper = await page(changes)
    useChangesStore().live = false
    await settle()
    expect(status(wrapper)).toEqual(['Not live'])
    expect(description(wrapper)).toContain('does not update on its own')
  })

  it('換成 Not refreshed 時說明跟著換', async () => {
    const wrapper = await page([active('a')])
    useDetailStore().staleWarning = true
    await settle()
    expect(status(wrapper)).toEqual(['Not refreshed'])
    expect(description(wrapper)).toContain('loaded earlier')
  })

  async function notLive() {
    const wrapper = await page([active('a')])
    useChangesStore().live = false
    await settle()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const press = async () => {
      await button(wrapper, 'Refresh').trigger('click')
      await flushPromises()
    }
    return { wrapper, press }
  }

  const watching = (value: boolean) => ({ projectPath: '/p', watching: value })

  it('自動更新已恢復：Not live 消失', async () => {
    const { wrapper, press } = await notLive()
    gateway.getDiagnostics.mockResolvedValue(watching(true))
    await press()
    expect(status(wrapper)).toEqual([])
    expect(button(wrapper, 'Refresh')).toBeUndefined()
  })

  it.each([
    { title: '1.5 秒後仍沒接上：留著', later: false, shown: ['Not live'] },
    { title: '1.5 秒後接上了：消失', later: true, shown: [] },
  ])('重讀的轉圈不等複查；$title', async ({ later, shown }) => {
    const { wrapper, press } = await notLive()
    gateway.getDiagnostics.mockResolvedValueOnce(watching(false)).mockResolvedValue(watching(later))
    gateway.listChanges.mockClear()
    await press()
    expect(gateway.listChanges).toHaveBeenCalledTimes(1)
    expect(gateway.getDiagnostics).toHaveBeenCalledTimes(1)
    expect(button(wrapper, 'Refresh').attributes('aria-busy')).toBe('false')
    expect(button(wrapper, 'Refresh').find('.animate-spin').exists()).toBe(false)
    expect(status(wrapper)).toEqual(['Not live'])

    await vi.advanceTimersByTimeAsync(1500)
    await flushPromises()
    expect(gateway.getDiagnostics).toHaveBeenCalledTimes(2)
    expect(status(wrapper)).toEqual(shown)
  })
})

describe('還沒推的封存：標題列與 Esc', () => {
  const sealed = { dir: '2026-06-22-old', name: 'old', stage: 'unpushed' as const, archivedAt: '2026-06-22', completedTasks: 1, totalTasks: 1, status: 'complete' as const, lastModified: 1 }

  async function withSealed() {
    gateway.getArchivedDetail.mockResolvedValue(answer('封存的內文'))
    const wrapper = await page([], [parked('p')])
    useChangesStore().archived = [sealed]
    return wrapper
  }

  it('封存的沒有 Park 與關閉鈕，右邊只有複製與右欄的開關，Esc 沒有作用', async () => {
    const wrapper = await withSealed()
    useChangesStore().parked = []
    await useDetailStore().showArchived(sealed)
    await settle()
    expect(header(wrapper)).toEqual(['proposal', 'design', 'specs', 'tasks', 'Copy change name', 'Details'])

    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
    ;(wrapper.vm as unknown as { handleKey: (event: KeyboardEvent) => void }).handleKey(event)
    await settle()
    expect([useDetailStore().changeName, useDetailStore().source]).toEqual(['old', 'archived'])
    expect(event.defaultPrevented).toBe(false)
  })

  it('有封存時打開 Parked 沒有關閉鈕，Esc 沒有作用', async () => {
    const wrapper = await withSealed()
    await useDetailStore().show('p', true)
    await settle()
    expect(header(wrapper)).not.toContain('Close')
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
    ;(wrapper.vm as unknown as { handleKey: (event: KeyboardEvent) => void }).handleKey(event)
    await settle()
    expect(useDetailStore().changeName).toBe('p')
    expect(event.defaultPrevented).toBe(false)

    useChangesStore().archived = []
    await settle()
    expect(header(wrapper)).toContain('Close')
  })
})

describe('正在看的從進行中消失、git 還判斷不出來', () => {
  const GONE = 'This change is no longer in openspec/changes'

  async function watching() {
    const state = ready({ openArchives: [], archiveDirs: [] })
    gateway.getGitState.mockResolvedValue(state)
    useGitStore().entries['/p'] = { state, running: null, failure: null }
    gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [] })
    const wrapper = await page([active('a'), active('b')])
    useDetailStore().selectTab('tasks')
    await settle()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    onTestFinished(() => void vi.useRealTimers())
    return wrapper
  }

  async function vanish() {
    serve([active('b')])
    await useChangesStore().loadSilently()
    await useDetailStore().syncWithChanges()
    await vi.advanceTimersByTimeAsync(0)
  }

  function controls(wrapper: Wrapper) {
    const park = wrapper.get('header').findAll('button').find(el => el.find('.i-specrun-park').exists())!
    const boxes = wrapper.findAll('input[type="checkbox"]')
    return {
      park: [park.attributes('aria-disabled'), park.attributes('title')],
      boxes: boxes.map(box => box.attributes('disabled') === undefined),
      checkAll: header(wrapper).includes('Check all'),
    }
  }

  const usable = { park: ['false', 'Park this change'], boxes: [true, true, true], checkAll: true }

  it('超過 0.3 秒：任務不能勾、Park 停用並說明原因；變回進行中後恢復', async () => {
    const wrapper = await watching()
    gateway.getGitState.mockResolvedValue({ kind: 'read-failed', output: 'x' })
    await vanish()
    await vi.advanceTimersByTimeAsync(299)
    expect(controls(wrapper)).toEqual(usable)

    await vi.advanceTimersByTimeAsync(1)
    expect(controls(wrapper)).toEqual({ park: ['true', GONE], boxes: [false, false, false], checkAll: false })
    await wrapper.findAll('input[type="checkbox"]')[1]!.trigger('click')
    await button(wrapper, GONE).trigger('click')
    expect([useDetailStore().changeName, gateway.toggleTask.mock.calls, gateway.parkChange.mock.calls]).toEqual(['a', [], []])

    serve([active('a'), active('b')])
    await useChangesStore().loadSilently()
    await useDetailStore().syncWithChanges()
    await vi.advanceTimersByTimeAsync(0)

    expect(controls(wrapper)).toEqual(usable)
  })

  it('0.3 秒內判斷出是封存：Park 沒有出現過停用的樣子', async () => {
    const wrapper = await watching()
    const dir = '2026-12-26-a'
    const state = ready({ openArchives: [{ dir, stage: 'uncommitted' }], archiveDirs: [dir] })
    gateway.getGitState.mockImplementation(() => new Promise(resolve => setTimeout(resolve, 200, state)))
    gateway.getArchivedDetail.mockResolvedValue({ ok: true, detail: { name: dir, artifacts: answer().detail.artifacts } })
    const disabled: string[] = []
    const observer = new MutationObserver(() => disabled.push(...[...document.querySelectorAll('header [aria-disabled="true"]')].map(label)))
    observer.observe(wrapper.element, { subtree: true, childList: true, attributes: true })
    onTestFinished(() => observer.disconnect())

    await vanish()
    expect(controls(wrapper)).toEqual(usable)
    await vi.advanceTimersByTimeAsync(200)
    expect(useDetailStore().source).toBe('archived')
    await vi.advanceTimersByTimeAsync(1000)

    expect([disabled, useChangesStore().vanishingName]).toEqual([[], null])
  })
})
