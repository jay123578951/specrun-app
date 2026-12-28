import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { configFilePath } from './app-config'
import { resolveOnPath } from './cli-resolver'

/**
 * 只留 node 這一側的 PATH 還原；解析的決策層（降級順序、覆寫優先、輸出取值）
 * 兩形態共用，測在 src/api/cli-resolve.test.ts。
 */

describe('resolveOnPath', () => {
  const exists = (...files: string[]) => async (file: string) => files.includes(file)

  it('取 PATH 上第一個命中的目錄，與 shell 的解析順序一致', async () => {
    const found = await resolveOnPath(
      'openspec',
      ['/usr/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(':'),
      exists('/opt/homebrew/bin/openspec', '/usr/local/bin/openspec'),
    )
    expect(found).toBe('/opt/homebrew/bin/openspec')
  })

  it('pATH 為空或全數落空時回 null（呼叫端退回命令名）', async () => {
    expect(await resolveOnPath('openspec', undefined, exists())).toBeNull()
    expect(await resolveOnPath('openspec', '/usr/bin::', exists())).toBeNull()
  })
})

describe('redetect', () => {
  let home: string

  beforeEach(async () => {
    home = await mkdtemp(path.join(tmpdir(), 'cli-resolver-'))
    for (const [name, value] of Object.entries({
      HOME: home,
      XDG_CONFIG_HOME: path.join(home, '.config'),
      APPDATA: path.join(home, 'AppData'),
      PATH: '/usr/bin:/bin',
      SHELL: '/usr/bin/false',
      SPECRUN_PROJECT_PATH: '',
    })) {
      vi.stubEnv(name, value)
    }
    expect(homedir()).toBe(home)
    vi.resetModules()
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  })

  it('設定檔壞掉時重新偵測，寫回後專案清單與 aiTool 還在', async () => {
    const projects = [path.join(home, 'a'), path.join(home, 'b')]
    for (const project of projects)
      await mkdir(path.join(project, 'openspec'), { recursive: true })
    const file = configFilePath()
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, JSON.stringify({ projects, lastActivePath: projects[0], openspecBin: '/bin/openspec', aiTool: 'codex' }))
    const { currentProjectPath } = await import('./project-state')
    const { redetect } = await import('./cli-resolver')
    await currentProjectPath()
    await writeFile(file, '{ broken')

    await redetect()

    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ projects, lastActivePath: projects[0], openspecBin: null, aiTool: 'codex' })
  })
})
