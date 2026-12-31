// @vitest-environment jsdom
import type { AiToolId, AiToolLoginResult, AiToolStatuses } from '../api/ai-tools'
import type { LeftOut } from '../api/commit/left-out'
import type { CommitDraftResult } from '../api/commit/types'
import type { GitActionResult, GitRepoState, GitStateResult, GitUncommittedChange } from '../api/git/types'
import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAiToolsStore } from '../stores/ai-tools'
import { useChangesStore } from '../stores/changes'
import { useGitStore } from '../stores/git'
import { useProjectsStore } from '../stores/projects'
import { branch, ready, uncommitted, upstream } from './git-fixture'
import GitSection from './GitSection.vue'

const gateway = vi.hoisted(() => ({
  getGitState: vi.fn(),
  pushBranch: vi.fn(),
  commitFiles: vi.fn(),
  getUncommittedChanges: vi.fn(),
  draftCommitMessage: vi.fn(),
  checkAiTools: vi.fn(),
  getSelectedAiTool: vi.fn(),
  selectAiTool: vi.fn(),
  loginAiTool: vi.fn(),
  cancelAiToolLogin: vi.fn(),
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

const PATHS = Array.from({ length: 14 }, (_, n) => `src/f${n}.ts`)
const file = (path: string, id = 1): GitUncommittedChange => ({ path, status: 'M', id: `${path}-${id}`, otherRepo: false })

function written({ message = 'feat: one', paths = PATHS, leftOut = {}, partlyRead = [], tool = 'claude' }: { message?: string, paths?: string[], leftOut?: Record<string, LeftOut>, partlyRead?: string[], tool?: AiToolId } = {}): CommitDraftResult {
  return { kind: 'written', tool, branch: 'main', message, files: paths.map(path => ({ ...file(path), leftOut: leftOut[path] ?? null, partlyRead: partlyRead.includes(path) })) }
}

const unrelated = (reason: string): LeftOut => ({ kind: 'unrelated', reason })

function hold<T>(mock: ReturnType<typeof vi.fn>) {
  let finish!: (value: T) => void
  mock.mockReturnValueOnce(new Promise<T>(resolve => finish = resolve))
  return async (value: T) => {
    finish(value)
    await flushPromises()
  }
}

function logins(claude: boolean, codex: boolean): AiToolStatuses {
  const status = (loggedIn: boolean) => ({ state: loggedIn ? 'logged-in' as const : 'logged-out' as const })
  return { claude: status(claude), codex: status(codex) }
}

function serveTools(claude: boolean, codex: boolean, selected: AiToolId | null = null) {
  gateway.getSelectedAiTool.mockResolvedValue(selected)
  gateway.checkAiTools.mockResolvedValue({ ok: true, statuses: logins(claude, codex), selected })
}

const onMain = (state: Partial<GitRepoState> = uncommitted(...PATHS)) => ready({ branch: 'main', branches: [branch('main', { upstream: upstream('main') }), branch('dev')], ...state })

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  vi.resetAllMocks()
  serveTools(true, true, 'claude')
  gateway.selectAiTool.mockResolvedValue({ ok: true })
  gateway.getUncommittedChanges.mockResolvedValue({ kind: 'ready', files: PATHS.map(path => file(path)) })
  gateway.draftCommitMessage.mockResolvedValue(written())
  gateway.commitFiles.mockResolvedValue({ ok: true })
  useProjectsStore().currentPath = '/p'
})

const body = () => new DOMWrapper(document.body)
const dialog = () => body().find('dialog')
const find = (name: string) => dialog().find(`[data-test="${name}"]`)
const text = (name: string) => find(name).text()
const message = () => dialog().get<HTMLTextAreaElement>('[data-test="message"]')
const confirm = () => dialog().get<HTMLButtonElement>('[data-test="confirm"]')
const notices = () => dialog().findAll('[data-test="notice"]').map(each => each.text())
const group = (title: string) => dialog().find(`[data-test="${title}"]`)
const rows = (title: string) => group(title).findAll('[data-test="pick"]').map(row => [row.get('label').attributes('title'), row.get<HTMLInputElement>('input').element.checked, row.find('[data-test="reason"]').exists() ? row.get('[data-test="reason"]').text() : ''])
const pick = (path: string) => dialog().get<HTMLInputElement>(`label[title="${path}"] input`)
const tools = () => dialog().find('[role="radiogroup"]')
const toolRow = (id: AiToolId) => dialog().get(`[data-testid="ai-tool-${id}"]`)

async function mountOn(result: GitStateResult = onMain()) {
  gateway.getGitState.mockResolvedValue(result)
  await useGitStore().refresh('/p')
  const wrapper = mount(GitSection, { props: { path: '/p' }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

type Wrapper = Awaited<ReturnType<typeof mountOn>>
const button = (wrapper: Wrapper) => wrapper.get('[data-test="commit"]')
const buttons = (wrapper: Wrapper) => wrapper.findAll('[data-test="actions"] button').map(each => each.text())

async function press(wrapper: Wrapper, name = 'commit') {
  await wrapper.get(`[data-test="${name}"]`).trigger('click')
  await flushPromises()
}

async function open(result?: GitStateResult) {
  const wrapper = await mountOn(result)
  await press(wrapper)
  return wrapper
}

async function click(name: string) {
  await dialog().get(`[data-test="${name}"]`).trigger('click')
  await flushPromises()
}

async function escape() {
  (dialog().element as HTMLDialogElement).close()
  await flushPromises()
}

async function reread(result: GitStateResult) {
  gateway.getGitState.mockResolvedValue(result)
  await useGitStore().refresh('/p')
  await flushPromises()
}

describe('打開 commit 的彈窗', () => {
  it('寫出分支與哪一家正在寫，repo 沒有改變，焦點指定在關閉鈕而不是 Commit', async () => {
    hold(gateway.draftCommitMessage)
    const wrapper = await open()

    expect(dialog().get('h2').text()).toBe('Commit')
    expect(text('branch-line')).toBe('Commits to main')
    expect(text('writing')).toContain('Claude is writing the message')
    expect(find('writing').element.closest('[role="status"]')).not.toBeNull()
    expect(confirm().element.disabled).toBe(true)
    expect(dialog().get('[aria-label="Close"]').attributes('autofocus')).toBeDefined()
    expect(confirm().attributes('autofocus')).toBeUndefined()
    expect(gateway.commitFiles).not.toHaveBeenCalled()
    expect(buttons(wrapper)).toEqual(['Writing…', 'Merge'])
  })

  it('畫面上的數字是舊的：不打開，也沒有執行 AI', async () => {
    const wrapper = await mountOn()
    gateway.getGitState.mockResolvedValue(onMain({}))
    await press(wrapper)

    expect(dialog().exists()).toBe(false)
    expect(gateway.draftCommitMessage).not.toHaveBeenCalled()
    expect(wrapper.get('[data-test="status"]').text()).toBe('Everything is committed and pushed')
  })

  it('讀取期間改按 Push：只打開推送的彈窗，沒有執行 AI', async () => {
    const result = onMain({ ...uncommitted('a'), branches: [branch('main', { upstream: upstream('main', 1) })] })
    const wrapper = await mountOn(result)
    const finish = hold<GitStateResult>(gateway.getGitState)
    await press(wrapper)
    expect(button(wrapper).attributes('aria-busy')).toBe('true')
    void press(wrapper, 'push')
    await finish(result)

    expect(body().findAll('dialog h2').map(each => each.text())).toEqual(['Push'])
    expect(gateway.draftCommitMessage).not.toHaveBeenCalled()
  })

  it('沒有按 Commit 就沒有執行 AI', async () => {
    await mountOn()
    expect(gateway.draftCommitMessage).not.toHaveBeenCalled()
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
  })

  it('還沒選過：檢查期間寫出來，不列工具清單', async () => {
    serveTools(true, false)
    const finish = hold(gateway.checkAiTools)
    await open()
    expect(text('writing')).toContain('Checking your AI tools')
    expect(tools().exists()).toBe(false)
    await finish({ ok: true, statuses: logins(true, false), selected: null })
    expect(text('written-by')).toBe('Written by Claude.')
  })
})

describe('訊息與檔案', () => {
  const LEFT = { 'src/f1.ts': unrelated('另一件事'), 'src/f3.ts': unrelated('測試紀錄') }

  it('兩組各寫數量，In this commit 勾選、Left out 不勾選並寫出原因', async () => {
    gateway.draftCommitMessage.mockResolvedValue(written({ leftOut: LEFT }))
    await open()

    expect(message().element.value).toBe('feat: one')
    expect(message().attributes('aria-label')).toBe('Commit message')
    expect(group('In this commit').get('[data-test="group-count"]').text()).toBe('12')
    expect(rows('In this commit').every(([, checked]) => checked)).toBe(true)
    expect(rows('Left out')).toEqual([['src/f1.ts', false, '另一件事'], ['src/f3.ts', false, '測試紀錄']])
    expect(confirm().text()).toBe('Commit 12 files')
  })

  it('加回一個檔案：留在 Left out 並勾選，訊息不變，commit 時包含它', async () => {
    gateway.draftCommitMessage.mockResolvedValue(written({ leftOut: LEFT }))
    await open()
    await pick('src/f1.ts').setValue(true)

    expect(rows('Left out')[0]).toEqual(['src/f1.ts', true, '另一件事'])
    expect(message().element.value).toBe('feat: one')
    await click('confirm')
    expect(gateway.commitFiles.mock.calls[0]![1].paths).toContain('src/f1.ts')
    expect(gateway.commitFiles.mock.calls[0]![1].paths).not.toContain('src/f3.ts')
  })

  it('沒有排除任何檔案時沒有 Left out 這一組', async () => {
    await open()
    expect(group('Left out').exists()).toBe(false)
  })

  it('只剩一個勾選時用單數；都沒勾選或訊息空白時不能按', async () => {
    gateway.draftCommitMessage.mockResolvedValue(written({ paths: ['a.ts', 'b.ts'] }))
    await open()
    await pick('a.ts').setValue(false)
    expect(confirm().text()).toBe('Commit 1 file')
    await pick('b.ts').setValue(false)
    expect([confirm().text(), confirm().element.disabled]).toEqual(['Commit', true])
    await pick('b.ts').setValue(true)
    await message().setValue('  \n ')
    expect(confirm().element.disabled).toBe(true)
  })

  it('有檔案只傳了一部分：寫出幾個，按下看得到是哪些；都讀完時沒有這一行', async () => {
    gateway.draftCommitMessage.mockResolvedValueOnce(written({ partlyRead: ['src/f2.ts'] }))
    const wrapper = await open()
    expect(text('partly-read')).toBe('1 file was only partly read')
    expect(find('partly-read').attributes('aria-expanded')).toBe('false')
    await click('partly-read')
    expect(text('partly-read-files')).toBe('src/f2.ts')
    await click('cancel')

    await press(wrapper)
    expect(find('partly-read').exists()).toBe(false)
  })

  it('451 個檔案：列 300 個加一行，都勾選時 commit 451 個，按鈕在捲動的內容外面', async () => {
    const paths = Array.from({ length: 451 }, (_, n) => `f${n}`)
    gateway.draftCommitMessage.mockResolvedValue(written({ paths }))
    await open()
    expect(rows('In this commit')).toHaveLength(300)
    expect(group('In this commit').get('[data-test="pick-rest"]').text()).toBe('and 151 more')
    expect(confirm().element.closest('footer')).not.toBeNull()
    await click('confirm')
    expect(gateway.commitFiles.mock.calls[0]![1].paths).toHaveLength(451)
  })
})

describe('換一筆 change 與正在寫', () => {
  beforeEach(() => {
    const summary = { completedTasks: 1, totalTasks: 2, status: 'in-progress' as const, summary: '', createdAt: null, lastModified: 1 }
    useChangesStore().changes = [{ ...summary, name: 'add-report' }, { ...summary, name: 'fix-login' }]
  })

  const select = () => dialog().get<HTMLSelectElement>('select')

  it('選單列出進行中的 change 與 All files，換了就重寫，寫完前不能按 Commit', async () => {
    await open()
    expect(select().findAll('option').map(each => each.text())).toEqual(['add-report', 'fix-login', 'All files'])
    expect(select().element.selectedOptions[0]!.text).toBe('All files')

    const finish = hold<CommitDraftResult>(gateway.draftCommitMessage)
    await select().setValue('active:fix-login')
    await flushPromises()
    expect(find('writing').exists()).toBe(true)
    expect(find('message').exists()).toBe(false)
    expect(confirm().element.disabled).toBe(true)
    expect(select().element.disabled).toBe(false)

    await finish(written({ message: 'fix: login' }))
    expect(message().element.value).toBe('fix: login')
    await select().setValue('all')
    await flushPromises()
    expect(message().element.value).toBe('feat: one')
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(2)
  })

  it('讀檔失敗後換一筆並寫成：讀不到檔案的提醒消失', async () => {
    await open()
    gateway.getUncommittedChanges.mockResolvedValueOnce({ kind: 'read-failed', output: 'index.lock exists' })
    await reread(onMain(uncommitted(...PATHS)))
    expect(notices()).toEqual(['Could not read the uncommitted filesindex.lock exists'])

    gateway.draftCommitMessage.mockResolvedValue(written({ message: 'feat: report' }))
    await select().setValue('active:add-report')
    await flushPromises()

    expect(message().element.value).toBe('feat: report')
    expect(notices()).toEqual([])
  })

  it('選好的 change 在開著時不見了：選單仍寫著它', async () => {
    await open()
    await select().setValue('active:fix-login')
    await flushPromises()
    useChangesStore().changes = []
    await flushPromises()
    expect(select().findAll('option').map(each => each.text())).toEqual(['fix-login', 'All files'])
    expect(select().element.value).toBe('active:fix-login')
  })

  it('重寫期間看得到原本的內容，但不能改', async () => {
    await open()
    gateway.getUncommittedChanges.mockResolvedValue({ kind: 'ready', files: [file('src/f0.ts', 2)] })
    await reread(onMain(uncommitted('src/f0.ts')))
    hold(gateway.draftCommitMessage)
    dialog().get<HTMLElement>('[data-test="write-again"]').element.focus()
    await click('write-again')

    expect(message().element.readOnly).toBe(true)
    expect(pick('src/f0.ts').element.disabled).toBe(true)
    expect(find('write-again').exists()).toBe(false)
    expect(dialog().element.contains(document.activeElement)).toBe(true)
  })
})

describe('關閉彈窗與 Review', () => {
  it('寫的時候按 Esc：Writing…，寫完變成 Review，沒有提示；Merge 仍可以按', async () => {
    const finish = hold<CommitDraftResult>(gateway.draftCommitMessage)
    const wrapper = await open()
    await escape()
    expect(buttons(wrapper)).toEqual(['Writing…', 'Merge'])
    expect(button(wrapper).find('.animate-spin').exists()).toBe(false)
    expect(wrapper.get('[data-test="merge"]').attributes('aria-disabled')).toBeUndefined()
    expect(document.activeElement).toBe(button(wrapper).element)

    await finish(written())
    expect(buttons(wrapper)).toEqual(['Review', 'Merge'])
    expect(useChangesStore().toasts).toEqual([])
  })

  it.each([
    ['關閉鈕', '[aria-label="Close"]', 'click'],
    ['點彈窗以外', 'dialog', 'pointerdown'],
  ])('%s：改過的訊息與勾選都留著，再打開沒有執行 AI', async (_, selector, event) => {
    const wrapper = await open()
    await message().setValue('feat: mine')
    await pick('src/f0.ts').setValue(false)
    await body().get(selector).trigger(event)
    expect(dialog().exists()).toBe(false)

    await press(wrapper)
    expect(message().element.value).toBe('feat: mine')
    expect(pick('src/f0.ts').element.checked).toBe(false)
    expect(notices()).toEqual([])
    expect(find('write-again').exists()).toBe(false)
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(1)
  })

  it('cancel：回到 Commit，再按重新寫；寫到一半時停止', async () => {
    const wrapper = await open()
    await click('cancel')
    expect(dialog().exists()).toBe(false)
    expect(buttons(wrapper)).toEqual(['Commit', 'Merge'])
    expect(document.activeElement).toBe(button(wrapper).element)

    hold(gateway.draftCommitMessage)
    await press(wrapper)
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(2)
    await click('cancel')
    expect((gateway.draftCommitMessage.mock.calls[1]![2] as AbortSignal).aborted).toBe(true)
    expect(gateway.commitFiles).not.toHaveBeenCalled()
  })

  it('有衝突時彈窗關閉、只有 Copy；取消後恢復成 Review，訊息還在', async () => {
    const wrapper = await open()
    await reread(onMain({ operation: 'merge', conflicts: ['a'] }))
    expect(dialog().exists()).toBe(false)
    expect(buttons(wrapper)).toEqual(['Copy'])

    await reread(onMain())
    expect(buttons(wrapper)).toEqual(['Review', 'Merge'])
    await press(wrapper)
    expect(message().element.value).toBe('feat: one')
  })
})

describe('訊息寫好後有東西變了', () => {
  it('檔案變了：提醒並有 Write again，新的在 Left out', async () => {
    const wrapper = await open()
    await escape()
    gateway.getUncommittedChanges.mockResolvedValue({ kind: 'ready', files: [...PATHS, 'src/new.ts'].map(path => file(path)) })
    await press(wrapper)

    expect(notices()).toEqual(['Some files changed after this message was written.'])
    expect(rows('Left out')).toEqual([['src/new.ts', false, 'Added after the message was written.']])
    expect(message().element.value).toBe('feat: one')

    gateway.draftCommitMessage.mockResolvedValue(written({ message: 'feat: two', paths: [...PATHS, 'src/new.ts'] }))
    await click('write-again')
    expect(message().element.value).toBe('feat: two')
    expect(notices()).toEqual([])
  })

  it('分支換了：改寫新的分支並提醒，只有這樣時沒有 Write again', async () => {
    await open()
    await reread(onMain({ ...uncommitted(...PATHS), branch: 'dev' }))
    expect(text('branch-line')).toBe('Commits to dev')
    expect(notices()).toEqual(['This message was written on main. It will be committed to dev.'])
    expect(find('write-again').exists()).toBe(false)
  })

  it('都在別處 commit 了：彈窗關閉，Git 區沒有 Review', async () => {
    const wrapper = await open()
    await reread(onMain({}))
    expect(dialog().exists()).toBe(false)
    expect(buttons(wrapper)).toEqual(['Merge'])
  })
})

describe('按下 Commit 之後', () => {
  it('立刻關閉，送出彈窗上的分支、訊息與勾選；進行中其他顆不能按，成功後照最新的狀態', async () => {
    const finish = hold<GitActionResult>(gateway.commitFiles)
    const wrapper = await open()
    await message().setValue('feat: mine\n\n# note')
    confirm().element.click()
    confirm().element.click()
    await flushPromises()

    expect(dialog().exists()).toBe(false)
    expect(gateway.commitFiles).toHaveBeenCalledExactlyOnceWith('/p', { branch: 'main', message: 'feat: mine\n\n# note', paths: PATHS })
    expect(buttons(wrapper)).toEqual(['Committing…', 'Merge'])
    expect(button(wrapper).find('.animate-spin').exists()).toBe(true)
    await press(wrapper, 'merge')
    expect(dialog().exists()).toBe(false)

    gateway.getGitState.mockResolvedValue(onMain(uncommitted('x', 'y')))
    await finish({ ok: true })
    expect(wrapper.get('[data-test="status"]').text()).toContain('2 uncommitted')
    expect(buttons(wrapper)).toEqual(['Commit', 'Merge'])
    expect(useChangesStore().toasts.map(toast => [toast.message, toast.tone])).toEqual([['Committed to main', 'success']])
    expect(wrapper.find('[data-test="failure"]').exists()).toBe(false)
  })

  it('檢查沒過：Git 區寫出原因，按鈕為 Review，再試一次用原本的訊息', async () => {
    gateway.commitFiles.mockResolvedValueOnce({ ok: false, failure: { action: 'commit', reason: 'The commit was stopped.', output: 'lint error' } })
    const wrapper = await open()
    await click('confirm')
    expect(wrapper.get('[data-test="failure"]').text()).toContain('Commit failed')
    expect(useChangesStore().toasts.map(toast => toast.message)).toEqual(['Commit failed'])
    expect(buttons(wrapper)).toEqual(['Review', 'Merge'])

    await press(wrapper)
    await click('confirm')
    expect(gateway.commitFiles.mock.calls[1]).toEqual(gateway.commitFiles.mock.calls[0])
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-test="failure"]').exists()).toBe(false)
  })

  it('commit 完成但暫存的紀錄沒有更新：寫 Some files look changed，按鈕為 Commit', async () => {
    gateway.commitFiles.mockResolvedValue({ ok: false, failure: { action: 'refresh-index', reason: 'The commit was made. Run `git reset`.', output: '' } })
    const wrapper = await open()
    await click('confirm')
    expect(wrapper.get('[data-test="failure"]').text()).toContain('Some files look changed')
    expect(buttons(wrapper)).toEqual(['Commit', 'Merge'])
    expect(useChangesStore().toasts.map(toast => toast.tone)).toEqual(['error'])
  })

  it('寫訊息的時候推送：照常推送，AI 繼續寫', async () => {
    const result = onMain({ ...uncommitted(...PATHS), branches: [branch('main', { upstream: upstream('main', 1) })] })
    const finish = hold<CommitDraftResult>(gateway.draftCommitMessage)
    gateway.pushBranch.mockResolvedValue({ ok: true })
    const wrapper = await open(result)
    await escape()
    await press(wrapper, 'push')
    await click('confirm')
    expect(gateway.pushBranch).toHaveBeenCalledTimes(1)
    expect(buttons(wrapper)).toEqual(['Writing…', 'Push'])
    await finish(written())
    expect(buttons(wrapper)).toEqual(['Review', 'Push'])
  })
})

describe('還不能用 AI 的時候', () => {
  beforeEach(() => serveTools(false, false))

  const loginDone = async (id: AiToolId) => {
    const finish = hold<AiToolLoginResult>(gateway.loginAiTool)
    await toolRow(id).get('button').trigger('click')
    await flushPromises()
    return () => finish({ kind: 'logged-in', statuses: logins(id === 'claude', id === 'codex') })
  }

  it('兩個 Log in、空的訊息框與勾選好的檔案；自己打了就能 commit，沒有執行 AI', async () => {
    await open()
    expect(tools().findAll('button').map(each => each.text())).toEqual(['Log in', 'Log in'])
    expect(tools().element.compareDocumentPosition(message().element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(message().element.value).toBe('')
    expect(rows('In this commit').every(([, checked]) => checked)).toBe(true)
    expect(find('write-again').exists()).toBe(false)
    expect(confirm().element.disabled).toBe(true)

    await message().setValue('feat: mine')
    await click('confirm')
    expect(gateway.commitFiles.mock.calls[0]![1].message).toBe('feat: mine')
    expect(gateway.draftCommitMessage).not.toHaveBeenCalled()
  })

  it('登入完成：清單收起，那一家開始寫', async () => {
    await open()
    const finish = await loginDone('claude')
    hold(gateway.draftCommitMessage)
    await finish()
    expect(tools().exists()).toBe(false)
    expect(text('writing')).toContain('Claude is writing the message')
  })

  it('已經打了字：訊息不變，出現 Write again，按了才寫', async () => {
    await open()
    const finish = await loginDone('claude')
    await message().setValue('mine')
    await finish()
    expect(message().element.value).toBe('mine')
    expect(gateway.draftCommitMessage).not.toHaveBeenCalled()
    await click('write-again')
    expect(message().element.value).toBe('feat: one')
  })

  it('焦點在 Log in 上、打過字後登入完成：清單留著，焦點留在清單裡', async () => {
    await open()
    await message().setValue('mine')
    toolRow('claude').get<HTMLElement>('button').element.focus()
    const finish = await loginDone('claude')
    await finish()
    expect(find('write-again').exists()).toBe(true)
    expect(toolRow('claude').find('button').exists()).toBe(false)
    expect(document.activeElement).toBe(tools().element)
  })

  it('打過字後關閉：按鈕為 Review', async () => {
    const wrapper = await open()
    await message().setValue('mine')
    await escape()
    expect(buttons(wrapper)).toEqual(['Review', 'Merge'])
    await press(wrapper)
    expect(message().element.value).toBe('mine')
  })

  it('按 Log in 後按彈窗的 Cancel：登入照常完成，下次直接用這一家', async () => {
    const wrapper = await open()
    const finish = await loginDone('codex')
    await click('cancel')
    expect(gateway.cancelAiToolLogin).not.toHaveBeenCalled()
    await finish()
    expect(gateway.draftCommitMessage).not.toHaveBeenCalled()

    gateway.getSelectedAiTool.mockResolvedValue('codex')
    gateway.checkAiTools.mockClear()
    await press(wrapper)
    expect(gateway.draftCommitMessage.mock.calls[0]![1].tool).toBe('codex')
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
  })

  it('在終端機登入後切回 App：變成 Logged in 並開始寫', async () => {
    await open()
    serveTools(false, true)
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(gateway.draftCommitMessage.mock.calls[0]![1].tool).toBe('codex')
  })

  it('沒有列著工具清單時切回 App：不檢查；關閉後也不檢查', async () => {
    serveTools(true, true, 'claude')
    await open()
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    await escape()
    window.dispatchEvent(new Event('focus'))
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
  })

  it('第一次選：點了就開始寫，選擇會記住', async () => {
    serveTools(true, true)
    await open()
    expect(gateway.draftCommitMessage).not.toHaveBeenCalled()
    await toolRow('codex').get('input').trigger('change')
    await flushPromises()
    expect(gateway.draftCommitMessage.mock.calls[0]![1].tool).toBe('codex')
    expect(gateway.selectAiTool).toHaveBeenCalledExactlyOnceWith('codex')
  })
})

describe('沒寫成', () => {
  it.each([['claude', 'Claude'], ['codex', 'OpenAI']] as const)('%s 寫到一半自己停掉：原因寫 %s', async (tool, name) => {
    serveTools(true, true, tool)
    gateway.draftCommitMessage.mockResolvedValueOnce({ kind: 'cancelled' })
    await open()

    expect(notices()).toEqual([`${name} did not write a message${name} was stopped.`])
  })

  it('同時看得到原因、工具清單與 Write again；換一家後按了才重寫', async () => {
    gateway.draftCommitMessage.mockResolvedValueOnce({ kind: 'failed', reason: 'You have hit your usage limit.' })
    await open()
    expect(notices()).toEqual(['Claude did not write a messageYou have hit your usage limit.'])
    expect(tools().exists()).toBe(true)
    expect(message().element.value).toBe('')

    await toolRow('codex').get('input').trigger('change')
    await flushPromises()
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(1)
    expect(notices()).toHaveLength(1)

    gateway.draftCommitMessage.mockResolvedValue(written({ tool: 'codex' }))
    await click('write-again')
    expect(gateway.draftCommitMessage.mock.calls[1]![1].tool).toBe('codex')
    expect(text('written-by')).toBe('Written by OpenAI.')
    expect(tools().exists()).toBe(false)
    expect(useAiToolsStore().selected).toBe('codex')
  })

  it('登入過期：寫出原因，那一家為 Not logged in 並有 Log in', async () => {
    gateway.checkAiTools.mockResolvedValue({ ok: true, statuses: logins(false, false), selected: 'claude' })
    gateway.draftCommitMessage.mockResolvedValueOnce({ kind: 'failed', reason: 'Please run /login.' })
    await open()
    expect(notices()[0]).toContain('Please run /login.')
    expect(toolRow('claude').text()).toContain('Not logged in')
    expect(toolRow('claude').get('button').text()).toBe('Log in')
  })

  it('重寫失敗：原本的訊息還在，仍然可以 commit', async () => {
    const wrapper = await open()
    await escape()
    gateway.getUncommittedChanges.mockResolvedValue({ kind: 'ready', files: PATHS.map(path => file(path, 2)) })
    await press(wrapper)
    gateway.draftCommitMessage.mockResolvedValueOnce({ kind: 'failed', reason: 'limit' })
    await click('write-again')
    expect(message().element.value).toBe('feat: one')
    expect(notices()[0]).toContain('limit')
    expect(confirm().element.disabled).toBe(false)
  })

  it('彈窗已經關閉：沒有提示，按鈕為 Review，打開看得到原因、沒有再執行', async () => {
    const finish = hold<CommitDraftResult>(gateway.draftCommitMessage)
    const wrapper = await open()
    await escape()
    await finish({ kind: 'failed', reason: 'Claude Code did not finish within 2 minutes.' })
    expect(useChangesStore().toasts).toEqual([])
    expect(buttons(wrapper)).toEqual(['Review', 'Merge'])
    await press(wrapper)
    expect(notices()[0]).toContain('did not finish within 2 minutes')
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(1)
  })

  it('讀不到檔案時寫出原因', async () => {
    serveTools(false, false)
    gateway.getUncommittedChanges.mockResolvedValue({ kind: 'read-failed', output: 'index.lock exists' })
    await open()
    expect(notices()).toEqual(['Could not read the uncommitted filesindex.lock exists'])
    expect(confirm().element.disabled).toBe(true)
  })
})
