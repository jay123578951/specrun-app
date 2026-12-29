// @vitest-environment jsdom
import type { AiToolId, AiToolLoginResult, AiToolStatuses } from '../api/ai-tools'
import type { CommitDraftResult } from '../api/commit/types'
import type { GitActionResult, GitChangesResult, GitRepoState, GitUncommittedChange } from '../api/git/types'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ready, uncommitted } from '../components/git-fixture'
import { currentFiles, filesChanged } from '../utils/commit-form'
import { useAiToolsStore } from './ai-tools'
import { useChangesStore } from './changes'
import { useCommitStore } from './commit'
import { useDetailStore } from './detail'
import { useGitStore } from './git'
import { useProjectsStore } from './projects'

const gateway = vi.hoisted(() => ({
  getGitState: vi.fn(),
  commitFiles: vi.fn(),
  getUncommittedChanges: vi.fn(),
  draftCommitMessage: vi.fn(),
  checkAiTools: vi.fn(),
  getSelectedAiTool: vi.fn(),
  selectAiTool: vi.fn(),
  loginAiTool: vi.fn(),
  removeProject: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

const file = (path: string, extra: Partial<GitUncommittedChange> = {}): GitUncommittedChange => ({ path, status: 'M', id: `${path}-1`, otherRepo: false, ...extra })
const changes = (...files: GitUncommittedChange[]): GitChangesResult => ({ kind: 'ready', files })

function written(message: string, files = [file('a.ts'), file('b.ts')], leftOut: Record<string, string> = {}, tool: AiToolId = 'claude'): CommitDraftResult {
  return { kind: 'written', tool, branch: 'feat/x', message, files: files.map(each => ({ ...each, leftOut: leftOut[each.path] ? { kind: 'unrelated', reason: leftOut[each.path]! } : null, partlyRead: false })) }
}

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

async function reread(state: Partial<GitRepoState>, path = '/p') {
  gateway.getGitState.mockResolvedValue(ready(state))
  await useGitStore().refresh(path)
  await flushPromises()
}

function listChanges() {
  const store = useChangesStore()
  const summary = { completedTasks: 1, totalTasks: 2, status: 'in-progress' as const, summary: '', createdAt: null }
  store.changes = [{ ...summary, name: 'add-report', lastModified: 2 }, { ...summary, name: 'fix-login', lastModified: 1 }]
  store.archived = [
    { ...summary, name: 'old-one', dir: '2026-01-01-old-one', archivedAt: null, lastModified: 1, stage: 'uncommitted' },
    { ...summary, name: 'pushed-later', dir: '2026-01-02-pushed-later', archivedAt: null, lastModified: 1, stage: 'unpushed' },
  ] as unknown as typeof store.archived
}

const store = () => useCommitStore()
const entry = (path = '/p') => store().entryOf(path)!
const form = (path = '/p') => entry(path).forms[entry(path).current.key]!
const shownFiles = () => currentFiles(form(), entry().latest)

async function choose(label: string) {
  store().choose('/p', store().choices.find(each => each.label === label)!.key)
  await flushPromises()
}

async function open(path = '/p') {
  await store().prepare(path)
  store().open(path)
  await flushPromises()
}

const signalOf = (call: number) => gateway.draftCommitMessage.mock.calls[call]![2] as AbortSignal

beforeEach(async () => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  serveTools(true, true, 'claude')
  gateway.selectAiTool.mockResolvedValue({ ok: true })
  gateway.getUncommittedChanges.mockResolvedValue(changes(file('a.ts'), file('b.ts')))
  gateway.draftCommitMessage.mockResolvedValue(written('feat: one'))
  gateway.commitFiles.mockResolvedValue({ ok: true })
  useProjectsStore().currentPath = '/p'
  listChanges()
  await reread(uncommitted('a.ts', 'b.ts'))
})

describe('屬於哪一筆 change', () => {
  const show = (state: { name?: string, source?: 'active' | 'parked' | 'archived', dir?: string }) => {
    const detail = useDetailStore()
    detail.changeName = state.name ?? null
    detail.source = state.source ?? 'active'
    if (state.dir)
      vi.spyOn(detail, 'currentArchived', 'get').mockReturnValue(useChangesStore().archived.find(each => each.dir === state.dir)!)
  }

  it('選單列出進行中、封存還沒 commit 的 change 與 All files', () => {
    expect(store().choices.map(each => each.label)).toEqual(['add-report', 'fix-login', 'old-one', 'All files'])
  })

  it.each([
    ['進行中的 change', { name: 'add-report' }, 'add-report', { kind: 'active', name: 'add-report' }],
    ['剛封存、檔案還沒 commit', { name: 'old-one', source: 'archived' as const, dir: '2026-01-01-old-one' }, 'old-one', { kind: 'archived', dir: '2026-01-01-old-one' }],
    ['封存早就 commit 了', { name: 'pushed-later', source: 'archived' as const, dir: '2026-01-02-pushed-later' }, 'All files', null],
    ['Parked 的 change', { name: 'add-report', source: 'parked' as const }, 'All files', null],
    ['沒有打開 change', {}, 'All files', null],
  ])('看著%s', async (_, shown, label, change) => {
    show(shown)
    await open()

    expect(entry().current.label).toBe(label)
    expect(gateway.draftCommitMessage.mock.calls[0]!.slice(0, 2)).toEqual(['/p', { tool: 'claude', change }])
  })

  it('兩筆封存的名稱相同時改用帶日期的名稱', () => {
    const { archived } = useChangesStore()
    useChangesStore().archived = [archived[0]!, { ...archived[0]!, dir: '2026-02-01-old-one' }]
    expect(store().choices.map(each => each.label)).toEqual(['add-report', 'fix-login', '2026-01-01-old-one', '2026-02-01-old-one', 'All files'])
  })
})

describe('打開', () => {
  it('選過的工具直接寫，不檢查兩家，寫的期間沒有自己讀檔案', async () => {
    const finish = hold<CommitDraftResult>(gateway.draftCommitMessage)
    await open()

    expect(store().phaseOf('/p')).toBe('writing')
    expect(entry().writing).toMatchObject({ tool: 'claude' })
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
    expect(gateway.getUncommittedChanges).not.toHaveBeenCalled()

    await finish(written('feat: one', undefined, { 'b.ts': 'other work' }))
    expect(store().phaseOf('/p')).toBe('review')
    expect(form()).toMatchObject({ message: 'feat: one', writtenBy: 'claude', branch: 'feat/x' })
    expect([...form().checked]).toEqual(['a.ts'])
  })

  it('沒選過而只有一家登入：先檢查，用那一家', async () => {
    serveTools(false, true)
    await open()
    expect(gateway.draftCommitMessage.mock.calls[0]![1]).toEqual({ tool: 'codex', change: null })
  })
})

describe('換一筆 change', () => {
  it('換到另一筆重新寫，換回來顯示使用者改過的內容，不再執行', async () => {
    await open()
    await choose('add-report')
    store().editMessage('/p', 'feat: mine')
    store().check('/p', ['b.ts'], false)

    const finish = hold<CommitDraftResult>(gateway.draftCommitMessage)
    await choose('fix-login')
    expect(store().phaseOf('/p')).toBe('writing')
    await finish(written('fix: two'))
    expect(form().message).toBe('fix: two')

    await choose('add-report')
    expect(form().message).toBe('feat: mine')
    expect([...form().checked]).toEqual(['a.ts'])
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(3)
  })

  it('還在寫時又換：停掉前一次，晚到的結果丟掉', async () => {
    const finishFirst = hold<CommitDraftResult>(gateway.draftCommitMessage)
    await open()
    const finishSecond = hold<CommitDraftResult>(gateway.draftCommitMessage)
    await choose('add-report')

    expect(signalOf(0).aborted).toBe(true)
    expect(signalOf(1).aborted).toBe(false)
    await finishFirst(written('late'))
    expect(store().phaseOf('/p')).toBe('writing')
    expect(entry().forms).toEqual({})

    await finishSecond(written('feat: second'))
    expect(form().message).toBe('feat: second')
  })

  it('還在寫時換走再換回來：重新寫一次', async () => {
    hold(gateway.draftCommitMessage)
    await open()
    await choose('add-report')
    await choose('All files')
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(3)
    expect(form().message).toBe('feat: one')
  })

  it('換到沒寫成的那一筆：顯示原因，不再執行', async () => {
    gateway.draftCommitMessage.mockResolvedValueOnce({ kind: 'failed', reason: 'usage limit' })
    await open()
    await choose('add-report')
    await choose('All files')
    expect(form().failure).toEqual({ tool: 'claude', reason: 'usage limit' })
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(2)
  })
})

describe('正在寫的時候', () => {
  it('不能改訊息與勾選，也不能送出', async () => {
    await open()
    hold(gateway.draftCommitMessage)
    store().writeAgain('/p')
    store().editMessage('/p', 'changed')
    store().check('/p', ['a.ts'], false)
    await store().submit('/p')

    expect(form().message).toBe('feat: one')
    expect([...form().checked]).toEqual(['a.ts', 'b.ts'])
    expect(gateway.commitFiles).not.toHaveBeenCalled()
  })

  it('關閉後切到別的專案：繼續寫，結果留在原本的專案', async () => {
    const finish = hold<CommitDraftResult>(gateway.draftCommitMessage)
    await open()
    store().close('/p')
    useProjectsStore().currentPath = '/q'
    await reread(uncommitted('a.ts'), '/q')

    expect(signalOf(0).aborted).toBe(false)
    await finish(written('feat: one'))
    expect([store().phaseOf('/p'), store().phaseOf('/q')]).toEqual(['review', 'idle'])
    expect(useChangesStore().toasts).toEqual([])
  })

  it('同一個專案同時只有一次在寫', async () => {
    hold(gateway.draftCommitMessage)
    await open()
    store().writeAgain('/p')
    await open()
    await flushPromises()
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(1)
  })

  it('移除專案時停止並丟掉', async () => {
    const finish = hold<CommitDraftResult>(gateway.draftCommitMessage)
    await open()
    gateway.removeProject.mockResolvedValue({ ok: true, snapshot: { projects: [], currentPath: '/p', badgesIncluded: false } })
    await useProjectsStore().remove('/p')

    expect(signalOf(0).aborted).toBe(true)
    await finish(written('late'))
    expect(store().entryOf('/p')).toBeNull()
  })

  it('gateway 丟出例外：當作沒寫成', async () => {
    gateway.draftCommitMessage.mockRejectedValue(new Error('ipc closed'))
    await open()
    expect(form().failure).toEqual({ tool: 'claude', reason: 'ipc closed' })
  })
})

describe('關閉與 Review', () => {
  it('再打開是同一份，不再執行 AI', async () => {
    await open()
    store().editMessage('/p', 'feat: mine')
    store().close('/p')
    expect(store().phaseOf('/p')).toBe('review')

    await open()
    expect(form().message).toBe('feat: mine')
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(1)
  })

  it('寫的時候關閉再打開：仍是同一次', async () => {
    const finish = hold<CommitDraftResult>(gateway.draftCommitMessage)
    await open()
    store().close('/p')
    await open()
    await finish(written('feat: one'))
    expect(form().message).toBe('feat: one')
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(1)
  })

  it('丟掉：停止、回到 Commit，再打開重新寫，前一次晚到的結果不影響新的', async () => {
    const finishFirst = hold<CommitDraftResult>(gateway.draftCommitMessage)
    await open()
    store().discard('/p')
    store().close('/p')
    expect(signalOf(0).aborted).toBe(true)
    expect(store().phaseOf('/p')).toBe('idle')

    const finishSecond = hold<CommitDraftResult>(gateway.draftCommitMessage)
    await open()
    await finishFirst(written('late'))
    expect(store().phaseOf('/p')).toBe('writing')
    await finishSecond(written('feat: second'))
    expect(form().message).toBe('feat: second')
  })

  it('丟掉之後，之前還沒讀完的檔案清單不影響新的', async () => {
    serveTools(false, false)
    const finishOld = hold<GitChangesResult>(gateway.getUncommittedChanges)
    await open()
    store().discard('/p')
    store().close('/p')
    await open()
    await finishOld(changes(file('stale.ts')))
    expect(shownFiles().map(each => each.path)).toEqual(['a.ts', 'b.ts'])
  })

  it('沒寫成：關閉後是 Review；什麼都沒打：是 Commit', async () => {
    gateway.draftCommitMessage.mockResolvedValueOnce({ kind: 'failed', reason: 'x' })
    await open()
    store().close('/p')
    expect(store().phaseOf('/p')).toBe('review')

    store().discard('/p')
    serveTools(false, false)
    useAiToolsStore().selected = null
    await open()
    store().close('/p')
    expect(store().phaseOf('/p')).toBe('idle')
  })
})

describe('訊息寫好後檔案又變了', () => {
  const later = (...files: GitUncommittedChange[]) => gateway.getUncommittedChanges.mockResolvedValue(changes(...files))

  it('多了一個檔案：訊息不變，新的放 Left out、不勾選', async () => {
    await open()
    store().close('/p')
    later(file('a.ts'), file('b.ts'), file('c.ts', { status: 'A' }), file('.env', { status: 'A' }))
    await open()

    expect(form().message).toBe('feat: one')
    expect(filesChanged(form(), entry().latest)).toBe(true)
    expect(shownFiles().map(each => [each.path, each.leftOut?.kind])).toEqual([['a.ts', undefined], ['b.ts', undefined], ['c.ts', 'new'], ['.env', 'secret']])
    expect([...form().checked]).toEqual(['a.ts', 'b.ts'])
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(1)
  })

  it('同一個檔案又改了：仍然勾選，算有變', async () => {
    await open()
    later(file('a.ts', { id: 'a.ts-2' }), file('b.ts'))
    await reread(uncommitted('a.ts', 'b.ts'))
    expect(filesChanged(form(), entry().latest)).toBe(true)
    expect(form().checked.has('a.ts')).toBe(true)
  })

  it('沒有變', async () => {
    await open()
    store().close('/p')
    await open()
    expect(filesChanged(form(), entry().latest)).toBe(false)
  })

  it('彈窗開著時，每次重讀狀態只重讀一次檔案；關閉後不讀', async () => {
    await open()
    expect(gateway.getUncommittedChanges).not.toHaveBeenCalled()
    await reread(uncommitted('a.ts', 'b.ts'))
    await reread(uncommitted('a.ts', 'b.ts'))
    expect(gateway.getUncommittedChanges).toHaveBeenCalledTimes(2)
    store().close('/p')
    await reread(uncommitted('a.ts', 'b.ts'))
    expect(gateway.getUncommittedChanges).toHaveBeenCalledTimes(2)
  })

  it('寫的期間重讀狀態：寫完才讀一次檔案', async () => {
    const finish = hold<CommitDraftResult>(gateway.draftCommitMessage)
    await open()
    await reread(uncommitted('a.ts', 'b.ts'))
    await reread(uncommitted('a.ts', 'b.ts', 'c.ts'))
    expect(gateway.getUncommittedChanges).not.toHaveBeenCalled()
    later(file('a.ts'), file('b.ts'), file('c.ts'))
    await finish(written('feat: one'))
    expect(gateway.getUncommittedChanges).toHaveBeenCalledTimes(1)
    expect(shownFiles().at(-1)).toMatchObject({ path: 'c.ts', leftOut: { kind: 'new' } })
  })

  it('已經沒有修改的檔案從清單拿掉，也不會送出', async () => {
    await open()
    later(file('b.ts'))
    await reread(uncommitted('b.ts'))
    expect(shownFiles().map(each => each.path)).toEqual(['b.ts'])
    await store().submit('/p')
    expect(gateway.commitFiles.mock.calls[0]![1].paths).toEqual(['b.ts'])
  })

  it('按 Write again 重寫後不再算有變', async () => {
    await open()
    later(file('a.ts'), file('b.ts'), file('c.ts'))
    await reread(uncommitted('a.ts', 'b.ts', 'c.ts'))
    gateway.draftCommitMessage.mockResolvedValue(written('feat: again', [file('a.ts'), file('b.ts'), file('c.ts')]))
    store().writeAgain('/p')
    await flushPromises()
    expect(form().message).toBe('feat: again')
    expect(filesChanged(form(), entry().latest)).toBe(false)
  })

  it('讀不到檔案時留著原本的清單並記下原因', async () => {
    await open()
    gateway.getUncommittedChanges.mockResolvedValueOnce({ kind: 'read-failed', output: 'index is locked' })
    await reread(uncommitted('a.ts', 'b.ts'))
    expect(entry().readError).toBe('index is locked')
    expect(shownFiles()).toHaveLength(2)
    await reread(uncommitted('a.ts', 'b.ts'))
    expect(entry().readError).toBeNull()
  })

  it('都在別處 commit 了：丟掉，正在寫的也停止；衝突時留著', async () => {
    await open()
    await reread({ operation: 'merge', conflicts: ['a.ts'] })
    expect(store().phaseOf('/p')).toBe('review')
    await reread({})
    expect(store().entryOf('/p')).toBeNull()

    await reread(uncommitted('a.ts'))
    hold(gateway.draftCommitMessage)
    await open()
    await reread({})
    expect(signalOf(1).aborted).toBe(true)
  })
})

describe('訊息寫好後分支換了', () => {
  it('訊息與勾選都留著，送出的是現在的分支', async () => {
    await open()
    await reread({ ...uncommitted('a.ts', 'b.ts'), branch: 'dev' })
    expect(form()).toMatchObject({ message: 'feat: one', branch: 'feat/x' })
    await store().submit('/p')
    expect(gateway.commitFiles).toHaveBeenCalledExactlyOnceWith('/p', { branch: 'dev', message: 'feat: one', paths: ['a.ts', 'b.ts'] })
  })

  it('自己打的訊息記下開始打字時的分支', async () => {
    serveTools(false, false)
    await open()
    await reread({ ...uncommitted('a.ts', 'b.ts'), branch: 'dev' })
    store().editMessage('/p', 'm')
    expect(form().branch).toBe('dev')
    await reread(uncommitted('a.ts', 'b.ts'))
    store().editMessage('/p', 'mine')
    expect(form().branch).toBe('dev')
  })
})

describe('commit 之後', () => {
  it('成功：丟掉所有 For 的結果', async () => {
    await open()
    await choose('add-report')
    await store().submit('/p')
    expect(store().entryOf('/p')).toBeNull()
    expect(store().phaseOf('/p')).toBe('idle')
  })

  it('檢查沒過或分支剛換掉：訊息留著，再送一次沒有執行 AI', async () => {
    await open()
    gateway.commitFiles.mockResolvedValueOnce({ ok: false, failure: { action: 'commit', reason: 'stopped', output: 'lint' } })
    await store().submit('/p')
    expect(store().phaseOf('/p')).toBe('review')
    await store().submit('/p')
    expect(gateway.commitFiles.mock.calls[1]).toEqual(gateway.commitFiles.mock.calls[0])
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(1)
  })

  it('commit 完成但暫存的紀錄沒有更新：訊息丟掉', async () => {
    await open()
    gateway.commitFiles.mockResolvedValueOnce({ ok: false, failure: { action: 'refresh-index', reason: 'made', output: '' } } satisfies GitActionResult)
    await store().submit('/p')
    expect(store().entryOf('/p')).toBeNull()
  })

  it('沒有勾選檔案或訊息空白時不送出', async () => {
    await open()
    store().editMessage('/p', ' \n')
    await store().submit('/p')
    store().editMessage('/p', 'x')
    store().check('/p', ['a.ts', 'b.ts'], false)
    await store().submit('/p')
    expect(gateway.commitFiles).not.toHaveBeenCalled()
  })
})

describe('還不能用 AI 與沒寫成', () => {
  it('兩家都沒登入：照規則勾選，沒有執行 AI，可以自己打訊息送出', async () => {
    serveTools(false, false)
    gateway.getUncommittedChanges.mockResolvedValue(changes(file('.env', { status: 'A' }), file('a.ts'), file('vendor/n/', { otherRepo: true })))
    await open()

    expect(shownFiles().map(each => [each.path, each.leftOut?.kind])).toEqual([['.env', 'secret'], ['a.ts', undefined], ['vendor/n/', 'other-repo']])
    expect([...form().checked]).toEqual(['a.ts'])
    store().editMessage('/p', 'feat: mine')
    await store().submit('/p')
    expect(gateway.commitFiles.mock.calls[0]![1]).toEqual({ branch: 'feat/x', message: 'feat: mine', paths: ['a.ts'] })
    expect(gateway.draftCommitMessage).not.toHaveBeenCalled()
  })

  it('還沒打字時多出來的檔案照樣勾選，取消勾選的維持取消', async () => {
    serveTools(false, false)
    await open()
    store().check('/p', ['a.ts'], false)
    gateway.getUncommittedChanges.mockResolvedValue(changes(file('a.ts'), file('b.ts'), file('c.ts')))
    await reread(uncommitted('a.ts', 'b.ts', 'c.ts'))
    expect([...form().checked].sort()).toEqual(['b.ts', 'c.ts'])
  })

  it('只改過勾選就關閉：按鈕仍是 Commit，再打開勾選還在', async () => {
    serveTools(false, false)
    await open()
    store().check('/p', ['a.ts'], false)
    store().close('/p')
    expect(store().phaseOf('/p')).toBe('idle')

    await open()
    expect([...form().checked]).toEqual(['b.ts'])
  })

  it('只改過勾選就關閉，再打開時有工具可用：開始寫，以 AI 的結果為準', async () => {
    serveTools(false, false)
    await open()
    store().check('/p', ['a.ts'], false)
    store().close('/p')

    serveTools(true, false)
    await open()
    expect(form()).toMatchObject({ message: 'feat: one', writtenBy: 'claude' })
    expect([...form().checked].sort()).toEqual(['a.ts', 'b.ts'])
  })

  const logIn = async (id: AiToolId = 'claude') => {
    const finish = hold<AiToolLoginResult>(gateway.loginAiTool)
    void useAiToolsStore().logIn(id)
    return () => finish({ kind: 'logged-in', statuses: logins(id === 'claude', id === 'codex') })
  }

  it('登入完成而訊息是空的：馬上用那一家寫', async () => {
    serveTools(false, false)
    await open()
    await (await logIn('codex'))()
    expect(gateway.draftCommitMessage.mock.calls.map(call => call[1].tool)).toEqual(['codex'])
  })

  it('已經打了字：不自動寫，按 Write again 才寫', async () => {
    serveTools(false, false)
    await open()
    const finish = await logIn()
    store().editMessage('/p', 'mine')
    await finish()
    expect(gateway.draftCommitMessage).not.toHaveBeenCalled()
    expect(form().message).toBe('mine')
    store().writeAgain('/p')
    await flushPromises()
    expect(form().message).toBe('feat: one')
  })

  it('登入完成時彈窗已經關了：不在背景寫，再打開才寫', async () => {
    serveTools(false, false)
    await open()
    const finish = await logIn()
    store().close('/p')
    await finish()
    expect(gateway.draftCommitMessage).not.toHaveBeenCalled()
    expect(store().phaseOf('/p')).toBe('idle')
    gateway.getSelectedAiTool.mockResolvedValue('claude')
    await open()
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(1)
  })

  it('兩家都登入、沒選過：選了就開始寫', async () => {
    serveTools(true, true)
    await open()
    expect(gateway.draftCommitMessage).not.toHaveBeenCalled()
    await useAiToolsStore().select('codex')
    await flushPromises()
    expect(gateway.draftCommitMessage.mock.calls.map(call => call[1].tool)).toEqual(['codex'])
    expect(gateway.selectAiTool).toHaveBeenCalledExactlyOnceWith('codex')
  })

  it('在終端機登入後重新檢查到：開始寫', async () => {
    serveTools(false, false)
    await open()
    serveTools(false, true)
    await useAiToolsStore().check()
    await flushPromises()
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(1)
  })

  it('沒寫成：檢查一次狀態、照規則勾選；改選另一家不自動寫，按 Write again 才用它', async () => {
    gateway.draftCommitMessage.mockResolvedValueOnce({ kind: 'failed', reason: 'usage limit' })
    await open()
    expect(form()).toMatchObject({ message: '', failure: { tool: 'claude', reason: 'usage limit' } })
    expect([...form().checked]).toEqual(['a.ts', 'b.ts'])
    expect(gateway.checkAiTools).toHaveBeenCalledTimes(1)
    expect(gateway.getUncommittedChanges).toHaveBeenCalledTimes(1)

    await useAiToolsStore().select('codex')
    await flushPromises()
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(1)

    gateway.draftCommitMessage.mockResolvedValue(written('feat: codex', undefined, {}, 'codex'))
    store().writeAgain('/p')
    await flushPromises()
    expect(gateway.draftCommitMessage.mock.calls[1]![1].tool).toBe('codex')
    expect(form()).toMatchObject({ message: 'feat: codex', writtenBy: 'codex', failure: null })
  })

  it('登入過期後在彈窗重新登入：訊息是空的就開始寫', async () => {
    gateway.draftCommitMessage.mockResolvedValueOnce({ kind: 'failed', reason: 'Not logged in' })
    await open()
    await (await logIn())()
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(2)
  })

  it('重寫失敗：原本的訊息與勾選都還在', async () => {
    await open()
    store().editMessage('/p', 'feat: mine')
    store().check('/p', ['b.ts'], false)
    gateway.draftCommitMessage.mockResolvedValueOnce({ kind: 'failed', reason: 'usage limit' })
    store().writeAgain('/p')
    await flushPromises()
    expect(form()).toMatchObject({ message: 'feat: mine', writtenBy: 'claude', failure: { reason: 'usage limit' } })
    expect([...form().checked]).toEqual(['a.ts'])
  })

  it('關閉後才沒寫成：不讀檔案，打開 Review 時讀到並勾選', async () => {
    const finish = hold<CommitDraftResult>(gateway.draftCommitMessage)
    await open()
    store().close('/p')
    await finish({ kind: 'failed', reason: 'x' })
    expect(gateway.getUncommittedChanges).not.toHaveBeenCalled()
    await open()
    expect([...form().checked]).toEqual(['a.ts', 'b.ts'])
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(1)
  })
})

describe('跨流程的先後順序', () => {
  it('兩個專案都在寫，來回切換兩次：結果各自留在原本的專案', async () => {
    const finishP = hold<CommitDraftResult>(gateway.draftCommitMessage)
    await open('/p')
    store().close('/p')
    useProjectsStore().currentPath = '/q'
    await reread(uncommitted('a.ts'), '/q')
    const finishQ = hold<CommitDraftResult>(gateway.draftCommitMessage)
    await open('/q')
    store().close('/q')
    useProjectsStore().currentPath = '/p'
    await open('/p')
    store().close('/p')
    useProjectsStore().currentPath = '/q'

    await finishP(written('for p'))
    expect([store().phaseOf('/p'), store().phaseOf('/q')]).toEqual(['review', 'writing'])
    await finishQ(written('for q'))
    expect([form('/p').message, form('/q').message]).toEqual(['for p', 'for q'])
    expect([signalOf(0).aborted, signalOf(1).aborted]).toEqual([false, false])
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['成功', { ok: true } as GitActionResult, 'idle'],
    ['失敗', { ok: false, failure: { action: 'commit', reason: 'stopped', output: 'lint' } } as GitActionResult, 'review'],
  ])('commit 途中切換專案後%s：沒有提示，結果記在原本的專案', async (_, result, phase) => {
    await open()
    const finish = hold<GitActionResult>(gateway.commitFiles)
    const submitted = store().submit('/p')
    useProjectsStore().currentPath = '/q'
    await finish(result)
    await submitted

    expect(useChangesStore().toasts).toEqual([])
    expect(store().phaseOf('/p')).toBe(phase)
    expect(useGitStore().failureOf('/p')?.action ?? null).toBe(result.ok ? null : 'commit')
  })

  it('commit 進行中檔案又變、之後失敗：再打開時訊息與勾選還在，新檔案不勾選', async () => {
    await open()
    store().editMessage('/p', 'feat: mine')
    store().check('/p', ['b.ts'], false)
    const finish = hold<GitActionResult>(gateway.commitFiles)
    const submitted = store().submit('/p')
    store().close('/p')
    gateway.getUncommittedChanges.mockResolvedValue(changes(file('a.ts', { id: 'a.ts-2' }), file('b.ts'), file('c.ts')))
    await finish({ ok: false, failure: { action: 'commit', reason: 'stopped', output: 'lint' } })
    await submitted
    await open()

    expect(form().message).toBe('feat: mine')
    expect([...form().checked]).toEqual(['a.ts'])
    expect(filesChanged(form(), entry().latest)).toBe(true)
    expect(shownFiles().at(-1)).toMatchObject({ path: 'c.ts', leftOut: { kind: 'new' } })
    expect(gateway.draftCommitMessage).toHaveBeenCalledTimes(1)
  })

  it('登入完成時彈窗開在別的專案：只替那個專案寫', async () => {
    serveTools(false, false)
    await open('/p')
    const finish = hold<AiToolLoginResult>(gateway.loginAiTool)
    void useAiToolsStore().logIn('claude')
    store().close('/p')
    useProjectsStore().currentPath = '/q'
    await reread(uncommitted('a.ts'), '/q')
    await open('/q')
    await finish({ kind: 'logged-in', statuses: logins(true, false) })

    expect(gateway.draftCommitMessage.mock.calls.map(call => call[0])).toEqual(['/q'])
    expect(store().phaseOf('/p')).toBe('idle')
  })

  it('沒有工具時換 For 再換回來：取消的勾選還在，像密碼的檔案在每一筆都不勾選', async () => {
    serveTools(false, false)
    gateway.getUncommittedChanges.mockResolvedValue(changes(file('.env'), file('a.ts'), file('b.ts')))
    await open()
    store().check('/p', ['a.ts'], false)
    await choose('add-report')
    expect([...form().checked]).toEqual(['a.ts', 'b.ts'])
    await choose('All files')

    expect([...form().checked]).toEqual(['b.ts'])
    expect(gateway.draftCommitMessage).not.toHaveBeenCalled()
  })

  it('重新載入畫面：訊息不保留，按鈕回到 Commit', async () => {
    await open()
    expect(store().phaseOf('/p')).toBe('review')
    setActivePinia(createPinia())
    expect(store().phaseOf('/p')).toBe('idle')
  })
})
