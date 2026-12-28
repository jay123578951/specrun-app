// @vitest-environment jsdom
import type { GitStateResult } from '../api/git/types'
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
  previewMerge: vi.fn(),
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
  gateway.mergeBranch.mockResolvedValue({ ok: true })
  gateway.previewMerge.mockResolvedValue({ kind: 'unknown' })
})

const body = () => new DOMWrapper(document.body)
const dialog = () => body().find('dialog')

async function open(result: GitStateResult = ready()) {
  gateway.getGitState.mockResolvedValue(result)
  await useGitStore().refresh('/p')
  const wrapper = mount(GitSection, { props: { path: '/p' }, attachTo: document.body })
  await wrapper.get('[data-test="merge"]').trigger('click')
  await flushPromises()
  return wrapper
}

const diverged = ready({ branches: [
  branch('feat/x'),
  branch('old', { comparison: { onlyBranch: 0, onlyHead: 1 } }),
  branch('dev', { comparison: { onlyBranch: 3, onlyHead: 2 } }),
  branch('main', { comparison: { onlyBranch: 0, onlyHead: 2 } }),
] })

describe('合併的彈窗', () => {
  it('打開前先重新讀取並比較所有分支，沒有直接合併', async () => {
    await open()

    expect(gateway.getGitState).toHaveBeenLastCalledWith('/p', { compareAll: true, rememberedTarget: null })
    expect(gateway.mergeBranch).not.toHaveBeenCalled()
    expect(dialog().get('select').element.value).toBe('dev')
    expect(dialog().get<HTMLInputElement>('input[type="checkbox"]').element.checked).toBe(true)
    expect(dialog().text()).toContain('Delete feat/x afterwards')
    expect(dialog().get('[data-test="note"]').text()).toBe('No conflicts. dev just moves forward.')
  })

  it('有檔案沒 commit 時寫明不包含，仍然可以合併', async () => {
    await open(ready({ uncommittedCount: 3 }))

    expect(dialog().get('[data-test="note"]').text()).toBe('No conflicts. dev just moves forward.')
    expect(dialog().get('[data-test="excluded"]').text()).toBe('Your 3 uncommitted files will not be included.')
    expect(dialog().find('[data-test="confirm"]').exists()).toBe(true)
  })

  it.each([
    ['Cancel', '[data-test="cancel"]', 'click'],
    ['關閉鈕', '[aria-label="Close"]', 'click'],
    ['點彈窗以外', 'dialog', 'pointerdown'],
  ])('%s 關閉彈窗，不合併，焦點回到按鈕', async (_, selector, event) => {
    const wrapper = await open()
    dialog().get<HTMLButtonElement>('[aria-label="Close"]').element.focus()

    await body().get(selector).trigger(event)

    expect(dialog().exists()).toBe(false)
    expect(gateway.mergeBranch).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(wrapper.get('[data-test="merge"]').element)
  })

  it('按 Merge 帶著畫面上的 commit 合併，不勾就不刪分支', async () => {
    await open()

    await dialog().get('input[type="checkbox"]').setValue(false)
    await dialog().get('[data-test="confirm"]').trigger('click')
    await flushPromises()

    expect(gateway.mergeBranch).toHaveBeenCalledWith('/p', { branch: 'feat/x', head: 'abcdef1234', target: 'dev', targetSha: 'dev-sha', deleteBranch: false })
    expect(dialog().exists()).toBe(false)
  })

  it('檢查不出來時只能複製，換成接得上去的目標恢復 Merge', async () => {
    await open(diverged)

    expect(dialog().findAll('option').map(option => option.text())).toEqual(['dev', 'main', 'old'])
    expect(dialog().find('[data-test="confirm"]').exists()).toBe(false)
    expect(dialog().get('[data-test="note"]').text()).toBe('dev has commits this branch does not. Copy this request to get it merged.')

    await dialog().get('[data-test="copy"]').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith(dialog().get('textarea').element.value)
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('merge feat/x into dev'))
    expect(dialog().get('[data-test="copy"]').text()).toBe('Copied')

    await dialog().get('select').setValue('main')
    expect(dialog().find('[data-test="confirm"]').exists()).toBe(true)
    expect(dialog().find('textarea').exists()).toBe(false)
  })

  it('目標已經有全部內容時沒有 Merge', async () => {
    await open(ready({ branches: [
      branch('feat/x'),
      branch('dev', { comparison: { onlyBranch: 0, onlyHead: 2 } }),
      branch('main', { comparison: { onlyBranch: 1, onlyHead: 0 } }),
    ] }))

    await dialog().get('select').setValue('main')

    expect(dialog().get('[data-test="note"]').text()).toBe('main already has everything on this branch.')
    expect(dialog().find('[data-test="confirm"]').exists()).toBe(false)
  })

  it.each([
    ['目前分支改變', ready({ branch: 'other' })],
    ['出現做到一半的合併', ready({ operation: 'merge', conflicts: ['a'] })],
  ])('打開期間%s就關閉', async (_, next) => {
    await open()

    gateway.getGitState.mockResolvedValue(next)
    await useGitStore().refresh('/p')
    await flushPromises()

    expect(dialog().exists()).toBe(false)
  })

  it('打開期間狀態更新時內容跟著換', async () => {
    await open()

    gateway.getGitState.mockResolvedValue(ready({ uncommittedCount: 1 }))
    await useGitStore().refresh('/p')
    await flushPromises()

    expect(dialog().get('[data-test="excluded"]').text()).toBe('Your 1 uncommitted file will not be included.')
  })

  it('關閉後不再比較所有分支', async () => {
    await open()
    await dialog().get('[data-test="cancel"]').trigger('click')

    await useGitStore().refresh('/p')

    expect(gateway.getGitState).toHaveBeenLastCalledWith('/p', { compareAll: false, rememberedTarget: null })
  })

  it('讀取期間元件被移除就不打開', async () => {
    gateway.getGitState.mockResolvedValue(ready())
    await useGitStore().refresh('/p')
    const wrapper = mount(GitSection, { props: { path: '/p' }, attachTo: document.body })
    await wrapper.get('[data-test="merge"]').trigger('click')

    wrapper.unmount()
    await flushPromises()

    expect(dialog().exists()).toBe(false)
    await useGitStore().refresh('/p')
    expect(gateway.getGitState).toHaveBeenLastCalledWith('/p', { compareAll: false, rememberedTarget: null })
  })
})

describe('合併的彈窗：其他情況', () => {
  it('按下後重新讀到衝突就不打開', async () => {
    gateway.getGitState.mockResolvedValue(ready())
    await useGitStore().refresh('/p')
    const wrapper = mount(GitSection, { props: { path: '/p' }, attachTo: document.body })
    gateway.getGitState.mockResolvedValue(ready({ operation: 'merge', conflicts: ['a'] }))

    await wrapper.get('[data-test="merge"]').trigger('click')
    await flushPromises()

    expect(dialog().exists()).toBe(false)
    expect(wrapper.get('[data-test="blocked-copy"]').text()).toBe('Copy')
  })

  it('瀏覽器按 Esc 直接關掉彈窗時：移除、不合併、焦點回到按鈕', async () => {
    const wrapper = await open()
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    dialog().get('[aria-label="Close"]').element.dispatchEvent(escape)
    expect(escape.defaultPrevented).toBe(false)

    dialog().get<HTMLButtonElement>('[aria-label="Close"]').element.focus()
    ;(dialog().element as HTMLDialogElement).close()
    await flushPromises()

    expect(dialog().exists()).toBe(false)
    expect(gateway.mergeBranch).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(wrapper.get('[data-test="merge"]').element)
  })

  it('接不上去時複製被拒就不顯示 Copied', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    await open(diverged)

    await dialog().get('[data-test="copy"]').trigger('click')
    await flushPromises()

    expect(dialog().get('[data-test="copy"]').text()).toBe('Copy')
  })
})

describe('合併的彈窗：選目標', () => {
  const compared = { comparison: { onlyBranch: 0, onlyHead: 2 } }
  const branches = [branch('feat/x'), branch('develop', compared), branch('jay', compared), branch('main', compared)]
  const select = () => dialog().get<HTMLSelectElement>('select')
  const confirm = () => dialog().find<HTMLButtonElement>('[data-test="confirm"]')
  const remembered = async () => {
    await useGitStore().refresh('/p')
    return gateway.getGitState.mock.lastCall![1].rememberedTarget
  }

  async function openOn(result: GitStateResult) {
    gateway.getGitState.mockResolvedValue(result)
    await useGitStore().refresh('/p')
    const wrapper = mount(GitSection, { props: { path: '/p' }, attachTo: document.body })
    await wrapper.get('[data-test="merge"]').trigger('click')
    await flushPromises()
  }

  it('預設是合併目標，選單列出目前分支以外的所有分支', async () => {
    await open(ready({ branches, mergeTarget: 'jay' }))

    expect(select().element.value).toBe('jay')
    expect(dialog().findAll('option').map(option => option.text())).toEqual(['develop', 'jay', 'main'])
  })

  it('還不知道目標時是空的，Merge 不能按；選了才能按，不會誤用第一條', async () => {
    await open(ready({ branches, mergeTarget: null, remotes: [] }))

    expect(select().element.value).toBe('')
    expect(confirm().element.disabled).toBe(true)
    expect(dialog().find('[data-test="note"]').exists()).toBe(false)
    await confirm().trigger('click')
    expect(gateway.mergeBranch).not.toHaveBeenCalled()

    await select().setValue('main')
    expect(confirm().element.disabled).toBe(false)
    await confirm().trigger('click')
    await flushPromises()

    expect(gateway.mergeBranch).toHaveBeenCalledExactlyOnceWith('/p', expect.objectContaining({ target: 'main', targetSha: 'main-sha' }))
  })

  it('在合併目標自己身上：預設遠端的預設分支，沒有就留空', async () => {
    const onJay = { branch: 'jay', branches, mergeTarget: 'jay' }
    await openOn(ready({ ...onJay, remoteDefaultBranches: ['main'] }))
    expect(select().element.value).toBe('main')
    await dialog().get('[data-test="cancel"]').trigger('click')

    await openOn(ready(onJay))
    expect(select().element.value).toBe('')
    expect(confirm().element.disabled).toBe(true)
  })

  it('推過的分支預設不刪，沒推過的預設刪', async () => {
    const checked = () => dialog().get<HTMLInputElement>('input[type="checkbox"]').element.checked
    await openOn(ready({ branch: 'develop', branches: [branch('develop', { upstream: upstream('develop') }), branch('main', compared)], mergeTarget: 'main' }))
    expect(dialog().text()).toContain('Delete develop afterwards')
    expect(checked()).toBe(false)
    await confirm().trigger('click')
    await flushPromises()
    expect(gateway.mergeBranch).toHaveBeenCalledWith('/p', expect.objectContaining({ branch: 'develop', deleteBranch: false }))
  })

  it('換目標後合併就記住；換了再取消不記', async () => {
    await open(ready({ branches, mergeTarget: 'jay' }))
    await select().setValue('develop')
    await dialog().get('[data-test="cancel"]').trigger('click')
    expect(await remembered()).toBeNull()

    await body().get('[data-test="merge"]').trigger('click')
    await flushPromises()
    expect(select().element.value).toBe('jay')
    await select().setValue('develop')
    await confirm().trigger('click')
    await flushPromises()
    expect(await remembered()).toBe('develop')
  })

  it('按 Copy 也記住當下的選擇', async () => {
    await open(ready({ branches: [...branches, branch('trunk', { comparison: { onlyBranch: 1, onlyHead: 2 } })], mergeTarget: 'jay' }))
    await select().setValue('trunk')
    await flushPromises()
    await dialog().get('[data-test="copy"]').trigger('click')
    await flushPromises()

    expect(select().element.value).toBe('trunk')
    await dialog().get('[data-test="cancel"]').trigger('click')
    expect(await remembered()).toBe('trunk')
  })

  it('打開期間重讀：選好的目標留著，即使合併目標變了', async () => {
    await open(ready({ branches, mergeTarget: 'jay' }))
    await select().setValue('develop')

    gateway.getGitState.mockResolvedValue(ready({ branches, mergeTarget: 'main', uncommittedCount: 1 }))
    await useGitStore().refresh('/p')
    await flushPromises()

    expect(dialog().get('[data-test="excluded"]').text()).toContain('Your 1 uncommitted file')
    expect(select().element.value).toBe('develop')
  })

  it('打開期間選好的分支被刪掉：變成空的，不改用別條', async () => {
    await open(ready({ branches, mergeTarget: 'jay' }))

    gateway.getGitState.mockResolvedValue(ready({ branches: branches.filter(each => each.name !== 'jay'), mergeTarget: 'main' }))
    await useGitStore().refresh('/p')
    await flushPromises()

    expect(select().element.value).toBe('')
    expect(confirm().element.disabled).toBe(true)
  })

  it('讀完發現只剩目前分支就不打開', async () => {
    gateway.getGitState.mockResolvedValue(ready())
    await useGitStore().refresh('/p')
    const wrapper = mount(GitSection, { props: { path: '/p' }, attachTo: document.body })
    gateway.getGitState.mockResolvedValue(ready({ branches: [branch('feat/x', { unpushedCount: 1 })], mergeTarget: null }))

    await wrapper.get('[data-test="merge"]').trigger('click')
    await flushPromises()

    expect(dialog().exists()).toBe(false)
    expect(wrapper.find('[data-test="merge"]').exists()).toBe(false)
    expect(wrapper.get('[data-test="push"]').text()).toBe('Push')
  })
})

describe('合併的彈窗：目標有這條分支沒有的 commit', () => {
  const two = (sha = 'dev-sha', mainSha = 'main-sha') => ready({ branches: [
    branch('feat/x'),
    branch('dev', { sha, comparison: { onlyBranch: 1, onlyHead: 2 } }),
    branch('main', { sha: mainSha, comparison: { onlyBranch: 1, onlyHead: 2 } }),
  ] })
  const note = () => dialog().get('[data-test="note"]').text()
  const confirm = () => dialog().find<HTMLButtonElement>('[data-test="confirm"]')
  const files = () => dialog().findAll('[data-test="conflicts"] li').map(item => item.text())

  function pending() {
    const answers: ((value: unknown) => void)[] = []
    gateway.previewMerge.mockImplementation(() => new Promise(resolve => answers.push(resolve)))
    return async (index: number, value: unknown) => {
      answers[index]!(value)
      await flushPromises()
    }
  }

  it('檢查途中寫明，Merge 不能按；沒有衝突就能合併', async () => {
    const answer = pending()
    await open(two())

    expect(gateway.previewMerge).toHaveBeenCalledExactlyOnceWith('/p', { head: 'abcdef1234', targetSha: 'dev-sha' })
    expect(note()).toBe('Checking for conflicts…')
    expect(confirm().element.disabled).toBe(true)
    await confirm().trigger('click')
    expect(gateway.mergeBranch).not.toHaveBeenCalled()
    expect(dialog().find('[data-test="copy"]').exists()).toBe(false)

    await answer(0, { kind: 'clean', tree: 't' })
    expect(note()).toBe('No conflicts. This adds a merge commit to dev.')
    expect(dialog().find('textarea').exists()).toBe(false)
    await confirm().trigger('click')
    await flushPromises()
    expect(gateway.mergeBranch).toHaveBeenCalledWith('/p', { branch: 'feat/x', head: 'abcdef1234', target: 'dev', targetSha: 'dev-sha', deleteBranch: true })
  })

  it.each([
    [['src/a.ts'], 'dev and this branch have conflicts in 1 file. Copy this request to get it merged.'],
    [['src/a.ts', 'b'], 'dev and this branch have conflicts in 2 files. Copy this request to get them merged.'],
  ])('有衝突 %j：列出檔案，只能複製，複製的文字也有', async (conflicts, text) => {
    gateway.previewMerge.mockResolvedValue({ kind: 'conflicts', files: conflicts })
    await open(two())

    expect(note()).toBe(text)
    expect(files()).toEqual(conflicts)
    expect(confirm().exists()).toBe(false)
    await dialog().get('[data-test="copy"]').trigger('click')
    await flushPromises()
    for (const file of conflicts)
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining(`- ${file}`))
    expect(gateway.mergeBranch).not.toHaveBeenCalled()
  })

  it('結果放在一直存在的 status 區塊裡，不含檔案清單與請求文字', async () => {
    const answer = pending()
    await open(two())
    const region = dialog().get('[data-test="note"]').element.closest('[role="status"]')!
    expect(region).not.toBeNull()

    await answer(0, { kind: 'conflicts', files: ['src/a.ts'] })

    expect(dialog().get('[data-test="note"]').element.closest('[role="status"]')).toBe(region)
    expect(region.textContent).toContain('have conflicts in 1 file')
    expect(region.querySelector('ul, textarea')).toBeNull()
  })

  it('換目標就重查，不顯示上一次的結果，晚到的結果丟掉', async () => {
    const answer = pending()
    await open(two())

    await dialog().get('select').setValue('main')
    expect(gateway.previewMerge).toHaveBeenLastCalledWith('/p', { head: 'abcdef1234', targetSha: 'main-sha' })
    await answer(1, { kind: 'clean', tree: 't' })
    await answer(0, { kind: 'conflicts', files: ['old'] })

    expect(note()).toBe('No conflicts. This adds a merge commit to main.')
    expect(files()).toEqual([])

    await dialog().get('select').setValue('dev')
    expect(note()).toBe('Checking for conflicts…')
  })

  it('換成可以直接接上去的目標：回到 Merge，不再列檔案', async () => {
    gateway.previewMerge.mockResolvedValue({ kind: 'conflicts', files: ['src/a.ts'] })
    await open(ready({ branches: [...diverged.kind === 'ready' ? diverged.state.branches.filter(each => each.name !== 'main') : [], branch('main', { comparison: { onlyBranch: 0, onlyHead: 2 } })] }))
    expect(files()).toEqual(['src/a.ts'])

    await dialog().get('select').setValue('main')

    expect(confirm().element.disabled).toBe(false)
    expect(files()).toEqual([])
    expect(gateway.previewMerge).toHaveBeenCalledTimes(1)
  })

  it('重讀後 commit 沒變不重查，變了才重查', async () => {
    gateway.previewMerge.mockResolvedValue({ kind: 'clean', tree: 't' })
    await open(two())
    const reread = async (result: GitStateResult) => {
      gateway.getGitState.mockResolvedValue(result)
      await useGitStore().refresh('/p')
      await flushPromises()
    }

    await reread(two())
    expect(gateway.previewMerge).toHaveBeenCalledTimes(1)

    const answer = pending()
    await reread(two('dev-new'))
    expect(gateway.previewMerge).toHaveBeenLastCalledWith('/p', { head: 'abcdef1234', targetSha: 'dev-new' })
    expect(note()).toBe('Checking for conflicts…')
    expect(confirm().element.disabled).toBe(true)
    await answer(0, { kind: 'conflicts', files: ['x'] })
    expect(files()).toEqual(['x'])
  })
})

describe('在合併的彈窗裡展開檔案', () => {
  const sentence = () => dialog().find<HTMLButtonElement>('[data-test="excluded"]')
  const files = () => dialog().findAll('[data-test="excluded-files"] [data-test="file"]').map(row => row.attributes('title'))
  const ahead = { comparison: { onlyBranch: 0, onlyHead: 2 } }
  const behind = { comparison: { onlyBranch: 1, onlyHead: 2 } }

  async function reread(result: GitStateResult) {
    gateway.getGitState.mockResolvedValue(result)
    await useGitStore().refresh('/p')
    await flushPromises()
  }

  it('合併前確認：選了目標後按那句話，原本的說明與勾選框不變', async () => {
    await open(ready({ ...uncommitted('a', 'b', 'c'), branches: [branch('feat/x'), branch('dev', ahead), branch('main', ahead)] }))
    await dialog().get('select').setValue('main')
    const before = [dialog().get('[data-test="note"]').text(), dialog().get<HTMLInputElement>('input[type="checkbox"]').element.checked]

    await sentence().trigger('click')

    expect(sentence().attributes('aria-expanded')).toBe('true')
    expect(files()).toEqual(['a', 'b', 'c'])
    expect([dialog().get('[data-test="note"]').text(), dialog().get<HTMLInputElement>('input[type="checkbox"]').element.checked]).toEqual(before)
    expect(dialog().get<HTMLButtonElement>('[data-test="confirm"]').element.disabled).toBe(false)
    expect(gateway.mergeBranch).not.toHaveBeenCalled()
  })

  it('合併有衝突：兩份清單分開列出，Copy 仍然可以按', async () => {
    gateway.previewMerge.mockResolvedValue({ kind: 'conflicts', files: ['src/a.ts'] })
    await open(ready({ ...uncommitted('x', 'y', 'z'), branches: [branch('feat/x'), branch('dev', behind)] }))

    await sentence().trigger('click')

    expect(dialog().findAll('[data-test="conflicts"] li').map(item => item.text())).toEqual(['src/a.ts'])
    expect(files()).toEqual(['x', 'y', 'z'])
    expect(dialog().get<HTMLButtonElement>('[data-test="copy"]').element.disabled).toBe(false)
    expect(dialog().find('textarea').exists()).toBe(true)
  })

  it('清單不在 role="status" 裡；展開期間重新讀取仍然展開，檢查結果換了也是', async () => {
    gateway.previewMerge.mockResolvedValue({ kind: 'conflicts', files: ['src/a.ts'] })
    await open(ready({ ...uncommitted('a'), branches: [branch('feat/x'), branch('dev', ahead)] }))
    await sentence().trigger('click')
    expect(sentence().element.closest('[role="status"]')).not.toBeNull()
    expect(dialog().get('[data-test="excluded-files"]').element.closest('[role="status"]')).toBeNull()

    await reread(ready({ ...uncommitted('a', 'b'), branches: [branch('feat/x'), branch('dev', behind)] }))

    expect(dialog().find('[data-test="conflicts"]').exists()).toBe(true)
    expect(sentence().attributes('aria-expanded')).toBe('true')
    expect(files()).toEqual(['a', 'b'])
  })

  it('再打開一次是收起的', async () => {
    const wrapper = await open(ready(uncommitted('a')))
    await sentence().trigger('click')
    await dialog().get('[data-test="cancel"]').trigger('click')

    await wrapper.get('[data-test="merge"]').trigger('click')
    await flushPromises()

    expect(sentence().attributes('aria-expanded')).toBe('false')
    expect(files()).toEqual([])
  })

  it('還沒選目標時不寫那句話', async () => {
    await open(ready({ ...uncommitted('a'), mergeTarget: null, remotes: [] }))

    expect(sentence().exists()).toBe(false)
  })

  it.each([
    ['那句話的按鈕', '[data-test="excluded"]'],
    ['展開的清單', '[data-test="excluded-files"]'],
  ])('焦點在%s上時檔案全部 commit 完：焦點留在彈窗裡', async (_, selector) => {
    await open(ready(uncommitted('a')))
    await sentence().trigger('click')
    const focused = dialog().get<HTMLElement>(selector).element
    focused.focus()
    expect(document.activeElement).toBe(focused)

    await reread(ready())

    expect(sentence().exists()).toBe(false)
    expect(document.activeElement).not.toBe(document.body)
    expect(dialog().element.contains(document.activeElement)).toBe(true)
  })
})
