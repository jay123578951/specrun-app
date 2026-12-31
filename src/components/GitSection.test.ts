// @vitest-environment jsdom
import type { GitActionResult, GitFailure, GitStateResult } from '../api/git/types'
import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useChangesStore } from '../stores/changes'
import { useCommitStore } from '../stores/commit'
import { useGitStore } from '../stores/git'
import { useProjectsStore } from '../stores/projects'
import { useViewStore } from '../stores/view'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import { branch, onDev, ready, uncommitted, upstream } from './git-fixture'
import GitSection from './GitSection.vue'

const gateway = vi.hoisted(() => ({
  getGitState: vi.fn(),
  mergeBranch: vi.fn(),
  pushBranch: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
})

const writeText = vi.fn()

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  vi.resetAllMocks()
  writeText.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})

async function open(result: GitStateResult) {
  gateway.getGitState.mockResolvedValue(result)
  await useGitStore().refresh('/p')
  const wrapper = mount(GitSection, { props: { path: '/p' }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

const body = () => new DOMWrapper(document.body)
type Wrapper = Awaited<ReturnType<typeof open>>
const status = (wrapper: Wrapper) => wrapper.findAll('[data-test="status"] p').map(line => line.text())
const buttons = (wrapper: Wrapper) => wrapper.findAll('[data-test="actions"] button').map(button => button.text())
const mergeButton = (wrapper: Wrapper) => wrapper.find('[data-test="merge"]')
const pushButton = (wrapper: Wrapper) => wrapper.find('[data-test="push"]')
const blockedCopy = (wrapper: Wrapper) => wrapper.find('[data-test="blocked-copy"]')
const failureCopy = (wrapper: Wrapper) => wrapper.find('[data-test="failure-copy"]')

function pushFails(failure: Partial<GitFailure> = {}): void {
  gateway.pushBranch.mockResolvedValue({ ok: false, failure: { action: 'push', reason: 'The remote has new commits.', output: 'git says no', ...failure } })
}

async function press(wrapper: Wrapper, selector: string) {
  const button = wrapper.get<HTMLElement>(selector)
  button.element.focus()
  await button.trigger('click')
  await flushPromises()
}

async function confirmPush(wrapper: Wrapper) {
  await press(wrapper, '[data-test="push"]')
  document.querySelector<HTMLButtonElement>('dialog [data-test="confirm"]')!.click()
  await flushPromises()
}

async function failPush(failure: Partial<GitFailure> = {}) {
  const wrapper = await open(onDev())
  pushFails(failure)
  await confirmPush(wrapper)
  return wrapper
}

function pendingRead() {
  let done!: (result: GitStateResult) => void
  gateway.getGitState.mockReturnValue(new Promise<GitStateResult>(resolve => (done = resolve)))
  return (result: GitStateResult) => done(result)
}

const request = { branch: 'feat/x', head: 'abcdef1234', target: 'dev', targetSha: 'dev-sha', deleteBranch: true }

describe('git 區的內容', () => {
  it('沒推過的分支顯示名稱、狀態，Merge 與 Push 排成一排且外觀相同', async () => {
    const wrapper = await open(ready({ branches: [branch('dev', { upstream: upstream('dev') }), branch('feat/x', { unpushedCount: 2 })] }))

    expect(wrapper.get('[data-test="branch"]').text()).toBe('feat/x')
    expect(status(wrapper)).toEqual(['2 committed'])
    expect(buttons(wrapper)).toEqual(['Merge', 'Push'])
    expect(mergeButton(wrapper).classes()).toEqual(pushButton(wrapper).classes())
    expect(mergeButton(wrapper).classes()).not.toContain('btn-primary')
  })

  it('狀態一種一行', async () => {
    const wrapper = await open(onDev(2, 4, { uncommittedCount: 3 }))

    expect(status(wrapper)).toEqual(['3 uncommitted', '2 committed', '4 new commits on origin/dev'])
  })

  it('兩邊各有新的 commit 時 Push 照樣出現，按下真的推送', async () => {
    const wrapper = await open(onDev(2, 4))
    gateway.pushBranch.mockResolvedValue({ ok: true })

    await confirmPush(wrapper)

    expect(gateway.pushBranch).toHaveBeenCalledTimes(1)
    expect(writeText).not.toHaveBeenCalled()
  })

  it('沒有做得了的動作時沒有按鈕，也不留那一排', async () => {
    const wrapper = await open(onDev(0))

    expect(status(wrapper)).toEqual(['Everything is committed and pushed'])
    expect(wrapper.find('[data-test="actions"]').exists()).toBe(false)
  })

  it('只有一條分支、沒推過時只有 Push', async () => {
    const wrapper = await open(ready({ branches: [branch('feat/x', { unpushedCount: 1 })], mergeTarget: null }))

    expect(buttons(wrapper)).toEqual(['Push'])
  })

  it('沒有遠端時只有 Merge', async () => {
    const wrapper = await open(ready({ remotes: [], branches: [branch('trunk'), branch('feat/x')], mergeTarget: null }))

    expect(buttons(wrapper)).toEqual(['Merge'])
  })

  it('剛開的分支寫 Nothing to commit，只有 Merge', async () => {
    const wrapper = await open(ready({ branches: [branch('dev', { upstream: upstream('dev') }), branch('feat/x', { unpushedCount: 0 })] }))

    expect(status(wrapper)).toEqual(['Nothing to commit'])
    expect(buttons(wrapper)).toEqual(['Merge'])
  })

  it('只有遠端有新 commit 時寫出數字，沒有 Push', async () => {
    const wrapper = await open(onDev(0, 4))

    expect(status(wrapper)).toEqual(['4 new commits on origin/dev'])
    expect(pushButton(wrapper).exists()).toBe(false)
  })

  it('滑鼠停在 Push 上沒有說明', async () => {
    const wrapper = await open(onDev())

    expect(pushButton(wrapper).attributes('title')).toBeUndefined()
  })

  it('目的地名稱不同時狀態寫出', async () => {
    const wrapper = await open(ready({ branch: 'team-dev', branches: [branch('team-dev', { upstream: upstream('dev', 1) })] }))

    expect(status(wrapper)).toEqual(['1 committed', 'Pushes to origin/dev'])
  })

  it('合併按鈕不寫目標的名稱', async () => {
    const wrapper = await open(ready())

    expect(mergeButton(wrapper).text()).toBe('Merge')
    expect(mergeButton(wrapper).attributes('title')).toBeUndefined()
  })

  it('沒推過的分支在彈窗確認後推送，彈窗隨即關閉', async () => {
    const wrapper = await open(ready())
    gateway.pushBranch.mockResolvedValue({ ok: true })

    await confirmPush(wrapper)

    expect(gateway.pushBranch).toHaveBeenCalledExactlyOnceWith('/p', { branch: 'feat/x', sha: 'feat/x-sha', destination: { remote: 'origin', branch: 'feat/x', setUpstream: true } })
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('推過的分支有 Merge 與 Push，推完只剩 Merge，焦點留在 Git 區', async () => {
    const pushed = (ahead: number) => ready({ branches: [branch('dev', { upstream: upstream('dev') }), branch('feat/x', { upstream: upstream('feat/x', ahead) })] })
    const wrapper = await open(pushed(1))
    expect(buttons(wrapper)).toEqual(['Merge', 'Push'])
    gateway.pushBranch.mockImplementation(async () => {
      gateway.getGitState.mockResolvedValue(pushed(0))
      return { ok: true }
    })

    await confirmPush(wrapper)

    expect(buttons(wrapper)).toEqual(['Merge'])
    expect(document.activeElement).toBe(wrapper.element)
    expect(gateway.mergeBranch).not.toHaveBeenCalled()
    expect(wrapper.find('dialog').exists()).toBe(false)
  })

  it('按鈕全部消失後焦點留在 Git 區', async () => {
    const wrapper = await open(onDev())
    gateway.pushBranch.mockImplementation(async () => {
      gateway.getGitState.mockResolvedValue(onDev(0))
      return { ok: true }
    })

    await confirmPush(wrapper)

    expect(wrapper.find('[data-test="actions"]').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.element)
  })

  it('按下 Merge 後讀取期間顯示進行中，再按不重讀，讀完打開彈窗，取消後焦點回到 Merge', async () => {
    const wrapper = await open(ready())
    const done = pendingRead()
    const reads = gateway.getGitState.mock.calls.length

    await press(wrapper, '[data-test="merge"]')
    await press(wrapper, '[data-test="merge"]')

    expect(mergeButton(wrapper).attributes('aria-busy')).toBe('true')
    expect(mergeButton(wrapper).find('.animate-spin').exists()).toBe(true)
    expect(mergeButton(wrapper).text()).toBe('Merge')
    expect(pushButton(wrapper).find('.animate-spin').exists()).toBe(false)
    expect(document.querySelector('dialog')).toBeNull()
    expect(gateway.getGitState).toHaveBeenCalledTimes(reads + 1)

    done(ready())
    await flushPromises()

    expect(mergeButton(wrapper).attributes('aria-busy')).toBeUndefined()
    expect(mergeButton(wrapper).find('.animate-spin').exists()).toBe(false)
    await body().get('dialog [data-test="cancel"]').trigger('click')
    expect(document.activeElement).toBe(mergeButton(wrapper).element)
  })

  it('先後按 Merge 與 Push 只開後按的', async () => {
    const wrapper = await open(ready())
    const done = pendingRead()
    await press(wrapper, '[data-test="merge"]')

    await press(wrapper, '[data-test="push"]')
    expect(mergeButton(wrapper).attributes('aria-busy')).toBeUndefined()
    expect(pushButton(wrapper).attributes('aria-busy')).toBe('true')
    done(ready())
    await flushPromises()

    expect(document.querySelectorAll('dialog')).toHaveLength(1)
    expect(body().get('dialog h2').text()).toBe('Push')
    expect(gateway.pushBranch).not.toHaveBeenCalled()
  })

  it.each([
    ['push merge', 'merge', 'Merge'],
    ['merge push merge', 'merge', 'Merge'],
    ['push merge push', 'push', 'Push'],
  ])('讀取期間依序按 %s：只開最後按的彈窗', async (order, last, title) => {
    const wrapper = await open(ready())
    const done = pendingRead()
    for (const action of order.split(' '))
      await press(wrapper, `[data-test="${action}"]`)

    expect(wrapper.findAll('[aria-busy="true"]').map(button => button.attributes('data-test'))).toEqual([last])
    done(ready())
    await flushPromises()

    expect(document.querySelectorAll('dialog')).toHaveLength(1)
    expect(body().get('dialog h2').text()).toBe(title)
    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(false)
    expect(gateway.getGitState.mock.calls.at(-1)![1]).toMatchObject(last === 'push' ? { countAll: true } : { compareAll: true })
    expect(gateway.pushBranch).not.toHaveBeenCalled()
    expect(gateway.mergeBranch).not.toHaveBeenCalled()
  })

  it('讀取期間連按幾下 Push 只讀一次、只開一個彈窗', async () => {
    const wrapper = await open(ready())
    const reads = gateway.getGitState.mock.calls.length
    const done = pendingRead()

    await press(wrapper, '[data-test="push"]')
    await press(wrapper, '[data-test="push"]')
    await press(wrapper, '[data-test="push"]')
    done(ready())
    await flushPromises()

    expect(document.querySelectorAll('dialog')).toHaveLength(1)
    expect(gateway.getGitState).toHaveBeenCalledTimes(reads + 1)
  })

  it('讀取期間 Git 區被卸載（切換專案）：不打開彈窗，之後不再數每條分支', async () => {
    const wrapper = await open(ready())
    const done = pendingRead()
    await press(wrapper, '[data-test="push"]')

    wrapper.unmount()
    done(ready())
    await flushPromises()
    await useGitStore().refresh('/p')

    expect(document.querySelector('dialog')).toBeNull()
    expect(gateway.getGitState.mock.calls.at(-1)![1].countAll).toBeUndefined()
  })

  it('按 Push 讀取期間顯示進行中，取消後焦點回到 Push', async () => {
    const wrapper = await open(ready())
    const done = pendingRead()

    await press(wrapper, '[data-test="push"]')

    expect(pushButton(wrapper).find('.animate-spin').exists()).toBe(true)
    expect(pushButton(wrapper).text()).toBe('Push')

    done(ready())
    await flushPromises()
    await body().get('dialog [data-test="cancel"]').trigger('click')

    expect(document.querySelector('dialog')).toBeNull()
    expect(document.activeElement).toBe(pushButton(wrapper).element)
    expect(gateway.pushBranch).not.toHaveBeenCalled()
  })

  it('讀完沒有東西可以推就不打開彈窗', async () => {
    const wrapper = await open(onDev())
    gateway.getGitState.mockResolvedValue(onDev(0))

    await press(wrapper, '[data-test="push"]')

    expect(document.querySelector('dialog')).toBeNull()
    expect(status(wrapper)).toEqual(['Everything is committed and pushed'])
  })

  it('窄視窗不顯示圖示，轉動中的圖示照樣顯示', async () => {
    const wrapper = await open(ready())
    const hidden = 'max-[1180px]:!hidden'
    expect(mergeButton(wrapper).get('span').classes()).toContain(hidden)
    expect(pushButton(wrapper).get('span').classes()).toContain(hidden)
    gateway.pushBranch.mockReturnValue(new Promise(() => {}))

    await confirmPush(wrapper)

    expect(pushButton(wrapper).get('span').classes()).not.toContain(hidden)
    expect(mergeButton(wrapper).get('span').classes()).toContain(hidden)
  })

  it('有三顆時依序為 Commit、Merge、Push，外觀相同，窄視窗都只有文字', async () => {
    const wrapper = await open(ready(uncommitted('a')))
    const shown = wrapper.findAll('[data-test="actions"] button')
    expect(shown.map(button => button.text())).toEqual(['Commit', 'Merge', 'Push'])
    expect(new Set(shown.map(button => button.classes().join(' '))).size).toBe(1)
    expect(shown.every(button => button.get('span').classes().includes('max-[1180px]:!hidden'))).toBe(true)
  })

  it('卡片在中間時窄視窗照樣有圖示，間距與內距不縮', async () => {
    useProjectsStore().currentPath = '/p'
    useChangesStore().firstLoadPending = false
    const wrapper = await open(ready(uncommitted('a')))
    expect(useViewStore().gitCentered).toBe(true)
    const actions = wrapper.get('[data-test="actions"]')
    expect(actions.element.outerHTML).not.toContain('max-[1180px]')
  })

  it.each([
    { title: '三顆按鈕', state: ready(uncommitted('a')), running: null, labels: ['Commit', 'Merge', 'Push'], padding: { 'padding-left': '10px', 'padding-right': '12px' } },
    { title: 'Committing…', state: ready(uncommitted('a')), running: 'commit' as const, labels: ['Committing…', 'Merge', 'Push'], padding: { 'padding-inline': '8px' } },
    { title: '衝突時的 Copy', state: ready({ operation: 'merge', conflicts: ['a.ts'] }), running: null, labels: ['Copy'], padding: { 'padding-left': '10px', 'padding-right': '12px' } },
  ])('卡片在中間、寬 1180px 以下：$title 都有圖示，間距不縮', async ({ state, running, labels, padding }) => {
    useProjectsStore().currentPath = '/p'
    useChangesStore().firstLoadPending = false
    const wrapper = await open(state)
    useGitStore().entries['/p']!.running = running
    await flushPromises()
    expect(buttons(wrapper)).toEqual(labels)
    const css = await generate(classesIn(wrapper.element))
    const row = wrapper.get('[data-test="actions"]').element
    expect(resolve(css, row)).toMatchObject({ display: 'flex', gap: '6px' })
    expect(resolve(css, row)['flex-wrap']).toBeUndefined()
    for (const each of wrapper.findAll('[data-test="actions"] button')) {
      expect(resolve(css, each.get('span').element).display).not.toBe('none')
      expect(resolve(css, each.element)).toMatchObject(padding)
    }
  })

  const wide = { 'padding-left': '10px', 'padding-right': '12px' }
  const tight = { 'padding-inline': '8px' }

  it.each([
    { title: '三顆，Merging…', state: ready(uncommitted('a')), running: 'merge', phase: 'idle', labels: ['Commit', 'Merging…', 'Push'], padding: tight },
    { title: '三顆，Pushing…', state: ready(uncommitted('a')), running: 'push', phase: 'idle', labels: ['Commit', 'Merge', 'Pushing…'], padding: tight },
    { title: '三顆，Writing…', state: ready(uncommitted('a')), running: null, phase: 'writing', labels: ['Writing…', 'Merge', 'Push'], padding: wide },
    { title: '三顆，Review', state: ready(uncommitted('a')), running: null, phase: 'review', labels: ['Review', 'Merge', 'Push'], padding: wide },
    { title: '兩顆', state: ready(), running: null, phase: 'idle', labels: ['Merge', 'Push'], padding: wide },
    { title: '兩顆，Pushing…', state: ready(), running: 'push', phase: 'idle', labels: ['Merge', 'Pushing…'], padding: wide },
    { title: '一顆', state: onDev(), running: null, phase: 'idle', labels: ['Push'], padding: wide },
    { title: '一顆，Pushing…', state: onDev(), running: 'push', phase: 'idle', labels: ['Pushing…'], padding: wide },
  ] as const)('卡片在中間：$title 每顆都有圖示，只有三顆而且進行中才縮內距', async ({ state, running, phase, labels, padding }) => {
    useProjectsStore().currentPath = '/p'
    useChangesStore().firstLoadPending = false
    vi.spyOn(useCommitStore(), 'phaseOf').mockReturnValue(phase)
    const wrapper = await open(state)
    useGitStore().entries['/p']!.running = running
    await flushPromises()
    expect(buttons(wrapper)).toEqual(labels)
    const css = await generate(classesIn(wrapper.element))
    for (const each of wrapper.findAll('[data-test="actions"] button')) {
      const style = resolve(css, each.element)
      expect(resolve(css, each.get('span').element).display).not.toBe('none')
      expect(style).toMatchObject(padding)
      expect(style['padding-inline'] === '8px').toBe('padding-inline' in padding)
    }
  })

  it.each([
    { title: '三顆', state: ready(uncommitted('a')), running: null, padding: '11px' },
    { title: '三顆進行中', state: ready(uncommitted('a')), running: 'commit', padding: '8px' },
    { title: '兩顆進行中', state: ready(), running: 'push', padding: '11px' },
  ] as const)('卡片在右欄、寬 1180px 以下：$title 的內距與間距照舊縮小', async ({ state, running, padding }) => {
    const wrapper = await open(state)
    expect(useViewStore().gitCentered).toBe(false)
    useGitStore().entries['/p']!.running = running
    await flushPromises()
    const css = await generate(classesIn(wrapper.element))
    expect(resolve(css, wrapper.get('[data-test="actions"]').element)).toMatchObject({ display: 'flex', gap: '4px' })
    for (const each of wrapper.findAll('[data-test="actions"] button'))
      expect(resolve(css, each.element)['padding-inline']).toBe(padding)
  })

  it('複製分支名稱', async () => {
    const wrapper = await open(ready())

    await wrapper.get('[aria-label="Copy branch name"]').trigger('click')

    expect(writeText).toHaveBeenCalledWith('feat/x')
  })

  it('第一次讀取期間顯示 Loading…', () => {
    const wrapper = mount(GitSection, { props: { path: '/p' } })

    expect(wrapper.text()).toContain('Loading…')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it.each([
    [['Not on a branch', '1 uncommitted'], ready({ branch: null, uncommittedCount: 1 })],
    [['No commits yet'], ready({ head: null })],
    [['Not a git repository.'], { kind: 'not-a-repo' }],
    [['Git is not installed.'], { kind: 'not-installed' }],
    [['Could not read git.'], { kind: 'read-failed', output: 'boom' }],
  ] satisfies [string[], GitStateResult][])('%j 沒有動作按鈕', async (lines, result) => {
    const wrapper = await open(result)

    expect(status(wrapper)).toEqual(lines)
    expect(wrapper.find('[data-test="actions"]').exists()).toBe(false)
  })

  it('不在分支上時顯示短編號，沒有複製分支名稱', async () => {
    const wrapper = await open(ready({ branch: null }))

    expect(wrapper.get('[data-test="branch"]').text()).toBe('abcdef1')
    expect(wrapper.find('[aria-label="Copy branch name"]').exists()).toBe(false)
  })

  it('讀取失敗可以看完整輸出', async () => {
    const wrapper = await open({ kind: 'read-failed', output: 'boom' })

    await wrapper.get('[data-test="read-details"]').trigger('click')

    expect(body().get('dialog pre').text()).toBe('boom')
  })

  it('合併做到一半只有 Copy，文字列出衝突的檔案', async () => {
    const wrapper = await open(ready({ operation: 'merge', conflicts: ['a.ts', 'b.ts'] }))

    expect(status(wrapper)).toEqual(['Merge in progress', '2 files with conflicts'])
    expect(buttons(wrapper)).toEqual(['Copy'])
    expect(blockedCopy(wrapper).classes()).toContain('btn-primary')

    await press(wrapper, '[data-test="blocked-copy"]')

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('- a.ts\n- b.ts'))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Do not push.'))
    expect(blockedCopy(wrapper).text()).toBe('Copied')
  })

  it('衝突的複製失敗不顯示 Copied', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    const wrapper = await open(ready({ operation: 'rebase' }))

    await press(wrapper, '[data-test="blocked-copy"]')

    expect(blockedCopy(wrapper).text()).toBe('Copy')
  })

  it('標題右側的 History 在動作進行中仍能按', async () => {
    const wrapper = await open(onDev())
    gateway.pushBranch.mockReturnValue(new Promise(() => {}))
    await confirmPush(wrapper)
    const history = wrapper.get('[data-test="history"]')
    expect(history.element.previousElementSibling?.tagName).toBe('H2')
    expect(history.attributes('aria-disabled')).toBeUndefined()

    await history.trigger('click')

    expect(history.attributes('aria-expanded')).toBe('true')
  })
})

describe('git 區的動作', () => {
  it('推送中顯示 Pushing…，另一顆留著但不能按，連按只推一次', async () => {
    let done!: (result: GitActionResult) => void
    gateway.pushBranch.mockReturnValue(new Promise<GitActionResult>(resolve => (done = resolve)))
    const wrapper = await open(ready())
    const reads = gateway.getGitState.mock.calls.length

    await confirmPush(wrapper)
    await press(wrapper, '[data-test="push"]')
    await press(wrapper, '[data-test="merge"]')

    expect(buttons(wrapper)).toEqual(['Merge', 'Pushing…'])
    expect(mergeButton(wrapper).attributes('aria-disabled')).toBe('true')
    expect(pushButton(wrapper).attributes('aria-disabled')).toBe('true')
    expect(mergeButton(wrapper).classes()).toContain('opacity-55')
    expect(gateway.pushBranch).toHaveBeenCalledTimes(1)
    expect(gateway.getGitState).toHaveBeenCalledTimes(reads + 1)
    expect(document.querySelector('dialog')).toBeNull()

    done({ ok: true })
    await flushPromises()
    expect(buttons(wrapper)).toEqual(['Merge', 'Push'])
  })

  it.each([
    ['push', 'merge'],
    ['merge', 'push'],
  ] as const)('%s 進行中只有那一顆轉圈，按另一顆 %s 沒有反應', async (running, other) => {
    const wrapper = await open(ready())
    gateway.pushBranch.mockReturnValue(new Promise(() => {}))
    gateway.mergeBranch.mockReturnValue(new Promise(() => {}))
    if (running === 'push')
      await confirmPush(wrapper)
    else
      void useGitStore().merge('/p', request)
    await flushPromises()
    const reads = gateway.getGitState.mock.calls.length
    const calls = () => [gateway.pushBranch.mock.calls.length, gateway.mergeBranch.mock.calls.length]
    const before = calls()

    await press(wrapper, `[data-test="${other}"]`)

    expect(calls()).toEqual(before)
    expect(gateway.getGitState).toHaveBeenCalledTimes(reads)
    expect(wrapper.find(`[data-test="${running}"] .animate-spin`).exists()).toBe(true)
    expect(wrapper.find(`[data-test="${other}"] .animate-spin`).exists()).toBe(false)
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('焦點在 Merge 上而按鈕換成 Copy：焦點留在 Git 區', async () => {
    const wrapper = await open(ready())
    wrapper.get<HTMLElement>('[data-test="merge"]').element.focus()
    gateway.getGitState.mockResolvedValue(ready({ operation: 'merge', conflicts: ['a'] }))

    await useGitStore().refresh('/p')
    await flushPromises()

    expect(buttons(wrapper)).toEqual(['Copy'])
    expect(document.activeElement).toBe(wrapper.element)
  })

  it('合併進行中顯示 Merging…，按了不開彈窗', async () => {
    const wrapper = await open(ready())
    gateway.mergeBranch.mockReturnValue(new Promise(() => {}))

    void useGitStore().merge('/p', request)
    await flushPromises()
    await press(wrapper, '[data-test="merge"]')

    expect(buttons(wrapper)).toEqual(['Merging…', 'Push'])
    expect(mergeButton(wrapper).attributes('aria-disabled')).toBe('true')
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('合併途中讀到別的狀態，按鈕仍是按下當時的那些，重新打開 Git 區也一樣', async () => {
    const wrapper = await open(ready())
    const done = pendingRead()
    gateway.mergeBranch.mockReturnValue(new Promise(() => {}))
    void useGitStore().refresh('/p')
    void useGitStore().merge('/p', request)

    done(ready({ operation: 'merge', conflicts: ['a'] }))
    await flushPromises()

    expect(status(wrapper)).toEqual(['Merge in progress', '1 file with conflicts'])
    expect(buttons(wrapper)).toEqual(['Merging…', 'Push'])
    wrapper.unmount()
    const again = mount(GitSection, { props: { path: '/p' } })
    expect(buttons(again)).toEqual(['Merging…', 'Push'])
  })

  it('畫出來與重讀都不會合併或推送，重讀期間保留原本的內容', async () => {
    const wrapper = await open(ready())
    pendingRead()

    void useGitStore().refresh('/p')
    await flushPromises()

    expect(wrapper.text()).not.toContain('Loading…')
    expect(buttons(wrapper)).toEqual(['Merge', 'Push'])
    expect(gateway.mergeBranch).not.toHaveBeenCalled()
    expect(gateway.pushBranch).not.toHaveBeenCalled()
  })
})

describe('git 區的失敗', () => {
  it('寫出原因與 Copy，按鈕不換', async () => {
    const wrapper = await failPush()

    const failure = wrapper.get('[data-test="failure"]')
    expect(failure.text()).toContain('Push failed')
    expect(failure.text()).toContain('The remote has new commits.')
    expect(buttons(wrapper)).toEqual(['Push'])

    await press(wrapper, '[data-test="failure-copy"]')

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('In the project at /p, Specrun could not push the branch dev.'))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('git says no'))
    expect(failureCopy(wrapper).text()).toBe('Copied')
    expect(failureCopy(wrapper).find('.i-lucide-check').exists()).toBe(true)
  })

  it('按下推送後離開這一頁，之後失敗照樣有提示', async () => {
    useProjectsStore().currentPath = '/p'
    const wrapper = await open(onDev())
    let fail!: (result: GitActionResult) => void
    gateway.pushBranch.mockReturnValue(new Promise<GitActionResult>(resolve => (fail = resolve)))
    await confirmPush(wrapper)

    wrapper.unmount()
    fail({ ok: false, failure: { action: 'push', reason: 'nope', output: '' } })
    await flushPromises()

    expect(useChangesStore().toasts.map(toast => toast.message)).toEqual(['Push failed'])
  })

  it('role="alert" 只包標題與原因，裡面沒有按鈕', async () => {
    const wrapper = await failPush()

    const alert = wrapper.get('[role="alert"]')

    expect(alert.text()).toContain('Push failed')
    expect(alert.text()).toContain('The remote has new commits.')
    expect(alert.findAll('button')).toEqual([])
  })

  it.each([
    ['merge', 'could not merge the branch dev.'],
    ['push', 'could not push the branch dev.'],
    ['delete-branch', 'could not delete the branch dev.'],
    ['update-files', 'merged the branch dev, but some files differ from the merged branch.'],
  ] as const)('%s 的失敗訊息有 Copy，複製內容完整，彈窗的 Copy 相同', async (action, step) => {
    const wrapper = await failPush({ action })

    await press(wrapper, '[data-test="failure-copy"]')
    await press(wrapper, '[data-test="details"]')
    await body().get('dialog [data-test="copy"]').trigger('click')

    const [inMessage, inDialog] = writeText.mock.calls.map(call => call[0])
    expect(inMessage).toContain(`In the project at /p, Specrun ${step}`)
    expect(inMessage).toContain('git says no')
    expect(inMessage).toContain('Wait for my confirmation before changing anything.')
    expect(inDialog).toBe(inMessage)
  })

  it('合併兩邊的文字取自按下 Push 時的目的地，不從目前狀態推算', async () => {
    const wrapper = await failPush({ cause: 'remote-ahead', destination: { remote: 'team', branch: 'main', setUpstream: false } })

    await press(wrapper, '[data-test="failure-copy"]')

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Fetch team first, then merge team/main into dev.'))
  })

  it('再試一次又失敗時訊息重新出現', async () => {
    const wrapper = await failPush()
    let done!: (result: GitActionResult) => void
    gateway.pushBranch.mockReturnValue(new Promise<GitActionResult>(resolve => (done = resolve)))
    await confirmPush(wrapper)
    expect(wrapper.find('[data-test="failure"]').exists()).toBe(false)

    done({ ok: false, failure: { action: 'push', reason: 'Could not reach origin.', output: '' } })
    await flushPromises()

    expect(wrapper.get('[data-test="failure"]').text()).toContain('Could not reach origin.')
    expect(buttons(wrapper)).toEqual(['Push'])
  })

  it('焦點在訊息的 Copy 上而訊息因狀態改變消失：焦點留在 Git 區', async () => {
    const wrapper = await failPush()
    await press(wrapper, '[data-test="failure-copy"]')
    gateway.getGitState.mockResolvedValue(onDev(3))

    await useGitStore().refresh('/p')
    await flushPromises()

    expect(wrapper.find('[data-test="failure"]').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.element)
  })

  it('遠端有新 commit 時複製請人先 fetch 再合併的文字，彈窗的 Copy 相同', async () => {
    const wrapper = await failPush({ cause: 'remote-ahead', destination: { remote: 'origin', branch: 'dev', setUpstream: false } })

    await press(wrapper, '[data-test="failure-copy"]')
    await press(wrapper, '[data-test="details"]')
    await body().get('dialog [data-test="copy"]').trigger('click')

    const [inMessage, inDialog] = writeText.mock.calls.map(call => call[0])
    expect(inMessage).toContain('the branch dev and origin/dev each have commits the other does not.')
    expect(inMessage).toContain('Fetch origin first, then merge origin/dev into dev.')
    expect(inMessage).toContain('Do not push yet.')
    expect(inDialog).toBe(inMessage)
  })

  it('複製失敗不顯示 Copied', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    const wrapper = await failPush()

    await press(wrapper, '[data-test="failure-copy"]')

    expect(failureCopy(wrapper).text()).toBe('Copy')
    expect(failureCopy(wrapper).find('.i-lucide-check').exists()).toBe(false)
  })

  it('show details 開出完整輸出，關閉後焦點回到它', async () => {
    const wrapper = await failPush()

    await wrapper.get('[data-test="details"]').trigger('click')
    expect(body().get('dialog header').text()).toContain('Push failed')
    expect(body().get('dialog header').text()).toContain('dev')
    expect(body().get('dialog pre').text()).toBe('git says no')

    await body().get('dialog [data-test="close"]').trigger('click')
    expect(document.querySelector('dialog')).toBeNull()
    expect(document.activeElement).toBe(wrapper.get('[data-test="details"]').element)
  })

  it('沒有輸出時彈窗只寫原因', async () => {
    const wrapper = await failPush({ output: '' })

    await wrapper.get('[data-test="details"]').trigger('click')

    expect(body().get('dialog').text()).toContain('The remote has new commits.')
    expect(body().find('dialog pre').exists()).toBe(false)
  })

  it('關掉訊息後焦點留在 Git 區，按鈕照舊', async () => {
    const wrapper = await failPush()

    await press(wrapper, '[aria-label="Dismiss"]')

    expect(wrapper.find('[data-test="failure"]').exists()).toBe(false)
    expect(buttons(wrapper)).toEqual(['Push'])
    expect(document.activeElement).toBe(wrapper.element)
  })

  it('只有刪除分支失敗時按鈕照舊', async () => {
    const wrapper = await failPush({ action: 'delete-branch' })

    expect(wrapper.get('[data-test="failure"]').text()).toContain('Branch not deleted')
    expect(buttons(wrapper)).toEqual(['Push'])
  })

  it('再按一次 Push：先收起訊息，成功後不再出現', async () => {
    const wrapper = await failPush()
    let done!: (result: GitActionResult) => void
    gateway.pushBranch.mockReturnValue(new Promise<GitActionResult>(resolve => (done = resolve)))

    await confirmPush(wrapper)

    expect(gateway.pushBranch).toHaveBeenCalledTimes(2)
    expect(buttons(wrapper)).toEqual(['Pushing…'])
    expect(wrapper.find('[data-test="failure"]').exists()).toBe(false)
    expect(wrapper.element.contains(document.activeElement)).toBe(true)

    done({ ok: true })
    await flushPromises()
    expect(wrapper.find('[data-test="failure"]').exists()).toBe(false)
  })

  it('合併失敗後按同一顆 Merge 重新打開彈窗', async () => {
    const wrapper = await open(ready())
    gateway.mergeBranch.mockResolvedValue({ ok: false, failure: { action: 'merge', reason: 'x', output: '' } })
    await useGitStore().merge('/p', request)
    await flushPromises()
    expect(buttons(wrapper)).toEqual(['Merge', 'Push'])

    await press(wrapper, '[data-test="merge"]')

    expect(body().get('dialog h2').text()).toBe('Merge')
  })

  it('失敗後做到一半：只有 Copy，訊息裡的 Copy 也留著', async () => {
    const wrapper = await failPush()
    gateway.getGitState.mockResolvedValue(ready({ branch: 'dev', branches: [branch('dev', { upstream: upstream('dev', 2) })], conflicts: ['a'] }))

    await useGitStore().refresh('/p')
    await flushPromises()

    expect(buttons(wrapper)).toEqual(['Copy'])
    expect(failureCopy(wrapper).exists()).toBe(true)
  })

  it('rebase 衝突解完仍只有 Copy', async () => {
    const wrapper = await failPush()
    gateway.getGitState.mockResolvedValue(ready({ branch: null, operation: 'rebase', operationBranch: 'dev' }))

    await useGitStore().refresh('/p')
    await flushPromises()

    expect(status(wrapper)).toEqual(['Rebase in progress', 'No conflicts left'])
    expect(buttons(wrapper)).toEqual(['Copy'])
  })
})

describe('彈窗關閉後的焦點', () => {
  async function reread(result: GitStateResult) {
    gateway.getGitState.mockResolvedValue(result)
    await useGitStore().refresh('/p')
    await flushPromises()
  }

  // jsdom 沒有實作 `showModal()`，焦點不會自己移進 `<dialog>`；先移進去，彈窗移除後焦點才會像瀏覽器一樣掉到 `body`
  function focusInDialog(selector: string) {
    const button = body().get<HTMLElement>(`dialog ${selector}`)
    button.element.focus()
    return button
  }

  it('推送的彈窗因為每一條分支都在別處推完而自動關閉：焦點在 Git 區', async () => {
    const wrapper = await open(onDev())
    await press(wrapper, '[data-test="push"]')
    focusInDialog('[aria-label="Close"]')

    await reread(onDev(0))

    expect(document.querySelector('dialog')).toBeNull()
    expect(pushButton(wrapper).exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.element)
  })

  it('目前分支在別處推完、別條還有東西：彈窗留著，按 Cancel 後焦點在 Git 區', async () => {
    const state = (current: number) => ready({ branches: [
      branch('feat/x', { upstream: upstream('feat/x', current) }),
      branch('main', { upstream: upstream('main', 2) }),
    ] })
    const wrapper = await open(state(1))
    await press(wrapper, '[data-test="push"]')

    await reread(state(0))
    expect(pushButton(wrapper).exists()).toBe(false)
    await focusInDialog('[data-test="cancel"]').trigger('click')

    expect(document.querySelector('dialog')).toBeNull()
    expect(document.activeElement).toBe(wrapper.element)
  })

  it('合併的彈窗關閉時 Merge 按鈕已經不在：焦點在 Git 區', async () => {
    const wrapper = await open(ready())
    await press(wrapper, '[data-test="merge"]')
    focusInDialog('[aria-label="Close"]')

    await reread(ready({ operation: 'merge' }))

    expect(document.querySelector('dialog')).toBeNull()
    expect(mergeButton(wrapper).exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.element)
  })

  it('失敗的 Show details 開著時訊息因重讀而消失：關閉後焦點在 Git 區', async () => {
    const wrapper = await failPush()
    await press(wrapper, '[data-test="details"]')

    await reread(onDev(3))
    expect(wrapper.find('[data-test="failure"]').exists()).toBe(false)
    await focusInDialog('[data-test="close"]').trigger('click')

    expect(document.querySelector('dialog')).toBeNull()
    expect(document.activeElement).toBe(wrapper.element)
  })

  it('讀取失敗的 Show details 開著時重讀成功：關閉後焦點在 Git 區', async () => {
    const wrapper = await open({ kind: 'read-failed', output: 'boom' })
    await press(wrapper, '[data-test="read-details"]')

    await reread(ready())
    expect(wrapper.find('[data-test="read-details"]').exists()).toBe(false)
    await focusInDialog('[data-test="close"]').trigger('click')

    expect(document.querySelector('dialog')).toBeNull()
    expect(document.activeElement).toBe(wrapper.element)
  })

  it('讀取失敗的 Show details 關閉時按鈕還在：焦點回到它', async () => {
    const wrapper = await open({ kind: 'read-failed', output: 'boom' })
    await press(wrapper, '[data-test="read-details"]')

    await focusInDialog('[data-test="close"]').trigger('click')

    expect(document.activeElement).toBe(wrapper.get('[data-test="read-details"]').element)
  })
})

describe('git 區的標題', () => {
  it('標題是傳入路徑那個專案的名稱，不是目前專案，也不是從路徑切出來的', async () => {
    useProjectsStore().projects = [
      { path: '/p', name: 'team/p', current: false, temporary: false, badge: null },
      { path: '/q', name: 'q', current: true, temporary: false, badge: null },
    ]

    const wrapper = await open(ready())

    expect(wrapper.get('h2').text()).toBe('team/p')
    expect(wrapper.get('h2 [title]').attributes('title')).toBe('team/p')
    expect(wrapper.get('section').attributes('aria-labelledby')).toBe(wrapper.get('h2').attributes('id'))
  })
})

describe('有檔案沒更新', () => {
  it('寫出訊息，按鈕照常，下一次合併成功就清掉', async () => {
    const wrapper = await open(onDev())
    const git = useGitStore()
    const reason = 'feat/x is merged into dev, but 1 file here differs from dev. Check it before you commit.'
    gateway.mergeBranch.mockResolvedValueOnce({ ok: false, failure: { action: 'update-files', reason, output: 'ro/new' } })

    await git.merge('/p', request)
    await flushPromises()

    const failure = wrapper.get('[data-test="failure"]')
    expect(failure.text()).toContain('Some files differ')
    expect(failure.text()).toContain(reason)
    expect(buttons(wrapper)).toEqual(['Push'])

    gateway.mergeBranch.mockResolvedValueOnce({ ok: true })
    await git.merge('/p', request)
    await flushPromises()
    expect(wrapper.find('[data-test="failure"]').exists()).toBe(false)
  })
})

describe('推送別條分支失敗', () => {
  const state = (mainSha = 'main-sha', current: 'feat/x' | 'dev' = 'feat/x') => ready({ branch: current, branches: [
    branch('dev'),
    branch('feat/x', { unpushedCount: 1 }),
    branch('main', { sha: mainSha, upstream: upstream('main', 2) }),
  ] })

  async function failMain(failure: Partial<GitFailure> = {}) {
    const wrapper = await open(state())
    pushFails(failure)
    await press(wrapper, '[data-test="push"]')
    await body().get('dialog select').setValue('main')
    await body().get('dialog [data-test="confirm"]').trigger('click')
    await flushPromises()
    return wrapper
  }

  async function reread(result: GitStateResult) {
    gateway.getGitState.mockResolvedValue(result)
    await useGitStore().refresh('/p')
    await flushPromises()
  }

  it('標題寫出分支，彈窗的標題相同', async () => {
    const wrapper = await failMain()

    expect(wrapper.get('[data-test="failure"]').text()).toContain('Push failed for main')
    await press(wrapper, '[data-test="details"]')
    expect(body().get('dialog h2').text()).toBe('Push failed for main')
  })

  it('提示的文字與 Git 區那則訊息的標題相同', async () => {
    useProjectsStore().currentPath = '/p'
    const wrapper = await failMain()

    expect(useChangesStore().toasts.map(toast => [toast.message, toast.tone])).toEqual([['Push failed for main', 'error']])
    expect(wrapper.get('[data-test="failure"]').text()).toContain('Push failed for main')
  })

  it('遠端有新 commit 時複製的文字寫明目前在哪一條分支', async () => {
    const wrapper = await failMain({ cause: 'remote-ahead', destination: { remote: 'origin', branch: 'main', setUpstream: false } })

    await press(wrapper, '[data-test="failure-copy"]')

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('merge origin/main into main.'))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('I am on feat/x now. Switch back to it when you are done.'))
  })

  it.each([
    ['那條分支多了 commit', state('main-2')],
    ['目前分支換了', state('main-sha', 'dev')],
  ])('%s後訊息消失', async (_, next) => {
    const wrapper = await failMain()
    await reread(state())
    expect(wrapper.find('[data-test="failure"]').exists()).toBe(true)

    await reread(next)

    expect(wrapper.find('[data-test="failure"]').exists()).toBe(false)
  })

  it('目前分支的 commit 改變、或打開彈窗多讀到同名遠端時訊息留著', async () => {
    const wrapper = await failMain()
    const next = state()
    if (next.kind !== 'ready')
      return
    next.state.head = 'other'
    next.state.branches[2]!.sameNameRemote = upstream('main', 5)

    await reread(next)

    expect(wrapper.find('[data-test="failure"]').exists()).toBe(true)
  })

  it.each([
    ['領先的數字', upstream('main', 3)],
    ['落後的數字', { ...upstream('main', 2), behind: 4 }],
  ])('那條分支%s改變後訊息消失', async (_, next) => {
    const wrapper = await failMain()
    const result = state()
    if (result.kind !== 'ready')
      return
    result.state.branches[2]!.upstream = next

    await reread(result)

    expect(wrapper.find('[data-test="failure"]').exists()).toBe(false)
  })

  it('打開推送的彈窗再取消，訊息留著', async () => {
    const wrapper = await failMain()

    await press(wrapper, '[data-test="push"]')
    await body().get('dialog [data-test="cancel"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-test="failure"]').text()).toContain('Push failed for main')
  })

  it('不是遠端有新 commit 時，複製的文字寫失敗的那條分支', async () => {
    const wrapper = await failMain({ reason: 'Could not reach origin.' })

    await press(wrapper, '[data-test="failure-copy"]')

    expect(writeText.mock.calls[0]![0]).toMatch(/\bmain\b/)
    expect(writeText.mock.calls[0]![0]).not.toContain('feat/x')
  })

  it('推目前分支失敗時標題不寫分支，複製的文字不提切回來', async () => {
    const wrapper = await open(state())
    pushFails({ cause: 'remote-ahead', destination: { remote: 'origin', branch: 'feat/x', setUpstream: true } })

    await confirmPush(wrapper)
    await press(wrapper, '[data-test="failure-copy"]')

    expect(wrapper.get('[data-test="failure"] p').text()).toBe('Push failed')
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('merge origin/feat/x into feat/x.'))
    expect(writeText.mock.calls[0]![0]).not.toContain('I am on')
  })

  it('再推一次別條分支成功後訊息消失', async () => {
    const wrapper = await failMain()
    gateway.pushBranch.mockResolvedValue({ ok: true })

    await press(wrapper, '[data-test="push"]')
    await body().get('dialog select').setValue('main')
    await body().get('dialog [data-test="confirm"]').trigger('click')
    await flushPromises()

    expect(gateway.pushBranch).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-test="failure"]').exists()).toBe(false)
  })
})

const line = (wrapper: Wrapper) => wrapper.find<HTMLButtonElement>('[data-test="uncommitted"]')
const dialogTitles = () => [...document.querySelectorAll('dialog h2')].map(each => each.textContent!.trim())
const fileCount = () => body().get('dialog [data-test="file-count"]').text()
const listed = () => body().findAll('dialog [data-test="file"]').map(row => row.attributes('title'))
const changed = (...paths: string[]) => ready(uncommitted(...paths))

async function readAs(result: GitStateResult) {
  gateway.getGitState.mockResolvedValue(result)
  await useGitStore().refresh('/p')
  await flushPromises()
}

describe('從 Git 區查看未 commit 的檔案', () => {
  it('那一行可以按、有底線，打開後寫數量並列出檔案，沒有會改動 git 的東西', async () => {
    const wrapper = await open(changed('a', 'b', 'c'))
    expect(line(wrapper).text()).toBe('3 uncommitted')
    expect(line(wrapper).classes()).toContain('underline')

    await press(wrapper, '[data-test="uncommitted"]')

    expect(dialogTitles()).toEqual(['Uncommitted files'])
    expect(fileCount()).toBe('3 files')
    expect(listed()).toEqual(['a', 'b', 'c'])
    expect(body().find('dialog footer').exists()).toBe(false)
    expect(body().findAll('dialog button').map(button => button.attributes('aria-label'))).toEqual(['Close'])
    expect(gateway.getGitState.mock.calls.at(-1)![1]).toMatchObject({ compareAll: false })
    expect(gateway.getGitState.mock.calls.at(-1)![1].countAll).toBeUndefined()
    expect(gateway.mergeBranch).not.toHaveBeenCalled()
    expect(gateway.pushBranch).not.toHaveBeenCalled()
  })

  it('讀取期間那一行是 aria-busy、沒有轉動的圖示，再按不重讀', async () => {
    const wrapper = await open(changed('a'))
    const reads = gateway.getGitState.mock.calls.length
    const done = pendingRead()

    await press(wrapper, '[data-test="uncommitted"]')
    await press(wrapper, '[data-test="uncommitted"]')

    expect(line(wrapper).attributes('aria-busy')).toBe('true')
    expect(wrapper.find('.animate-spin').exists()).toBe(false)
    expect(dialogTitles()).toEqual([])
    expect(gateway.getGitState).toHaveBeenCalledTimes(reads + 1)

    done(changed('a'))
    await flushPromises()
    expect(line(wrapper).attributes('aria-busy')).toBeUndefined()
    expect(dialogTitles()).toEqual(['Uncommitted files'])
  })

  it('畫面上的數字是舊的：列出重新讀到的檔案', async () => {
    const wrapper = await open(changed('a', 'b', 'c'))
    gateway.getGitState.mockResolvedValue(changed('a', 'b', 'c', 'd', 'e'))

    await press(wrapper, '[data-test="uncommitted"]')

    expect(listed()).toHaveLength(5)
    expect(status(wrapper)[0]).toBe('5 uncommitted')
  })

  it('已經都 commit 了：不打開，顯示最新的狀態，焦點留在 Git 區', async () => {
    const wrapper = await open(changed('a', 'b', 'c'))
    gateway.getGitState.mockResolvedValue(ready())

    await press(wrapper, '[data-test="uncommitted"]')

    expect(dialogTitles()).toEqual([])
    expect(line(wrapper).exists()).toBe(false)
    expect(status(wrapper)).toEqual(['1 committed'])
    expect(document.activeElement).toBe(wrapper.element)
  })

  it('沒有東西可以推：只有 Commit，那一行仍能打開', async () => {
    const wrapper = await open(ready({ branch: 'main', branches: [branch('main', { upstream: upstream('main') })], ...uncommitted('a', 'b') }))
    expect(buttons(wrapper)).toEqual(['Commit'])

    await press(wrapper, '[data-test="uncommitted"]')

    expect(listed()).toEqual(['a', 'b'])
  })

  it('不在分支上', async () => {
    const wrapper = await open(ready({ branch: null, ...uncommitted('a') }))

    await press(wrapper, '[data-test="uncommitted"]')

    expect(fileCount()).toBe('1 file')
  })

  it('推送進行中：馬上打開最近一次讀到的檔案，推送繼續', async () => {
    gateway.pushBranch.mockReturnValue(new Promise(() => {}))
    const wrapper = await open(changed('a', 'b', 'c'))
    await confirmPush(wrapper)
    const reads = gateway.getGitState.mock.calls.length

    await press(wrapper, '[data-test="uncommitted"]')

    expect(dialogTitles()).toEqual(['Uncommitted files'])
    expect(listed()).toEqual(['a', 'b', 'c'])
    expect(gateway.getGitState).toHaveBeenCalledTimes(reads)
    expect(pushButton(wrapper).text()).toBe('Pushing…')
  })

  it('合併進行中也能打開，列出最近一次讀到的檔案', async () => {
    gateway.mergeBranch.mockReturnValue(new Promise(() => {}))
    const wrapper = await open(ready(uncommitted('a', 'b')))
    void useGitStore().merge('/p', request)
    await flushPromises()
    const reads = gateway.getGitState.mock.calls.length

    await press(wrapper, '[data-test="uncommitted"]')

    expect(listed()).toEqual(['a', 'b'])
    expect(gateway.getGitState).toHaveBeenCalledTimes(reads)
    expect(mergeButton(wrapper).text()).toBe('Merging…')
  })

  it('超過 300 個：數量寫全部，列 300 個，最後寫還有幾個', async () => {
    const paths = Array.from({ length: 300 }, (_, n) => `f${String(n).padStart(3, '0')}`)
    const wrapper = await open(ready({ uncommittedCount: 312, uncommittedFiles: uncommitted(...paths).uncommittedFiles }))
    expect(status(wrapper)[0]).toBe('312 uncommitted')

    await press(wrapper, '[data-test="uncommitted"]')

    expect(fileCount()).toBe('312 files')
    expect(listed()).toEqual(paths)
    expect(body().get('dialog [data-test="more-files"]').text()).toBe('and 12 more')
  })

  it.each([
    ['uncommitted push', 'Push', { compareAll: false, countAll: true }],
    ['uncommitted merge', 'Merge', { compareAll: true }],
    ['merge uncommitted', 'Uncommitted files', { compareAll: false }],
    ['push uncommitted', 'Uncommitted files', { compareAll: false }],
  ])('讀取期間依序按 %s：只打開後按的', async (order, title, options) => {
    const wrapper = await open(changed('a'))
    const done = pendingRead()
    for (const each of order.split(' '))
      await press(wrapper, `[data-test="${each}"]`)

    expect(wrapper.findAll('[aria-busy="true"]').map(button => button.attributes('data-test'))).toEqual([order.split(' ')[1]])
    gateway.getGitState.mockResolvedValue(changed('a'))
    done(changed('a'))
    await flushPromises()

    expect(dialogTitles()).toEqual([title])
    const { countAll, compareAll } = gateway.getGitState.mock.calls.at(-1)![1]
    expect({ compareAll, ...(countAll && { countAll }) }).toEqual(options)
  })

  it('讀取期間切換專案：不打開', async () => {
    const wrapper = await open(changed('a'))
    const done = pendingRead()
    await press(wrapper, '[data-test="uncommitted"]')

    wrapper.unmount()
    done(changed('a'))
    await flushPromises()

    expect(document.querySelector('dialog')).toBeNull()
  })

  it('讀不到 git：不打開，Git 區寫出來', async () => {
    const wrapper = await open(changed('a', 'b', 'c'))
    gateway.getGitState.mockResolvedValue({ kind: 'read-failed', output: 'boom' })

    await press(wrapper, '[data-test="uncommitted"]')

    expect(dialogTitles()).toEqual([])
    expect(status(wrapper)).toEqual(['Could not read git.'])
    expect(document.activeElement).toBe(wrapper.element)
  })
})

describe('未 commit 檔案的彈窗開著時', () => {
  async function openList(...paths: string[]) {
    const wrapper = await open(changed(...paths))
    await press(wrapper, '[data-test="uncommitted"]')
    body().get<HTMLButtonElement>('dialog [aria-label="Close"]').element.focus()
    return wrapper
  }

  it('commit 了一部分：清單與數量跟著更新', async () => {
    await openList('a', 'b', 'c', 'd', 'e')

    await readAs(changed('a', 'c', 'e'))

    expect(fileCount()).toBe('3 files')
    expect(listed()).toEqual(['a', 'c', 'e'])
  })

  it('全部 commit 完：自動關閉，焦點留在 Git 區', async () => {
    const wrapper = await openList('a')

    await readAs(ready())

    expect(dialogTitles()).toEqual([])
    expect(document.activeElement).toBe(wrapper.element)
  })

  it('出現衝突：自動關閉，Git 區寫出合併做到一半', async () => {
    const wrapper = await openList('a')

    await readAs(ready({ operation: 'merge', conflicts: ['a'], ...uncommitted('a') }))

    expect(dialogTitles()).toEqual([])
    expect(status(wrapper)).toEqual(['Merge in progress', '1 file with conflicts'])
    expect(document.activeElement).toBe(wrapper.element)
  })

  it.each([
    ['Esc', 'dialog', 'close'],
    ['關閉鈕', '[aria-label="Close"]', 'click'],
    ['點彈窗以外', 'dialog', 'pointerdown'],
  ])('%s：關閉，數字變過焦點仍回到那一行', async (_, selector, event) => {
    const wrapper = await openList('a', 'b', 'c')
    const opener = line(wrapper).element
    await readAs(changed('a'))

    // jsdom 不會因為 Esc 關掉 `<dialog>`，這裡直接呼叫瀏覽器會做的 `close()`
    if (event === 'close')
      (body().get('dialog').element as HTMLDialogElement).close()
    else
      await body().get(selector).trigger(event)
    await flushPromises()

    expect(dialogTitles()).toEqual([])
    expect(line(wrapper).element).toBe(opener)
    expect(opener.textContent!.trim()).toBe('1 uncommitted')
    expect(document.activeElement).toBe(opener)
  })

  it('焦點在那一行上而它消失：焦點留在 Git 區', async () => {
    const wrapper = await open(changed('a'))
    line(wrapper).element.focus()

    await readAs(ready())

    expect(document.activeElement).toBe(wrapper.element)
  })
})
