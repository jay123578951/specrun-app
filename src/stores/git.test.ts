// @vitest-environment jsdom
import type { GitActionResult, GitFailedAction, GitFetchResult, GitGraph, GitHistoryResult, GitRepoState, GitStateResult } from '../api/git/types'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useChangesStore } from './changes'
import { useGitStore } from './git'
import { useProjectsStore } from './projects'

const gateway = vi.hoisted(() => ({
  getGitState: vi.fn(),
  mergeBranch: vi.fn(),
  pushBranch: vi.fn(),
  commitFiles: vi.fn(),
  getGitHistory: vi.fn(),
  getGitCommit: vi.fn(),
  fetchRemotes: vi.fn(),
}))

vi.mock('../api', () => ({ gateway }))

function ready(overrides: Partial<GitRepoState> = {}, ahead = 1): GitStateResult {
  return {
    kind: 'ready',
    state: {
      branch: 'dev',
      head: 'a1',
      branches: [{ name: 'dev', sha: 'a1', worktreePath: null, upstream: { remote: 'origin', branch: 'dev', ahead, behind: 0, gone: false } }],
      remotes: ['origin'],
      remoteDefaultBranches: [],
      mergeTarget: null,
      uncommittedCount: 0,
      uncommittedFiles: [],
      conflicts: [],
      operation: null,
      operationBranch: null,
      openArchives: [],
      archiveDirs: [],
      ...overrides,
    },
  }
}

const COMMIT = { branch: 'dev', message: 'feat: x', paths: ['a.ts'] }
const PUSH = { branch: 'dev', sha: 'a1', destination: { remote: 'origin', branch: 'dev', setUpstream: false } }

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function failed(action: GitFailedAction = 'push'): GitActionResult {
  return { ok: false, failure: { action, reason: 'nope', output: 'out' } }
}

describe('git store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.getGitState.mockResolvedValue(ready())
  })

  it('同時多次重讀只多跑一次', async () => {
    const first = deferred<GitStateResult>()
    gateway.getGitState.mockReturnValueOnce(first.promise)
    const git = useGitStore()
    const all = [git.refresh('/a'), git.refresh('/a'), git.refresh('/a')]
    first.resolve(ready())
    await Promise.all(all)
    expect(gateway.getGitState).toHaveBeenCalledTimes(2)
  })

  it('晚到的結果只記在原本的專案', async () => {
    const late = deferred<GitStateResult>()
    gateway.getGitState.mockReturnValueOnce(late.promise)
    const git = useGitStore()
    const first = git.refresh('/a')
    await git.refresh('/b')
    late.resolve(ready({ branch: 'old' }))
    await first
    expect(git.stateOf('/b')).toEqual(ready())
    expect(git.stateOf('/a')).toEqual(ready({ branch: 'old' }))
  })

  it('進行中不能再按，期間不重讀，切到別的專案不受影響', async () => {
    const git = useGitStore()
    await git.refresh('/a')
    const pushing = deferred<GitActionResult>()
    gateway.pushBranch.mockReturnValueOnce(pushing.promise)
    const done = git.push('/a', PUSH)
    void git.push('/a', PUSH)
    await git.refresh('/a')
    await git.refresh('/b')
    expect(git.runningOf('/a')).toBe('push')
    expect(git.runningOf('/b')).toBeNull()
    expect(gateway.getGitState).toHaveBeenCalledTimes(2)
    pushing.resolve(failed())
    await done
    expect(gateway.pushBranch).toHaveBeenCalledTimes(1)
    expect(gateway.getGitState).toHaveBeenCalledTimes(3)
    expect(git.runningOf('/a')).toBeNull()
    expect(git.failureOf('/a')).toMatchObject({ action: 'push', branch: 'dev' })
  })

  it.each([
    ['分支', ready({ branch: 'main' })],
    ['commit', ready({ head: 'b2' })],
    ['領先的數字', ready({}, 0)],
  ])('%s改變後失敗消失', async (_, changed) => {
    const git = useGitStore()
    await git.refresh('/a')
    gateway.pushBranch.mockResolvedValue(failed())
    await git.push('/a', PUSH)
    await git.refresh('/a')
    expect(git.failureOf('/a')).not.toBeNull()
    gateway.getGitState.mockResolvedValue(changed)
    await git.refresh('/a')
    expect(git.failureOf('/a')).toBeNull()
  })

  it('動作後讀取失敗時保留訊息', async () => {
    const git = useGitStore()
    await git.refresh('/a')
    gateway.pushBranch.mockResolvedValue(failed())
    gateway.getGitState.mockResolvedValueOnce({ kind: 'read-failed', output: 'x' })
    await git.push('/a', PUSH)
    await git.refresh('/a')
    expect(git.failureOf('/a')).not.toBeNull()
  })

  it('刪除分支失敗不擋下一步，同一個動作成功後消失', async () => {
    const git = useGitStore()
    await git.refresh('/a')
    const request = { branch: 'feat/x', head: 'a1', target: 'dev', targetSha: 'd1', deleteBranch: true }
    gateway.mergeBranch.mockResolvedValueOnce(failed('delete-branch'))
    await git.merge('/a', request)
    expect(git.failureOf('/a')?.action).toBe('delete-branch')
    gateway.pushBranch.mockResolvedValue({ ok: true })
    await git.push('/a', PUSH)
    expect(gateway.pushBranch).toHaveBeenCalledTimes(1)
    gateway.mergeBranch.mockResolvedValue({ ok: true })
    await git.merge('/a', request)
    expect(git.failureOf('/a')).toBeNull()
  })

  it('推送彈窗打開期間每次重讀都數每條分支', async () => {
    const git = useGitStore()
    await git.readForDialog('/a', 'push')
    await git.refresh('/a')
    git.closeDialog('/a')
    await git.refresh('/a')
    expect(gateway.getGitState.mock.calls.map(call => call[1].countAll)).toEqual([true, true, undefined])
  })

  it('合併彈窗打開期間每次重讀都比較所有分支', async () => {
    const git = useGitStore()
    await git.readForDialog('/a', 'merge')
    await git.refresh('/a')
    git.closeDialog('/a')
    await git.refresh('/a')
    expect(gateway.getGitState.mock.calls.map(call => call[1].compareAll)).toEqual([true, true, false])
  })

  it('移除專案後清掉，晚到的結果不復原', async () => {
    const late = deferred<GitStateResult>()
    gateway.getGitState.mockReturnValueOnce(late.promise)
    const git = useGitStore()
    const reading = git.refresh('/a')
    git.forget('/a')
    late.resolve(ready())
    await reading
    await flushPromises()
    expect(git.stateOf('/a')).toBeNull()
  })
})

describe('git store：規格情境', () => {
  const request = { branch: 'feat/x', head: 'a1', target: 'dev', targetSha: 'd1', deleteBranch: true }
  const onFeature = () => ready({ branch: 'feat/x', branches: [{ name: 'feat/x', sha: 'a1', worktreePath: null, upstream: null }] })

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.getGitState.mockResolvedValue(ready())
  })

  async function read(path = '/a') {
    const git = useGitStore()
    await git.refresh(path)
    return git
  }

  async function failedPush() {
    const git = await read()
    gateway.pushBranch.mockResolvedValueOnce(failed())
    await git.push('/a', PUSH)
    return git
  }

  it('重讀期間保留原本的內容，排隊的那一次等前一次回來才開始', async () => {
    const git = await read()
    const first = deferred<GitStateResult>()
    const second = deferred<GitStateResult>()
    gateway.getGitState.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)

    const done = [git.refresh('/a'), git.refresh('/a')]
    expect(gateway.getGitState).toHaveBeenCalledTimes(2)
    expect(git.stateOf('/a')).toEqual(ready())

    first.resolve(ready({ head: 'b2' }))
    await flushPromises()
    expect(gateway.getGitState).toHaveBeenCalledTimes(3)
    expect(git.stateOf('/a')).toEqual(ready({ head: 'b2' }))

    second.resolve(ready({ head: 'c3' }))
    await Promise.all(done)
    expect(git.stateOf('/a')).toEqual(ready({ head: 'c3' }))
  })

  it('沒有專案時不讀', async () => {
    await useGitStore().refresh(null)
    expect(gateway.getGitState).not.toHaveBeenCalled()
  })

  it('push 原樣送出給定的分支、commit 與目的地', async () => {
    gateway.pushBranch.mockResolvedValue({ ok: true })
    const git = await read()
    const request = { branch: 'main', sha: 'm1', destination: { remote: 'team', branch: 'main', setUpstream: true } }
    await git.push('/a', request)
    expect(gateway.pushBranch.mock.calls).toEqual([['/a', request]])
  })

  it('合併進行中不能再合併或推送，結束後重讀，成功不留訊息', async () => {
    const git = await read()
    const merging = deferred<GitActionResult>()
    gateway.mergeBranch.mockReturnValueOnce(merging.promise)

    const done = git.merge('/a', request)
    void git.merge('/a', request)
    void git.push('/a', PUSH)
    expect(git.runningOf('/a')).toBe('merge')

    merging.resolve({ ok: true })
    await done
    expect(gateway.mergeBranch.mock.calls).toEqual([['/a', request]])
    expect(gateway.pushBranch).not.toHaveBeenCalled()
    expect(gateway.getGitState).toHaveBeenCalledTimes(2)
    expect(git.runningOf('/a')).toBeNull()
    expect(git.failureOf('/a')).toBeNull()
  })

  it('推送途中切到別的專案：那邊照樣能推，兩邊的結果各記各的', async () => {
    const git = await read('/a')
    const pushingA = deferred<GitActionResult>()
    gateway.pushBranch.mockReturnValueOnce(pushingA.promise).mockResolvedValueOnce({ ok: true })
    const a = git.push('/a', PUSH)

    await git.refresh('/b')
    await git.push('/b', PUSH)
    expect(gateway.pushBranch.mock.calls.map(call => call[0])).toEqual(['/a', '/b'])
    expect(git.runningOf('/a')).toBe('push')
    expect(git.failureOf('/b')).toBeNull()

    pushingA.resolve(failed())
    await a
    await git.refresh('/b')
    expect(git.failureOf('/a')).toMatchObject({ action: 'push', reason: 'nope', output: 'out' })
    expect(git.failureOf('/b')).toBeNull()
  })

  it('動作開始前就在讀的那一次晚回來：動作結束後仍再讀一次，才結束進行中', async () => {
    const git = await read()
    const stale = deferred<GitStateResult>()
    gateway.getGitState.mockReturnValueOnce(stale.promise).mockResolvedValue(ready({}, 0))
    gateway.pushBranch.mockResolvedValue({ ok: true })

    void git.refresh('/a')
    const done = git.push('/a', PUSH)
    await flushPromises()
    expect(git.runningOf('/a')).toBe('push')

    stale.resolve(ready())
    await done
    expect(git.stateOf('/a')).toEqual(ready({}, 0))
    expect(git.runningOf('/a')).toBeNull()
  })

  it('動作進行中不重讀，即使動作開始前已經排了一次（design D5）', async () => {
    const git = await read()
    const inFlight = deferred<GitStateResult>()
    const pushing = deferred<GitActionResult>()
    gateway.getGitState.mockReturnValueOnce(inFlight.promise)
    gateway.pushBranch.mockReturnValueOnce(pushing.promise)

    void git.refresh('/a')
    void git.refresh('/a')
    const done = git.push('/a', PUSH)
    inFlight.resolve(ready())
    await flushPromises()
    const readsWhileRunning = gateway.getGitState.mock.calls.length

    pushing.resolve({ ok: true })
    await done
    expect(readsWhileRunning).toBe(2)
  })

  it('關閉訊息後消失', async () => {
    const git = await failedPush()
    git.dismiss('/a')
    expect(git.failureOf('/a')).toBeNull()
  })

  it('失敗原因種類與按下 Push 當時的目的地跟失敗一起記下', async () => {
    const destination = { remote: 'origin', branch: 'dev', setUpstream: false }
    gateway.pushBranch.mockResolvedValueOnce({ ok: false, failure: { action: 'push', reason: 'nope', output: 'out', cause: 'remote-ahead', destination } })
    const git = useGitStore()
    await git.refresh('/a')
    gateway.getGitState.mockResolvedValue(ready({ branches: [{ name: 'dev', sha: 'a1', worktreePath: null, upstream: { remote: 'team', branch: 'dev', ahead: 1, behind: 0, gone: false } }] }))
    await git.push('/a', PUSH)
    expect(git.failureOf('/a')).toMatchObject({ cause: 'remote-ahead', destination })
  })

  it('再試一次成功後訊息消失，即使讀到的狀態沒有變', async () => {
    const git = await failedPush()
    gateway.pushBranch.mockResolvedValueOnce({ ok: true })
    await git.push('/a', PUSH)
    expect(git.failureOf('/a')).toBeNull()
  })

  it('只有未 commit 的檔案數改變時訊息留著', async () => {
    const git = await failedPush()
    gateway.getGitState.mockResolvedValue(ready({ uncommittedCount: 3 }))
    await git.refresh('/a')
    expect(git.failureOf('/a')).not.toBeNull()
  })

  it('落後的數字改變後訊息消失', async () => {
    const git = await failedPush()
    gateway.getGitState.mockResolvedValue(ready({ branches: [{ name: 'dev', sha: 'a1', worktreePath: null, upstream: { remote: 'origin', branch: 'dev', ahead: 1, behind: 4, gone: false } }] }))
    await git.refresh('/a')
    expect(git.failureOf('/a')).toBeNull()
  })

  it('第一次推送失敗後在別處推上去了：訊息消失', async () => {
    gateway.getGitState.mockResolvedValue(ready({ branches: [{ name: 'dev', sha: 'a1', worktreePath: null, upstream: null }] }))
    const git = await failedPush()
    expect(git.failureOf('/a')).not.toBeNull()
    gateway.getGitState.mockResolvedValue(ready({}, 0))
    await git.refresh('/a')
    expect(git.failureOf('/a')).toBeNull()
  })

  it('合併成功但刪除分支失敗：分支已經換成目標，訊息仍留著', async () => {
    gateway.getGitState.mockResolvedValueOnce(onFeature())
    const git = await read()
    gateway.mergeBranch.mockResolvedValueOnce(failed('delete-branch'))
    await git.merge('/a', request)
    await git.refresh('/a')
    expect(git.stateOf('/a')).toEqual(ready())
    expect(git.failureOf('/a')).toMatchObject({ action: 'delete-branch', branch: 'feat/x' })
  })

  it('確認前分支變了而沒合併：顯示最新的狀態與原因', async () => {
    gateway.getGitState.mockResolvedValueOnce(onFeature())
    const git = await read()
    gateway.mergeBranch.mockResolvedValueOnce({ ok: false, failure: { action: 'merge', reason: 'changed', output: '' } })
    await git.merge('/a', request)
    expect(git.stateOf('/a')).toEqual(ready())
    expect(git.failureOf('/a')).toMatchObject({ action: 'merge', reason: 'changed' })
  })

  it('推送途中移除專案：回來的結果不復原任何東西', async () => {
    const git = await read()
    const pushing = deferred<GitActionResult>()
    gateway.pushBranch.mockReturnValueOnce(pushing.promise)
    const done = git.push('/a', PUSH)
    git.forget('/a')
    pushing.resolve(failed())
    await done
    expect([git.stateOf('/a'), git.runningOf('/a'), git.failureOf('/a')]).toEqual([null, null, null])
    expect(gateway.getGitState).toHaveBeenCalledTimes(1)
  })
})

describe('git store：記住合併目標', () => {
  const request = (target: string) => ({ branch: 'feat/x', head: 'a1', target, targetSha: 'd1', deleteBranch: true })

  function restart() {
    setActivePinia(createPinia())
    return useGitStore()
  }

  async function sentTarget(git: ReturnType<typeof useGitStore>, path = '/a') {
    await git.refresh(path)
    return gateway.getGitState.mock.lastCall![1].rememberedTarget
  }

  beforeEach(() => {
    localStorage.clear()
    vi.resetAllMocks()
    gateway.getGitState.mockResolvedValue(ready())
    gateway.mergeBranch.mockResolvedValue({ ok: true })
  })
  afterEach(() => vi.restoreAllMocks())

  it('還沒選過時不帶；合併後帶著選的那一條，換了就換，重開後也是', async () => {
    const git = restart()
    expect(await sentTarget(git)).toBeNull()

    await git.merge('/a', request('jay'))
    expect(gateway.getGitState.mock.lastCall![1].rememberedTarget).toBe('jay')
    expect(await sentTarget(restart())).toBe('jay')

    await git.merge('/a', request('develop'))
    expect(await sentTarget(git)).toBe('develop')
    expect(await sentTarget(restart())).toBe('develop')
  })

  it('合併失敗也記住，因為按下時就選好了', async () => {
    gateway.mergeBranch.mockResolvedValue({ ok: false, failure: { action: 'merge', reason: 'x', output: '' } })
    const git = restart()
    await git.merge('/a', request('jay'))
    expect(await sentTarget(restart())).toBe('jay')
  })

  it('只選了目標時記住並重讀', async () => {
    const git = restart()
    await git.rememberTarget('/a', 'jay')
    expect(gateway.getGitState.mock.calls).toEqual([['/a', { compareAll: false, rememberedTarget: 'jay' }]])
    expect(gateway.mergeBranch).not.toHaveBeenCalled()
  })

  it('每個專案各自記', async () => {
    const git = restart()
    await git.rememberTarget('/a', 'jay')
    expect(await sentTarget(git, '/b')).toBeNull()
    await git.rememberTarget('/b', 'main')
    expect([await sentTarget(git, '/a'), await sentTarget(git, '/b')]).toEqual(['jay', 'main'])
    const again = restart()
    expect([await sentTarget(again, '/a'), await sentTarget(again, '/b')]).toEqual(['jay', 'main'])
  })

  it('記住的分支不在本地時不改寫記住的值', async () => {
    await restart().rememberTarget('/a', 'jay')
    gateway.getGitState.mockResolvedValue(ready({ mergeTarget: 'main' }))
    const git = restart()
    await git.refresh('/a')
    expect(await sentTarget(git)).toBe('jay')
    expect(await sentTarget(restart())).toBe('jay')
  })

  it('localStorage 不能用：這次執行期間仍記得，重開後沒有', async () => {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error('denied')
      })
    }
    const git = restart()
    expect(await sentTarget(git)).toBeNull()
    await git.merge('/a', request('jay'))
    expect(await sentTarget(git)).toBe('jay')
    expect(await sentTarget(restart())).toBeNull()

    git.forget('/a')
    expect(await sentTarget(git)).toBeNull()
  })

  it('移除專案時一起清掉，別的專案留著', async () => {
    const git = restart()
    await git.rememberTarget('/a', 'jay')
    await git.rememberTarget('/b', 'main')
    git.forget('/a')
    expect(await sentTarget(git, '/a')).toBeNull()
    expect(await sentTarget(restart(), '/a')).toBeNull()
    expect(await sentTarget(git, '/b')).toBe('main')
  })
})

describe('git store：History', () => {
  const NOW = new Date('2026-01-01T12:00:00Z').getTime()
  const MINUTE = 60_000

  function graph(overrides: Partial<GitGraph> = {}): GitGraph {
    return { commits: [], truncated: false, branches: [], tags: [], head: 'a1', branch: 'dev', userName: 't', remotes: ['origin'], ...overrides }
  }

  function history(minutesAgo: number | null, overrides: Partial<GitGraph> = {}): GitHistoryResult {
    return { kind: 'ready', graph: graph(overrides), fetchedAt: minutesAgo === null ? null : NOW - minutesAgo * MINUTE }
  }

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.getGitState.mockResolvedValue(ready())
    gateway.getGitHistory.mockResolvedValue(history(120))
    gateway.fetchRemotes.mockResolvedValue({ failures: [] })
  })
  afterEach(() => vi.useRealTimers())

  async function reopen(git: ReturnType<typeof useGitStore>, path = '/a') {
    git.closeHistory(path)
    await git.openHistory(path)
  }

  it.each([
    ['剛拿過', 4, 0],
    ['剛好 10 分鐘', 10, 0],
    ['很久沒拿', 120, 1],
    ['不知道上次時間', null, 1],
  ])('打開時%s', async (_, minutesAgo, fetches) => {
    gateway.getGitHistory.mockResolvedValue(history(minutesAgo))
    await useGitStore().openHistory('/a')
    expect(gateway.fetchRemotes).toHaveBeenCalledTimes(fetches)
  })

  it('沒有遠端或第一次就讀不到時不自動拿', async () => {
    const git = useGitStore()
    gateway.getGitHistory.mockResolvedValueOnce(history(null, { remotes: [] }))
    await git.openHistory('/a')
    gateway.getGitHistory.mockResolvedValueOnce({ kind: 'read-failed', output: 'x' })
    await git.openHistory('/b')
    expect(gateway.fetchRemotes).not.toHaveBeenCalled()
    expect(git.historyOf('/b')).toMatchObject({ graph: null, readError: 'x' })
  })

  it('失敗後 10 分鐘內不自動重試，之後才再試；手動不受限制', async () => {
    const failures = [{ remote: 'origin', output: 'x' }]
    gateway.fetchRemotes.mockResolvedValue({ failures })
    gateway.getGitHistory.mockResolvedValue(history(null))
    const git = useGitStore()
    await git.openHistory('/a')
    vi.setSystemTime(NOW + MINUTE)
    await reopen(git)
    expect(gateway.fetchRemotes).toHaveBeenCalledTimes(1)
    expect(git.historyOf('/a')!.failures).toEqual(failures)
    expect(git.fetchedAtOf('/a')).toBeNull()

    await git.fetchRemotes('/a')
    expect(gateway.fetchRemotes).toHaveBeenCalledTimes(2)

    vi.setSystemTime(NOW + 12 * MINUTE)
    gateway.fetchRemotes.mockResolvedValue({ failures: [] })
    await reopen(git)
    expect(gateway.fetchRemotes).toHaveBeenCalledTimes(3)
    expect(git.historyOf('/a')!.failures).toEqual([])
    expect(git.fetchedAtOf('/a')).toBe(NOW + 12 * MINUTE)
  })

  it('1 分鐘內開關五次最多自動拿一次；剛拿過仍可手動拿', async () => {
    const git = useGitStore()
    for (let index = 0; index < 5; index++) {
      vi.setSystemTime(NOW + index * 10_000)
      await reopen(git)
    }
    expect(gateway.fetchRemotes).toHaveBeenCalledTimes(1)

    await git.fetchRemotes('/a')
    expect(gateway.fetchRemotes).toHaveBeenCalledTimes(2)
    expect(git.fetchedAtOf('/a')).toBe(NOW + 40_000)
  })

  it('合併或推送進行中不拿', async () => {
    const git = useGitStore()
    await git.refresh('/a')
    const pushing = deferred<GitActionResult>()
    gateway.pushBranch.mockReturnValueOnce(pushing.promise)
    const done = git.push('/a', PUSH)
    await git.openHistory('/a')
    await git.fetchRemotes('/a')
    expect(gateway.fetchRemotes).not.toHaveBeenCalled()
    pushing.resolve({ ok: true })
    await done
  })

  it('進行中不重複拿，且不擋推送；結束後重讀 Git 區與樹狀圖', async () => {
    const git = useGitStore()
    await git.refresh('/a')
    const fetching = deferred<GitFetchResult>()
    gateway.fetchRemotes.mockReturnValueOnce(fetching.promise)
    const done = git.openHistory('/a')
    await flushPromises()
    void git.fetchRemotes('/a')
    expect(git.historyOf('/a')!.fetching).toBe(true)
    expect(git.historyOf('/a')!.graph).toEqual(graph())

    gateway.pushBranch.mockResolvedValue({ ok: true })
    await git.push('/a', PUSH)
    expect(gateway.pushBranch).toHaveBeenCalledTimes(1)

    gateway.getGitState.mockClear()
    gateway.getGitHistory.mockClear()
    fetching.resolve({ failures: [] })
    await done
    expect(gateway.fetchRemotes).toHaveBeenCalledTimes(1)
    expect(gateway.getGitState).toHaveBeenCalledTimes(1)
    expect(gateway.getGitHistory).toHaveBeenCalledTimes(1)
    expect(git.historyOf('/a')!.fetching).toBe(false)
  })

  it('途中關掉面板並切換專案：Git 區照樣重讀，結果記在原本的專案', async () => {
    const git = useGitStore()
    const fetching = deferred<GitFetchResult>()
    gateway.fetchRemotes.mockReturnValueOnce(fetching.promise)
    const done = git.openHistory('/a')
    await flushPromises()
    git.closeHistory('/a')
    await git.refresh('/b')
    gateway.getGitState.mockClear()
    gateway.getGitHistory.mockClear()

    fetching.resolve({ failures: [{ remote: 'origin', output: 'x' }] })
    await done
    expect(gateway.getGitState.mock.calls.map(call => call[0])).toEqual(['/a'])
    expect(gateway.getGitHistory).not.toHaveBeenCalled()
    expect(git.historyOf('/a')!.failures).toHaveLength(1)
    expect(git.historyOf('/b')!.failures).toEqual([])
  })

  it('讀取樹狀圖的途中關掉面板：不自動拿', async () => {
    const git = useGitStore()
    const reading = deferred<GitHistoryResult>()
    gateway.getGitHistory.mockReturnValueOnce(reading.promise)
    const done = git.openHistory('/a')
    git.closeHistory('/a')
    reading.resolve(history(120))
    await done
    expect(gateway.fetchRemotes).not.toHaveBeenCalled()
  })

  it('面板開著時跟著 refresh 重讀：內容沒變留著原本那一份，讀不到也保留', async () => {
    gateway.getGitHistory.mockImplementation(async () => history(1))
    const git = useGitStore()
    await git.refresh('/a')
    expect(gateway.getGitHistory).not.toHaveBeenCalled()

    await git.openHistory('/a')
    const first = git.historyOf('/a')!.graph
    await git.refresh('/a')
    expect(git.historyOf('/a')!.graph).toBe(first)

    gateway.getGitHistory.mockResolvedValueOnce({ kind: 'read-failed', output: 'x' })
    await git.refresh('/a')
    expect(git.historyOf('/a')).toMatchObject({ graph: first, readError: 'x' })

    gateway.getGitHistory.mockResolvedValue(history(1, { head: 'b2' }))
    await git.refresh('/a')
    expect(git.historyOf('/a')).toMatchObject({ graph: { head: 'b2' }, readError: null })
  })

  it('移除專案後，晚到的 fetch 不復原', async () => {
    const git = useGitStore()
    const fetching = deferred<GitFetchResult>()
    gateway.fetchRemotes.mockReturnValueOnce(fetching.promise)
    const done = git.openHistory('/a')
    await flushPromises()
    git.forget('/a')
    fetching.resolve({ failures: [] })
    await done
    expect(git.historyOf('/a')).toBeNull()
  })
})

describe('成功的提示', () => {
  const MERGE = { branch: 'feat/x', head: 'a1', target: 'main', targetSha: 'b1', deleteBranch: true }
  const shown = () => useChangesStore().toasts.map(toast => [toast.message, toast.tone])

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.getGitState.mockResolvedValue(ready())
    gateway.mergeBranch.mockResolvedValue({ ok: true })
    gateway.pushBranch.mockResolvedValue({ ok: true })
    useProjectsStore().currentPath = '/a'
  })

  it('合併成功', async () => {
    await useGitStore().merge('/a', MERGE)
    expect(shown()).toEqual([['Merged into main', 'success']])
  })

  it('推送成功寫目的地的分支，在重讀狀態之前就發出', async () => {
    const late = deferred<GitStateResult>()
    gateway.getGitState.mockReturnValueOnce(late.promise)
    const done = useGitStore().push('/a', { ...PUSH, destination: { remote: 'team', branch: 'other', setUpstream: false } })
    await flushPromises()
    expect(shown()).toEqual([['Pushed to team/other', 'success']])
    late.resolve(ready())
    await done
  })

  it('切到別的專案', async () => {
    const pushing = deferred<GitActionResult>()
    gateway.pushBranch.mockReturnValueOnce(pushing.promise)
    const done = useGitStore().push('/a', PUSH)
    useProjectsStore().currentPath = '/b'
    pushing.resolve({ ok: true })
    await done
    expect(shown()).toEqual([])
  })

  it('在終端機推送：只是重讀，沒有提示', async () => {
    await useGitStore().refresh('/a')
    gateway.getGitState.mockResolvedValue(ready({}, 0))
    await useGitStore().refresh('/a')
    expect(shown()).toEqual([])
  })

  it('推的不是目前分支：寫推送的那一條的目的地', async () => {
    gateway.getGitState.mockResolvedValue(ready({ branch: 'feat/x' }))
    await useGitStore().refresh('/a')
    await useGitStore().push('/a', { branch: 'main', sha: 'm1', destination: { remote: 'origin', branch: 'main', setUpstream: false } })
    expect(shown()).toEqual([['Pushed to origin/main', 'success']])
  })

  it('切走又切回來才完成：照樣有提示', async () => {
    const pushing = deferred<GitActionResult>()
    gateway.pushBranch.mockReturnValueOnce(pushing.promise)
    const done = useGitStore().push('/a', PUSH)
    useProjectsStore().currentPath = '/b'
    useProjectsStore().currentPath = '/a'
    pushing.resolve({ ok: true })
    await done
    expect(shown()).toEqual([['Pushed to origin/dev', 'success']])
  })

  it.each([['/a', '/b'], ['/b', '/a']])('兩個專案同時推送，%s 先完成：只有目前專案 /b 的提示', async (first, second) => {
    const pending: Record<string, ReturnType<typeof deferred<GitActionResult>>> = { '/a': deferred(), '/b': deferred() }
    gateway.pushBranch.mockImplementation((path: string) => pending[path]!.promise)
    const a = useGitStore().push('/a', PUSH)
    useProjectsStore().currentPath = '/b'
    const b = useGitStore().push('/b', { ...PUSH, destination: { remote: 'origin', branch: 'ui', setUpstream: false } })
    pending[first]!.resolve({ ok: true })
    await flushPromises()
    pending[second]!.resolve({ ok: true })
    await Promise.all([a, b])
    expect(shown()).toEqual([['Pushed to origin/ui', 'success']])
  })
})

describe('失敗的提示', () => {
  const MERGE = { branch: 'feat/x', head: 'a1', target: 'main', targetSha: 'b1', deleteBranch: true }
  const PUSH_MAIN = { branch: 'main', sha: 'm1', destination: { remote: 'origin', branch: 'main', setUpstream: false } }
  const toasts = () => useChangesStore().toasts
  const shown = () => toasts().map(toast => [toast.message, toast.tone])

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    vi.useFakeTimers()
    gateway.getGitState.mockResolvedValue(ready())
    gateway.mergeBranch.mockResolvedValue({ ok: true })
    gateway.pushBranch.mockResolvedValue({ ok: true })
    useProjectsStore().currentPath = '/a'
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('推送失敗：沒附原因，6 秒後消失，Git 區的訊息仍在', async () => {
    gateway.pushBranch.mockResolvedValue(failed())
    const git = useGitStore()
    await git.push('/a', PUSH)
    expect(shown()).toEqual([['Push failed', 'error']])
    expect(toasts()[0]!.detail).toBeUndefined()

    vi.advanceTimersByTime(5999)
    expect(shown()).toEqual([['Push failed', 'error']])
    vi.advanceTimersByTime(1)
    expect(shown()).toEqual([])
    expect(git.failureOf('/a')).toMatchObject({ action: 'push', reason: 'nope' })
  })

  it('推送別條分支失敗：寫出是哪一條', async () => {
    gateway.getGitState.mockResolvedValue(ready({ branch: 'feat/x' }))
    gateway.pushBranch.mockResolvedValue(failed())
    const git = useGitStore()
    await git.refresh('/a')
    await git.push('/a', PUSH_MAIN)
    expect(shown()).toEqual([['Push failed for main', 'error']])
  })

  it('目前分支照重讀後的結果判斷', async () => {
    gateway.pushBranch.mockResolvedValue(failed())
    const git = useGitStore()
    await git.refresh('/a')
    gateway.getGitState.mockResolvedValue(ready({ branch: 'main' }))
    await git.push('/a', PUSH)
    expect(shown()).toEqual([['Push failed for dev', 'error']])
  })

  it.each([
    ['merge', 'Merge failed'],
    ['delete-branch', 'Branch not deleted'],
    ['update-files', 'Some files differ'],
  ] as const)('合併的結果是 %s：%s', async (action, title) => {
    gateway.mergeBranch.mockResolvedValue(failed(action))
    await useGitStore().merge('/a', MERGE)
    expect(shown()).toEqual([[title, 'error']])
  })

  it('失敗後馬上再試而且成功：換成成功的提示', async () => {
    gateway.pushBranch.mockResolvedValueOnce(failed())
    const git = useGitStore()
    await git.push('/a', PUSH)
    await git.push('/a', PUSH)
    expect(shown()).toEqual([['Pushed to origin/dev', 'success']])
  })

  it('先成功再失敗：成功的提示被換掉', async () => {
    const git = useGitStore()
    await git.push('/a', PUSH)
    gateway.pushBranch.mockResolvedValueOnce(failed())
    await git.push('/a', PUSH)
    expect(shown()).toEqual([['Push failed', 'error']])
  })

  it('合併的兩種失敗前後發生：只留最新的一則', async () => {
    const git = useGitStore()
    gateway.mergeBranch.mockResolvedValueOnce(failed('merge')).mockResolvedValueOnce(failed('delete-branch'))
    await git.merge('/a', MERGE)
    await git.merge('/a', MERGE)
    expect(shown()).toEqual([['Branch not deleted', 'error']])
  })

  it('推送的結果不換掉合併的提示與其他提示', async () => {
    const git = useGitStore()
    useChangesStore().notify('Refresh failed.', 'why', 'refresh')
    gateway.mergeBranch.mockResolvedValue(failed('merge'))
    await git.merge('/a', MERGE)
    gateway.pushBranch.mockResolvedValue(failed())
    await git.push('/a', PUSH)
    expect(shown().map(([message]) => message)).toEqual(['Refresh failed.', 'Merge failed', 'Push failed'])
  })

  it('commit 失敗：提示與 Git 區的標題都是 Commit failed，commit 改變後訊息消失', async () => {
    const git = useGitStore()
    await git.refresh('/a')
    gateway.commitFiles.mockResolvedValueOnce(failed('commit'))
    expect(await git.commit('/a', COMMIT)).toEqual(failed('commit'))
    expect(shown()).toEqual([['Commit failed', 'error']])
    expect(git.failureOf('/a')).toMatchObject({ action: 'commit', branch: 'dev' })

    gateway.getGitState.mockResolvedValue(ready({ head: 'b2' }))
    await git.refresh('/a')
    expect(git.failureOf('/a')).toBeNull()
  })

  it('commit 完成但暫存的紀錄沒有更新：沒有成功的提示，下一次 commit 成功後訊息消失', async () => {
    const git = useGitStore()
    gateway.commitFiles.mockResolvedValueOnce(failed('refresh-index'))
    await git.commit('/a', COMMIT)
    expect(shown()).toEqual([['Some files look changed', 'error']])
    expect(git.failureOf('/a')?.action).toBe('refresh-index')

    gateway.commitFiles.mockResolvedValueOnce({ ok: true })
    await git.commit('/a', COMMIT)
    expect(shown()).toEqual([['Committed to dev', 'success']])
    expect(git.failureOf('/a')).toBeNull()
  })

  it('推送成功不清掉 commit 的失敗', async () => {
    const git = useGitStore()
    gateway.commitFiles.mockResolvedValueOnce(failed('commit'))
    await git.commit('/a', COMMIT)
    await git.push('/a', PUSH)
    expect(git.failureOf('/a')?.action).toBe('commit')
  })

  it('切到別的專案：沒有提示', async () => {
    const pushing = deferred<GitActionResult>()
    gateway.pushBranch.mockReturnValueOnce(pushing.promise)
    const git = useGitStore()
    const done = git.push('/a', PUSH)
    useProjectsStore().currentPath = '/b'
    pushing.resolve(failed())
    await done
    expect(shown()).toEqual([])
    expect(git.failureOf('/a')).not.toBeNull()
  })

  it('重讀期間切到別的專案：沒有提示', async () => {
    const late = deferred<GitStateResult>()
    gateway.getGitState.mockReturnValueOnce(late.promise)
    gateway.pushBranch.mockResolvedValue(failed())
    const done = useGitStore().push('/a', PUSH)
    await flushPromises()
    useProjectsStore().currentPath = '/b'
    late.resolve(ready())
    await done
    expect(shown()).toEqual([])
  })
})
