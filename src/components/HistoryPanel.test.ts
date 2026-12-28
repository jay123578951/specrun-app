// @vitest-environment jsdom
import type { GitFetchResult, GitGraph, GitGraphCommit, GitHistoryResult } from '../api/git/types'
import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { renderMarkdown } from '../markdown/render'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
import { useGitStore } from '../stores/git'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { useViewStore } from '../stores/view'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import ChangesPage from './ChangesPage.vue'
import { onDev, ready } from './git-fixture'
import { detail, graph, sha } from './history-fixture'
import HistoryPanel from './HistoryPanel.vue'

const gateway = vi.hoisted(() => ({
  getGitState: vi.fn(),
  getGitHistory: vi.fn(),
  getGitCommit: vi.fn(),
  fetchRemotes: vi.fn(),
  mergeBranch: vi.fn(),
  pushBranch: vi.fn(),
  listChanges: vi.fn(),
  listParked: vi.fn(),
  getChangeDetail: vi.fn(),
  getDiagnostics: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

const PUSH = { branch: 'dev', sha: 'a1', destination: { remote: 'origin', branch: 'dev', setUpstream: false } }

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

enableAutoUnmount(afterEach)

beforeAll(async () => {
  await renderMarkdown('warmup', {})
})

function history(overrides: Parameters<typeof graph>[0] = {}, fetchedAt: number | null = Date.now()): GitHistoryResult {
  return { kind: 'ready', graph: graph(overrides), fetchedAt }
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  vi.resetAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
  gateway.getDiagnostics.mockResolvedValue(null)
  gateway.getChangeDetail.mockResolvedValue({ ok: true, detail: { name: 'a', artifacts: [] } })
  gateway.getGitState.mockResolvedValue(ready())
  gateway.getGitHistory.mockResolvedValue(history())
  gateway.getGitCommit.mockResolvedValue({ kind: 'ready', commit: detail(3) })
  gateway.fetchRemotes.mockResolvedValue({ failures: [] })
})

async function panel() {
  const wrapper = mount(HistoryPanel, { props: { path: '/p' }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

async function escape() {
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await flushPromises()
}

function serveChanges(...names: string[]): void {
  const changes = names.map(name => ({ name, completedTasks: 1, totalTasks: 2, status: 'in-progress' as const, createdAt: null, summary: '', lastModified: 1 }))
  gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes })
  gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
}

async function settle() {
  await flushPromises()
  await new Promise(resolve => setTimeout(resolve))
  await flushPromises()
}

async function section(result = ready(), { changes = ['a'], stubs = {} }: { changes?: string[], stubs?: Record<string, boolean> } = {}) {
  gateway.getGitState.mockResolvedValue(result)
  serveChanges(...changes)
  const projects = useProjectsStore()
  projects.loaded = true
  projects.currentPath = '/p'
  projects.projects = [{ path: '/p', name: 'proj', current: true, temporary: false, badge: null }]
  await useGitStore().refresh('/p')
  useDetailStore()
  await useChangesStore().load()
  const wrapper = mount(ChangesPage, { attachTo: document.body, global: { stubs } })
  await settle()
  return wrapper
}

const body = () => new DOMWrapper(document.body)
const shown = () => body().find('[role="dialog"][aria-label="History"]')

describe('打開與收起 History', () => {
  it('打開時顯示 My branches 的樹狀圖', async () => {
    const wrapper = await section()

    await wrapper.get('[data-test="history"]').trigger('click')
    await flushPromises()

    expect(shown().get('h2').text()).toBe('History')
    expect(shown().get('[data-test="scope-mine"]').attributes('aria-pressed')).toBe('true')
    expect(shown().find('[data-test="branch-label"]').exists()).toBe(true)
  })

  it('再按一次或按關閉鈕收起，焦點回到 History', async () => {
    const wrapper = await section()
    const button = wrapper.get('[data-test="history"]')

    await button.trigger('click')
    await button.trigger('click')
    expect(shown().exists()).toBe(false)

    await button.trigger('click')
    await body().get('[data-test="close"]').trigger('click')
    expect(shown().exists()).toBe(false)
    expect(document.activeElement).toBe(button.element)
  })

  it('逐層收起：第一次收 commit 的內容，第二次收面板', async () => {
    const wrapper = await section()
    await wrapper.get('[data-test="history"]').trigger('click')
    await flushPromises()
    await body().get('[data-test="subject"]').trigger('click')
    await flushPromises()
    expect(shown().find('aside').exists()).toBe(true)

    await escape()
    expect(shown().find('aside').exists()).toBe(false)
    expect(shown().exists()).toBe(true)

    await escape()
    expect(shown().exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('[data-test="history"]').element)
  })

  it('settings 開著時 Esc 不收起面板', async () => {
    const wrapper = await panel()
    useSettingsStore().isOpen = true

    await escape()

    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('切換專案時收起，切回來也不重開，之後不再讀樹狀圖', async () => {
    const wrapper = await section()
    await wrapper.get('[data-test="history"]').trigger('click')
    await flushPromises()

    useProjectsStore().currentPath = '/other'
    await flushPromises()
    expect(shown().exists()).toBe(false)

    useProjectsStore().currentPath = '/p'
    await flushPromises()
    gateway.getGitHistory.mockClear()
    await useGitStore().refresh('/p')

    expect(shown().exists()).toBe(false)
    expect(gateway.getGitHistory).not.toHaveBeenCalled()
  })

  it('換到別頁時收起，回到 Changes 不重開', async () => {
    const wrapper = await section()
    await wrapper.get('[data-test="history"]').trigger('click')
    await flushPromises()

    useViewStore().show('specs')
    await flushPromises()
    expect(shown().exists()).toBe(false)
    wrapper.unmount()
    useViewStore().show('changes')
    mount(ChangesPage, { attachTo: document.body })
    await settle()

    expect(shown().exists()).toBe(false)
  })

  it('合併做到一半仍有 History', async () => {
    const wrapper = await section(onDev(0, 0, { operation: 'merge', conflicts: ['a'] }))

    expect(wrapper.find('[data-test="history"]').exists()).toBe(true)
  })

  it.each([
    ['沒有任何 commit', ready({ head: null, branches: [] })],
    ['不是 git repo', { kind: 'not-a-repo' } as const],
  ])('%s 沒有 History', async (_, result) => {
    const wrapper = await section(result)

    expect(wrapper.find('[data-test="branch"], [data-test="status"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="history"]').exists()).toBe(false)
  })
})

describe('讀取與 Fetch', () => {
  const text = (name: string) => shown().get(`[data-test="${name}"]`).text()

  it('讀取中與讀取失敗', async () => {
    let done!: (result: GitHistoryResult) => void
    gateway.getGitHistory.mockImplementationOnce(() => new Promise((resolve) => {
      done = resolve
    }))
    const wrapper = mount(HistoryPanel, { props: { path: '/p' }, attachTo: document.body })
    await flushPromises()
    expect(wrapper.text()).toContain('Loading…')

    done({ kind: 'read-failed', output: 'x' })
    await flushPromises()
    expect(wrapper.text()).toContain('Could not read git.')

    await wrapper.get('[data-test="read-retry"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="branch-label"]').exists()).toBe(true)
  })

  it('進行中不能再按，沒有新東西時寫 just now', async () => {
    let done!: (result: GitFetchResult) => void
    gateway.fetchRemotes.mockImplementation(() => new Promise((resolve) => {
      done = resolve
    }))
    gateway.getGitHistory.mockResolvedValue(history({}, Date.now() - 4 * 60_000))
    const wrapper = await panel()
    expect(wrapper.get('[data-test="fetched"]').text()).toBe('Fetched 4m ago')

    await wrapper.get('[data-test="fetch"]').trigger('click')
    expect(wrapper.text()).toContain('Fetching…')
    expect(wrapper.get('[data-test="fetch"]').attributes('aria-disabled')).toBe('true')
    await wrapper.get('[data-test="fetch"]').trigger('click')
    expect(gateway.fetchRemotes).toHaveBeenCalledTimes(1)

    done({ failures: [] })
    await flushPromises()
    expect(wrapper.get('[data-test="fetched"]').text()).toBe('Fetched just now')
  })

  it('時間每分鐘更新', async () => {
    vi.useFakeTimers()
    const wrapper = await panel()
    expect(wrapper.get('[data-test="fetched"]').text()).toBe('Fetched just now')

    await vi.advanceTimersByTimeAsync(60_000)

    expect(wrapper.get('[data-test="fetched"]').text()).toBe('Fetched 1m ago')
  })

  it('失敗寫出遠端，可看完整輸出、再試一次，成功後消失', async () => {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true
    }
    gateway.getGitHistory.mockResolvedValue(history({}, null))
    gateway.fetchRemotes.mockResolvedValueOnce({ failures: [{ remote: 'gitlab', output: 'fatal: nope' }] })
    await panel()

    expect(text('fetch-failure')).toContain('Could not fetch gitlab')
    await shown().get('[data-test="fetch-details"]').trigger('click')
    expect(body().get('dialog pre').text()).toBe('fatal: nope')

    await shown().get('[data-test="fetch-retry"]').trigger('click')
    await flushPromises()
    expect(shown().find('[data-test="fetch-failure"]').exists()).toBe(false)
    expect(text('fetched')).toBe('Fetched just now')
  })

  it('沒有遠端時沒有按鈕與時間', async () => {
    gateway.getGitHistory.mockResolvedValue(history({ remotes: [] }))
    await panel()

    expect(shown().find('[data-test="fetch"]').exists()).toBe(false)
    expect(shown().find('[data-test="fetched"]').exists()).toBe(false)
  })

  it('按上一筆時展開收著的那一筆並換成它的內容', async () => {
    gateway.getGitHistory.mockResolvedValue({ kind: 'ready', graph: graph({}, 5), fetchedAt: Date.now() })
    gateway.getGitCommit.mockImplementation((_: string, id: string) => Promise.resolve({ kind: 'ready', commit: detail(Number(id)) }))
    const wrapper = await panel()
    await wrapper.get('[data-test="subject"]').trigger('click')
    await flushPromises()

    await wrapper.get('[data-test="parent"]').trigger('click')
    await flushPromises()

    expect(wrapper.find(`[data-row="${sha(4)}"]`).attributes('data-selected')).toBe('true')
    expect(wrapper.get('[data-test="commit-subject"]').text()).toBe('feat: commit 4')
  })
})

function commits(...list: [n: number, ...parents: number[]][]): GitGraphCommit[] {
  return list.map(([n, ...parents], index) => ({ sha: sha(n), parents: parents.map(sha), committedAt: Date.now() - index * 60_000, author: 'amy', subject: `commit ${n}` }))
}

function chain(from: number): [number, ...number[]][] {
  return Array.from({ length: from }, (_, index): [number, ...number[]] => from - index > 1 ? [from - index, from - index - 1] : [1])
}

const local = (name: string, n: number, upstream: string | null = null) => ({ name, sha: sha(n), kind: 'local' as const, upstream })
const remote = (name: string, n: number) => ({ name, sha: sha(n), kind: 'remote' as const, upstream: null })

function serve(parts: Partial<GitGraph>, fetchedAt: number | null = Date.now()): void {
  gateway.getGitHistory.mockResolvedValue({ kind: 'ready', graph: graph(parts), fetchedAt })
}

const rows = () => shown().findAll('[data-row]').map(row => row.attributes('data-row'))
const gaps = () => shown().findAll('[data-test="gap"] button').map(gap => gap.text())
const names = () => shown().findAll('[data-test="branch-label"]').map(label => label.text())
const list = () => shown().get('[data-row]').element.parentElement as HTMLElement
async function click(selector: string) {
  await shown().get(selector).trigger('click')
  await flushPromises()
}

describe('打開與收起 History：規格補充', () => {
  async function opened(result = ready()) {
    const wrapper = await section(result)
    await wrapper.get('[data-test="history"]').trigger('click')
    await flushPromises()
    return wrapper
  }

  it('面板掛在 body、不是蓋住整頁的 dialog，點面板外面不收起', async () => {
    const wrapper = await opened()

    expect(wrapper.element.contains(shown().element)).toBe(false)
    expect(shown().element.tagName).not.toBe('DIALOG')
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    document.body.click()
    await flushPromises()
    expect(shown().exists()).toBe(true)
  })

  it('焦點在面板裡時再按一次 History：收起，焦點回到按鈕', async () => {
    const wrapper = await opened()
    expect(shown().element.contains(document.activeElement)).toBe(true)
    const button = wrapper.get('[data-test="history"]')

    await button.trigger('click')

    expect(shown().exists()).toBe(false)
    expect(document.activeElement).toBe(button.element)
  })

  it('沒有動作按鈕時仍有 History', async () => {
    const wrapper = await section(onDev(0, 0))

    expect(wrapper.find('[data-test="actions"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="history"]').exists()).toBe(true)
  })

  it('衝突只有 Copy 時打得開', async () => {
    const wrapper = await opened(onDev(0, 0, { operation: 'merge', conflicts: ['a'] }))

    expect(wrapper.get('[data-test="blocked-copy"]').text()).toBe('Copy')
    expect(shown().exists()).toBe(true)
  })

  it('面板拿走 Esc，背後掛在 document 上的選單收不到', async () => {
    await opened()
    const behind = vi.fn()
    document.addEventListener('keydown', behind)

    await escape()
    document.removeEventListener('keydown', behind)

    expect(behind).not.toHaveBeenCalled()
  })

  it('焦點在 dialog 裡時 Esc 不收起面板', async () => {
    const wrapper = await panel()
    const dialog = document.body.appendChild(document.createElement('dialog'))
    const inside = dialog.appendChild(document.createElement('button'))

    inside.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))

    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('換專案後，前一個專案晚回來的樹狀圖不寫進現在的畫面', async () => {
    let late!: (result: GitHistoryResult) => void
    gateway.getGitHistory.mockImplementation((path: string) => path === '/p'
      ? new Promise<GitHistoryResult>((resolve) => {
          late = resolve
        })
      : Promise.resolve(history({ branches: [local('other-branch', 3)], branch: 'other-branch' })))
    const first = await panel()
    first.unmount()
    mount(HistoryPanel, { props: { path: '/other' }, attachTo: document.body })
    await flushPromises()

    late(history({ branches: [local('stale-branch', 3)], branch: 'stale-branch' }))
    await flushPromises()

    expect(names()).toEqual(['other-branch'])
  })
})

describe('history 只能看', () => {
  it('切換、展開、點開、關閉都不呼叫會改 repo 的動作，也沒有那些按鈕', async () => {
    serve({ commits: commits(...chain(5)), branches: [local('jay', 5)], head: sha(5) })
    const wrapper = await panel()

    await click('[data-test="scope-all"]')
    await click('[data-test="gap"] button')
    await click('[data-test="subject"]')

    const actions = shown().findAll('button').map(button => `${button.text()} ${button.attributes('aria-label') ?? ''}`)
    expect(actions.filter(action => /merge|checkout|switch|create|delete|push/i.test(action))).toEqual([])
    wrapper.unmount()
    expect(gateway.mergeBranch).not.toHaveBeenCalled()
    expect(gateway.pushBranch).not.toHaveBeenCalled()
    expect(gateway.fetchRemotes).not.toHaveBeenCalled()
  })
})

describe('中間的 commit 與兩種看法', () => {
  it('按下 81 commits：出現 20 筆的訊息、編號與時間，下方是剩下的數量', async () => {
    serve({ commits: commits(...chain(83)), branches: [local('jay', 83), local('main', 1)], head: sha(83) })
    await panel()
    expect(gaps()).toEqual(['81 commits'])
    expect(rows()).toEqual([sha(83), sha(1)])

    await click('[data-test="gap"] button')

    const opened = shown().findAll('[data-row]').slice(1, -1)
    expect(opened).toHaveLength(20)
    opened.forEach((row, index) => {
      const n = 82 - index
      expect(row.get('[data-test="subject"]').text()).toBe(`commit ${n}`)
      expect(row.get('[data-copy-sha]').text()).toBe(sha(n).slice(0, 7))
      expect(row.get('time').text()).toMatch(/ago|just now/)
    })
    expect(gaps()).toEqual(['61 commits'])
  })

  it('3 commits 含 1 筆合併進來的：3 筆都出現，沒有剩下的那一行', async () => {
    serve({ commits: commits([5, 4], [4, 3, 2], [3, 1], [2, 1], [1]), branches: [local('jay', 5), local('main', 1)], head: sha(5) })
    await panel()
    expect(gaps()).toEqual(['3 commits'])

    await click('[data-test="gap"] button')

    expect(rows()).toEqual([5, 4, 3, 2, 1].map(sha))
    expect(gaps()).toEqual([])
  })

  it('合併進來的分支有自己一格時，它的 commit 不算在合併那一格下面', async () => {
    serve({ commits: commits([6, 5, 3], [5, 4], [4, 1], [3, 2], [2, 1], [1]), branches: [local('jay', 6), local('side', 3), local('main', 1)], head: sha(6) })
    await panel()

    expect(rows()).toEqual([6, 3, 1].map(sha))
    expect(gaps()).toEqual(['2 commits', '1 commit'])
  })

  it('展開兩處後按 Fold commits 兩處都收回', async () => {
    serve({ commits: commits(...chain(7)), branches: [local('jay', 7), local('dev', 4), local('main', 1)], head: sha(7) })
    await panel()
    await click('[data-test="gap"] button')
    await click('[data-test="gap"] button')
    expect(rows()).toHaveLength(7)

    await click('[data-test="fold"]')

    expect(rows()).toEqual([7, 4, 1].map(sha))
    expect(gaps()).toEqual(['2 commits', '2 commits'])
    expect(shown().find('[data-test="fold"]').exists()).toBe(false)
  })

  it('展開後換到 All：捲回最上面，展開的部分仍在', async () => {
    serve({ commits: commits(...chain(4)), branches: [local('jay', 4), local('main', 1)], head: sha(4) })
    await panel()
    await click('[data-test="gap"] button')
    list().scrollTop = 200

    await click('[data-test="scope-all"]')

    expect(list().scrollTop).toBe(0)
    expect(rows()).toHaveLength(4)
  })

  it('用鍵盤展開與收回後，焦點留在面板裡，上下鍵不傳到後面', async () => {
    serve({ commits: commits(...chain(4)), branches: [local('jay', 4), local('main', 1)], head: sha(4) })
    await panel()
    const behind = vi.fn()
    window.addEventListener('keydown', behind)

    for (const selector of ['[data-test="gap"] button', '[data-test="fold"]']) {
      ;(shown().get(selector).element as HTMLElement).focus()
      await click(selector)
      expect(shown().element.contains(document.activeElement)).toBe(true)
    }
    for (const key of ['ArrowUp', 'ArrowDown'])
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    window.removeEventListener('keydown', behind)

    expect(behind).not.toHaveBeenCalled()
  })

  it('每次打開都是 My branches', async () => {
    const first = await panel()
    await click('[data-test="scope-all"]')
    first.unmount()

    await panel()

    expect(shown().get('[data-test="scope-mine"]').attributes('aria-pressed')).toBe('true')
    expect(shown().get('[data-test="scope-all"]').attributes('aria-pressed')).toBe('false')
  })

  it('本地比遠端新：兩格，中間 1 commit', async () => {
    serve({ commits: commits(...chain(3)), branches: [local('dev', 3, 'origin/dev'), remote('origin/dev', 1)], branch: 'dev', head: sha(3) })
    await panel()

    expect(names()).toEqual(['dev', 'origin/dev'])
    expect(gaps()).toEqual(['1 commit'])
  })

  it('all 旁邊寫 3，停留時列出是哪三條、各幾個新的', async () => {
    serve({
      commits: commits([7, 6], [6, 1], [5, 1], [4, 3], [3, 2], [2, 1], [1]),
      branches: [local('jay', 1), remote('origin/a', 7), remote('origin/b', 5), remote('origin/c', 4)],
      head: sha(1),
    })
    await panel()
    const all = shown().get('[data-test="scope-all"]')

    expect(all.get('b').text()).toBe('3')
    expect(all.attributes('title')!.split('\n')).toEqual(['origin/a: 2 new commits', 'origin/b: 1 new commit', 'origin/c: 3 new commits'])
  })

  it('50 條分支按 All 每一條都畫出來', async () => {
    const others = Array.from({ length: 49 }, (_, n) => n + 2)
    serve({
      commits: commits(...others.map((n): [number, ...number[]] => [n, 1]), [1]),
      branches: [local('jay', 1), ...others.map(n => remote(`origin/b${n}`, n))],
      head: sha(1),
    })
    await panel()
    expect(names()).toEqual(['jay'])

    await click('[data-test="scope-all"]')

    expect(names().toSorted()).toEqual(['jay', ...others.map(n => `origin/b${n}`)].toSorted())
  })

  it('面板窄時線佔的寬度縮小', async () => {
    let resize!: () => void
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) {
        resize = callback
      }

      observe() {}
      disconnect() {}
    })
    const others = Array.from({ length: 30 }, (_, n) => n + 2)
    serve({
      commits: commits(...others.map((n): [number, ...number[]] => [n, 1]), [1]),
      branches: [local('jay', 1), ...others.map(n => remote(`origin/b${n}`, n))],
      head: sha(1),
    })
    await panel()
    await click('[data-test="scope-all"]')
    const width = () => Number(shown().get('[data-row] svg').attributes('width'))
    const wide = width()

    Object.defineProperty(list(), 'clientWidth', { value: 330, configurable: true })
    resize()
    await flushPromises()

    expect(width()).toBeLessThan(wide / 3)
  })
})

describe('看一筆 commit：跟樹狀圖的互動', () => {
  beforeEach(() => {
    gateway.getGitCommit.mockImplementation((_: string, id: string) => Promise.resolve({ kind: 'ready', commit: detail(Number(id)) }))
  })

  const selected = () => shown().findAll('[data-selected]').map(row => row.attributes('data-row'))
  const subject = () => shown().get('[data-test="commit-subject"]').text()

  it('那一格為選中的底色，再按同一筆收起', async () => {
    await panel()

    await click('[data-test="subject"]')
    expect(selected()).toEqual([sha(3)])
    const row = shown().get(`[data-row="${sha(3)}"]`).element
    const background = async () => resolve(await generate(classesIn(row)), row)['background-color'] ?? ''
    expect(await background()).toContain('var(--sr-commit-selected)')

    await click('[data-test="subject"]')
    expect(selected()).toEqual([])
    expect(await background()).not.toContain('var(--sr-commit-selected)')
    expect(shown().find('aside').exists()).toBe(false)
  })

  function measure() {
    return vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return { top: this.hasAttribute('data-row') ? 500 : 0 } as DOMRect
    })
  }

  it('上一筆收著時展開它並捲過去', async () => {
    serve({ commits: commits(...chain(5)), branches: [local('jay', 5)], head: sha(5) })
    await panel()
    await click('[data-test="subject"]')
    expect(rows()).toEqual([sha(5)])
    const rect = measure()

    await click('[data-test="parent"]')
    rect.mockRestore()

    expect(rows()).toContain(sha(4))
    expect(list().scrollTop).toBe(500)
    expect(subject()).toBe('feat: commit 4')
  })

  it('my branches 走不到上一筆時切到 All 再捲過去', async () => {
    serve({ commits: commits([3, 1], [2, 1], [1]), branches: [local('jay', 3), remote('origin/x', 2)], head: sha(3) })
    gateway.getGitCommit.mockResolvedValue({ kind: 'ready', commit: detail(3, { parents: [sha(1), sha(2)] }) })
    await panel()
    await click('[data-test="subject"]')
    const rect = measure()

    await shown().findAll('[data-test="parent"]')[1]!.trigger('click')
    await flushPromises()
    rect.mockRestore()

    expect(shown().get('[data-test="scope-all"]').attributes('aria-pressed')).toBe('true')
    expect(rows()).toContain(sha(2))
    expect(list().scrollTop).toBe(500)
  })

  it('上一筆超出讀到的範圍：只換右側內容', async () => {
    serve({ commits: commits([3, 2]), branches: [local('jay', 3)], head: sha(3) })
    await panel()
    await click('[data-test="subject"]')

    await click('[data-test="parent"]')

    expect(subject()).toBe('feat: commit 2')
    expect(rows()).toEqual([sha(3)])
    expect(shown().get('[data-test="scope-mine"]').attributes('aria-pressed')).toBe('true')
  })

  it('讀不到這筆時樹狀圖照常可用', async () => {
    gateway.getGitCommit.mockResolvedValue({ kind: 'read-failed', output: 'bad object' })
    serve({ commits: commits(...chain(3)), branches: [local('jay', 3)], head: sha(3) })
    await panel()

    await click('[data-test="subject"]')
    expect(shown().text()).toContain('Could not read this commit.')
    await click('[data-test="gap"] button')

    expect(rows()).toHaveLength(3)
  })
})

describe('自動與手動 Fetch', () => {
  const hoursAgo = (hours: number) => Date.now() - hours * 3_600_000
  const fetched = () => shown().get('[data-test="fetched"]').text()

  function held() {
    let done!: (result: GitFetchResult) => void
    gateway.fetchRemotes.mockImplementation(() => new Promise((resolve) => {
      done = resolve
    }))
    return (result: GitFetchResult = { failures: [] }) => done(result)
  }

  it('4 分鐘前拿過：不連遠端', async () => {
    serve({}, Date.now() - 4 * 60_000)

    await panel()

    expect(gateway.fetchRemotes).not.toHaveBeenCalled()
    expect(fetched()).toBe('Fetched 4m ago')
  })

  it('2 小時前拿過：先顯示現有內容與 Fetching…，完成後寫 just now', async () => {
    const done = held()
    serve({}, hoursAgo(2))
    await panel()
    expect(names()).toEqual(['jay'])
    expect(shown().text()).toContain('Fetching…')

    done()
    await flushPromises()

    expect(fetched()).toBe('Fetched just now')
  })

  it('連續開關五次只自動拿一次', async () => {
    serve({}, null)

    for (let i = 0; i < 5; i++)
      (await panel()).unmount()

    expect(gateway.fetchRemotes).toHaveBeenCalledTimes(1)
  })

  it('自動拿失敗後重開：不重試，仍寫著沒拿到', async () => {
    serve({}, null)
    gateway.fetchRemotes.mockResolvedValue({ failures: [{ remote: 'origin', output: 'offline' }] })
    ;(await panel()).unmount()

    await panel()

    expect(gateway.fetchRemotes).toHaveBeenCalledTimes(1)
    expect(shown().get('[data-test="fetch-failure"]').text()).toContain('Could not fetch origin')
    expect(shown().find('[data-test="fetched"]').exists()).toBe(false)
    expect(names()).toEqual(['jay'])
  })

  it('途中關掉面板：完成後 Git 區更新', async () => {
    const done = held()
    serve({}, hoursAgo(2))
    const wrapper = await section()
    await wrapper.get('[data-test="history"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-test="history"]').trigger('click')
    gateway.getGitState.mockResolvedValue(onDev(0, 4))
    gateway.getGitState.mockClear()

    done()
    await flushPromises()

    expect(gateway.getGitState).toHaveBeenCalled()
    expect(wrapper.get('[data-test="branch"]').text()).toBe('dev')
  })

  it('面板沒打開不自動拿', async () => {
    serve({}, null)

    await section()
    await useGitStore().refresh('/p')

    expect(gateway.fetchRemotes).not.toHaveBeenCalled()
  })

  it('有新的：補上新分支，捲動位置與展開的部分不變', async () => {
    serve({ commits: commits(...chain(4)), branches: [local('jay', 4), local('main', 1)], head: sha(4) })
    await panel()
    await click('[data-test="gap"] button')
    const box = list()
    box.scrollTop = 120
    serve({ commits: commits([5, 4], ...chain(4)), branches: [local('jay', 4, 'origin/jay'), local('main', 1), remote('origin/jay', 5)], head: sha(4) })

    await click('[data-test="fetch"]')

    expect(names()).toEqual(['origin/jay', 'jay', 'main'])
    expect(rows()).toEqual([5, 4, 3, 2, 1].map(sha))
    expect(list()).toBe(box)
    expect(box.scrollTop).toBe(120)
  })

  it('沒有新的：樹狀圖的元素原封不動', async () => {
    await panel()
    const row = shown().get('[data-row]').element

    await click('[data-test="fetch"]')

    expect(shown().get('[data-row]').element).toBe(row)
    expect(fetched()).toBe('Fetched just now')
  })

  it('不知道上次時間時只有按鈕', async () => {
    gateway.fetchRemotes.mockImplementation(() => Promise.resolve({ failures: [{ remote: null, output: 'x' }] }))
    serve({}, null)
    await panel()

    expect(shown().find('[data-test="fetch"]').exists()).toBe(true)
    expect(shown().find('[data-test="fetched"]').exists()).toBe(false)
    expect(shown().get('[data-test="fetch-failure"]').text()).toMatch(/^Could not fetch\s*Show details/)
  })

  it('失敗訊息用錯誤的紅色，並有圖示與文字', async () => {
    gateway.fetchRemotes.mockResolvedValue({ failures: [{ remote: 'origin', output: 'offline' }] })
    serve({}, null)
    await panel()
    const failure = shown().get('[data-test="fetch-failure"]')
    const icon = failure.get('[aria-hidden="true"]').element
    const css = await generate(classesIn(failure.element))

    expect(resolve(css, failure.element).color).toContain('var(--sr-error)')
    expect(resolve(css, icon).color).toBe('inherit')
    expect(failure.text()).toContain('Could not fetch origin')
  })

  it('推送進行中 Fetch 不能按', async () => {
    gateway.pushBranch.mockImplementation(() => new Promise(() => {}))
    gateway.getGitState.mockResolvedValue(onDev())
    await useGitStore().refresh('/p')
    await panel()
    void useGitStore().push('/p', PUSH)
    await flushPromises()

    await click('[data-test="fetch"]')

    expect(shown().get('[data-test="fetch"]').attributes('aria-disabled')).toBe('true')
    expect(gateway.fetchRemotes).not.toHaveBeenCalled()
  })

  it('兩個遠端各自失敗：列出兩個名稱，Show details 每段前面有遠端名稱，不跳提示、Git 區的按鈕不變', async () => {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true
    }
    serve({ remotes: ['gitlab', 'origin'] }, null)
    gateway.fetchRemotes.mockResolvedValue({ failures: [{ remote: 'gitlab', output: 'fatal: one' }, { remote: 'origin', output: 'fatal: two' }] })
    const wrapper = await section()
    const before = wrapper.get('[data-test="actions"]').text()
    await wrapper.get('[data-test="history"]').trigger('click')
    await flushPromises()

    expect(shown().get('[data-test="fetch-failure"]').text()).toContain('Could not fetch gitlab, origin')
    await click('[data-test="fetch-details"]')

    expect(body().get('dialog pre').text()).toBe('gitlab\nfatal: one\n\norigin\nfatal: two')
    expect(useChangesStore().toasts).toEqual([])
    expect(wrapper.get('[data-test="actions"]').text()).toBe(before)
  })
})

describe('面板的更新與讀取失敗', () => {
  it('在別處合併並刪掉分支後重讀：分支消失、dev 移到新位置', async () => {
    serve({ commits: commits([2, 1], [1]), branches: [local('dev', 1), local('feat/x', 2)], branch: 'dev', head: sha(1) })
    await panel()
    expect(names()).toEqual(['feat/x', 'dev'])
    serve({ commits: commits([2, 1], [1]), branches: [local('dev', 2)], branch: 'dev', head: sha(2) })

    await useGitStore().refresh('/p')
    await flushPromises()

    expect(names()).toEqual(['dev'])
    expect(shown().get(`[data-row="${sha(2)}"] [data-test="branch-label"]`).text()).toBe('dev')
  })

  it('正在看的 commit 不見了：右側內容留到使用者關閉', async () => {
    await panel()
    await click('[data-test="subject"]')
    serve({ commits: commits([9]), branches: [local('jay', 9)], head: sha(9) })

    await useGitStore().refresh('/p')
    await flushPromises()

    expect(rows()).toEqual([sha(9)])
    expect(shown().get('[data-test="commit-subject"]').text()).toBe('feat: commit 3')
    await click('[data-test="close-commit"]')
    expect(shown().find('aside').exists()).toBe(false)
  })

  it('讀取失敗但有先前的內容時，保留樹狀圖', async () => {
    await panel()
    gateway.getGitHistory.mockResolvedValue({ kind: 'read-failed', output: 'x' })

    await useGitStore().refresh('/p')
    await flushPromises()

    expect(names()).toEqual(['jay'])
    expect(shown().text()).not.toContain('Could not read git.')
  })
})

describe('右欄移除後的面板', () => {
  async function openedWithoutChange() {
    useViewStore().toggleDetails()
    serve({ commits: commits(...chain(4)), branches: [local('jay', 4), local('main', 1)], head: sha(4) })
    const wrapper = await section(ready(), { changes: [] })
    await wrapper.get('[data-test="history"]').trigger('click')
    await flushPromises()
    return wrapper
  }

  async function addChange() {
    serveChanges('new-change')
    await useChangesStore().load()
    await settle()
  }

  const details = () => document.querySelector('[data-details-button]')

  it('多出一筆 change：面板仍在，展開的部分、看法、正在看的 commit 都維持', async () => {
    const wrapper = await openedWithoutChange()
    await click('[data-test="scope-all"]')
    await click('[data-test="gap"] button')
    await click('[data-test="subject"]')
    const element = shown().element
    const before = rows()

    await addChange()

    expect(wrapper.find('[data-test="history"]').exists()).toBe(false)
    expect(details()).not.toBeNull()
    expect(shown().element).toBe(element)
    expect(rows()).toEqual(before)
    expect(before).toHaveLength(4)
    expect(shown().get('[data-test="scope-all"]').attributes('aria-pressed')).toBe('true')
    expect(shown().get('[data-test="commit-subject"]').text()).toBe('feat: commit 3')
    gateway.getGitHistory.mockClear()
    await useGitStore().refresh('/p')
    expect(gateway.getGitHistory).toHaveBeenCalled()
  })

  it('收起時 History 按鈕不在畫面上：焦點去 Details', async () => {
    await openedWithoutChange()
    await addChange()

    await click('[data-test="close"]')

    expect(shown().exists()).toBe(false)
    expect(document.activeElement).toBe(details())
  })

  it('history 與 Details 按鈕都不在：焦點去主區', async () => {
    const wrapper = await openedWithoutChange()
    gateway.getGitState.mockResolvedValue({ kind: 'not-a-repo' })
    await useGitStore().refresh('/p')
    await settle()
    expect(wrapper.find('[data-test="history"]').exists()).toBe(false)
    expect(details()).toBeNull()

    await escape()

    expect(shown().exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.element)
  })
})

describe('收起後馬上再打開', () => {
  it('舊面板還在淡出時重開，新面板之後仍跟著 refresh 重讀', async () => {
    const wrapper = await section(ready(), { stubs: { transition: false } })
    const button = wrapper.get('[data-test="history"]')
    const panels = () => document.querySelectorAll('[role="dialog"][aria-label="History"]')
    await button.trigger('click')
    await flushPromises()
    const first = panels()[0]!

    await button.trigger('click')
    await nextTick()
    expect(first.isConnected).toBe(true)
    expect(first.className).toContain('leave')
    await button.trigger('click')
    await new Promise(resolve => setTimeout(resolve, 250))
    await flushPromises()

    expect(panels()).toHaveLength(1)
    expect(panels()[0]).not.toBe(first)
    gateway.getGitHistory.mockResolvedValue(history({ branches: [local('after-reopen', 3)], branch: 'after-reopen' }))
    await useGitStore().refresh('/p')
    await flushPromises()
    expect([...panels()[0]!.querySelectorAll('[data-test="branch-label"]')].map(each => each.textContent!.trim())).toEqual(['after-reopen'])
  })
})

describe('fold commits', () => {
  it('在 All 展開別人的 commit 後切回 My branches：畫面上沒有展開的列就沒有按鈕', async () => {
    serve({ commits: commits([5, 4], [4, 3], [3, 1], [2, 1], [1]), branches: [local('jay', 2), remote('origin/amy', 5)], head: sha(2) })
    await panel()
    await click('[data-test="scope-all"]')
    await shown().findAll('[data-test="gap"] button')[0]!.trigger('click')
    await flushPromises()
    expect(rows()).toEqual(expect.arrayContaining([sha(4), sha(3)]))
    expect(shown().find('[data-test="fold"]').exists()).toBe(true)

    await click('[data-test="scope-mine"]')

    expect(rows()).not.toContain(sha(4))
    expect(shown().find('[data-test="fold"]').exists()).toBe(false)
    await click('[data-test="scope-all"]')
    expect(shown().find('[data-test="fold"]').exists()).toBe(true)
  })
})
