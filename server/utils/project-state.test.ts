import type { AppConfig } from './app-config'
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * switchProject 的 `skipConfigWrite`：桌面形態的切換掛載點呼叫這一趟時，只借它
 * 更新執行期狀態（目前專案、供 watcher 換掛判斷），不能連帶整檔寫回設定檔——那個
 * 行程手上的設定是啟動時讀進去的，整檔寫回會把桌面端剛寫的 CLI 路徑與專案清單蓋成
 * 舊值。同理，帶這一欄時成員資格要以磁碟那一份為準，不能拿啟動時的舊清單否決掉
 * 桌面端剛加入的專案。不帶這一欄的呼叫端（web 形態）行為要與先前完全相同：照樣
 * 重讀不做、照樣落盤。
 *
 * 不連真的檔案系統：mock `./app-config` 的 readConfig／writeConfig，只留
 * switchProject 自己的規則可測（是否呼叫 writeConfig、寫入的內容是什麼）。
 * 每個測試都 resetModules 後重新 import，因為「目前專案」是模組層級的
 * 執行期單例；同時把 `SPECRUN_PROJECT_PATH` 清空，避免 initState() 的
 * env 優先序分支被跑測試的環境汙染。
 */

function makeConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return { projects: [], lastActivePath: null, openspecBin: null, aiTool: null, ...overrides }
}

function makeAppConfigModule(initial: AppConfig) {
  const state = { ...initial }
  // 磁碟上那一份。預設就是本行程啟動時讀到的同一個物件；測試呼叫 writeDisk 換掉它，
  // 即可重現「外殼那一側在本行程啟動之後才寫進去的內容」——本行程手上的快照不會
  // 自己對齊，這正是 skipConfigWrite 那條路徑要面對的處境。
  let disk: AppConfig = state
  return {
    readConfig: vi.fn(async () => disk),
    writeConfig: vi.fn(async (_config: AppConfig) => {}),
    expandHome: vi.fn((input: string) => input),
    state,
    writeDisk(next: AppConfig) {
      disk = next
    },
  }
}

describe('project-state — switchProject 的 skipConfigWrite', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('SPECRUN_PROJECT_PATH', '')
  })

  it('帶 skipConfigWrite: true 時只更新執行期狀態，完全不呼叫 writeConfig', async () => {
    const appConfig = makeAppConfigModule(makeConfig({ projects: ['/a', '/b'], lastActivePath: '/a' }))
    vi.doMock('./app-config', () => appConfig)
    const { switchProject, currentProjectPath } = await import('./project-state')

    const result = await switchProject('/b', { skipConfigWrite: true })

    expect(result).toEqual({ ok: true, path: '/b' })
    expect(await currentProjectPath()).toBe('/b')
    expect(appConfig.writeConfig).not.toHaveBeenCalled()
  })

  it('不帶旗標時照舊寫入設定檔——行為與 skipConfigWrite 加入之前完全相同', async () => {
    const appConfig = makeAppConfigModule(makeConfig({ projects: ['/a', '/b'], lastActivePath: '/a' }))
    vi.doMock('./app-config', () => appConfig)
    const { switchProject } = await import('./project-state')

    const result = await switchProject('/b')

    expect(result).toEqual({ ok: true, path: '/b' })
    expect(appConfig.writeConfig).toHaveBeenCalledTimes(1)
    expect(appConfig.state.lastActivePath).toBe('/b')
  })

  it('帶旗標時成員資格以磁碟那份為準：本行程啟動時的清單沒有該路徑，仍切換成功', async () => {
    const appConfig = makeAppConfigModule(makeConfig({ projects: ['/a'], lastActivePath: '/a' }))
    vi.doMock('./app-config', () => appConfig)
    const { switchProject, currentProjectPath } = await import('./project-state')

    // 先讓本行程把舊清單（只有 /a）讀進來當快照
    expect(await currentProjectPath()).toBe('/a')
    // 桌面端加入 /b 並自己寫進設定檔；本行程手上那份快照仍停在只有 /a
    appConfig.writeDisk(makeConfig({ projects: ['/a', '/b'], lastActivePath: '/b' }))

    const result = await switchProject('/b', { skipConfigWrite: true })

    // 拿舊快照否決的話，這裡會是 ok: false，畫面就會變成側欄標 /b、主區還列 /a
    expect(result).toEqual({ ok: true, path: '/b' })
    expect(await currentProjectPath()).toBe('/b')
    expect(appConfig.writeConfig).not.toHaveBeenCalled()
  })

  it('不帶旗標時不重讀設定檔：判定只看本行程手上那份快照，web 形態行為逐字不變', async () => {
    const appConfig = makeAppConfigModule(makeConfig({ projects: ['/a'], lastActivePath: '/a' }))
    vi.doMock('./app-config', () => appConfig)
    const { switchProject, currentProjectPath } = await import('./project-state')

    expect(await currentProjectPath()).toBe('/a')
    const readsAfterStartup = appConfig.readConfig.mock.calls.length
    appConfig.writeDisk(makeConfig({ projects: ['/a', '/b'], lastActivePath: '/b' }))

    const result = await switchProject('/b')

    // 磁碟上有 /b 也不算數——web 形態的寫入權在自己手上，重讀反而會吃到別人的中間狀態
    expect(result).toEqual({ ok: false, message: 'That project is not in the list.' })
    expect(appConfig.readConfig).toHaveBeenCalledTimes(readsAfterStartup)
  })

  it('先 skipConfigWrite 更新執行期狀態、後一趟不帶旗標的呼叫才落盤，且落盤內容反映最新狀態（證明前一趟真的沒寫）', async () => {
    const appConfig = makeAppConfigModule(makeConfig({ projects: ['/a', '/b', '/c'], lastActivePath: '/a' }))
    vi.doMock('./app-config', () => appConfig)
    const { switchProject } = await import('./project-state')

    await switchProject('/b', { skipConfigWrite: true })
    expect(appConfig.writeConfig).not.toHaveBeenCalled()

    await switchProject('/c')
    expect(appConfig.writeConfig).toHaveBeenCalledTimes(1)
    const [written] = appConfig.writeConfig.mock.calls[0] as [AppConfig]
    expect(written.lastActivePath).toBe('/c')
  })
})

describe('project-state — reorderProjects', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('SPECRUN_PROJECT_PATH', '')
  })

  async function setup() {
    const appConfig = makeAppConfigModule(makeConfig({ projects: ['/a', '/b', '/c'], lastActivePath: '/a' }))
    vi.doMock('./app-config', () => appConfig)
    const mod = await import('./project-state')
    return { appConfig, ...mod }
  }

  it('路徑組相同時換順序並寫檔', async () => {
    const { appConfig, reorderProjects, projectEntries } = await setup()
    expect(await reorderProjects(['/c', '/a', '/b'])).toEqual({ ok: true })
    expect((await projectEntries()).map(e => e.path)).toEqual(['/c', '/a', '/b'])
    expect(appConfig.writeConfig).toHaveBeenCalledTimes(1)
  })

  it('路徑組不同（缺項、多項、重複）被拒且不寫檔', async () => {
    const { appConfig, reorderProjects, projectEntries } = await setup()
    for (const bad of [['/a', '/b'], ['/a', '/b', '/x'], ['/a', '/a', '/b']]) {
      expect(await reorderProjects(bad)).toEqual({ ok: false, message: 'The project list has changed. Try again.' })
    }
    expect(appConfig.writeConfig).not.toHaveBeenCalled()
    expect((await projectEntries()).map(e => e.path)).toEqual(['/a', '/b', '/c'])
  })

  it('寫檔失敗時還原順序並回失敗', async () => {
    const { appConfig, reorderProjects, projectEntries } = await setup()
    appConfig.writeConfig.mockRejectedValueOnce(new Error('EACCES'))
    expect(await reorderProjects(['/c', '/b', '/a'])).toEqual({ ok: false, message: 'Could not save the project order.' })
    expect((await projectEntries()).map(e => e.path)).toEqual(['/a', '/b', '/c'])
  })
  it('成功時寫入設定檔的內容是新順序，且 lastActivePath 不變', async () => {
    const { appConfig, reorderProjects } = await setup()
    await reorderProjects(['/c', '/a', '/b'])
    const written = appConfig.writeConfig.mock.calls[0]![0]
    expect(written.projects).toEqual(['/c', '/a', '/b'])
    expect(written.lastActivePath).toBe('/a')
  })

  it('寫檔失敗還原後，再送一次同樣的順序仍能成功', async () => {
    const { appConfig, reorderProjects, projectEntries } = await setup()
    appConfig.writeConfig.mockRejectedValueOnce(new Error('EACCES'))
    expect((await reorderProjects(['/c', '/b', '/a'])).ok).toBe(false)
    expect(await reorderProjects(['/c', '/b', '/a'])).toEqual({ ok: true })
    expect((await projectEntries()).map(e => e.path)).toEqual(['/c', '/b', '/a'])
  })

  it('有暫時項時：暫時項仍置頂、不進寫入的清單；把暫時項放進順序會被拒', async () => {
    vi.stubEnv('SPECRUN_PROJECT_PATH', '/tmp-proj')
    const appConfig = makeAppConfigModule(makeConfig({ projects: ['/a', '/b', '/c'] }))
    vi.doMock('./app-config', () => appConfig)
    const { reorderProjects, projectEntries } = await import('./project-state')

    expect((await reorderProjects(['/tmp-proj', '/a', '/b', '/c'])).ok).toBe(false)
    expect(appConfig.writeConfig).not.toHaveBeenCalled()

    expect(await reorderProjects(['/b', '/c', '/a'])).toEqual({ ok: true })
    expect(appConfig.writeConfig.mock.calls[0]![0].projects).toEqual(['/b', '/c', '/a'])
    const entries = await projectEntries()
    expect(entries.map(e => e.path)).toEqual(['/tmp-proj', '/b', '/c', '/a'])
    expect(entries[0]).toMatchObject({ temporary: true, current: true })
  })

  it('目前專案在重排後不變', async () => {
    const { reorderProjects, currentProjectPath } = await setup()
    await reorderProjects(['/c', '/b', '/a'])
    expect(await currentProjectPath()).toBe('/a')
  })
})

describe('project-state — 選擇的 AI 工具', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('SPECRUN_PROJECT_PATH', '')
  })

  it('選擇之後切換專案，寫入的內容仍是選好的那一家', async () => {
    const appConfig = makeAppConfigModule(makeConfig({ projects: ['/a', '/b'], lastActivePath: '/a' }))
    vi.doMock('./app-config', () => appConfig)
    const { selectAiTool, switchProject } = await import('./project-state')

    await selectAiTool('codex')
    await switchProject('/b')
    expect(appConfig.writeConfig.mock.calls.map(([config]) => config.aiTool)).toEqual(['codex', 'codex'])
  })

  it('選擇時不蓋掉啟動之後才寫進設定檔的 openspec 路徑', async () => {
    const appConfig = makeAppConfigModule(makeConfig({ projects: ['/a'] }))
    vi.doMock('./app-config', () => appConfig)
    const { selectAiTool, selectedAiTool } = await import('./project-state')
    await selectedAiTool()
    appConfig.writeDisk(makeConfig({ projects: ['/a'], openspecBin: '/bin/openspec' }))

    await selectAiTool('claude')
    expect(appConfig.writeConfig.mock.calls[0]![0]).toMatchObject({ projects: ['/a'], openspecBin: '/bin/openspec', aiTool: 'claude' })
  })

  it('設定檔寫不進去時，這次執行期間仍使用選好的那一家', async () => {
    const appConfig = makeAppConfigModule(makeConfig({ aiTool: 'claude' }))
    appConfig.writeConfig.mockRejectedValue(new Error('EACCES'))
    vi.doMock('./app-config', () => appConfig)
    const { selectAiTool, selectedAiTool } = await import('./project-state')

    await selectAiTool('codex')
    expect(await selectedAiTool()).toBe('codex')
  })
})

describe('project-state — 網頁版與桌面版共用的設定檔', () => {
  let dir: string
  let file: string
  let projects: string[]

  beforeEach(async () => {
    vi.resetModules()
    vi.stubEnv('SPECRUN_PROJECT_PATH', '')
    dir = await realpath(await mkdtemp(path.join(tmpdir(), 'project-state-')))
    file = path.join(dir, 'config', 'config.json')
    projects = ['a', 'b', 'c'].map(name => path.join(dir, name))
    for (const project of projects)
      await mkdir(path.join(project, 'openspec'), { recursive: true })
    await mkdir(path.dirname(file))
    await writeFromDesktop({ projects: projects.slice(0, 2), lastActivePath: projects[0], openspecBin: '/bin/openspec', aiTool: 'claude' })
    vi.doMock('./app-config', async () => {
      const actual = await vi.importActual<typeof import('./app-config')>('./app-config')
      return {
        ...actual,
        readConfig: (_?: string, fallback?: AppConfig) => actual.readConfig(file, fallback),
        writeConfig: (config: AppConfig) => actual.writeConfig(config, file),
      }
    })
  })

  afterEach(async () => {
    vi.doUnmock('./app-config')
    await chmod(path.dirname(file), 0o755)
    await rm(dir, { recursive: true, force: true })
  })

  async function writeFromDesktop(changes: Partial<AppConfig>) {
    const before = await readFile(file, 'utf8').then(JSON.parse).catch(() => ({}))
    await writeFile(file, JSON.stringify({ ...before, ...changes }))
  }

  const onDisk = async (): Promise<AppConfig> => JSON.parse(await readFile(file, 'utf8'))

  type ProjectStateModule = typeof import('./project-state')

  const writes: [string, (mod: ProjectStateModule) => Promise<unknown>][] = [
    ['切換專案', mod => mod.switchProject(projects[1]!)],
    ['新增專案', mod => mod.addProject(projects[2]!)],
    ['移除專案', mod => mod.removeProject(projects[1]!)],
    ['重排專案', mod => mod.reorderProjects([projects[1]!, projects[0]!])],
  ]

  it('桌面版改選之後回新的那一家', async () => {
    const { selectedAiTool } = await import('./project-state')
    expect(await selectedAiTool()).toBe('claude')
    await writeFromDesktop({ aiTool: 'codex' })
    expect(await selectedAiTool()).toBe('codex')
  })

  it('改選時不蓋掉啟動之後桌面版加進設定檔的專案', async () => {
    const mod = await import('./project-state')
    await mod.currentProjectPath()
    await writeFromDesktop({ projects })
    await mod.selectAiTool('codex')
    expect(await onDisk()).toMatchObject({ projects, aiTool: 'codex' })
  })

  it.each(writes)('%s寫回時保留桌面版改選的那一家', async (_, write) => {
    const mod = await import('./project-state')
    await mod.currentProjectPath()
    await writeFromDesktop({ aiTool: 'codex' })
    await write(mod)
    expect((await onDisk()).aiTool).toBe('codex')
  })

  describe.each([
    ['改成別的路徑', '/opt/openspec'],
    ['改回自動偵測', null],
  ])('啟動之後 openspec 路徑%s', (_, openspecBin) => {
    it.each(writes)('%s寫回時保留改過的路徑', async (_, write) => {
      const mod = await import('./project-state')
      await mod.currentProjectPath()
      await writeFromDesktop({ openspecBin })
      await write(mod)
      expect((await onDisk()).openspecBin).toBe(openspecBin)
    })
  })

  describe.each([
    ['內容壞掉', () => writeFile(file, '{ broken')],
    ['讀不到', () => chmod(file, 0o000)],
  ])('設定檔%s時', (_, damage) => {
    it.each(writes)('%s寫回不把 aiTool 與 openspecBin 清成 null', async (_, write) => {
      const mod = await import('./project-state')
      await mod.currentProjectPath()
      await damage()
      await write(mod)
      expect(await onDisk()).toMatchObject({ openspecBin: '/bin/openspec', aiTool: 'claude' })
    })

    it('沿用手上的選擇，改選寫回時保留 openspecBin', async () => {
      const mod = await import('./project-state')
      await mod.currentProjectPath()
      await damage()
      expect(await mod.selectedAiTool()).toBe('claude')
      await mod.selectAiTool('codex')
      expect(await onDisk()).toMatchObject({ openspecBin: '/bin/openspec', aiTool: 'codex' })
    })
  })

  it.each(writes)('改選寫不進去後，%s寫的是原本的選擇，這次執行仍用改選的那一家', async (_, write) => {
    const mod = await import('./project-state')
    await mod.currentProjectPath()
    await chmod(path.dirname(file), 0o500)
    await mod.selectAiTool('codex')
    expect((await onDisk()).aiTool).toBe('claude')
    await chmod(path.dirname(file), 0o755)
    const before = await onDisk()

    await write(mod)

    expect(await onDisk()).not.toEqual(before)
    expect((await onDisk()).aiTool).toBe('claude')
    expect(await mod.selectedAiTool()).toBe('codex')
  })

  it('改選寫不進去後再改選成功，就以寫進去的為準', async () => {
    const mod = await import('./project-state')
    await mod.currentProjectPath()
    await chmod(path.dirname(file), 0o500)
    await mod.selectAiTool('codex')
    await chmod(path.dirname(file), 0o755)
    await mod.selectAiTool('codex')
    await writeFromDesktop({ aiTool: 'claude' })
    expect(await mod.selectedAiTool()).toBe('claude')
  })
})
