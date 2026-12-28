// @vitest-environment jsdom
import type { GitActionResult, GitFailure, GitStateResult } from '../api/git/types'
import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useGitStore } from '../stores/git'
import { useProjectsStore } from '../stores/projects'
import { branch, onDev, ready, upstream } from './git-fixture'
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

async function failPush(failure: Partial<GitFailure> = {}) {
  const wrapper = await open(onDev())
  pushFails(failure)
  await press(wrapper, '[data-test="push"]')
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
    const wrapper = await open(ready({ unpushedCount: 2 }))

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

    await press(wrapper, '[data-test="push"]')

    expect(gateway.pushBranch).toHaveBeenCalledTimes(1)
    expect(writeText).not.toHaveBeenCalled()
  })

  it('沒有做得了的動作時沒有按鈕，也不留那一排', async () => {
    const wrapper = await open(onDev(0))

    expect(status(wrapper)).toEqual(['Everything is committed and pushed'])
    expect(wrapper.find('[data-test="actions"]').exists()).toBe(false)
  })

  it('只有一條分支、沒推過時只有 Push', async () => {
    const wrapper = await open(ready({ branches: [branch('feat/x')], mergeTarget: null }))

    expect(buttons(wrapper)).toEqual(['Push'])
  })

  it('沒有遠端時只有 Merge', async () => {
    const wrapper = await open(ready({ remotes: [], branches: [branch('trunk'), branch('feat/x')], mergeTarget: null }))

    expect(buttons(wrapper)).toEqual(['Merge'])
  })

  it('剛開的分支寫 Nothing to commit，仍有 Merge 與 Push', async () => {
    const wrapper = await open(ready({ unpushedCount: 0 }))

    expect(status(wrapper)).toEqual(['Nothing to commit'])
    expect(buttons(wrapper)).toEqual(['Merge', 'Push'])
  })

  it('只有遠端有新 commit 時寫出數字，沒有 Push', async () => {
    const wrapper = await open(onDev(0, 4))

    expect(status(wrapper)).toEqual(['4 new commits on origin/dev'])
    expect(pushButton(wrapper).exists()).toBe(false)
  })

  it('推送的目的地寫在滑鼠停留的說明', async () => {
    const wrapper = await open(onDev())

    expect(pushButton(wrapper).attributes('title')).toBe('Push to origin/dev')
  })

  it('目的地名稱不同時狀態與說明都寫出', async () => {
    const wrapper = await open(ready({ branch: 'team-dev', branches: [branch('team-dev', { upstream: upstream('dev', 1) })] }))

    expect(status(wrapper)).toEqual(['1 committed', 'Pushes to origin/dev'])
    expect(pushButton(wrapper).attributes('title')).toBe('Push to origin/dev')
  })

  it('合併按鈕不寫目標的名稱', async () => {
    const wrapper = await open(ready())

    expect(mergeButton(wrapper).text()).toBe('Merge')
    expect(mergeButton(wrapper).attributes('title')).toBeUndefined()
  })

  it('沒推過的分支按 Push 直接推送，不開彈窗', async () => {
    const wrapper = await open(ready())
    gateway.pushBranch.mockResolvedValue({ ok: true })

    await press(wrapper, '[data-test="push"]')

    expect(gateway.pushBranch).toHaveBeenCalledExactlyOnceWith('/p', { branch: 'feat/x', destination: { remote: 'origin', branch: 'feat/x', setUpstream: true } })
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('推過的分支有 Merge 與 Push，推完只剩 Merge，焦點留在 Git 區', async () => {
    const pushed = (ahead: number) => ready({ branches: [branch('dev', { upstream: upstream('dev') }), branch('feat/x', { upstream: upstream('feat/x', ahead) })] })
    const wrapper = await open(pushed(1))
    expect(buttons(wrapper)).toEqual(['Merge', 'Push'])
    gateway.getGitState.mockResolvedValue(pushed(0))
    gateway.pushBranch.mockResolvedValue({ ok: true })

    await press(wrapper, '[data-test="push"]')

    expect(buttons(wrapper)).toEqual(['Merge'])
    expect(document.activeElement).toBe(wrapper.element)
    expect(gateway.mergeBranch).not.toHaveBeenCalled()
    expect(wrapper.find('dialog').exists()).toBe(false)
  })

  it('按鈕全部消失後焦點留在 Git 區', async () => {
    const wrapper = await open(onDev())
    gateway.getGitState.mockResolvedValue(onDev(0))
    gateway.pushBranch.mockResolvedValue({ ok: true })

    await press(wrapper, '[data-test="push"]')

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

  it('讀取期間已經開始推送就不打開彈窗', async () => {
    const wrapper = await open(ready())
    const done = pendingRead()
    gateway.pushBranch.mockReturnValue(new Promise(() => {}))
    await press(wrapper, '[data-test="merge"]')

    await press(wrapper, '[data-test="push"]')
    done(ready())
    await flushPromises()

    expect(pushButton(wrapper).text()).toBe('Pushing…')
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('窄視窗不顯示圖示，轉動中的圖示照樣顯示', async () => {
    const wrapper = await open(ready())
    const hidden = 'max-[1180px]:!hidden'
    expect(mergeButton(wrapper).get('span').classes()).toContain(hidden)
    expect(pushButton(wrapper).get('span').classes()).toContain(hidden)
    gateway.pushBranch.mockReturnValue(new Promise(() => {}))

    await press(wrapper, '[data-test="push"]')

    expect(pushButton(wrapper).get('span').classes()).not.toContain(hidden)
    expect(mergeButton(wrapper).get('span').classes()).toContain(hidden)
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
    await press(wrapper, '[data-test="push"]')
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

    await press(wrapper, '[data-test="push"]')
    await press(wrapper, '[data-test="push"]')
    await press(wrapper, '[data-test="merge"]')

    expect(buttons(wrapper)).toEqual(['Merge', 'Pushing…'])
    expect(mergeButton(wrapper).attributes('aria-disabled')).toBe('true')
    expect(pushButton(wrapper).attributes('aria-disabled')).toBe('true')
    expect(mergeButton(wrapper).classes()).toContain('opacity-55')
    expect(gateway.pushBranch).toHaveBeenCalledTimes(1)
    expect(gateway.getGitState).toHaveBeenCalledTimes(reads)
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
      await press(wrapper, '[data-test="push"]')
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

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('In the project at /p, specrun could not push the branch dev.'))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('git says no'))
    expect(failureCopy(wrapper).text()).toBe('Copied')
    expect(failureCopy(wrapper).find('.i-lucide-check').exists()).toBe(true)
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
    expect(inMessage).toContain(`In the project at /p, specrun ${step}`)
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
    await press(wrapper, '[data-test="push"]')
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

    await press(wrapper, '[data-test="push"]')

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
