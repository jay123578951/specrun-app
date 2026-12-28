// @vitest-environment jsdom
import type { GitRepoState, GitStateResult } from '../api/git/types'
import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useGitStore } from '../stores/git'
import { branch, ready, uncommitted, upstream } from './git-fixture'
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

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  gateway.pushBranch.mockResolvedValue({ ok: true })
})

const body = () => new DOMWrapper(document.body)
const dialog = () => body().find('dialog')
const lines = () => dialog().findAll('[data-test="note"] p').map(line => line.text())
const options = () => dialog().findAll('option').map(option => option.text())
const select = () => dialog().get<HTMLSelectElement>('select')
const confirm = () => dialog().get<HTMLButtonElement>('[data-test="confirm"]')

function onMain(state: Partial<GitRepoState> = {}) {
  return ready({ branch: 'main', branches: [branch('main', { upstream: upstream('main', 2) })], ...state })
}
function two(mainAhead = 2) {
  return ready({ branches: [
    branch('main', { upstream: upstream('main', mainAhead) }),
    branch('feat/x', { unpushedCount: 1 }),
    branch('fix/y', { unpushedCount: 0 }),
  ] })
}

async function open(result: GitStateResult) {
  gateway.getGitState.mockResolvedValue(result)
  await useGitStore().refresh('/p')
  const wrapper = mount(GitSection, { props: { path: '/p' }, attachTo: document.body })
  await wrapper.get('[data-test="push"]').trigger('click')
  await flushPromises()
  return wrapper
}

async function reread(result: GitStateResult) {
  gateway.getGitState.mockResolvedValue(result)
  await useGitStore().refresh('/p')
  await flushPromises()
}

describe('推送的彈窗', () => {
  it('打開前先數每條分支，寫出目的地、數量與不包含的檔案，沒有直接推送', async () => {
    await open(onMain({ uncommittedCount: 8 }))

    expect(gateway.getGitState).toHaveBeenLastCalledWith('/p', { compareAll: false, countAll: true, rememberedTarget: null })
    expect(select().element.value).toBe('main')
    expect(lines()).toEqual(['Pushes to origin/main.', '2 commits will be pushed.', 'Your 8 uncommitted files will not be included.'])
    expect(document.activeElement).not.toBe(confirm().element)
    expect(gateway.pushBranch).not.toHaveBeenCalled()
  })

  it('遠端還沒有這條分支時寫明會多出一條，數量用單數', async () => {
    await open(ready({ uncommittedCount: 1 }))

    expect(lines()).toEqual(['Pushes to origin/feat/x.', '1 commit will be pushed.', 'This creates a new branch on origin.', 'Your 1 uncommitted file will not be included.'])
    expect(options()).toEqual(['feat/x · 1 commit'])
  })

  it('推到不同名稱的遠端分支', async () => {
    await open(ready({ branch: 'team-dev', branches: [branch('team-dev', { upstream: upstream('dev', 1) })] }))

    expect(lines()).toEqual(['Pushes to origin/dev.', '1 commit will be pushed.'])
  })

  it('目前分支排第一，沒有東西可以推的不列出', async () => {
    await open(two())

    expect(options()).toEqual(['feat/x · 1 commit', 'main · 2 commits'])
  })

  it('目前分支排第一，其餘依名稱', async () => {
    await open(ready({ branch: 'mid', branches: ['zeta', 'mid', 'alpha', 'beta'].map(name => branch(name, { unpushedCount: 1 })) }))

    expect(options()).toEqual(['mid · 1 commit', 'alpha · 1 commit', 'beta · 1 commit', 'zeta · 1 commit'])
    expect(select().element.value).toBe('mid')
  })

  it('只有分支能選，目的地不能改；打開時焦點指定在關閉鈕而不是 Push', async () => {
    await open(two())

    expect(dialog().findAll('select, input, textarea, [contenteditable]')).toHaveLength(1)
    expect(dialog().get('[aria-label="Close"]').attributes('autofocus')).toBeDefined()
    expect(confirm().attributes('autofocus')).toBeUndefined()
  })

  it('選單更新之後送出畫面上那一份 commit 與目的地', async () => {
    await open(two())
    await select().setValue('main')

    await reread(ready({ branches: [
      branch('main', { sha: 'main-2', upstream: { ...upstream('trunk', 3), remote: 'team' } }),
      branch('feat/x', { unpushedCount: 1 }),
    ], remotes: ['origin', 'team'] }))
    expect(lines()).toEqual(['Pushes to team/trunk.', '3 commits will be pushed.'])
    await confirm().trigger('click')
    await flushPromises()

    expect(gateway.pushBranch).toHaveBeenCalledExactlyOnceWith('/p', { branch: 'main', sha: 'main-2', destination: { remote: 'team', branch: 'trunk', setUpstream: false } })
  })

  it('選別條分支推送，不寫未 commit 的檔案', async () => {
    const result = two()
    if (result.kind === 'ready')
      result.state.uncommittedCount = 3
    await open(result)

    await select().setValue('main')
    expect(lines()).toEqual(['Pushes to origin/main.', '2 commits will be pushed.'])
    await confirm().trigger('click')
    await flushPromises()

    expect(gateway.pushBranch).toHaveBeenCalledExactlyOnceWith('/p', { branch: 'main', sha: 'main-sha', destination: { remote: 'origin', branch: 'main', setUpstream: false } })
  })

  it.each([
    ['Cancel', '[data-test="cancel"]', 'click'],
    ['關閉鈕', '[aria-label="Close"]', 'click'],
    ['點彈窗以外', 'dialog', 'pointerdown'],
    ['Esc', 'dialog', 'close'],
  ])('%s：關閉彈窗，沒有推送，焦點回到 Push', async (_, selector, event) => {
    const wrapper = await open(onMain())

    // jsdom 不會因為 Esc 關掉 `<dialog>`，這裡直接呼叫瀏覽器會做的 `close()`
    if (event === 'close')
      (dialog().element as HTMLDialogElement).close()
    else
      await body().get(selector).trigger(event)
    await flushPromises()

    expect(dialog().exists()).toBe(false)
    expect(gateway.pushBranch).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(wrapper.get('[data-test="push"]').element)
  })

  it('確認後馬上關閉，按鈕變成 Pushing…，連按兩下只推一次', async () => {
    gateway.pushBranch.mockReturnValue(new Promise(() => {}))
    const wrapper = await open(onMain())
    const button = confirm().element

    button.click()
    button.click()
    await flushPromises()

    expect(dialog().exists()).toBe(false)
    expect(wrapper.get('[data-test="push"]').text()).toBe('Pushing…')
    expect(gateway.pushBranch).toHaveBeenCalledTimes(1)
  })

  it('打開期間數量跟著更新', async () => {
    await open(two())
    await select().setValue('main')

    await reread(two(5))

    expect(select().element.value).toBe('main')
    expect(lines()).toContain('5 commits will be pushed.')
  })

  it('選好的分支在別處推完：變回 Choose a branch，不換成別條，之後有 commit 也不自己選回來', async () => {
    await open(two())
    await select().setValue('main')

    await reread(two(0))

    expect(select().element.value).toBe('')
    expect(options()).toEqual(['Choose a branch', 'feat/x · 1 commit'])
    expect(confirm().element.disabled).toBe(true)

    await reread(two(1))
    expect(select().element.value).toBe('')
  })

  it.each([
    ['每一條都沒有東西可以推', ready({ branches: [branch('feat/x', { unpushedCount: 0 })] })],
    ['不在分支上', ready({ branch: null })],
    ['合併做到一半', ready({ operation: 'merge' })],
    ['有衝突', ready({ conflicts: ['a'] })],
  ])('打開期間%s就關閉', async (_, next) => {
    await open(two())

    await reread(next)

    expect(dialog().exists()).toBe(false)
  })

  it('彈窗開著時多了 commit：送出的是彈窗上的那一份，失敗寫在 Git 區', async () => {
    gateway.pushBranch.mockResolvedValue({ ok: false, failure: { action: 'push', reason: 'The branches changed. Check the latest status, then try again.', output: '' } })
    const wrapper = await open(onMain())

    await confirm().trigger('click')
    await flushPromises()

    expect(gateway.pushBranch.mock.calls[0]![1].sha).toBe('main-sha')
    expect(wrapper.get('[data-test="failure"]').text()).toContain('The branches changed.')
  })

  it('關閉後不再數每條分支', async () => {
    await open(onMain())
    await dialog().get('[data-test="cancel"]').trigger('click')

    await useGitStore().refresh('/p')

    expect(gateway.getGitState).toHaveBeenLastCalledWith('/p', { compareAll: false, rememberedTarget: null })
  })
})

describe('在推送的彈窗裡展開檔案', () => {
  const paths = Array.from({ length: 8 }, (_, n) => `src/f${n}.ts`)
  const sentence = () => dialog().find<HTMLButtonElement>('[data-test="excluded"]')
  const files = () => dialog().findAll('[data-test="excluded-files"] [data-test="file"]').map(row => row.attributes('title'))
  const onTwo = (...changed: string[]) => ready({ ...uncommitted(...changed), branch: 'main', branches: [
    branch('main', { upstream: upstream('main', 2) }),
    branch('fix/y', { unpushedCount: 1 }),
  ] })

  it('推送前確認：按那句話在下面列出檔案，再按收起，沒有推送，Push 仍然可以按', async () => {
    await open(onMain(uncommitted(...paths)))
    expect(sentence().text()).toBe('Your 8 uncommitted files will not be included.')
    expect(sentence().attributes('aria-expanded')).toBe('false')
    expect(sentence().find('.i-lucide-chevron-right').classes()).not.toContain('rotate-90')
    expect(files()).toEqual([])

    await sentence().trigger('click')

    expect(sentence().attributes('aria-expanded')).toBe('true')
    expect(sentence().find('.i-lucide-chevron-right').classes()).toContain('rotate-90')
    expect(files()).toEqual(paths)
    expect(confirm().element.disabled).toBe(false)
    expect(gateway.pushBranch).not.toHaveBeenCalled()

    await sentence().trigger('click')
    expect(files()).toEqual([])
  })

  it('超過 300 個：那句話寫全部的數量，清單最後寫還有幾個，按鈕在清單外面', async () => {
    const shown = Array.from({ length: 300 }, (_, n) => `f${n}`)
    await open(onMain({ uncommittedCount: 312, uncommittedFiles: uncommitted(...shown).uncommittedFiles }))
    expect(sentence().text()).toBe('Your 312 uncommitted files will not be included.')

    await sentence().trigger('click')

    const list = dialog().get('[data-test="excluded-files"]')
    expect(files()).toEqual(shown)
    expect(list.get('[data-test="more-files"]').text()).toBe('and 12 more')
    expect(list.element.contains(confirm().element)).toBe(false)
    expect(confirm().element.closest('footer')).not.toBeNull()
  })

  it('清單不在 role="status" 裡，那句話在裡面', async () => {
    await open(onMain(uncommitted(...paths)))

    await sentence().trigger('click')

    expect(sentence().element.closest('[role="status"]')).not.toBeNull()
    expect(dialog().get('[data-test="excluded-files"]').element.closest('[role="status"]')).toBeNull()
  })

  it('展開期間重新讀取：維持展開並更新內容', async () => {
    await open(onMain(uncommitted(...paths)))
    await sentence().trigger('click')

    await reread(onMain(uncommitted('a', 'b')))

    expect(sentence().text()).toBe('Your 2 uncommitted files will not be included.')
    expect(files()).toEqual(['a', 'b'])
  })

  it('再打開一次是收起的', async () => {
    const wrapper = await open(onMain(uncommitted('a')))
    await sentence().trigger('click')
    await dialog().get('[data-test="cancel"]').trigger('click')

    await wrapper.get('[data-test="push"]').trigger('click')
    await flushPromises()

    expect(sentence().attributes('aria-expanded')).toBe('false')
    expect(files()).toEqual([])
  })

  it('選別條分支：那句話與檔案都不出現', async () => {
    await open(onTwo('a'))
    await sentence().trigger('click')

    await select().setValue('fix/y')

    expect(sentence().exists()).toBe(false)
    expect(files()).toEqual([])
    expect(dialog().text()).not.toContain('uncommitted')
  })

  it.each([
    ['那句話的按鈕', '[data-test="excluded"]'],
    ['展開的清單', '[data-test="excluded-files"]'],
  ])('焦點在%s上時檔案全部 commit 完：焦點留在彈窗裡', async (_, selector) => {
    await open(onMain(uncommitted(...paths)))
    await sentence().trigger('click')
    const focused = dialog().get<HTMLElement>(selector).element
    focused.focus()
    expect(document.activeElement).toBe(focused)

    await reread(onMain())

    expect(sentence().exists()).toBe(false)
    expect(document.activeElement).not.toBe(document.body)
    expect(dialog().element.contains(document.activeElement)).toBe(true)
  })

  it('焦點在分支選單上時換到別條分支讓那句話消失：焦點留在選單', async () => {
    await open(onTwo('a'))
    select().element.focus()

    await select().setValue('fix/y')
    await flushPromises()

    expect(sentence().exists()).toBe(false)
    expect(document.activeElement).toBe(select().element)
  })
})
