import type { AppConfig } from '../app-config'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * 桌面「目前是哪個專案」的接線層。不連真的 Tauri，改注入假的外殼通道
 * （vi.mock('./shell')）、假的 CLI 執行（vi.mock('./cli')）與假的設定檔持有處
 * （vi.mock('./config-store')）——驗的是這一層自己的規則：啟動優先序、
 * 加入／移除／切換的持久化與暫時項語意、清單組裝順序、徽章要不要帶。
 *
 * 每個測試都 resetModules 後重新 import，因為「目前專案」是模組層級的
 * 執行期單例，不重置會被前一個測試的狀態汙染。
 */

interface DirEntry {
  name: string
  isDirectory: boolean
  isFile: boolean
  isSymlink: boolean
}

function makeConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return { projects: [], lastActivePath: null, openspecBin: null, aiTool: null, ...overrides }
}

function makeConfigStore(initial: AppConfig) {
  const state = { ...initial }
  return { config: vi.fn(async () => state), persist: vi.fn(async () => {}), persistOrThrow: vi.fn(async () => {}), state }
}

function withOpenSpec(): DirEntry[] {
  return [{ name: 'openspec', isDirectory: true, isFile: false, isSymlink: false }]
}
function withoutOpenSpec(): DirEntry[] {
  return [{ name: 'README.md', isDirectory: false, isFile: true, isSymlink: false }]
}

/**
 * `links` 是假外殼的 symlink 表：不在表裡的路徑原樣回傳（對齊真實行為——
 * 不含 symlink 的路徑 canonicalize 後指向同一個位置）。
 */
function makeShell(dirs: Record<string, DirEntry[]> = {}, links: Record<string, string> = {}) {
  return {
    // 對齊真實外殼：allow_dir_listing 先問 is_dir()，不是既存資料夾就回 false
    // 而且一次都沒放行（src-tauri/src/lib.rs）。假外殼若無條件回 true，「路徑
    // 不存在」會被放進下一關，測到的其實是別條分支。
    allowDirListing: vi.fn(async (path: string) => path in dirs),
    allowPath: vi.fn(async () => {}),
    resolveUserPath: vi.fn(async (input: string) => `/resolved${input}`),
    canonicalPath: vi.fn(async (path: string) => links[path] ?? path),
    statPath: vi.fn(async (path: string) => {
      if (!(path in dirs))
        throw new Error('ENOENT')
      return { isDirectory: true, birthtime: null }
    }),
    readDir: vi.fn(async (path: string) => {
      if (!(path in dirs))
        throw new Error('ENOENT')
      return dirs[path]!
    }),
  }
}

/**
 * 徽章只看 runCli 的是非，所以這裡沿用「跑成了嗎＋stdout」兩個欄位來寫測試資料，
 * 由這個工廠翻成 runCli 現在的完整形狀（結束代碼、兩股輸出／已分類的失敗）。
 */
function makeCli(responses: Record<string, { ok: boolean, stdout: string }> = {}) {
  return {
    runCli: vi.fn(async (_args: string[], cwd: string) => {
      const hit = responses[cwd]
      return hit?.ok
        ? { ok: true, exitCode: 0, stdout: hit.stdout, stderr: '' }
        : { ok: false, failure: { kind: 'cli-unavailable', message: 'Could not find "openspec".' } }
    }),
  }
}

describe('desktop/projects', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.unstubAllGlobals()
  })

  it('無最後啟用專案時進入空清單引導', async () => {
    const store = makeConfigStore(makeConfig())
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli())
    const { listProjects } = await import('./projects')

    expect(await listProjects()).toEqual({
      ok: true,
      snapshot: { projects: [], currentPath: null, badgesIncluded: true },
    })
  })

  it('設定檔有最後啟用專案時直接落在該專案，即使已不在持久化清單中（以暫時項置頂）', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/a'], lastActivePath: '/gone' }))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli())
    const { listProjects } = await import('./projects')

    const result = await listProjects()
    expect(result.ok).toBe(true)
    if (!result.ok)
      return
    expect(result.snapshot.currentPath).toBe('/gone')
    expect(result.snapshot.projects[0]).toMatchObject({ path: '/gone', current: true, temporary: true })
    expect(result.snapshot.projects[1]).toMatchObject({ path: '/a', current: false, temporary: false })
  })

  it('addProject：空白輸入拒絕，不寫入設定檔', async () => {
    const store = makeConfigStore(makeConfig())
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli())
    const { addProject } = await import('./projects')

    const result = await addProject('   ')
    expect(result).toEqual({ ok: false, message: 'Enter a project folder path.' })
    expect(store.persist).not.toHaveBeenCalled()
  })

  it('addProject：路徑不存在時拒絕，不寫入設定檔', async () => {
    const store = makeConfigStore(makeConfig())
    const shell = makeShell({})
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => shell)
    vi.doMock('./cli', () => makeCli())
    const { addProject } = await import('./projects')

    const result = await addProject('/nope')
    expect(result).toEqual({ ok: false, message: 'That path is not an existing folder.' })
    // 擋在第一關：外殼答「這不是資料夾」就結束，不會再去讀目錄，也不放行整棵
    expect(shell.readDir).not.toHaveBeenCalled()
    expect(shell.allowPath).not.toHaveBeenCalled()
    expect(store.persist).not.toHaveBeenCalled()
  })

  it('addProject：canonicalPath 本身解不開（symlink 斷掉／路徑不存在）時直接拒絕，不會再問 allowDirListing', async () => {
    const store = makeConfigStore(makeConfig())
    const shell = makeShell({ '/resolved/proj': withOpenSpec() })
    shell.canonicalPath = vi.fn(async () => {
      throw new Error('could not resolve `/resolved/proj`: No such file or directory (os error 2)')
    })
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => shell)
    vi.doMock('./cli', () => makeCli())
    const { addProject } = await import('./projects')

    const result = await addProject('/proj')
    expect(result).toEqual({ ok: false, message: 'That path is not an existing folder.' })
    // 這一關比 allowDirListing 更早：解不開路徑就不用再問是不是資料夾
    expect(shell.allowDirListing).not.toHaveBeenCalled()
    expect(shell.readDir).not.toHaveBeenCalled()
    expect(shell.allowPath).not.toHaveBeenCalled()
    expect(store.persist).not.toHaveBeenCalled()
  })

  it('addProject：資料夾在、但讀不動它的內容時，回報讀取失敗而不是「路徑不存在」', async () => {
    const store = makeConfigStore(makeConfig())
    // 外殼已答「是資料夾」，讀目錄才失敗——真實情形幾乎只剩權限不足。
    // 此時說「不是既存資料夾」會把人帶去查路徑，方向就指錯了。
    const shell = makeShell({})
    shell.allowDirListing = vi.fn(async () => true)
    shell.readDir = vi.fn(async () => {
      throw new Error('EACCES: permission denied')
    })
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => shell)
    vi.doMock('./cli', () => makeCli())
    const { addProject } = await import('./projects')

    const result = await addProject('/locked')
    expect(result).toEqual({ ok: false, message: 'Could not read that folder. Check its permissions.' })
    // 三條錯誤路徑各自講各自的原因，句子不能互相撞：「不是資料夾」與
    // 「授權失敗」兩句都不該出現在這一條上
    if (!result.ok) {
      expect(result.message).not.toBe('That path is not an existing folder.')
      expect(result.message).not.toContain('Could not get access to that folder')
    }
    expect(shell.allowPath).not.toHaveBeenCalled()
    expect(store.persist).not.toHaveBeenCalled()
  })

  it('addProject：資料夾存在但無 openspec/ 目錄時拒絕', async () => {
    const store = makeConfigStore(makeConfig())
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell({ '/resolved/plain': withoutOpenSpec() }))
    vi.doMock('./cli', () => makeCli())
    const { addProject } = await import('./projects')

    const result = await addProject('/plain')
    expect(result).toEqual({ ok: false, message: 'That folder has no openspec/ directory.' })
    expect(store.persist).not.toHaveBeenCalled()
  })

  it('addProject：合法新專案加入即切換，並先授權該路徑', async () => {
    const store = makeConfigStore(makeConfig())
    const shell = makeShell({ '/resolved/proj': withOpenSpec() })
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => shell)
    vi.doMock('./cli', () => makeCli())
    const { addProject } = await import('./projects')

    const result = await addProject('/proj')
    expect(result.ok).toBe(true)
    if (!result.ok)
      return
    expect(result.alreadyExisted).toBe(false)
    expect(store.state.projects).toEqual(['/resolved/proj'])
    expect(store.state.lastActivePath).toBe('/resolved/proj')
    expect(store.persist).toHaveBeenCalled()
    expect(shell.allowPath).toHaveBeenCalledWith('/resolved/proj')
    expect(result.snapshot.currentPath).toBe('/resolved/proj')
  })

  it('addProject：allowDirListing 失敗時回報「無法取得授權」，跟「不是資料夾」是不同訊息，且不繼續往下驗證', async () => {
    const store = makeConfigStore(makeConfig())
    const shell = makeShell({ '/resolved/proj': withOpenSpec() })
    shell.allowDirListing = vi.fn(async () => {
      throw new Error('Operation not permitted')
    })
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => shell)
    vi.doMock('./cli', () => makeCli())
    const { addProject } = await import('./projects')

    const result = await addProject('/proj')
    expect(result).toEqual({ ok: false, message: 'Could not get access to that folder: Operation not permitted' })
    expect(shell.readDir).not.toHaveBeenCalled()
    expect(shell.allowPath).not.toHaveBeenCalled()
    expect(store.persist).not.toHaveBeenCalled()
  })

  it('addProject：allowDirListing 回 false（貼進去的是檔案而不是資料夾）時回報「不是資料夾」，與上一個測試的授權失敗訊息分屬兩條路，且不繼續往下驗證', async () => {
    const store = makeConfigStore(makeConfig())
    // 目錄內容照樣備好：真讓它往下走就會加入成功，所以這個測試只有在 false
    // 真的被當成「擋下來」時才會綠。
    const shell = makeShell({ '/resolved/proj': withOpenSpec() })
    shell.allowDirListing = vi.fn(async () => false)
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => shell)
    vi.doMock('./cli', () => makeCli())
    const { addProject } = await import('./projects')

    const result = await addProject('/proj')
    expect(result).toEqual({ ok: false, message: 'That path is not an existing folder.' })
    expect(shell.readDir).not.toHaveBeenCalled()
    // 最關鍵的一項：擋下來的路徑不能換來整棵資料夾的放行，fs scope 加了撤不回來
    expect(shell.allowPath).not.toHaveBeenCalled()
    expect(store.persist).not.toHaveBeenCalled()
  })

  it('addProject：allowPath 失敗時回報「無法取得授權」，不把專案留在清單裡（驗證已過但放行整棵失敗）', async () => {
    const store = makeConfigStore(makeConfig())
    const shell = makeShell({ '/resolved/proj': withOpenSpec() })
    shell.allowPath = vi.fn(async () => {
      throw new Error('EPERM')
    })
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => shell)
    vi.doMock('./cli', () => makeCli())
    const { addProject } = await import('./projects')

    const result = await addProject('/proj')
    expect(result).toEqual({ ok: false, message: 'Could not get access to that folder: EPERM' })
    expect(store.persist).not.toHaveBeenCalled()
    expect(store.state.projects).toEqual([])
  })

  it('addProject：授權順序固定為 allowDirListing → 讀目錄驗證 → 驗證通過才 allowPath（不能先整棵放行）', async () => {
    const store = makeConfigStore(makeConfig())
    const shell = makeShell({ '/resolved/proj': withOpenSpec() })
    const originalReadDir = shell.readDir
    const calls: string[] = []
    shell.allowDirListing = vi.fn(async () => {
      calls.push('allowDirListing')
      return true
    })
    shell.readDir = vi.fn(async (path: string) => {
      calls.push('readDir')
      return originalReadDir(path)
    })
    shell.allowPath = vi.fn(async () => {
      calls.push('allowPath')
    })
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => shell)
    vi.doMock('./cli', () => makeCli())
    const { addProject } = await import('./projects')

    const result = await addProject('/proj')
    expect(result.ok).toBe(true)
    expect(calls).toEqual(['allowDirListing', 'readDir', 'allowPath'])
  })

  it('addProject：已在清單中則不重複加入，直接切過去', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/resolved/proj'], lastActivePath: '/other' }))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell({ '/resolved/proj': withOpenSpec() }))
    vi.doMock('./cli', () => makeCli())
    const { addProject } = await import('./projects')

    const result = await addProject('/proj')
    expect(result.ok && result.alreadyExisted).toBe(true)
    expect(store.state.projects).toEqual(['/resolved/proj'])
  })

  it('removeProject：移除目前專案時接手清單第一個', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/a', '/b'], lastActivePath: '/a' }))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli())
    const { removeProject } = await import('./projects')

    const result = await removeProject('/a')
    expect(result.ok).toBe(true)
    expect(store.state.projects).toEqual(['/b'])
    expect(store.state.lastActivePath).toBe('/b')
    if (result.ok)
      expect(result.snapshot.currentPath).toBe('/b')
  })

  it('removeProject：清空清單後進無目標專案狀態', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/a'], lastActivePath: '/a' }))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli())
    const { removeProject } = await import('./projects')

    const result = await removeProject('/a')
    expect(store.state.projects).toEqual([])
    expect(store.state.lastActivePath).toBeNull()
    if (result.ok)
      expect(result.snapshot.currentPath).toBeNull()
  })

  it('switchProject：切到持久化清單中的專案並更新最後啟用', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/a', '/b'], lastActivePath: '/a' }))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli())
    const { switchProject } = await import('./projects')

    const result = await switchProject('/b')
    expect(result.ok).toBe(true)
    expect(store.state.lastActivePath).toBe('/b')
    if (result.ok)
      expect(result.snapshot.currentPath).toBe('/b')
  })

  it('switchProject：暫時項可以再切一次確認，畫面仍標記為暫時項', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/a'], lastActivePath: '/temp-only' }))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli())
    const { switchProject } = await import('./projects')

    const result = await switchProject('/temp-only')
    expect(result.ok).toBe(true)
    if (result.ok) {
      const entry = result.snapshot.projects.find(each => each.path === '/temp-only')
      expect(entry).toMatchObject({ current: true, temporary: true })
    }
  })

  it('switchProject：目標不在清單中，且不是目前的暫時項時拒絕', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/a'], lastActivePath: '/a' }))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli())
    const { switchProject } = await import('./projects')

    const result = await switchProject('/unknown')
    expect(result).toEqual({ ok: false, message: 'That project is not in the list.' })
  })

  it('清單端點會帶徽章；implicit root（非 openspec 專案）視為沒有專案不編數字', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/a', '/b'], lastActivePath: '/a' }))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli({
      '/a': { ok: true, stdout: JSON.stringify({ changes: [{ name: 'x', completedTasks: 1, totalTasks: 2 }, { name: 'y', completedTasks: 0, totalTasks: 0 }] }) },
      '/b': { ok: true, stdout: JSON.stringify({ changes: [], root: { source: 'implicit' } }) },
    }))
    const { listProjects } = await import('./projects')

    const result = await listProjects()
    expect(result.ok).toBe(true)
    if (!result.ok)
      return
    const badgeOf = (path: string) => result.snapshot.projects.find(each => each.path === path)?.badge
    expect(badgeOf('/a')).toEqual([{ completedTasks: 1, totalTasks: 2 }, { completedTasks: 0, totalTasks: 0 }])
    expect(badgeOf('/b')).toBeNull()
  })

  it('徽章各專案各自取得：讀不到的是 null，沒有 change 的是空陣列，不影響其他專案', async () => {
    const changes = (...done: number[]) => JSON.stringify({ changes: done.map(completedTasks => ({ completedTasks, totalTasks: 8 })) })
    const projects = ['/a', '/gone', '/empty', '/b', '/c']
    vi.doMock('./config-store', () => makeConfigStore(makeConfig({ projects, lastActivePath: '/a' })))
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli({
      '/a': { ok: true, stdout: changes(3, 8) },
      '/empty': { ok: true, stdout: changes() },
      '/b': { ok: true, stdout: changes(1) },
      '/c': { ok: true, stdout: changes(0, 2, 4, 6, 8) },
    }))
    const { listProjects } = await import('./projects')

    const result = await listProjects()

    const done = (...values: number[]) => values.map(completedTasks => ({ completedTasks, totalTasks: 8 }))
    expect(result.ok && result.snapshot.projects.map(each => each.badge))
      .toEqual([done(3, 8), null, [], done(1), done(0, 2, 4, 6, 8)])
  })

  it('加入／切換／移除不帶徽章：badgesIncluded 為 false 且完全不呼叫 CLI', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/resolved/proj'], lastActivePath: '/resolved/proj' }))
    const cli = makeCli({ '/resolved/proj': { ok: true, stdout: JSON.stringify({ changes: [{ name: 'x' }] }) } })
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => cli)
    const { switchProject } = await import('./projects')

    const result = await switchProject('/resolved/proj')
    expect(result.ok && result.snapshot.badgesIncluded).toBe(false)
    expect(cli.runCli).not.toHaveBeenCalled()
  })

  it('刪除過渡同步呼叫後三個動作都不對本地 API server 發出請求', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/a', '/b'], lastActivePath: '/a' }))
    const fetchSpy = vi.fn(async () => new Response('{}'))
    vi.stubGlobal('fetch', fetchSpy)
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell({ '/resolved/proj': withOpenSpec() }))
    vi.doMock('./cli', () => makeCli())
    const { addProject, removeProject, switchProject } = await import('./projects')

    await addProject('/proj')
    await switchProject('/a')
    await removeProject('/b')

    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('移除清單裡最後一個專案後目前專案為無，不殘留任何目標路徑（T5.2）', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/a'], lastActivePath: '/a' }))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli())
    const { removeProject, currentProjectPath } = await import('./projects')

    const result = await removeProject('/a')
    expect(result.ok).toBe(true)
    if (result.ok)
      expect(result.snapshot.currentPath).toBeNull()
    expect(await currentProjectPath()).toBeNull()
  })

  it('「目前專案變了」訂閱：加入、移除、切換三個動作改變目前專案時各觸發一次通知', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/a', '/b'], lastActivePath: '/a' }))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell({ '/resolved/proj': withOpenSpec() }))
    vi.doMock('./cli', () => makeCli())
    const { addProject, removeProject, switchProject, subscribeToCurrentProjectChange } = await import('./projects')

    const listener = vi.fn()
    subscribeToCurrentProjectChange(listener)

    await switchProject('/b')
    expect(listener).toHaveBeenCalledTimes(1)

    await addProject('/proj')
    expect(listener).toHaveBeenCalledTimes(2)

    await removeProject('/resolved/proj')
    expect(listener).toHaveBeenCalledTimes(3)
  })

  it('「目前專案變了」訂閱：切換到本來就是目前的專案時不觸發通知', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/a', '/b'], lastActivePath: '/a' }))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli())
    const { switchProject, subscribeToCurrentProjectChange } = await import('./projects')

    const listener = vi.fn()
    subscribeToCurrentProjectChange(listener)

    const result = await switchProject('/a')
    expect(result.ok).toBe(true)
    expect(listener).not.toHaveBeenCalled()
  })

  it('「目前專案變了」訂閱：移除的不是目前專案時目前專案不變，不觸發通知', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/a', '/b'], lastActivePath: '/a' }))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli())
    const { removeProject, subscribeToCurrentProjectChange } = await import('./projects')

    const listener = vi.fn()
    subscribeToCurrentProjectChange(listener)

    const result = await removeProject('/b')
    expect(result.ok).toBe(true)
    expect(listener).not.toHaveBeenCalled()
  })

  it('「目前專案變了」訂閱：加入的路徑本來就是目前專案時不觸發通知', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/resolved/proj'], lastActivePath: '/resolved/proj' }))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell({ '/resolved/proj': withOpenSpec() }))
    vi.doMock('./cli', () => makeCli())
    const { addProject, subscribeToCurrentProjectChange } = await import('./projects')

    const listener = vi.fn()
    subscribeToCurrentProjectChange(listener)

    const result = await addProject('/proj')
    expect(result.ok && result.alreadyExisted).toBe(true)
    expect(listener).not.toHaveBeenCalled()
  })

  it('「目前專案變了」訂閱：多個訂閱者同時存在時每個都各收到一次通知', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/a', '/b'], lastActivePath: '/a' }))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli())
    const { switchProject, subscribeToCurrentProjectChange } = await import('./projects')

    const first = vi.fn()
    const second = vi.fn()
    subscribeToCurrentProjectChange(first)
    subscribeToCurrentProjectChange(second)

    await switchProject('/b')

    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('「目前專案變了」訂閱：取消訂閱後不再收到通知', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/a', '/b'], lastActivePath: '/a' }))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli())
    const { switchProject, subscribeToCurrentProjectChange } = await import('./projects')

    const listener = vi.fn()
    const unsubscribe = subscribeToCurrentProjectChange(listener)
    unsubscribe()

    await switchProject('/b')
    expect(listener).not.toHaveBeenCalled()
  })

  it('「目前專案變了」訂閱：設定寫入失敗時仍送出通知（送出時機不受持久化成敗影響）', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/a', '/b'], lastActivePath: '/a' }))
    store.persist = vi.fn(async () => {
      throw new Error('disk full')
    })
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli())
    const { switchProject, subscribeToCurrentProjectChange } = await import('./projects')

    const listener = vi.fn()
    subscribeToCurrentProjectChange(listener)

    const result = await switchProject('/b')
    expect(result.ok).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe('desktop/projects：解析目標專案', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.unstubAllGlobals()
  })

  it('沒有目標專案時回目標不可用的 probe 骨架，路徑欄位留空', async () => {
    vi.doMock('./config-store', () => makeConfigStore(makeConfig()))
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli())
    const { resolveTarget } = await import('./projects')

    expect(await resolveTarget()).toEqual({
      ok: false,
      probe: {
        targetPath: '',
        exitCode: null,
        stdout: '',
        stderr: '',
        failure: { kind: 'target-missing', message: 'No project is selected.' },
      },
    })
  })

  it('目標路徑已不是既存資料夾時回目標不可用，且不放行那個路徑', async () => {
    const shell = makeShell()
    shell.canonicalPath = vi.fn(async () => {
      throw new Error('could not resolve `/gone`: No such file or directory (os error 2)')
    })
    vi.doMock('./config-store', () => makeConfigStore(makeConfig({ projects: ['/gone'], lastActivePath: '/gone' })))
    vi.doMock('./shell', () => shell)
    vi.doMock('./cli', () => makeCli())
    const { resolveTarget } = await import('./projects')

    const result = await resolveTarget()
    expect(result.ok).toBe(false)
    if (result.ok)
      return
    expect(result.probe.failure).toEqual({ kind: 'target-missing', message: '/gone is not an existing folder.' })
    expect(result.probe.targetPath).toBe('/gone')
    expect(shell.allowPath).not.toHaveBeenCalled()
  })

  it('目標路徑存在但不是資料夾時回目標不可用', async () => {
    const shell = makeShell({ '/file': [] })
    shell.statPath = vi.fn(async () => ({ isDirectory: false, birthtime: null }))
    vi.doMock('./config-store', () => makeConfigStore(makeConfig({ projects: ['/file'], lastActivePath: '/file' })))
    vi.doMock('./shell', () => shell)
    vi.doMock('./cli', () => makeCli())
    const { resolveTarget } = await import('./projects')

    const result = await resolveTarget()
    expect(result.ok).toBe(false)
    if (result.ok)
      return
    expect(result.probe.failure).toEqual({ kind: 'target-missing', message: '/file is not an existing folder.' })
  })

  it('statPath 本身失敗（授權後的空隙裡資料夾被搬走）時回目標不可用，與 isDirectory:false 走同一句訊息', async () => {
    const shell = makeShell({ '/proj': withOpenSpec() })
    shell.statPath = vi.fn(async () => {
      throw new Error('ENOENT: no such file or directory')
    })
    vi.doMock('./config-store', () => makeConfigStore(makeConfig({ projects: ['/proj'], lastActivePath: '/proj' })))
    vi.doMock('./shell', () => shell)
    vi.doMock('./cli', () => makeCli())
    const { resolveTarget } = await import('./projects')

    const result = await resolveTarget()
    expect(result.ok).toBe(false)
    if (result.ok)
      return
    expect(result.probe.failure).toEqual({ kind: 'target-missing', message: '/proj is not an existing folder.' })
    expect(result.probe.targetPath).toBe('/proj')
  })

  it('授權被拒時歸目標不可用，細節帶外殼回的原話（不呈現為讀不到檔案）', async () => {
    const shell = makeShell({ '/proj': withOpenSpec() })
    shell.allowPath = vi.fn(async () => {
      throw new Error('Operation not permitted')
    })
    vi.doMock('./config-store', () => makeConfigStore(makeConfig({ projects: ['/proj'], lastActivePath: '/proj' })))
    vi.doMock('./shell', () => shell)
    vi.doMock('./cli', () => makeCli())
    const { resolveTarget } = await import('./projects')

    const result = await resolveTarget()
    expect(result.ok).toBe(false)
    if (result.ok)
      return
    expect(result.probe.failure).toEqual({
      kind: 'target-missing',
      message: 'Could not get access to that folder: Operation not permitted',
    })
    // 驗證那一步在授權之後，授權沒過就不該再往下問
    expect(shell.statPath).not.toHaveBeenCalled()
  })

  it('同一個目標路徑只授權一次，之後每一趟讀取都不再重打授權', async () => {
    const shell = makeShell({ '/proj': withOpenSpec() })
    vi.doMock('./config-store', () => makeConfigStore(makeConfig({ projects: ['/proj'], lastActivePath: '/proj' })))
    vi.doMock('./shell', () => shell)
    vi.doMock('./cli', () => makeCli())
    const { resolveTarget } = await import('./projects')

    expect(await resolveTarget()).toEqual({ ok: true, targetPath: '/proj' })
    expect(await resolveTarget()).toEqual({ ok: true, targetPath: '/proj' })
    expect(shell.allowPath).toHaveBeenCalledTimes(1)
  })

  it('設定裡記的是 symlink 路徑時，目標落在它實際指向的位置（授權與驗證都用實際位置）', async () => {
    const shell = makeShell({ '/real': withOpenSpec() }, { '/link': '/real' })
    vi.doMock('./config-store', () => makeConfigStore(makeConfig({ projects: ['/link'], lastActivePath: '/link' })))
    vi.doMock('./shell', () => shell)
    vi.doMock('./cli', () => makeCli())
    const { resolveTarget } = await import('./projects')

    expect(await resolveTarget()).toEqual({ ok: true, targetPath: '/real' })
    expect(shell.allowPath).toHaveBeenCalledWith('/real')
    expect(shell.statPath).toHaveBeenCalledWith('/real')
  })

  it('addProject：經過 symlink 的路徑存進設定的是實際位置', async () => {
    const store = makeConfigStore(makeConfig())
    const shell = makeShell({ '/resolved/real': withOpenSpec() }, { '/resolved/link': '/resolved/real' })
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => shell)
    vi.doMock('./cli', () => makeCli())
    const { addProject } = await import('./projects')

    const result = await addProject('/link')
    expect(result.ok).toBe(true)
    expect(store.state.projects).toEqual(['/resolved/real'])
    expect(store.state.lastActivePath).toBe('/resolved/real')
    expect(shell.allowPath).toHaveBeenCalledWith('/resolved/real')
    expect(shell.allowDirListing).toHaveBeenCalledWith('/resolved/real')
  })
})

describe('desktop/projects：調整順序', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  async function setup(failWrite = false) {
    const store = makeConfigStore(makeConfig({ projects: ['/a', '/b', '/c'], lastActivePath: '/a' }))
    if (failWrite)
      store.persistOrThrow.mockRejectedValue(new Error('EROFS'))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli())
    const mod = await import('./projects')
    return { store, ...mod }
  }

  it('換順序後清單照新順序並寫檔', async () => {
    const { store, reorderProjects } = await setup()
    const result = await reorderProjects(['/c', '/a', '/b'])
    expect(result.ok && result.snapshot.projects.map(each => each.path)).toEqual(['/c', '/a', '/b'])
    expect(store.state.projects).toEqual(['/c', '/a', '/b'])
    expect(store.persistOrThrow).toHaveBeenCalledOnce()
  })

  it('路徑組不同被拒，設定不變也不寫檔', async () => {
    const { store, reorderProjects } = await setup()
    expect((await reorderProjects(['/c', '/a'])).ok).toBe(false)
    expect((await reorderProjects(['/c', '/a', '/x'])).ok).toBe(false)
    expect(store.state.projects).toEqual(['/a', '/b', '/c'])
    expect(store.persistOrThrow).not.toHaveBeenCalled()
  })

  it('寫檔失敗回 ok:false 且順序還原', async () => {
    const { store, reorderProjects } = await setup(true)
    expect((await reorderProjects(['/c', '/a', '/b'])).ok).toBe(false)
    expect(store.state.projects).toEqual(['/a', '/b', '/c'])
  })

  it('寫檔當下 projects 已是新順序；成功後目前專案不變', async () => {
    const { store, reorderProjects } = await setup()
    let seenAtWrite: string[] = []
    store.persistOrThrow.mockImplementation(async () => {
      seenAtWrite = [...store.state.projects]
    })
    const result = await reorderProjects(['/c', '/b', '/a'])
    expect(seenAtWrite).toEqual(['/c', '/b', '/a'])
    expect(result.ok && result.snapshot.currentPath).toBe('/a')
    expect(store.state.lastActivePath).toBe('/a')
  })

  it('被拒的邊界：重複路徑、同長度但有陌生路徑、空陣列都不改設定', async () => {
    const { store, reorderProjects } = await setup()
    for (const bad of [['/a', '/a', '/b'], ['/a', '/b', '/x'], [], ['/a', '/b', '/c', '/c']]) {
      const result = await reorderProjects(bad)
      expect(result.ok).toBe(false)
      expect(result.ok === false && result.message).toBeTruthy()
    }
    expect(store.state.projects).toEqual(['/a', '/b', '/c'])
    expect(store.persistOrThrow).not.toHaveBeenCalled()
  })

  it('暫時項不在傳入路徑中也能排序，清單仍把暫時項置頂且為目前專案', async () => {
    const store = makeConfigStore(makeConfig({ projects: ['/a', '/b', '/c'], lastActivePath: '/gone' }))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => makeCli())
    const { reorderProjects } = await import('./projects')

    const result = await reorderProjects(['/c', '/b', '/a'])
    expect(result.ok).toBe(true)
    if (!result.ok)
      return
    expect(result.snapshot.projects.map(each => each.path)).toEqual(['/gone', '/c', '/b', '/a'])
    expect(result.snapshot.projects[0]).toMatchObject({ temporary: true, current: true })
    expect(result.snapshot.currentPath).toBe('/gone')
    expect(store.state.projects).toEqual(['/c', '/b', '/a'])
  })

  it('成功的清單不帶徽章，不呼叫 CLI', async () => {
    const cli = makeCli()
    const store = makeConfigStore(makeConfig({ projects: ['/a', '/b'], lastActivePath: '/a' }))
    vi.doMock('./config-store', () => store)
    vi.doMock('./shell', () => makeShell())
    vi.doMock('./cli', () => cli)
    const { reorderProjects } = await import('./projects')

    const result = await reorderProjects(['/b', '/a'])
    expect(result.ok && result.snapshot.badgesIncluded).toBe(false)
    expect(result.ok && result.snapshot.projects.every(each => each.badge === null)).toBe(true)
    expect(cli.runCli).not.toHaveBeenCalled()
  })

  it('寫檔失敗後再以同一份順序重試，可在寫檔恢復後成功', async () => {
    const { store, reorderProjects } = await setup(true)
    expect((await reorderProjects(['/c', '/a', '/b'])).ok).toBe(false)
    store.persistOrThrow.mockResolvedValue(undefined)
    const retry = await reorderProjects(['/c', '/a', '/b'])
    expect(retry.ok && retry.snapshot.projects.map(each => each.path)).toEqual(['/c', '/a', '/b'])
  })
})
