import type { AskRecord, AskRequest } from './ask/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { webGateway } from './web-gateway'

/**
 * 最小可控的 EventSource stub：事件由測試手動送出，讓測試能觸發「斷線」「重連成功」。
 */
class FakeEventSource extends EventTarget {
  static instances: FakeEventSource[] = []
  closed = false

  constructor(public url: string) {
    super()
    FakeEventSource.instances.push(this)
  }

  emit(type: 'message' | 'git' | 'error' | 'open'): void {
    this.dispatchEvent(new Event(type))
  }

  close(): void {
    this.closed = true
  }
}

const unsubscribers: Array<() => void> = []

function subscribe(kind: 'subscribeToChanges' | 'subscribeToGitChanges', onChange: () => void) {
  const unsubscribe = webGateway[kind](onChange)
  unsubscribers.push(unsubscribe)
  return unsubscribe
}

describe('webGateway.subscribeToChanges: 重連補償', () => {
  beforeEach(() => {
    FakeEventSource.instances = []
    vi.stubGlobal('EventSource', FakeEventSource)
  })

  afterEach(() => {
    while (unsubscribers.length)
      unsubscribers.pop()!()
    vi.unstubAllGlobals()
  })

  it('首次建連 open 不觸發補償（掛載載入已涵蓋）', () => {
    const onChange = vi.fn()
    subscribe('subscribeToChanges', onChange)

    const source = FakeEventSource.instances[0]!
    source.emit('open')

    expect(onChange).not.toHaveBeenCalled()
  })

  it('斷線後再次 open 視同一次變動通知，補一次重載', () => {
    const onChange = vi.fn()
    subscribe('subscribeToChanges', onChange)

    const source = FakeEventSource.instances[0]!
    source.emit('open') // 首次建連
    source.emit('error') // 斷線
    source.emit('open') // 重連成功

    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('連續多次斷線重連，各自補一次，不會漏也不會多補', () => {
    const onChange = vi.fn()
    subscribe('subscribeToChanges', onChange)

    const source = FakeEventSource.instances[0]!
    source.emit('open')
    source.emit('error')
    source.emit('open')
    source.emit('error')
    source.emit('open')

    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('message 事件時照常觸發 onChange，不受重連旗標影響', () => {
    const onChange = vi.fn()
    subscribe('subscribeToChanges', onChange)

    const source = FakeEventSource.instances[0]!
    source.emit('message')

    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('unsubscribe 會關閉底層連線', () => {
    const unsubscribe = subscribe('subscribeToChanges', () => {})
    const source = FakeEventSource.instances[0]!

    unsubscribe()

    expect(source.closed).toBe(true)
  })

  it('git 事件與原本的事件各自只通知自己的訂閱者', () => {
    const change = vi.fn()
    const git = vi.fn()
    subscribe('subscribeToChanges', change)
    subscribe('subscribeToGitChanges', git)
    const source = FakeEventSource.instances[0]!

    source.emit('git')
    expect(git).toHaveBeenCalledTimes(1)
    expect(change).not.toHaveBeenCalled()

    source.emit('message')
    expect(change).toHaveBeenCalledTimes(1)
    expect(git).toHaveBeenCalledTimes(1)
  })

  it('兩個訂閱共用一條連線，都取消才關閉', () => {
    const offChange = subscribe('subscribeToChanges', () => {})
    const offGit = subscribe('subscribeToGitChanges', () => {})
    expect(FakeEventSource.instances).toHaveLength(1)
    const source = FakeEventSource.instances[0]!

    offChange()
    expect(source.closed).toBe(false)
    offGit()
    expect(source.closed).toBe(true)
  })

  it('重連後只有檔案變動的訂閱者收到一次', () => {
    const change = vi.fn()
    const git = vi.fn()
    subscribe('subscribeToChanges', change)
    subscribe('subscribeToGitChanges', git)
    const source = FakeEventSource.instances[0]!

    source.emit('open')
    source.emit('error')
    source.emit('open')

    expect(change).toHaveBeenCalledTimes(1)
    expect(git).not.toHaveBeenCalled()
  })
})

describe('webGateway.openUrl: 開新分頁的時序與失敗收束', () => {
  // 測試環境為 node，沒有真的 `window`（見 vitest.config.ts 的說明：元件測試
  // 進來才談 jsdom）——比照上面 EventSource 的做法，以 vi.stubGlobal 整個換掉。
  const openMock = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('window', { open: openMock })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    openMock.mockReset()
  })

  it('開新分頁是同步呼叫，發生在回傳的 promise 尚未 settle 之前', () => {
    const fakeWindow = { opener: {} } as Window
    openMock.mockReturnValue(fakeWindow)

    const pending = webGateway.openUrl('https://example.com')

    // 斷言發生在 await 之前、與 openUrl() 呼叫同一個同步區段內——
    // 若 window.open 被排到任何等待之後，這裡讀到的會是尚未呼叫。
    expect(openMock).toHaveBeenCalledTimes(1)
    expect(openMock).toHaveBeenCalledWith('https://example.com', '_blank')
    expect(fakeWindow.opener).toBeNull()

    return expect(pending).resolves.toEqual({ status: 'opened' })
  })

  it('不帶 noopener 與 noreferrer：帶了的話分頁開成功也回傳 null，會誤報成打不開', async () => {
    openMock.mockImplementation((_url: string, _target: string, features = '') =>
      /noopener|noreferrer/.test(features) ? null : { opener: {} })

    await expect(webGateway.openUrl('https://example.com')).resolves.toEqual({ status: 'opened' })
  })

  it('window.open 回傳 null（例如被瀏覽器擋下）時回報失敗，不拋出例外', async () => {
    openMock.mockReturnValue(null)

    await expect(webGateway.openUrl('https://example.com')).resolves.toEqual({ status: 'failed' })
  })

  it('window.open 拋出例外時同樣收束成失敗，不外洩例外', async () => {
    openMock.mockImplementation(() => {
      throw new Error('blocked')
    })

    await expect(webGateway.openUrl('https://example.com')).resolves.toEqual({ status: 'failed' })
  })
})

describe('webGateway.listRoadmap: 回應形狀', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('把 /api/roadmap 的 probe 交給 normalizeRoadmapList，回傳分組後的清單', async () => {
    const probe = {
      targetPath: '/project',
      dirExists: true,
      offExists: false,
      files: [{ name: 'a.md', content: '# 培訓機構管理        1/4\n', mtime: 1_700_000_000_000 }],
      // 非空 refs：確保斷言驗的是「原樣傳遞」而不是「兩邊都剛好是空陣列」
      refs: { specs: ['spec-a'], changes: ['add-x'], archived: ['2026-01-02-add-y'], parked: ['parked-z'] },
    }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(probe) }))

    const result = await webGateway.listRoadmap()

    expect(fetch).toHaveBeenCalledWith('/api/roadmap')
    expect(result.ok).toBe(true)
    if (!result.ok)
      return
    expect(result.dirExists).toBe(true)
    expect(result.offExists).toBe(false)
    expect(result.refs).toEqual(probe.refs)
    expect(result.items).toEqual([expect.objectContaining({
      name: 'a',
      title: '培訓機構管理',
      statusText: '1/4',
      group: 'in-progress',
      progress: { completed: 1, total: 4 },
    })])
  })

  it('連本地 route 都到不了時收束成 call-failed，不外洩例外', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))

    const result = await webGateway.listRoadmap()

    expect(result).toEqual({
      ok: false,
      targetPath: '',
      error: {
        kind: 'call-failed',
        message: 'Could not read the roadmap list.',
        detail: 'network down',
      },
    })
  })
})

describe('webGateway.listArchived: 回應形狀', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('把 /api/archived 的 CLI probe 交給 normalizeArchivedList', async () => {
    const stdout = JSON.stringify({
      changes: [{ name: '2026-01-02-add-x', completedTasks: 1, totalTasks: 2, lastModified: '2026-09-01T00:00:00Z', status: 'in-progress' }],
      root: { path: '/project', source: 'explicit' },
    })
    const probe = { targetPath: '/project', exitCode: 0, stdout, stderr: '' }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(probe) }))

    const result = await webGateway.listArchived()

    expect(fetch).toHaveBeenCalledWith('/api/archived')
    expect(result.ok && result.items).toEqual([
      { dir: '2026-01-02-add-x', name: 'add-x', archivedAt: '2026-01-02', completedTasks: 1, totalTasks: 2, status: 'in-progress', lastModified: Date.parse('2026-09-01T00:00:00Z') },
    ])
  })

  it('1.13.2 的輸出（exit 1、unknown option）：cli-outdated，不是 call-failed', async () => {
    const probe = { targetPath: '/project', exitCode: 1, stdout: '', stderr: 'error: unknown option \'--archived\'\n' }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(probe) }))

    const result = await webGateway.listArchived()
    expect(result.ok === false && result.error.kind).toBe('cli-outdated')
  })

  it('changes 為空：空清單，不是錯誤', async () => {
    const probe = { targetPath: '/project', exitCode: 0, stdout: '{"changes":[],"root":{"path":"/project","source":"explicit"}}', stderr: '' }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(probe) }))

    expect(await webGateway.listArchived()).toEqual({ ok: true, targetPath: '/project', items: [] })
  })

  it('連不到 route：call-failed，不外洩例外', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))

    const result = await webGateway.listArchived()
    expect(result.ok === false && result.error.kind).toBe('call-failed')
  })
})

describe('webGateway.checkCliUpdate: 回應形狀', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('原樣回傳 /api/cli/update-check 的結果', async () => {
    const body = { status: 'available', latest: '1.15.0', command: 'pnpm add -g x' }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(body) }))

    expect(await webGateway.checkCliUpdate()).toEqual(body)
    expect(fetch).toHaveBeenCalledWith('/api/cli/update-check')
  })

  it.each([
    { status: 'available', latest: '1.15.0' },
    { status: 'current' },
    { status: 'unavailable' },
    { status: 'too-old' },
  ])('四種結果之一原樣轉出：$status', async (body) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(body) }))
    expect(await webGateway.checkCliUpdate()).toEqual(body)
  })

  it('回應不是合法 JSON：unavailable，不外洩例外', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => Promise.reject(new SyntaxError('bad json')) }))
    expect(await webGateway.checkCliUpdate()).toEqual({ status: 'unavailable' })
  })

  it('連不到 route 或回應非 2xx：unavailable，不外洩例外', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))
    expect(await webGateway.checkCliUpdate()).toEqual({ status: 'unavailable' })

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: () => Promise.resolve({}) }))
    expect(await webGateway.checkCliUpdate()).toEqual({ status: 'unavailable' })
  })
})

describe('webGateway.listWorkflowFiles／updateWorkflowFiles: 回應形狀', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('list：原樣回傳 /api/workflow-files 的結果', async () => {
    const body = { ok: true, entries: [{ path: '/a', version: '1.13.1', status: 'behind' }] }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(body) }))

    expect(await webGateway.listWorkflowFiles()).toEqual(body)
    expect(fetch).toHaveBeenCalledWith('/api/workflow-files')
  })

  it('list：連不到或回應形狀不對，回 ok:false 不外洩例外', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))
    expect(await webGateway.listWorkflowFiles()).toMatchObject({ ok: false })

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({}) }))
    expect(await webGateway.listWorkflowFiles()).toMatchObject({ ok: false })
  })

  it('update：POST 路徑，原樣回傳結果（含非 2xx 的拒絕 body）', async () => {
    const rejected = { ok: false, message: 'This project is not in the project list.' }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 400, json: () => Promise.resolve(rejected) }))

    expect(await webGateway.updateWorkflowFiles('/x')).toEqual(rejected)
    expect(fetch).toHaveBeenCalledWith('/api/workflow-files/update', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path: '/x' }),
    })

    const done = { ok: true, warning: '⚠ skipped' }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(done) }))
    expect(await webGateway.updateWorkflowFiles('/a')).toEqual(done)
  })

  it('update：連不到時回 ok:false 不外洩例外', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))
    expect(await webGateway.updateWorkflowFiles('/a')).toMatchObject({ ok: false })
  })
})

describe('webGateway.reorderProjects: 請求與回應', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('以 POST 把 { paths } 原順序送到 /api/project/reorder，並回傳 body', async () => {
    const result = { ok: true, snapshot: { projects: [] } }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 200, json: () => Promise.resolve(result) }))

    const out = await webGateway.reorderProjects(['/c', '/a', '/b'])

    expect(fetch).toHaveBeenCalledWith('/api/project/reorder', expect.objectContaining({ method: 'POST' }))
    const init = vi.mocked(fetch).mock.calls[0]![1]!
    expect(JSON.parse(init.body as string)).toEqual({ paths: ['/c', '/a', '/b'] })
    expect(out).toEqual(result)
  })

  it('400 的失敗 body 原樣回傳，不被換成通用訊息', async () => {
    const body = { ok: false, message: 'The project list has changed. Try again.' }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 400, json: () => Promise.resolve(body) }))

    await expect(webGateway.reorderProjects(['/a'])).resolves.toEqual(body)
  })

  it('連 route 都到不了時回 ok:false 與固定訊息', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))

    await expect(webGateway.reorderProjects(['/a'])).resolves.toEqual({
      ok: false,
      message: 'Could not save the project order.',
      detail: 'network down',
    })
  })
})

describe('webGateway.getGitState／mergeBranch／pushBranch: 請求與回應', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const respond = (body: unknown, status = 200) => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }))
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }
  const merge = { branch: 'feat/x', head: 'a', target: 'dev', targetSha: 'b', deleteBranch: true }
  const push = { branch: 'dev', sha: 'c', destination: { remote: 'origin', branch: 'dev', setUpstream: false } }

  it('讀取狀態：路徑放在 query，要算全部分支時帶 compare=all，記住的合併目標放在 target', async () => {
    const fetchMock = respond({ kind: 'not-a-repo' })

    expect(await webGateway.getGitState('/a b')).toEqual({ kind: 'not-a-repo' })
    await webGateway.getGitState('/a b', { compareAll: true, rememberedTarget: null })
    await webGateway.getGitState('/a b', { rememberedTarget: 'feat/a&b' })
    await webGateway.getGitState('/a b', { countAll: true })

    expect(fetchMock.mock.calls).toEqual([['/api/git?path=%2Fa+b'], ['/api/git?path=%2Fa+b&compare=all'], ['/api/git?path=%2Fa+b&target=feat%2Fa%26b'], ['/api/git?path=%2Fa+b&count=all']])
  })

  it('合併與推送：POST 專案路徑與請求內容，400 的失敗 body 原樣回傳', async () => {
    const failure = { ok: false, failure: { action: 'push', reason: 'The remote has new commits.', output: 'x' } }
    const fetchMock = respond(failure, 400)

    await webGateway.mergeBranch('/a', merge)
    expect(await webGateway.pushBranch('/a', push)).toEqual(failure)

    const calls = fetchMock.mock.calls as unknown as [string, RequestInit][]
    expect(calls.map(([url]) => url)).toEqual(['/api/git/merge', '/api/git/push'])
    expect(calls.map(([, init]) => JSON.parse(String(init.body)))).toEqual([{ path: '/a', ...merge }, { path: '/a', ...push }])
    for (const [, init] of calls)
      expect(init).toMatchObject({ method: 'POST', headers: { 'content-type': 'application/json' } })
  })

  it('事前檢查衝突：POST 兩個 commit 編號；連不到或形狀不對就是檢查不出來', async () => {
    const commits = { head: 'a', targetSha: 'b' }
    const fetchMock = respond({ kind: 'conflicts', files: ['a.ts'] })

    expect(await webGateway.previewMerge('/a', commits)).toEqual({ kind: 'conflicts', files: ['a.ts'] })

    const [url, init] = (fetchMock.mock.calls as unknown as [string, RequestInit][])[0]!
    expect(url).toBe('/api/git/merge-preview')
    expect(init).toMatchObject({ method: 'POST', headers: { 'content-type': 'application/json' } })
    expect(JSON.parse(String(init.body))).toEqual({ path: '/a', ...commits })

    respond({ statusMessage: 'Server Error' }, 500)
    expect(await webGateway.previewMerge('/a', commits)).toEqual({ kind: 'unknown' })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    expect(await webGateway.previewMerge('/a', commits)).toEqual({ kind: 'unknown' })
  })

  it('連不到 route 或回應形狀不對：不外洩例外', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    expect(await webGateway.getGitState('/a')).toEqual({ kind: 'read-failed', output: 'fetch failed' })
    expect(await webGateway.mergeBranch('/a', merge)).toMatchObject({ ok: false, failure: { action: 'merge', output: 'fetch failed' } })

    respond({ statusMessage: 'Server Error' }, 500)
    expect(await webGateway.getGitState('/a')).toMatchObject({ kind: 'read-failed' })
    expect(await webGateway.pushBranch('/a', push)).toMatchObject({ ok: false, failure: { action: 'push' } })
  })
})

describe('webGateway.getUncommittedChanges／commitFiles: 請求與回應', () => {
  afterEach(() => vi.unstubAllGlobals())

  const request = { branch: 'main', message: 'feat: 新增', paths: ['新 檔.ts'] }

  it('讀取放在 query；commit 以 JSON POST，400 的失敗 body 原樣回傳', async () => {
    const files = { kind: 'ready', files: [{ path: 'a.ts', status: 'M', id: 'x', otherRepo: false }] }
    const failure = { ok: false, failure: { action: 'commit', reason: 'x', output: '' } }
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => url.includes('changes')
      ? new Response(JSON.stringify(files))
      : new Response(JSON.stringify(failure), { status: 400 }))
    vi.stubGlobal('fetch', fetchMock)

    expect(await webGateway.getUncommittedChanges('/a b')).toEqual(files)
    expect(await webGateway.commitFiles('/a', request)).toEqual(failure)

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/git/changes?path=%2Fa+b', '/api/git/commit'])
    const init = fetchMock.mock.calls[1]![1]!
    expect(init).toMatchObject({ method: 'POST', headers: { 'content-type': 'application/json' } })
    expect(JSON.parse(String(init.body))).toEqual({ path: '/a', ...request })
  })

  it('連不到 server：不外洩例外', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))

    expect(await webGateway.getUncommittedChanges('/a')).toEqual({ kind: 'read-failed', output: 'fetch failed' })
    expect(await webGateway.commitFiles('/a', request)).toEqual({ ok: false, failure: { action: 'commit', reason: 'Could not reach the Specrun server.', output: 'fetch failed' } })
  })
})

describe('webGateway.draftCommitMessage: 請求與回應', () => {
  afterEach(() => vi.unstubAllGlobals())

  const request = { tool: 'codex', change: { kind: 'active', name: '新增-報表' } } as const

  it('以 JSON POST，帶著取消用的 signal；失敗的 body 原樣回傳', async () => {
    const failure = { kind: 'failed', reason: 'x' }
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(failure), { status: 400 }))
    vi.stubGlobal('fetch', fetchMock)
    const { signal } = new AbortController()

    expect(await webGateway.draftCommitMessage('/a', request, signal)).toEqual(failure)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('/api/git/draft-message')
    expect(init).toMatchObject({ method: 'POST', headers: { 'content-type': 'application/json' } })
    expect(init!.signal).toBe(signal)
    expect(JSON.parse(String(init!.body))).toEqual({ path: '/a', ...request })
  })

  it('連不到 server 算失敗，按了取消算取消', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    expect(await webGateway.draftCommitMessage('/a', request, new AbortController().signal)).toEqual({ kind: 'failed', reason: 'Could not reach the Specrun server: fetch failed' })
    expect(await webGateway.draftCommitMessage('/a', request, AbortSignal.abort())).toEqual({ kind: 'cancelled' })
  })
})

describe('webGateway: 連不到 server 時的訊息寫 Specrun', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('merge、push 與 AI 工具登入', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    for (const result of [
      await webGateway.mergeBranch('/a', { branch: 'feat/a', head: 'a', target: 'main', targetSha: 'b', deleteBranch: false }),
      await webGateway.pushBranch('/a', { branch: 'main', sha: 'c', destination: { remote: 'origin', branch: 'main', setUpstream: false } }),
    ])
      expect(result).toMatchObject({ failure: { reason: 'Could not reach the Specrun server.' } })
    expect(await webGateway.loginAiTool('claude')).toEqual({ kind: 'failed', reason: 'Could not reach the Specrun server: fetch failed' })
  })
})

describe('webGateway.getGitHistory／getGitCommit／fetchRemotes: 請求與回應', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const respond = (body: unknown, status = 200) => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }))
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('讀取：路徑與編號放在 query；fetch 以 JSON POST', async () => {
    let fetchMock = respond({ kind: 'read-failed', output: 'x' })
    expect(await webGateway.getGitHistory('/a b')).toEqual({ kind: 'read-failed', output: 'x' })
    await webGateway.getGitCommit('/a b', 'abc')
    expect(fetchMock.mock.calls).toEqual([['/api/git/history?path=%2Fa+b'], ['/api/git/commit?path=%2Fa+b&sha=abc']])

    fetchMock = respond({ failures: [] })
    expect(await webGateway.fetchRemotes('/a')).toEqual({ failures: [] })
    const [url, init] = (fetchMock.mock.calls as unknown as [string, RequestInit][])[0]!
    expect(url).toBe('/api/git/fetch')
    expect(init).toMatchObject({ method: 'POST', headers: { 'content-type': 'application/json' } })
    expect(JSON.parse(String(init.body))).toEqual({ path: '/a' })
  })

  it('回應形狀不對或連不到：不外洩例外', async () => {
    respond({ statusMessage: 'Server Error' }, 500)
    expect(await webGateway.getGitHistory('/a')).toMatchObject({ kind: 'read-failed' })
    expect(await webGateway.getGitCommit('/a', 'abc')).toMatchObject({ kind: 'read-failed' })
    expect(await webGateway.fetchRemotes('/a')).toMatchObject({ failures: [{ remote: null }] })

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    expect(await webGateway.fetchRemotes('/a')).toEqual({ failures: [{ remote: null, output: 'fetch failed' }] })
  })
})

describe('webGateway 的 AI 工具：請求與回應', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const respond = (body: string, status = 200) => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(body, { status }))
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('檢查用 GET；選擇與登入送出工具代號；取消用 POST', async () => {
    let fetchMock = respond('{"ok":true}')
    await webGateway.checkAiTools()
    await webGateway.selectAiTool('codex')
    await webGateway.cancelAiToolLogin()
    expect(fetchMock.mock.calls.map(([url, init]) => [url, init?.method, init?.body])).toEqual([
      ['/api/ai-tools', undefined, undefined],
      ['/api/ai-tools/select', 'POST', '{"id":"codex"}'],
      ['/api/ai-tools/cancel-login', 'POST', undefined],
    ])

    fetchMock = respond('{"kind":"cancelled"}')
    await webGateway.loginAiTool('claude')
    expect(fetchMock.mock.calls.map(([url, init]) => [url, init?.method, init?.body])).toEqual([
      ['/api/ai-tools/login', 'POST', '{"id":"claude"}'],
    ])
  })

  it('讀取選過的工具：不認得的代號與讀不到時都當作沒選過', async () => {
    const fetchMock = respond('{"selected":"codex"}')
    expect(await webGateway.getSelectedAiTool()).toBe('codex')
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/ai-tools/selected')

    respond('{"selected":"other"}')
    expect(await webGateway.getSelectedAiTool()).toBeNull()
    respond('oops', 500)
    expect(await webGateway.getSelectedAiTool()).toBeNull()
  })

  it('登入的回應開頭有等待期間送出的空白時照常解析', async () => {
    respond('   {"kind":"cancelled"}')
    expect(await webGateway.loginAiTool('claude')).toEqual({ kind: 'cancelled' })
  })

  it.each([
    ['回應形狀不對', () => respond('{"statusMessage":"Server Error"}', 500)],
    ['連不到伺服器', () => vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))],
  ])('%s：不外洩例外', async (_, stub) => {
    stub()
    expect(await webGateway.checkAiTools()).toMatchObject({ ok: false })
    expect(await webGateway.selectAiTool('claude')).toMatchObject({ ok: false })
    expect(await webGateway.loginAiTool('claude')).toMatchObject({ kind: 'failed' })
    await expect(webGateway.cancelAiToolLogin()).resolves.toBeUndefined()
  })
})

describe('webGateway 的問過的問題：請求與回應', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const respond = (body: string, status = 200) => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(body, { status }))
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  const id = '11111111-1111-4111-8111-111111111111'
  const record: AskRecord = { version: 1, id, turns: [{ question: '標章？', scope: 'auto', tool: 'claude', askedAt: 1, steps: [], status: 'stopped', seconds: 3 }] }

  it('列出用 GET；保存以 JSON 送出整筆；刪除用 DELETE，代號不會變成別的路徑', async () => {
    let fetchMock = respond(JSON.stringify({ ok: true, records: [record] }))
    expect(await webGateway.listAskRecords()).toEqual({ ok: true, records: [record] })
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/ask/records')

    fetchMock = respond('{"ok":true}')
    expect(await webGateway.saveAskRecord(record)).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/ask/records', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(record) })

    fetchMock = respond('{"ok":true}')
    expect(await webGateway.deleteAskRecord(id)).toEqual({ ok: true })
    expect(await webGateway.deleteAskRecord('../config')).toEqual({ ok: true })
    expect(fetchMock.mock.calls).toEqual([
      [`/api/ask/records/${id}`, { method: 'DELETE' }],
      ['/api/ask/records/..%2Fconfig', { method: 'DELETE' }],
    ])
  })

  it('伺服器回失敗時原樣交出它給的原因，狀態碼 400 也一樣', async () => {
    respond('{"ok":false,"message":"EACCES"}', 400)
    expect(await webGateway.listAskRecords()).toEqual({ ok: false, message: 'EACCES' })
    expect(await webGateway.saveAskRecord(record)).toEqual({ ok: false, message: 'EACCES' })
    expect(await webGateway.deleteAskRecord(id)).toEqual({ ok: false, message: 'EACCES' })
  })

  it('介紹：列出用 GET；儲存以 JSON 送出路徑與文字', async () => {
    let fetchMock = respond('{"ok":true,"intros":[]}')
    expect(await webGateway.listProjectIntros()).toEqual({ ok: true, intros: [] })
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/ask/intros')

    fetchMock = respond('{"ok":true}')
    expect(await webGateway.saveProjectIntro('/w/ds', '介紹')).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/ask/intros', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: '/w/ds', text: '介紹' }) })
  })

  it('請 AI 寫介紹：以 JSON 送出要求，停止時回 cancelled', async () => {
    const request = { path: '/w/ds', tool: 'claude', sample: null, replace: true } as const
    const controller = new AbortController()
    const fetchMock = respond('\n\n{"kind":"cancelled"}\n')
    expect(await webGateway.writeProjectIntro(request, controller.signal)).toEqual({ kind: 'cancelled' })
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/ask/intros/write', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request), signal: controller.signal })

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('aborted')))
    controller.abort()
    expect(await webGateway.writeProjectIntro(request, controller.signal)).toEqual({ kind: 'cancelled' })
  })

  it('讀來源時，路徑裡的符號不會變成別的參數；失敗的原因原樣交出', async () => {
    const fetchMock = respond('{"ok":false,"reason":"gone"}')
    expect(await webGateway.readAskSource('/w/a b', '文件/a&path=b#1+2.md')).toEqual({ ok: false, reason: 'gone' })
    const url = new URL(fetchMock.mock.calls[0]![0], 'http://localhost')
    expect(url.pathname).toBe('/api/ask/source')
    expect([...url.searchParams]).toEqual([['project', '/w/a b'], ['path', '文件/a&path=b#1+2.md']])
  })

  it.each([
    ['回應形狀不對', () => respond('{"statusMessage":"Server Error"}', 500), 'Unexpected response: 500'],
    ['回應不是 JSON', () => respond('<html>', 502), 'JSON'],
    ['連不到伺服器', () => vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed'))), 'fetch failed'],
  ])('%s：每個方法都回失敗與原因', async (_, stub, reason) => {
    stub()
    const results = [
      [await webGateway.listAskRecords(), 'Could not read the saved questions: '],
      [await webGateway.saveAskRecord(record), 'Could not save this question: '],
      [await webGateway.deleteAskRecord(id), 'Could not delete this question: '],
    ] as const
    for (const [result, prefix] of results) {
      expect(result).toEqual({ ok: false, message: expect.stringContaining(reason) })
      expect(result).toEqual({ ok: false, message: expect.stringMatching(new RegExp(`^${prefix}`)) })
    }
    expect(await webGateway.listProjectIntros()).toEqual({ ok: false, message: expect.stringMatching(new RegExp(`^Could not read the project intros: .*${reason}`)) })
    expect(await webGateway.saveProjectIntro('/w', 'a')).toEqual({ ok: false, message: expect.stringMatching(new RegExp(`^Could not save this intro: .*${reason}`)) })
    expect(await webGateway.writeProjectIntro({ path: '/w', tool: 'claude', sample: null, replace: false }, new AbortController().signal)).toEqual({ kind: 'failed', reason: expect.stringMatching(new RegExp(`^Could not reach the Specrun server: .*${reason}`)), toolFailed: false })
    const source = await webGateway.readAskSource('/w', 'a.md')
    expect(source).toEqual({ ok: false, reason: expect.stringMatching(/^Could not reach the Specrun server: /) })
    expect(source).toEqual({ ok: false, reason: expect.stringContaining(reason) })
  })
})

describe('webGateway：提問', () => {
  afterEach(() => vi.unstubAllGlobals())

  const request = { id: '11111111-1111-4111-8111-111111111111', tool: 'claude', question: '標章？', scope: 'auto', earlier: [] } satisfies AskRequest
  const step = { kind: 'search', project: 'ds', label: '標章' }
  const result = { kind: 'cancelled' }

  function respond(chunks: Uint8Array[], init?: ResponseInit) {
    const stream = new ReadableStream({
      start(controller) {
        chunks.forEach(chunk => controller.enqueue(chunk))
        controller.close()
      },
    })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(stream, init)))
  }

  const ask = (onStep = vi.fn()) => webGateway.askQuestion(request, onStep, new AbortController().signal)

  it('中文被切在兩段之間、夾雜空行、最後一行沒有換行都讀得出來', async () => {
    const bytes = new TextEncoder().encode(`\n${JSON.stringify({ step })}\n\n${JSON.stringify({ result })}`)
    respond([...bytes].map(byte => Uint8Array.of(byte)))
    const onStep = vi.fn()
    expect(await ask(onStep)).toEqual(result)
    expect(onStep.mock.calls).toEqual([[step]])
  })

  it.each([
    ['沒有結果就結束', [`${JSON.stringify({ step })}\n`], 200, 'The connection closed before the answer finished.'],
    ['伺服器沒有執行', [], 500, 'Unexpected response: 500'],
  ])('%s時回失敗與原因', async (_, lines, status, reason) => {
    respond(lines.map(line => new TextEncoder().encode(line)), { status })
    expect(await ask()).toEqual({ kind: 'failed', reason: `Could not reach the Specrun server: ${reason}`, toolFailed: false })
  })
})

describe('webGateway：終端機', () => {
  afterEach(() => vi.unstubAllGlobals())

  const open = { terminal: 'rex', tool: 'claude', project: '/w/ds', text: 'hello' } as const

  it('清單用 GET；選擇與打開以 JSON 送出', async () => {
    const fetchMock = vi.fn(async (url: string) => new Response(url === '/api/terminals' ? '{"terminals":["rex","terminal"],"selected":"rex"}' : '{"ok":true}'))
    vi.stubGlobal('fetch', fetchMock)
    expect(await webGateway.listTerminals()).toEqual({ terminals: ['rex', 'terminal'], selected: 'rex' })
    expect(await webGateway.selectTerminal('rex')).toEqual({ ok: true })
    expect(await webGateway.openInTerminal(open)).toEqual({ ok: true })
    const post = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    expect(fetchMock.mock.calls).toEqual([['/api/terminals'], ['/api/terminals/select', post({ id: 'rex' })], ['/api/terminals/open', post(open)]])
  })

  it('連不到伺服器時只列 Terminal，選擇與打開寫出原因', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    expect(await webGateway.listTerminals()).toEqual({ terminals: ['terminal'], selected: null })
    expect(await webGateway.selectTerminal('rex')).toEqual({ ok: false, message: 'Could not switch the terminal: fetch failed' })
    expect(await webGateway.openInTerminal(open)).toEqual({ ok: false, reason: 'Could not reach the Specrun server: fetch failed' })
  })

  it.each([
    ['被伺服器擋掉', () => new Response('{"statusCode":403,"statusMessage":"Forbidden"}', { status: 403 })],
    ['回的不是 JSON', () => new Response('<html></html>', { status: 502 })],
  ])('%s時不當作成功', async (_, response) => {
    vi.stubGlobal('fetch', vi.fn(async () => response()))
    expect(await webGateway.listTerminals()).toEqual({ terminals: ['terminal'], selected: null })
    expect(await webGateway.selectTerminal('rex')).toMatchObject({ ok: false, message: expect.stringContaining('Could not switch the terminal: ') })
    expect(await webGateway.openInTerminal(open)).toMatchObject({ ok: false, reason: expect.stringContaining('Could not reach the Specrun server: ') })
  })

  it('伺服器回的原因原樣交給畫面', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"ok":false,"reason":"Error: no session"}')))
    expect(await webGateway.openInTerminal(open)).toEqual({ ok: false, reason: 'Error: no session' })
  })
})
