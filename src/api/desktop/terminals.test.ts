import { beforeEach, describe, expect, it, vi } from 'vitest'

const CONFIG = '/config/specrun-app/config.json'

let files: Map<string, string>
let writable: boolean

function makeShell() {
  return {
    configRoot: vi.fn(async () => '/config'),
    homePath: vi.fn(async () => '/home/x'),
    joinPath: vi.fn(async (...parts: string[]) => parts.join('/')),
    isMacOS: vi.fn(async () => true),
    makeDir: vi.fn(async () => {}),
    readTextFile: vi.fn(async (path: string) => {
      if (!files.has(path))
        throw new Error('ENOENT')
      return files.get(path)!
    }),
    writeTextFile: vi.fn(async (path: string, contents: string) => {
      if (!writable)
        throw new Error('read-only')
      files.set(path, contents)
    }),
    renamePath: vi.fn(async (from: string, to: string) => {
      files.set(to, files.get(from)!)
      files.delete(from)
    }),
    removePath: vi.fn(async (path: string) => {
      files.delete(path)
    }),
    allowDirListing: vi.fn(async (path: string) => path === '/w/ds' || path === '/w/ui'),
    allowPath: vi.fn(async () => {}),
    resolveUserPath: vi.fn(async (path: string) => path),
    canonicalPath: vi.fn(async (path: string) => path),
    readDir: vi.fn(async () => [{ name: 'openspec', isDirectory: true, isSymlink: false }]),
    spawnBin: vi.fn(async (..._args: unknown[]) => ({ ok: true, result: { status: 0, stdout: 'com.apple.Terminal\n', stderr: '', timedOut: false, cancelled: false, truncated: false } })),
  }
}

let shell: ReturnType<typeof makeShell>

beforeEach(() => {
  vi.resetModules()
  files = new Map([[CONFIG, JSON.stringify({ projects: ['/w/ds', '/w/gone'], aiTool: 'claude' })]])
  writable = true
  shell = makeShell()
  vi.doMock('./shell', () => shell)
})

const open = { terminal: 'terminal', tool: 'claude', project: '/w/ds', text: 'hello' } as const
const saved = () => JSON.parse(files.get(CONFIG)!)

describe('桌面版的終端機', () => {
  it('列出有裝的終端機與記住的選擇', async () => {
    const { listTerminals, selectTerminal } = await import('./terminals')
    expect(await listTerminals()).toEqual({ terminals: ['terminal'], selected: null })
    await selectTerminal('rex')
    expect(await listTerminals()).toEqual({ terminals: ['terminal'], selected: 'rex' })
    shell.isMacOS.mockResolvedValue(false)
    expect(await listTerminals()).toEqual({ terminals: [], selected: 'rex' })
  })

  it('打開：內容走 stdin，工作資料夾是家目錄，逾時 60 秒', async () => {
    const { openInTerminal } = await import('./terminals')
    expect(await openInTerminal(open)).toEqual({ ok: true })
    const [program, args, cwd, limits, , cancelId, input] = shell.spawnBin.mock.calls[0]!
    expect([program, cwd, cancelId, input]).toEqual(['/bin/sh', '/home/x', undefined, 'hello'])
    expect(limits).toMatchObject({ timeoutMs: 60_000 })
    expect(args).toContain('/w/ds')
  })

  it.each([
    ['/w/other', 'other is no longer in the project list.'],
    ['/w/gone', 'Could not find or open the folder of gone.'],
  ])('%s 打不開時不執行指令', async (project, reason) => {
    const { openInTerminal } = await import('./terminals')
    expect(await openInTerminal({ ...open, project })).toEqual({ ok: false, reason })
    expect(shell.spawnBin).not.toHaveBeenCalled()
  })

  it('選擇寫進設定檔，改選 AI 工具後還在', async () => {
    const { selectTerminal } = await import('./terminals')
    const { selectAiTool } = await import('./ai-tools')
    expect(await selectTerminal('iterm')).toEqual({ ok: true })
    expect(saved()).toMatchObject({ terminal: 'iterm', aiTool: 'claude' })
    await selectAiTool('codex')
    expect(saved()).toMatchObject({ terminal: 'iterm', aiTool: 'codex', projects: ['/w/ds', '/w/gone'] })
  })

  it('寫不進去時仍回成功，這次執行期間有效', async () => {
    writable = false
    const { selectTerminal, listTerminals } = await import('./terminals')
    expect(await selectTerminal('rex')).toEqual({ ok: true })
    expect((await listTerminals()).selected).toBe('rex')
    expect(saved().terminal).toBeUndefined()
  })

  it('不在名單的終端機不寫入', async () => {
    const { selectTerminal } = await import('./terminals')
    expect(await selectTerminal('kitty' as never)).toEqual({ ok: false, message: 'The request is not valid.' })
    expect(shell.writeTextFile).not.toHaveBeenCalled()
  })

  it('加入專案後還在，重開 App 後讀得回來', async () => {
    const { selectTerminal } = await import('./terminals')
    const { addProject } = await import('./projects')
    await selectTerminal('ghostty')
    expect(await addProject('/w/ui')).toMatchObject({ ok: true })
    expect(saved()).toMatchObject({ terminal: 'ghostty', projects: ['/w/ds', '/w/gone', '/w/ui'] })

    vi.resetModules()
    const reopened = await import('./terminals')
    expect((await reopened.listTerminals()).selected).toBe('ghostty')
  })

  it('寫不進去的選擇，重開 App 後回到原本的', async () => {
    files.set(CONFIG, JSON.stringify({ projects: ['/w/ds'], terminal: 'iterm' }))
    writable = false
    const first = await import('./terminals')
    await first.selectTerminal('rex')
    expect((await first.listTerminals()).selected).toBe('rex')

    vi.resetModules()
    const reopened = await import('./terminals')
    expect((await reopened.listTerminals()).selected).toBe('iterm')
  })

  it('每次列出都重新查有裝哪些，查詢失敗時只列 Terminal', async () => {
    const { listTerminals } = await import('./terminals')
    const found = (stdout: string) => ({ ok: true, result: { status: 0, stdout, stderr: '', timedOut: false, cancelled: false, truncated: false } })
    shell.spawnBin.mockResolvedValueOnce(found('com.apple.Terminal\n'))
    expect((await listTerminals()).terminals).toEqual(['terminal'])
    shell.spawnBin.mockResolvedValueOnce(found('com.mitchellh.ghostty\ncom.apple.Terminal\n'))
    expect((await listTerminals()).terminals).toEqual(['ghostty', 'terminal'])
    shell.spawnBin.mockRejectedValueOnce(new Error('boom'))
    expect((await listTerminals()).terminals).toEqual(['terminal'])
    shell.isMacOS.mockRejectedValueOnce(new Error('no shell'))
    expect((await listTerminals()).terminals).toEqual(['terminal'])
  })

  it('移出清單的專案不執行指令', async () => {
    const { openInTerminal } = await import('./terminals')
    const { removeProject } = await import('./projects')
    await removeProject('/w/ds')
    expect(await openInTerminal(open)).toEqual({ ok: false, reason: 'ds is no longer in the project list.' })
    expect(shell.spawnBin).not.toHaveBeenCalled()
  })

  it('目前專案是不在清單的暫時項時可以打開', async () => {
    files.set(CONFIG, JSON.stringify({ projects: [], lastActivePath: '/w/ds' }))
    const { openInTerminal } = await import('./terminals')
    expect(await openInTerminal(open)).toEqual({ ok: true })
    expect(shell.spawnBin).toHaveBeenCalledTimes(1)
  })

  it('問不到資料夾在不在時當作不在', async () => {
    shell.allowDirListing.mockRejectedValue(new Error('denied'))
    const { openInTerminal } = await import('./terminals')
    expect(await openInTerminal(open)).toEqual({ ok: false, reason: 'Could not find or open the folder of ds.' })
    expect(shell.spawnBin).not.toHaveBeenCalled()
  })

  it.each([
    [{ ok: false, message: 'spawn failed' }, 'Terminal could not be opened: spawn failed'],
    [{ ok: true, result: { status: 1, stdout: '', stderr: 'Error: no such app\n', timedOut: false, cancelled: false, truncated: false } }, 'Terminal could not be opened: no such app'],
    [{ ok: true, result: { status: null, stdout: '', stderr: '', timedOut: true, cancelled: false, truncated: false } }, 'Terminal did not open within 60 seconds.'],
  ])('打開沒成功時寫出原因（%#）', async (outcome, reason) => {
    shell.spawnBin.mockResolvedValue(outcome as never)
    const { openInTerminal } = await import('./terminals')
    expect(await openInTerminal(open)).toEqual({ ok: false, reason })
  })
})
