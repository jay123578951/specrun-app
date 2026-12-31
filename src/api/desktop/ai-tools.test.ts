import type { ChildProcess } from 'node:child_process'
import type { AiToolId } from '../ai-tools'
import type { AppConfig } from '../app-config'
import type { SpawnLimits, SpawnOutcome } from './shell'
import { spawn } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { READ_LIMITS, READ_LIMITS_VARIABLE } from '../ask/read-limits'

const WAIT = 'echo $$ >> "$HOME/pids"; exec sleep 30'

let home: string
let saved: AppConfig
const running = new Map<string, { child: ChildProcess, ended: Promise<void>, cancelled: boolean }>()

function makeShell() {
  return {
    isMacOS: vi.fn(async () => false),
    homePath: vi.fn(async () => home),
    spawnBin: vi.fn((program: string, args: string[], cwd: string, limits: SpawnLimits, extra?: Record<string, string>, cancelId?: string, input?: string, onLine?: (line: string) => void) => new Promise<SpawnOutcome>((resolve) => {
      if (cancelId && running.has(cancelId)) {
        resolve({ ok: false, message: `a command with the id \`${cancelId}\` is already running` })
        return
      }
      const child = spawn(program, args, { cwd, env: { HOME: home, PATH: `${path.join(home, 'bin')}:/usr/bin:/bin`, ...extra }, stdio: ['pipe', 'pipe', 'pipe'] })
      const entry = { child, cancelled: false, ended: new Promise<void>(done => child.once('close', () => done())) }
      if (cancelId)
        running.set(cancelId, entry)
      let stdout = ''
      let stderr = ''
      child.stdin.on('error', () => {})
      child.stdin.end(input)
      if (onLine)
        createInterface({ input: child.stdout }).on('line', onLine)
      else
        child.stdout.on('data', chunk => stdout += chunk)
      child.stderr.on('data', chunk => stderr += chunk)
      let timedOut = false
      const timeout = setTimeout(() => {
        timedOut = true
        child.kill()
      }, limits.timeoutMs)
      child.once('close', (code) => {
        clearTimeout(timeout)
        if (cancelId)
          running.delete(cancelId)
        resolve({ ok: true, result: { status: entry.cancelled || timedOut ? null : code, stdout, stderr, timedOut, cancelled: entry.cancelled, truncated: false } })
      })
    })),
    cancelBin: vi.fn(async (id: string) => {
      const entry = running.get(id)
      if (!entry)
        return
      entry.cancelled = true
      entry.child.kill()
      await entry.ended
    }),
    canonicalPath: vi.fn(async (target: string) => realpath(target)),
    joinPath: async (...parts: string[]) => path.join(...parts),
    makeDir: async (target: string) => void await mkdir(target, { recursive: true }),
  }
}

let shell: ReturnType<typeof makeShell>
const persist = vi.fn(async () => {})

beforeEach(async () => {
  home = await mkdtemp(path.join(tmpdir(), 'ai-tools-desktop-'))
  await mkdir(path.join(home, 'bin'))
  saved = { projects: ['/a'], lastActivePath: '/a', openspecBin: '/bin/openspec', aiTool: null }
  shell = makeShell()
  persist.mockClear()
  vi.resetModules()
  vi.doMock('./shell', () => shell)
  vi.doMock('./config-store', () => ({ config: async () => saved, configDirPath: async () => path.join(home, 'config'), persist }))
})

afterEach(async () => {
  for (const { child } of running.values())
    child.kill('SIGKILL')
  running.clear()
  await rm(home, { recursive: true, force: true })
})

async function install(logins: Partial<Record<AiToolId, string>>) {
  const statuses = {
    claude: 'if [ -f "$HOME/claude-in" ]; then echo \'{"loggedIn": true, "email": "someone@example.com"}\'; else echo \'{"loggedIn": false}\'; exit 1; fi',
    codex: 'if [ -f "$HOME/codex-in" ]; then echo "Logged in" >&2; else echo "Not logged in" >&2; exit 1; fi',
  }
  for (const id of Object.keys(logins) as AiToolId[]) {
    const file = path.join(home, 'bin', id)
    await writeFile(file, `#!/bin/sh\nif [ "$2" = status ]; then ${statuses[id]}; else ${logins[id]}; fi\n`)
    await chmod(file, 0o755)
  }
}

async function waitForLogin(count = 1): Promise<void> {
  await vi.waitFor(async () => {
    const text = await readFile(path.join(home, 'pids'), 'utf8').catch(() => '')
    expect(text.split('\n').filter(Boolean)).toHaveLength(count)
  }, { timeout: 5_000 })
}

describe('桌面版的 AI 工具', () => {
  it('檢查兩家的狀態與目前的選擇，結果不含 email', async () => {
    await install({ claude: 'exit 1' })
    await writeFile(path.join(home, 'claude-in'), '')
    saved.aiTool = 'codex'
    const { checkAiTools } = await import('./ai-tools')
    expect(await checkAiTools()).toEqual({
      ok: true,
      statuses: { claude: { state: 'logged-in' }, codex: { state: 'not-installed' } },
      selected: 'codex',
    })
  })

  it('讀取選過的工具時不執行任何指令', async () => {
    saved.aiTool = 'codex'
    const { getSelectedAiTool } = await import('./ai-tools')
    expect(await getSelectedAiTool()).toBe('codex')
    expect(shell.spawnBin).not.toHaveBeenCalled()
  })

  it('macOS 透過登入 shell 執行，時間上限為檢查 15 秒、登入 10 分鐘，結束後只再讀 0.5 秒輸出', async () => {
    shell.isMacOS.mockResolvedValue(true)
    shell.spawnBin.mockResolvedValue({ ok: true, result: { status: 1, stdout: '', stderr: '', timedOut: false, cancelled: false, truncated: false } })
    const { checkAiTools, loginAiTool } = await import('./ai-tools')
    await checkAiTools()
    await loginAiTool('claude')
    const calls = shell.spawnBin.mock.calls
    expect(calls.map(([, args]) => args[1])).toEqual(Array.from({ length: 2 }).fill(expect.stringContaining('-ilc')))
    expect(calls.map(([, , , limits]) => limits.timeoutMs)).toEqual([15_000, 600_000])
    expect(calls.map(([, , , limits]) => limits.outputGraceMs)).toEqual([500, 500])
    expect(calls.map(([, , , limits]) => limits.maxOutputBytes)).toEqual([1024 * 1024, 1024 * 1024])
    expect(calls.map(call => Boolean(call[5]))).toEqual([false, true])
  })

  it('外殼啟動不了工具時，檢查寫出原因、登入算失敗', async () => {
    shell.spawnBin.mockResolvedValue({ ok: false, message: 'no such file' })
    const { checkAiTools, loginAiTool } = await import('./ai-tools')
    const unknown = { state: 'unknown', reason: 'The check could not start: no such file' }
    expect(await checkAiTools()).toMatchObject({ ok: true, statuses: { claude: unknown, codex: unknown } })
    expect(await loginAiTool('codex')).toEqual({ kind: 'failed', reason: '"codex login" could not start: no such file' })
  })

  it('選擇會寫進設定檔，其他設定不變', async () => {
    const { selectAiTool } = await import('./ai-tools')
    expect(await selectAiTool('codex')).toEqual({ ok: true })
    expect(saved).toEqual({ projects: ['/a'], lastActivePath: '/a', openspecBin: '/bin/openspec', aiTool: 'codex' })
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('登入成功後改用那一家', async () => {
    await install({ codex: 'touch "$HOME/codex-in"' })
    saved.aiTool = 'claude'
    const { loginAiTool } = await import('./ai-tools')
    expect(await loginAiTool('codex')).toMatchObject({ kind: 'logged-in', statuses: { codex: { state: 'logged-in' } } })
    expect(saved.aiTool).toBe('codex')
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('登入失敗的原因不含網址，選擇不變', async () => {
    await install({ claude: 'echo "Visit https://claude.example.com/?code=secret"; echo "Login failed: offline" >&2; exit 1' })
    const { loginAiTool } = await import('./ai-tools')
    expect(await loginAiTool('claude')).toEqual({ kind: 'failed', reason: 'Login failed: offline' })
    expect(saved.aiTool).toBeNull()
  })

  it('等待超過 10 分鐘', async () => {
    shell.spawnBin.mockResolvedValue({ ok: true, result: { status: null, stdout: '', stderr: '', timedOut: true, cancelled: false, truncated: false } })
    const { loginAiTool } = await import('./ai-tools')
    expect(await loginAiTool('claude')).toEqual({ kind: 'failed', reason: 'Stopped after waiting 10 minutes for the login to finish.' })
  })

  it('登入程式印超過上限而被停掉時算失敗，不改選擇', async () => {
    shell.spawnBin.mockResolvedValue({ ok: true, result: { status: null, stdout: 'a'.repeat(1024 * 1024), stderr: '', timedOut: false, cancelled: false, truncated: true } })
    saved.aiTool = 'codex'
    const { loginAiTool } = await import('./ai-tools')
    expect(await loginAiTool('claude')).toMatchObject({ kind: 'failed' })
    expect(shell.spawnBin).toHaveBeenCalledTimes(1)
    expect(saved.aiTool).toBe('codex')
    expect(persist).not.toHaveBeenCalled()
  })

  it('停止登入的指令出錯時，取消把錯誤交給呼叫端，再按一次可以停掉', async () => {
    await install({ claude: WAIT })
    const { loginAiTool, cancelAiToolLogin } = await import('./ai-tools')
    const result = loginAiTool('claude')
    await waitForLogin()
    shell.cancelBin.mockRejectedValueOnce(new Error('ipc closed'))
    await expect(cancelAiToolLogin()).rejects.toThrow('ipc closed')
    expect(running.size).toBe(1)
    await cancelAiToolLogin()
    expect(running.size).toBe(0)
    expect(await result).toEqual({ kind: 'cancelled' })
  })

  it('取消等待中的登入；沒有登入在進行時取消不會出錯', async () => {
    await install({ claude: WAIT })
    const { loginAiTool, cancelAiToolLogin } = await import('./ai-tools')
    await cancelAiToolLogin()
    const result = loginAiTool('claude')
    await waitForLogin()
    await cancelAiToolLogin()
    expect(running.size).toBe(0)
    expect(await result).toEqual({ kind: 'cancelled' })
  })

  it('再按一次會先停掉前一次', async () => {
    await install({ claude: WAIT, codex: WAIT })
    const { loginAiTool, cancelAiToolLogin } = await import('./ai-tools')
    const first = loginAiTool('claude')
    await waitForLogin()
    const second = loginAiTool('codex')
    expect(await first).toEqual({ kind: 'cancelled' })
    await waitForLogin(2)
    await cancelAiToolLogin()
    expect(await second).toEqual({ kind: 'cancelled' })
  })

  it('視窗重新載入後再登入，會先停掉載入前的那一次', async () => {
    await install({ claude: WAIT, codex: 'echo "Error: offline" >&2; exit 1' })
    const before = await import('./ai-tools')
    void before.loginAiTool('claude')
    await waitForLogin()
    vi.resetModules()
    const after = await import('./ai-tools')
    expect(await after.loginAiTool('codex')).toEqual({ kind: 'failed', reason: 'Error: offline' })
    expect(running.size).toBe(0)
  })

  it('只有一家登入時，檢查不會替使用者寫下選擇', async () => {
    await install({ claude: 'exit 1' })
    await writeFile(path.join(home, 'claude-in'), '')
    const { checkAiTools } = await import('./ai-tools')
    expect(await checkAiTools()).toMatchObject({ selected: null })
    expect(persist).not.toHaveBeenCalled()
  })

  it('還沒啟動登入工具就按取消時，工具不會被啟動', async () => {
    await install({ claude: WAIT })
    const { loginAiTool, cancelAiToolLogin } = await import('./ai-tools')
    const result = loginAiTool('claude')
    await cancelAiToolLogin()
    expect(await result).toEqual({ kind: 'cancelled' })
    expect(shell.spawnBin).not.toHaveBeenCalled()
  })

  it('登入成功之後、檢查狀態的期間取消，停掉檢查且不改選擇', async () => {
    await install({ claude: 'touch "$HOME/claude-in"' })
    await writeFile(path.join(home, 'bin', 'codex'), `#!/bin/sh\n${WAIT}\n`)
    await chmod(path.join(home, 'bin', 'codex'), 0o755)
    const { loginAiTool, cancelAiToolLogin } = await import('./ai-tools')
    const result = loginAiTool('claude')
    await waitForLogin()
    await cancelAiToolLogin()
    expect(running.size).toBe(0)
    expect(await result).toEqual({ kind: 'cancelled' })
    expect(saved.aiTool).toBeNull()
    expect(persist).not.toHaveBeenCalled()
  })

  it.each([
    ['仍沒登入', 'echo \'{"loggedIn": false}\'; exit 1', '"claude auth login" stopped before the login finished (exit code 0).'],
    ['檢查不出來', 'echo "Error: status unavailable" >&2; exit 1', 'Error: status unavailable'],
  ])('登入指令正常結束但%s時算失敗，不改選擇', async (_, status, reason) => {
    const file = path.join(home, 'bin', 'claude')
    await writeFile(file, `#!/bin/sh\nif [ "$2" = status ]; then ${status}; fi\n`)
    await chmod(file, 0o755)
    saved.aiTool = 'codex'
    const { loginAiTool } = await import('./ai-tools')
    expect(await loginAiTool('claude')).toEqual({ kind: 'failed', reason })
    expect(saved.aiTool).toBe('codex')
    expect(persist).not.toHaveBeenCalled()
  })
})

describe('桌面版讀專案的檔案', () => {
  async function installReader(body: string) {
    await mkdir(path.join(home, 'project'))
    await symlink(path.join(home, 'project'), path.join(home, 'link'))
    const file = path.join(home, 'bin', 'claude')
    await writeFile(file, `#!/bin/sh\n${body}\n`)
    await chmod(file, 0o755)
  }

  async function read(onLine: (line: string) => void, signal = new AbortController().signal) {
    const { readWithAiTool } = await import('./ai-tools')
    return readWithAiTool('claude', { folders: [path.join(home, 'link')], input: '問題' }, 'ask:1', onLine, signal)
  }

  it('在空的資料夾執行，限制用解開 symlink 的路徑，逐行收到輸出', async () => {
    await installReader('printf "{\\"type\\":\\"system\\"}\\n"; printf "{\\"type\\":\\"result\\",\\"result\\":\\"%s %s\\"}\\n" "$(cat)" "$(ls -A | wc -l | tr -d " ")"')
    const lines: string[] = []
    expect(await read(line => lines.push(line))).toEqual({ kind: 'answered', text: '問題 0' })
    expect(lines).toEqual(['{"type":"system"}', '{"type":"result","result":"問題 0"}'])

    const [, , cwd, limits, env, cancelId] = shell.spawnBin.mock.calls[0]!
    expect(cwd).toBe(path.join(home, 'config/ask/empty'))
    expect(limits).toEqual({ timeoutMs: 300_000, maxOutputBytes: 64 * 1024 * 1024, outputGraceMs: 500 })
    expect(env).toEqual({ [READ_LIMITS_VARIABLE]: READ_LIMITS.claude.settings([await realpath(path.join(home, 'project'))]) })
    expect(cancelId).toBe('ask:1')
  })

  it('停止後沒有留下行程', async () => {
    await installReader(WAIT)
    const controller = new AbortController()
    const result = read(() => {}, controller.signal)
    await waitForLogin()
    controller.abort()
    expect(await result).toEqual({ kind: 'cancelled' })
    expect(running.size).toBe(0)
  })

  it('超過 5 分鐘時停掉並寫出原因', async () => {
    await installReader(WAIT)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const result = read(() => {})
      await waitForLogin()
      await vi.advanceTimersByTimeAsync(4 * 60_000)
      expect(running.get('ask:1')?.child.killed).toBe(false)
      await vi.advanceTimersByTimeAsync(60_000)
      expect(await result).toEqual({ kind: 'failed', reason: 'Claude did not finish within 5 minutes.' })
      expect(running.size).toBe(0)
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('外殼回報輸出超過上限時寫出原因', async () => {
    await installReader('')
    shell.spawnBin.mockResolvedValueOnce({ ok: true, result: { status: null, stdout: '', stderr: '', timedOut: false, cancelled: false, truncated: true } })
    expect(await read(() => {})).toEqual({ kind: 'failed', reason: 'Claude was stopped because it printed more than 64 MB.' })
  })

  it('專案資料夾不存在時不執行 AI', async () => {
    const { readWithAiTool } = await import('./ai-tools')
    expect(await readWithAiTool('claude', { folders: [path.join(home, 'gone')], input: '' }, 'ask:1', () => {}, new AbortController().signal)).toMatchObject({ kind: 'failed' })
    expect(shell.spawnBin).not.toHaveBeenCalled()
  })
})

describe('桌面版的選擇與設定檔', () => {
  let file: string | null

  beforeEach(() => {
    file = JSON.stringify({ projects: ['/a'], lastActivePath: '/a', openspecBin: null, aiTool: 'claude' })
    vi.doUnmock('./config-store')
  })

  function useDisk(writable: boolean | (() => boolean)) {
    const temps = new Map<string, string>()
    vi.doMock('./shell', () => ({
      ...shell,
      configRoot: async () => '/config',
      joinPath: async (...parts: string[]) => parts.join('/'),
      makeDir: async () => {},
      readTextFile: async () => file,
      writeTextFile: async (target: string, content: string) => {
        if (!(typeof writable === 'function' ? writable() : writable))
          throw new Error('EACCES')
        temps.set(target, content)
      },
      renamePath: async (from: string) => {
        file = temps.get(from)!
      },
      removePath: async () => {},
    }))
  }

  function writeFromWebVersion(changes: Partial<AppConfig>) {
    file = JSON.stringify({ ...JSON.parse(file!), ...changes })
  }

  async function reopenApp() {
    vi.resetModules()
    const { checkAiTools } = await import('./ai-tools')
    return checkAiTools()
  }

  it('重開 App 後仍是改選的那一家', async () => {
    useDisk(true)
    const { selectAiTool } = await import('./ai-tools')
    await selectAiTool('codex')
    expect(await reopenApp()).toMatchObject({ selected: 'codex' })
  })

  it('寫不進設定檔時這次執行使用改選的那一家，重開後回到原本的', async () => {
    useDisk(false)
    const { selectAiTool, checkAiTools } = await import('./ai-tools')
    expect(await selectAiTool('codex')).toEqual({ ok: true })
    expect(await checkAiTools()).toMatchObject({ selected: 'codex' })
    expect(await reopenApp()).toMatchObject({ selected: 'claude' })
  })

  it('檢查回網頁版後來改選的那一家', async () => {
    useDisk(true)
    const { checkAiTools } = await import('./ai-tools')
    expect(await checkAiTools()).toMatchObject({ selected: 'claude' })
    writeFromWebVersion({ aiTool: 'codex' })
    expect(await checkAiTools()).toMatchObject({ selected: 'codex' })
  })

  it.each([
    ['讀不到', null],
    ['內容壞掉', '{ broken'],
  ])('設定檔%s時，檢查沿用手上的選擇', async (_, content) => {
    useDisk(true)
    const { checkAiTools } = await import('./ai-tools')
    await checkAiTools()
    file = content
    expect(await checkAiTools()).toMatchObject({ selected: 'claude' })
  })

  it('改選寫不進去後，其他寫入成功時寫的是原本的選擇，這次執行仍用改選的那一家', async () => {
    let writable = false
    useDisk(() => writable)
    const { selectAiTool, checkAiTools } = await import('./ai-tools')
    const { persist, persistOrThrow } = await import('./config-store')
    await selectAiTool('codex')
    writable = true

    for (const write of [() => persist(), persistOrThrow]) {
      await write()
      expect(JSON.parse(file!).aiTool).toBe('claude')
      expect(await checkAiTools()).toMatchObject({ selected: 'codex' })
    }
    expect(await reopenApp()).toMatchObject({ selected: 'claude' })
  })

  it('改選寫不進去後網頁版又改選，這次執行仍用改選的那一家，重開後用網頁版的', async () => {
    let writable = false
    useDisk(() => writable)
    const { selectAiTool, checkAiTools } = await import('./ai-tools')
    await selectAiTool('codex')
    writable = true
    writeFromWebVersion({ aiTool: 'claude' })
    expect(await checkAiTools()).toMatchObject({ selected: 'codex' })
    expect(await reopenApp()).toMatchObject({ selected: 'claude' })
  })

  it('改選寫不進去後再改選成功，就以寫進去的為準', async () => {
    let writable = false
    useDisk(() => writable)
    const { selectAiTool, checkAiTools } = await import('./ai-tools')
    await selectAiTool('codex')
    writable = true
    await selectAiTool('codex')
    writeFromWebVersion({ aiTool: 'claude' })
    expect(await checkAiTools()).toMatchObject({ selected: 'claude' })
  })

  it('改選時不蓋掉啟動之後網頁版加進設定檔的專案', async () => {
    useDisk(true)
    const { checkAiTools, selectAiTool } = await import('./ai-tools')
    await checkAiTools()
    writeFromWebVersion({ projects: ['/a', '/b'] })
    await selectAiTool('codex')
    expect(JSON.parse(file!)).toMatchObject({ projects: ['/a', '/b'], aiTool: 'codex' })
  })

  it.each([
    ['本來的設定檔之後讀不到', 'claude', null],
    ['本來的設定檔之後內容壞掉', 'claude', '{ broken'],
    ['本來就沒有設定檔', null, null],
  ])('改選寫不進去、%s時，下一次寫回的是原本的選擇', async (_, original, damaged) => {
    if (!original)
      file = null
    const initial = file
    let writable = false
    useDisk(() => writable)
    const { selectAiTool, checkAiTools } = await import('./ai-tools')
    const { persist, persistOrThrow } = await import('./config-store')
    await selectAiTool('codex')
    writable = true

    for (const write of [() => persist(), persistOrThrow]) {
      file = original ? damaged : initial
      await write()
      expect(JSON.parse(file!).aiTool).toBe(original)
      expect(await checkAiTools()).toMatchObject({ selected: 'codex' })
    }
  })
})
