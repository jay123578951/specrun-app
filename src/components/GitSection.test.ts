// @vitest-environment jsdom
import type { GitActionResult, GitStateResult } from '../api/git/types'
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
const status = (wrapper: Awaited<ReturnType<typeof open>>) => wrapper.get('p[role="status"]').element.textContent!.trim()
const primary = (wrapper: Awaited<ReturnType<typeof open>>) => wrapper.find('[data-test="primary"]')

function pushFails(action: 'push' | 'delete-branch' = 'push', output = 'git says no'): void {
  gateway.pushBranch.mockResolvedValue({ ok: false, failure: { action, reason: 'The remote has new commits.', output } })
}

async function failPush() {
  const wrapper = await open(onDev())
  pushFails()
  await primary(wrapper).trigger('click')
  await flushPromises()
  return wrapper
}

const more = (wrapper: Awaited<ReturnType<typeof open>>) => wrapper.find('[aria-label="More"]')

async function menuOf(wrapper: Awaited<ReturnType<typeof open>>) {
  if (!more(wrapper).exists())
    return []
  await more(wrapper).trigger('click')
  const items = wrapper.findAll('[aria-label="More actions"] button').map(item => item.text())
  await more(wrapper).trigger('click')
  return items
}

describe('git 區的內容', () => {
  it('開發分支顯示名稱、狀態與 Merge', async () => {
    const wrapper = await open(ready())

    expect(wrapper.get('[data-test="branch"]').text()).toBe('feat/x')
    expect(status(wrapper)).toBe('2 commits not in dev')
    expect(primary(wrapper).text()).toBe('Merge')
    expect(await menuOf(wrapper)).toEqual(['Push'])
  })

  it('有檔案沒 commit 時一併寫出', async () => {
    const wrapper = await open(ready({ uncommittedCount: 3 }))

    expect(status(wrapper)).toBe('3 uncommitted files  ·  2 commits not in dev')
  })

  it('都做完了沒有主要按鈕', async () => {
    const wrapper = await open(onDev(0))

    expect(status(wrapper)).toBe('Everything is committed and pushed')
    expect(primary(wrapper).exists()).toBe(false)
  })

  it('推送的目的地寫在滑鼠停留的說明', async () => {
    const wrapper = await open(onDev())

    expect(primary(wrapper).attributes('title')).toBe('Push to origin/dev')
  })

  it('目的地名稱不同時狀態與說明都寫出', async () => {
    const wrapper = await open(ready({ branch: 'team-dev', branches: [branch('team-dev', { upstream: upstream('dev', 1) })] }))

    expect(status(wrapper)).toBe('1 commit to push to origin/dev')
    expect(primary(wrapper).text()).toBe('Push')
    expect(primary(wrapper).attributes('title')).toBe('Push to origin/dev')
  })

  it('合併按鈕不寫目標的名稱', async () => {
    const wrapper = await open(ready())

    expect(primary(wrapper).attributes('title') ?? '').not.toContain('dev')
  })

  it('「⋯」裡的 Push 說明目的地，按下直接推送', async () => {
    const wrapper = await open(ready())
    gateway.pushBranch.mockResolvedValue({ ok: true })
    await more(wrapper).trigger('click')
    const push = wrapper.get('[data-test="menu-push"]')
    expect(push.attributes('title')).toBe('Push to origin/feat/x')

    await push.trigger('click')
    await flushPromises()

    expect(gateway.pushBranch).toHaveBeenCalledExactlyOnceWith('/p', { branch: 'feat/x', destination: { remote: 'origin', branch: 'feat/x', setUpstream: true } })
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('從「⋯」按 Merge：讀取期間「⋯」顯示進行中，主要按鈕不變，讀完打開彈窗', async () => {
    const wrapper = await open(ready({ branches: [branch('dev', { comparison: { onlyBranch: 0, onlyHead: 2 } }), branch('feat/x', { upstream: upstream('feat/x', 1) })] }))
    let done!: (result: GitStateResult) => void
    const result = gateway.getGitState.getMockImplementation()!()
    gateway.getGitState.mockReturnValue(new Promise<GitStateResult>(resolve => (done = resolve)))
    await more(wrapper).trigger('click')

    await wrapper.get('[data-test="menu-merge"]').trigger('click')

    expect(more(wrapper).attributes('aria-busy')).toBe('true')
    expect(more(wrapper).find('.animate-spin').exists()).toBe(true)
    expect(primary(wrapper).text()).toBe('Push')
    expect(primary(wrapper).find('.animate-spin').exists()).toBe(false)
    expect(document.querySelector('dialog')).toBeNull()

    done(await result)
    await flushPromises()

    expect(more(wrapper).attributes('aria-busy')).toBeUndefined()
    expect(document.querySelector('dialog')).not.toBeNull()
    await body().get('dialog [data-test="cancel"]').trigger('click')
    expect(document.activeElement).toBe(more(wrapper).element)
  })

  it('讀取期間已經開始推送就不打開彈窗', async () => {
    const wrapper = await open(ready({ branches: [branch('dev', { comparison: { onlyBranch: 0, onlyHead: 2 } }), branch('feat/x', { upstream: upstream('feat/x', 1) })] }))
    let done!: (result: GitStateResult) => void
    const result = await gateway.getGitState.getMockImplementation()!()
    gateway.getGitState.mockReturnValue(new Promise<GitStateResult>(resolve => (done = resolve)))
    gateway.pushBranch.mockReturnValue(new Promise(() => {}))
    await more(wrapper).trigger('click')
    await wrapper.get('[data-test="menu-merge"]').trigger('click')

    await primary(wrapper).trigger('click')
    done(result)
    await flushPromises()

    expect(primary(wrapper).text()).toBe('Pushing…')
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('按下 Merge 後比較分支期間按鈕顯示進行中，再按不重讀，比完打開彈窗', async () => {
    const wrapper = await open(ready())
    let done!: (result: GitStateResult) => void
    gateway.getGitState.mockReturnValue(new Promise<GitStateResult>(resolve => (done = resolve)))
    expect(primary(wrapper).attributes('aria-busy')).toBeUndefined()
    const reads = gateway.getGitState.mock.calls.length

    await primary(wrapper).trigger('click')
    await primary(wrapper).trigger('click')

    expect(primary(wrapper).attributes('aria-busy')).toBe('true')
    expect(primary(wrapper).find('.animate-spin').exists()).toBe(true)
    expect(primary(wrapper).text()).toBe('Merge')
    expect(document.querySelector('dialog')).toBeNull()
    expect(gateway.getGitState).toHaveBeenCalledTimes(reads + 1)

    done(ready())
    await flushPromises()

    expect(primary(wrapper).attributes('aria-busy')).toBeUndefined()
    expect(primary(wrapper).find('.animate-spin').exists()).toBe(false)
    expect(document.querySelector('dialog')).not.toBeNull()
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
    ['Not on a branch  ·  1 uncommitted file', ready({ branch: null, uncommittedCount: 1 })],
    ['No commits yet', ready({ head: null })],
    ['Not a git repository.', { kind: 'not-a-repo' }],
    ['Git is not installed.', { kind: 'not-installed' }],
    ['Could not read git.', { kind: 'read-failed', output: 'boom' }],
  ] satisfies [string, GitStateResult][])('%s 沒有主要按鈕與更多', async (line, result) => {
    const wrapper = await open(result)

    expect(status(wrapper)).toBe(line)
    expect(primary(wrapper).exists()).toBe(false)
    expect(wrapper.find('[aria-label="More"]').exists()).toBe(false)
  })

  it('讀取失敗可以看完整輸出', async () => {
    const wrapper = await open({ kind: 'read-failed', output: 'boom' })

    await wrapper.get('[data-test="read-details"]').trigger('click')

    expect(body().get('dialog pre').text()).toBe('boom')
  })

  it('接不上遠端時複製請人合併的文字', async () => {
    const wrapper = await open(onDev(1, 1))

    await primary(wrapper).trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Fetch origin first, then merge origin/dev into dev.'))
    expect(primary(wrapper).text()).toBe('Copied')
  })

  it('合併做到一半只能複製，文字列出衝突的檔案', async () => {
    const wrapper = await open(ready({ operation: 'merge', conflicts: ['a.ts', 'b.ts'] }))

    expect(status(wrapper)).toBe('Merge in progress  ·  2 files with conflicts')
    await primary(wrapper).trigger('click')

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('- a.ts\n- b.ts'))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Do not push.'))
    expect(wrapper.find('[aria-label="More"]').exists()).toBe(false)
  })

  it('複製失敗不顯示 Copied', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    const wrapper = await open(ready({ operation: 'rebase' }))

    await primary(wrapper).trigger('click')
    await flushPromises()

    expect(primary(wrapper).text()).toBe('Copy')
  })
})

describe('git 區的動作與失敗', () => {
  it('進行中顯示 Pushing…，連按只推一次', async () => {
    let done!: (result: GitActionResult) => void
    gateway.pushBranch.mockReturnValue(new Promise<GitActionResult>(resolve => (done = resolve)))
    const wrapper = await open(onDev())

    await primary(wrapper).trigger('click')
    await primary(wrapper).trigger('click')

    expect(primary(wrapper).text()).toBe('Pushing…')
    expect(primary(wrapper).attributes('aria-disabled')).toBe('true')
    expect(gateway.pushBranch).toHaveBeenCalledTimes(1)

    done({ ok: true })
    await flushPromises()
    expect(primary(wrapper).text()).toBe('Push')
  })

  it('失敗時寫出原因，主要按鈕換成 Copy', async () => {
    const wrapper = await failPush()

    const failure = wrapper.get('[data-test="failure"]')
    expect(failure.text()).toContain('Push failed')
    expect(failure.text()).toContain('The remote has new commits.')
    expect(primary(wrapper).text()).toBe('Copy')

    await primary(wrapper).trigger('click')
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('In the project at /p, specrun could not push the branch dev.'))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('git says no'))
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
    const wrapper = await open(onDev())
    pushFails('push', '')
    await primary(wrapper).trigger('click')
    await flushPromises()

    await wrapper.get('[data-test="details"]').trigger('click')

    expect(body().get('dialog').text()).toContain('The remote has new commits.')
    expect(body().find('dialog pre').exists()).toBe(false)
  })

  it('關掉訊息後回到原本的按鈕', async () => {
    const wrapper = await failPush()

    await wrapper.get('[aria-label="Dismiss"]').trigger('click')

    expect(wrapper.find('[data-test="failure"]').exists()).toBe(false)
    expect(primary(wrapper).text()).toBe('Push')
  })

  it('只有刪除分支失敗時下一步照舊', async () => {
    const wrapper = await open(onDev())
    pushFails('delete-branch')
    await primary(wrapper).trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-test="failure"]').text()).toContain('Branch not deleted')
    expect(primary(wrapper).text()).toBe('Push')
    expect(wrapper.find('[aria-label="More"]').exists()).toBe(false)
  })

  it('選單裡的 Push again 重新推送', async () => {
    const wrapper = await failPush()
    gateway.pushBranch.mockResolvedValue({ ok: true })

    await wrapper.get('[aria-label="More"]').trigger('click')
    await wrapper.get('[data-test="menu-push"]').trigger('click')
    await flushPromises()

    expect(gateway.pushBranch).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-test="failure"]').exists()).toBe(false)
  })

  it('選單按 Esc 關閉、焦點回到 More，事件不再往外傳', async () => {
    const wrapper = await failPush()
    const outside = vi.fn()
    window.addEventListener('keydown', outside)
    const more = wrapper.get('[aria-label="More"]')
    await more.trigger('click')
    expect(more.attributes('aria-expanded')).toBe('true')

    await wrapper.get('[data-test="menu-push"]').trigger('keydown', { key: 'Escape' })
    window.removeEventListener('keydown', outside)

    expect(wrapper.find('[data-test="menu-push"]').exists()).toBe(false)
    expect(document.activeElement).toBe(more.element)
    expect(outside).not.toHaveBeenCalled()
  })

  it('點選單外面會關閉', async () => {
    const wrapper = await failPush()
    await wrapper.get('[aria-label="More"]').trigger('click')

    await body().trigger('pointerdown')

    expect(wrapper.find('[data-test="menu-push"]').exists()).toBe(false)
  })

  it('合併的再試一次重新打開彈窗', async () => {
    const wrapper = await open(ready())
    gateway.mergeBranch.mockResolvedValue({ ok: false, failure: { action: 'merge', reason: 'x', output: '' } })
    await useGitStore().merge('/p', { branch: 'feat/x', head: 'abcdef1234', target: 'dev', targetSha: 'dev-sha', deleteBranch: true })
    await flushPromises()

    expect(await menuOf(wrapper)).toEqual(['Merge again', 'Push'])
    await more(wrapper).trigger('click')
    await wrapper.get('[data-test="menu-merge"]').trigger('click')
    await flushPromises()

    expect(body().get('dialog h2').text()).toBe('Merge')
  })
})

describe('git 區：規格情境補充', () => {
  it('只有遠端有新 commit 時寫出數字，沒有主要按鈕', async () => {
    const wrapper = await open(onDev(0, 4))

    expect(status(wrapper)).toBe('4 new commits on origin/dev')
    expect(primary(wrapper).exists()).toBe(false)
  })

  it('推過的分支主要按鈕是 Push，推完沒有主要按鈕，「⋯」一直有 Merge', async () => {
    const pushed = (ahead: number) => ready({ branches: [
      branch('dev', { upstream: upstream('dev'), comparison: { onlyBranch: 0, onlyHead: 3 } }),
      branch('feat/x', { upstream: upstream('feat/x', ahead) }),
    ] })
    const wrapper = await open(pushed(1))
    expect(primary(wrapper).text()).toBe('Push')
    expect(await menuOf(wrapper)).toEqual(['Merge'])
    gateway.getGitState.mockResolvedValue(pushed(0))
    gateway.pushBranch.mockResolvedValue({ ok: true })

    await primary(wrapper).trigger('click')
    await flushPromises()

    expect(primary(wrapper).exists()).toBe(false)
    expect(await menuOf(wrapper)).toEqual(['Merge'])
    expect(gateway.mergeBranch).not.toHaveBeenCalled()
    expect(wrapper.find('dialog').exists()).toBe(false)
  })

  it('剛開的分支寫 No new commits yet，沒有主要按鈕', async () => {
    const wrapper = await open(ready({ branches: [branch('dev', { comparison: { onlyBranch: 0, onlyHead: 0 } }), branch('feat/x')] }))

    expect(status(wrapper)).toBe('No new commits yet')
    expect(primary(wrapper).exists()).toBe(false)
    expect(await menuOf(wrapper)).toEqual(['Merge', 'Push'])
  })

  it('不在分支上時顯示短編號，沒有複製分支名稱', async () => {
    const wrapper = await open(ready({ branch: null }))

    expect(wrapper.get('[data-test="branch"]').text()).toBe('abcdef1')
    expect(wrapper.find('[aria-label="Copy branch name"]').exists()).toBe(false)
  })

  it('rebase 衝突解完仍是 Copy，即使之前有失敗也沒有更多', async () => {
    const wrapper = await failPush()
    gateway.getGitState.mockResolvedValue(ready({ branch: null, operation: 'rebase', operationBranch: 'dev' }))

    await useGitStore().refresh('/p')
    await flushPromises()

    expect(status(wrapper)).toBe('Rebase in progress  ·  No conflicts left')
    expect(primary(wrapper).text()).toBe('Copy')
    expect(wrapper.find('[aria-label="More"]').exists()).toBe(false)
  })

  it('畫出來與重讀都不會合併或推送，重讀期間保留原本的內容', async () => {
    const wrapper = await open(ready())
    gateway.getGitState.mockReturnValue(new Promise(() => {}))

    void useGitStore().refresh('/p')
    await flushPromises()

    expect(wrapper.text()).not.toContain('Loading…')
    expect(primary(wrapper).text()).toBe('Merge')
    expect(gateway.mergeBranch).not.toHaveBeenCalled()
    expect(gateway.pushBranch).not.toHaveBeenCalled()
  })

  it('合併進行中顯示 Merging…，按了不開彈窗', async () => {
    const wrapper = await open(ready())
    gateway.mergeBranch.mockReturnValue(new Promise(() => {}))

    void useGitStore().merge('/p', { branch: 'feat/x', head: 'abcdef1234', target: 'dev', targetSha: 'dev-sha', deleteBranch: true })
    await flushPromises()
    await primary(wrapper).trigger('click')
    await flushPromises()

    expect(primary(wrapper).text()).toBe('Merging…')
    expect(primary(wrapper).attributes('aria-disabled')).toBe('true')
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('再試一次進行中沒有更多與失敗訊息，焦點留在 Git 區', async () => {
    const wrapper = await failPush()
    gateway.pushBranch.mockReturnValue(new Promise(() => {}))
    await wrapper.get('[aria-label="More"]').trigger('click')

    await wrapper.get('[data-test="menu-push"]').trigger('click')
    await flushPromises()

    expect(primary(wrapper).text()).toBe('Pushing…')
    expect(wrapper.find('[aria-label="More"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="failure"]').exists()).toBe(false)
    expect(wrapper.element.contains(document.activeElement)).toBe(true)
  })

  it('失敗後複製成功時按鈕顯示打勾與 Copied', async () => {
    const wrapper = await failPush()

    await primary(wrapper).trigger('click')
    await flushPromises()

    expect(primary(wrapper).text()).toBe('Copied')
    expect(primary(wrapper).find('.i-lucide-check').exists()).toBe(true)
  })
})

describe('git 區的標題與選單方向', () => {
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

  it.each([
    [false, 'top-[calc(100%+6px)]'],
    [true, 'bottom-[calc(100%+6px)]'],
  ])('below 是 %s 時選單用 %s', async (below, position) => {
    const wrapper = await open(ready())
    await wrapper.setProps({ below })

    await more(wrapper).trigger('click')

    expect(wrapper.get('[aria-label="More actions"]').classes()).toContain(position)
  })
})

describe('有檔案沒更新', () => {
  it('寫出訊息，不擋主要按鈕，「⋯」沒有 Merge again，下一次合併成功就清掉', async () => {
    gateway.getGitState.mockResolvedValue(onDev())
    const git = useGitStore()
    const wrapper = await open(onDev())
    const reason = 'feat/x is merged into dev, but 1 file here differs from dev. Check it before you commit.'
    gateway.mergeBranch.mockResolvedValueOnce({ ok: false, failure: { action: 'update-files', reason, output: 'ro/new' } })
    const request = { branch: 'feat/x', head: 'a', target: 'dev', targetSha: 'b', deleteBranch: true }

    await git.merge('/p', request)
    await flushPromises()

    const failure = wrapper.get('[data-test="failure"]')
    expect(failure.text()).toContain('Some files differ')
    expect(failure.text()).toContain(reason)
    expect(primary(wrapper).text()).toBe('Push')
    expect((await menuOf(wrapper)).join()).not.toContain('again')

    gateway.mergeBranch.mockResolvedValueOnce({ ok: true })
    await git.merge('/p', request)
    await flushPromises()
    expect(wrapper.find('[data-test="failure"]').exists()).toBe(false)
  })
})
