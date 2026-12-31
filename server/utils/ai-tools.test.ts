import type { AiToolId } from '../../src/api/ai-tools'
import { spawn } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { configFilePath } from './app-config'

const CLAUDE_STATUS = 'if [ -f "$HOME/claude-in" ]; then echo \'{"loggedIn": true, "email": "someone@example.com"}\'; else echo \'{"loggedIn": false}\'; exit 1; fi'
const CODEX_STATUS = 'if [ -f "$HOME/codex-in" ]; then echo "Logged in using ChatGPT" >&2; else echo "Not logged in" >&2; exit 1; fi'
const WAIT = 'echo $$ >> "$HOME/pids"; exec sleep 30'

let home: string

beforeEach(async () => {
  home = await mkdtemp(path.join(tmpdir(), 'ai-tools-server-'))
  const searchPath = `${path.join(home, 'bin')}:/usr/bin:/bin`
  await mkdir(path.join(home, 'bin'))
  await writeFile(path.join(home, '.zshrc'), `echo Welcome\nexport PATH="${searchPath}"\n`)
  for (const [name, value] of Object.entries({
    HOME: home,
    PATH: searchPath,
    SHELL: '/bin/zsh',
    XDG_CONFIG_HOME: path.join(home, '.config'),
    CLAUDE_CONFIG_DIR: path.join(home, 'claude'),
    CODEX_HOME: path.join(home, 'codex'),
    SPECRUN_PROJECT_PATH: '',
  })) {
    vi.stubEnv(name, value)
  }
  expect(homedir()).toBe(home)
  vi.resetModules()
})

afterEach(async () => {
  for (const pid of await startedPids()) {
    if (isAlive(pid))
      process.kill(pid, 'SIGKILL')
  }
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  await rm(home, { recursive: true, force: true })
})

async function install(logins: Partial<Record<AiToolId, string>>) {
  const bodies = {
    claude: `if [ "$2" = status ]; then ${CLAUDE_STATUS}; else ${logins.claude}; fi`,
    codex: `if [ "$2" = status ]; then ${CODEX_STATUS}; else ${logins.codex}; fi`,
  }
  for (const id of Object.keys(logins) as AiToolId[]) {
    const file = path.join(home, 'bin', id)
    await writeFile(file, `#!/bin/sh\n${bodies[id]}\n`)
    await chmod(file, 0o755)
  }
}

async function startedPids(): Promise<number[]> {
  const text = await readFile(path.join(home, 'pids'), 'utf8').catch(() => '')
  return text.split('\n').filter(Boolean).map(Number)
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  }
  catch {
    return false
  }
}

async function waitForLogin(count = 1): Promise<number> {
  await vi.waitFor(async () => expect(await startedPids()).toHaveLength(count), { timeout: 8_000 })
  return (await startedPids()).at(-1)!
}

describe('網頁版的 AI 工具', () => {
  it('檢查兩家的狀態與目前的選擇，結果不含 email', async () => {
    await install({ claude: 'exit 1' })
    await writeFile(path.join(home, 'claude-in'), '')
    const { checkAiTools } = await import('./ai-tools')
    expect(await checkAiTools()).toEqual({
      ok: true,
      statuses: { claude: { state: 'logged-in' }, codex: { state: 'not-installed' } },
      selected: null,
    })
  })

  it('檢查啟動不了時寫出原因', async () => {
    vi.stubEnv('HOME', path.join(home, 'missing'))
    const { checkAiTools } = await import('./ai-tools')
    const result = await checkAiTools()
    expect(result).toMatchObject({ ok: true, statuses: { claude: { state: 'unknown' }, codex: { state: 'unknown' } } })
    expect(JSON.stringify(result)).toContain('The check could not start')
  })

  it('登入成功後改用那一家，設定檔只多了工具代號', async () => {
    await install({ claude: 'touch "$HOME/claude-in"' })
    const { loginAiTool, checkAiTools } = await import('./ai-tools')
    expect(await loginAiTool('claude')).toMatchObject({ kind: 'logged-in', statuses: { claude: { state: 'logged-in' } } })
    expect(await checkAiTools()).toMatchObject({ selected: 'claude' })
    expect(JSON.parse(await readFile(configFilePath(), 'utf8'))).toEqual({ projects: [], lastActivePath: null, openspecBin: null, aiTool: 'claude' })
  }, 15_000)

  it('登入失敗的原因不含網址，選擇不變', async () => {
    await install({ codex: 'echo "Open http://localhost:1455/auth?code=secret" >&2; echo "Error logging in: network unreachable" >&2; exit 1' })
    const { loginAiTool, checkAiTools } = await import('./ai-tools')
    expect(await loginAiTool('codex')).toEqual({ kind: 'failed', reason: 'Error logging in: network unreachable' })
    expect(await checkAiTools()).toMatchObject({ selected: null })
  }, 15_000)

  it('登入指令正常結束但仍沒登入時算失敗，不改選擇', async () => {
    await install({ claude: 'echo "Login successful"' })
    const { loginAiTool, checkAiTools } = await import('./ai-tools')
    expect(await loginAiTool('claude')).toEqual({ kind: 'failed', reason: '"claude auth login" stopped before the login finished (exit code 0).' })
    expect(await checkAiTools()).toMatchObject({ selected: null })
  }, 15_000)

  it('設定檔在背景啟動的程式不會讓登入等不到結束', async () => {
    await writeFile(path.join(home, '.zshrc'), `sleep 8 &\nexport PATH="${path.join(home, 'bin')}:/usr/bin:/bin"\n`)
    await install({ codex: 'exit 1' })
    const { loginAiTool } = await import('./ai-tools')
    const started = Date.now()
    expect(await loginAiTool('codex')).toMatchObject({ kind: 'failed' })
    expect(Date.now() - started).toBeLessThan(6_000)
  }, 15_000)

  it('取消後沒有留下行程', async () => {
    await install({ claude: WAIT })
    const { loginAiTool, cancelAiToolLogin } = await import('./ai-tools')
    const result = loginAiTool('claude')
    const pid = await waitForLogin()
    await cancelAiToolLogin()
    expect(isAlive(pid)).toBe(false)
    expect(await result).toEqual({ kind: 'cancelled' })
  }, 15_000)

  it('不理會 SIGTERM 的登入也停得掉', async () => {
    await install({ claude: `trap '' TERM; ${WAIT}` })
    const { loginAiTool, cancelAiToolLogin } = await import('./ai-tools')
    const result = loginAiTool('claude')
    const pid = await waitForLogin()
    await cancelAiToolLogin()
    expect(isAlive(pid)).toBe(false)
    expect(await result).toEqual({ kind: 'cancelled' })
  }, 15_000)

  it('登入 shell 還在載入設定檔時取消，工具不會被啟動', async () => {
    await writeFile(path.join(home, '.zshrc'), `sleep 3\nexport PATH="${path.join(home, 'bin')}:/usr/bin:/bin"\n`)
    await install({ claude: WAIT })
    const { loginAiTool, cancelAiToolLogin } = await import('./ai-tools')
    const result = loginAiTool('claude')
    await new Promise(resolve => setTimeout(resolve, 500))
    await cancelAiToolLogin()
    expect(await result).toEqual({ kind: 'cancelled' })
    await new Promise(resolve => setTimeout(resolve, 3_000))
    expect(await startedPids()).toEqual([])
  }, 15_000)

  it('等待超過 10 分鐘時停掉登入並寫出原因', async () => {
    await install({ claude: WAIT })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const { loginAiTool } = await import('./ai-tools')
      const result = loginAiTool('claude')
      const pid = await waitForLogin()
      await vi.advanceTimersByTimeAsync(10 * 60_000)
      expect(await result).toEqual({ kind: 'failed', reason: 'Stopped after waiting 10 minutes for the login to finish.' })
      expect(isAlive(pid)).toBe(false)
    }
    finally {
      vi.useRealTimers()
    }
  }, 15_000)

  it('沒有登入在進行時取消不會出錯', async () => {
    const { cancelAiToolLogin } = await import('./ai-tools')
    await expect(cancelAiToolLogin()).resolves.toBeUndefined()
  })

  it('再按一次會先停掉前一次', async () => {
    await install({ claude: WAIT, codex: WAIT })
    const { loginAiTool, cancelAiToolLogin } = await import('./ai-tools')
    const first = loginAiTool('claude')
    const firstPid = await waitForLogin()
    const second = loginAiTool('codex')
    expect(await first).toEqual({ kind: 'cancelled' })
    expect(isAlive(firstPid)).toBe(false)
    const secondPid = await waitForLogin(2)
    expect(isAlive(secondPid)).toBe(true)
    await cancelAiToolLogin()
    expect(await second).toEqual({ kind: 'cancelled' })
  }, 20_000)

  it('連按三次只有最後一次會啟動', async () => {
    await install({ claude: WAIT, codex: WAIT })
    const { loginAiTool, cancelAiToolLogin } = await import('./ai-tools')
    const results = [loginAiTool('claude'), loginAiTool('codex'), loginAiTool('claude')]
    await waitForLogin()
    await cancelAiToolLogin()
    expect(await Promise.all(results)).toEqual(Array.from({ length: 3 }).fill({ kind: 'cancelled' }))
    expect(await startedPids()).toHaveLength(1)
  }, 20_000)

  it('登入成功之後、檢查狀態的期間取消，不改選擇', async () => {
    await install({ claude: 'touch "$HOME/claude-in" "$HOME/done"' })
    const { loginAiTool, cancelAiToolLogin, checkAiTools } = await import('./ai-tools')
    const result = loginAiTool('claude')
    await vi.waitFor(() => readFile(path.join(home, 'done')), { timeout: 8_000, interval: 10 })
    await cancelAiToolLogin()
    expect(await result).toEqual({ kind: 'cancelled' })
    expect(await checkAiTools()).toMatchObject({ statuses: { claude: { state: 'logged-in' } }, selected: null })
  }, 15_000)

  it.each(['stdout', 'stderr'])('登入程式在 %s 印超過 1 MiB 時繼續等待，之後照常登入', async (stream) => {
    const flood = `head -c 2000000 /dev/zero | tr '\\000' a${stream === 'stderr' ? ' >&2' : ''}`
    await install({ claude: `${flood}; echo $$ >> "$HOME/pids"; while [ ! -f "$HOME/go" ]; do sleep 0.1; done; touch "$HOME/claude-in"` })
    const { loginAiTool } = await import('./ai-tools')
    const result = loginAiTool('claude')
    const pid = await waitForLogin()
    expect(isAlive(pid)).toBe(true)
    await writeFile(path.join(home, 'go'), '')
    expect(await result).toMatchObject({ kind: 'logged-in' })
  }, 15_000)

  it.each(['SIGTERM', 'SIGINT', 'SIGKILL'] as const)('伺服器因 %s 結束時，等待中的登入一併終止', async (signal) => {
    await install({ claude: WAIT })
    const script = `
      import { registerHooks } from 'node:module'
      registerHooks({ resolve(name, context, next) { try { return next(name, context) } catch { return next(name + '.ts', context) } } })
      const { loginAiTool } = await import(${JSON.stringify(path.join(import.meta.dirname, 'ai-tools.ts'))})
      await loginAiTool('claude')
    `
    const server = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: 'ignore' })
    const pid = await waitForLogin()
    expect(isAlive(pid)).toBe(true)
    server.kill(signal)
    await vi.waitFor(() => expect(isAlive(pid)).toBe(false), { timeout: 4_000 })
  }, 20_000)
})

describe('網頁版重疊的檢查', () => {
  async function countingCodex(beforeAnswer = ':') {
    const file = path.join(home, 'bin', 'codex')
    await writeFile(file, `#!/bin/sh
if [ "$2" = status ]; then
echo x >> "$HOME/checks"
${beforeAnswer}
${CODEX_STATUS}
fi
`)
    await chmod(file, 0o755)
  }

  const checkCount = async () => (await readFile(path.join(home, 'checks'), 'utf8').catch(() => '')).split('\n').filter(Boolean).length

  it('同時兩個要求只啟動一次檢查，結束後的要求另外檢查', async () => {
    await countingCodex()
    const { checkAiTools } = await import('./ai-tools')
    const [first, second] = await Promise.all([checkAiTools(), checkAiTools()])
    expect(second).toEqual(first)
    expect(await checkCount()).toBe(1)
    await checkAiTools()
    expect(await checkCount()).toBe(2)
  }, 15_000)

  it.each([
    ['成功', 'touch "$HOME/claude-in"', 'logged-in'],
    ['失敗', 'touch "$HOME/claude-in"; exit 1', 'failed'],
    ['取消', `touch "$HOME/claude-in"; ${WAIT}`, 'cancelled'],
  ])('登入%s之後的要求，拿不到登入結束前開始的檢查', async (_, loginScript, kind) => {
    await install({ claude: loginScript })
    // 只有第一次檢查停住，上限 10 秒
    await countingCodex('if mkdir "$HOME/first" 2>/dev/null; then i=0; while [ ! -f "$HOME/release" ] && [ $i -lt 200 ]; do sleep 0.05; i=$((i+1)); done; fi')
    const { checkAiTools, loginAiTool, cancelAiToolLogin } = await import('./ai-tools')
    const before = checkAiTools()
    await vi.waitFor(async () => expect(await checkCount()).toBe(1), { timeout: 8_000 })

    const login = loginAiTool('claude')
    if (kind === 'cancelled') {
      await waitForLogin()
      await cancelAiToolLogin()
    }
    expect(await login).toMatchObject({ kind })
    const after = checkAiTools()
    await writeFile(path.join(home, 'release'), '')

    expect(await after).toMatchObject({ statuses: { claude: { state: 'logged-in' } } })
    expect(await before).toMatchObject({ statuses: { claude: { state: 'logged-out' } } })
  }, 20_000)
})

describe('網頁版的 API', () => {
  async function call(file: './../api/ai-tools/login.post' | './../api/ai-tools/select.post' | './../api/ai-tools/cancel-login.post' | './../api/ai-tools.get', body?: unknown) {
    let status = 200
    vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
    vi.stubGlobal('readBody', async () => body)
    vi.stubGlobal('setResponseStatus', (_: unknown, code: number) => status = code)
    vi.stubGlobal('setResponseHeader', () => {})
    const { default: handler } = await import(file)
    const result: unknown = await (handler as (event: unknown) => Promise<unknown>)({})
    return { status, result }
  }

  it.each([{ id: 'gemini' }, { id: 'claude; touch hacked' }, { id: ['claude'] }, {}, null])('清單以外的代號 %j 回 400，不執行也不寫入', async (body) => {
    await install({ claude: WAIT })
    expect(await call('./../api/ai-tools/login.post', body)).toEqual({ status: 400, result: { kind: 'failed', reason: 'The request is not valid.' } })
    expect(await call('./../api/ai-tools/select.post', body)).toEqual({ status: 400, result: { ok: false, message: 'The request is not valid.' } })
    expect(await startedPids()).toEqual([])
    await expect(readFile(configFilePath())).rejects.toThrow()
  })

  it('選擇會寫進設定檔', async () => {
    expect(await call('./../api/ai-tools/select.post', { id: 'codex' })).toEqual({ status: 200, result: { ok: true } })
    expect(JSON.parse(await readFile(configFilePath(), 'utf8'))).toMatchObject({ aiTool: 'codex' })
  })

  it('登入的回應以 JSON 結尾', async () => {
    await install({ claude: 'echo "Error: offline" >&2; exit 1' })
    const { result } = await call('./../api/ai-tools/login.post', { id: 'claude' })
    expect(await new Response(result as ReadableStream).json()).toEqual({ kind: 'failed', reason: 'Error: offline' })
  }, 15_000)

  it('檢查的 API 傳回狀態與選擇；只有一家登入時不寫進設定檔', async () => {
    await install({ claude: 'exit 1', codex: 'exit 1' })
    await writeFile(path.join(home, 'codex-in'), '')
    expect(await call('./../api/ai-tools.get')).toEqual({
      status: 200,
      result: { ok: true, statuses: { claude: { state: 'logged-out' }, codex: { state: 'logged-in' } }, selected: null },
    })
    await expect(readFile(configFilePath())).rejects.toThrow()
  })

  it('伺服器重新啟動後仍是選好的那一家，即使它沒登入而另一家有登入', async () => {
    await install({ claude: 'exit 1', codex: 'exit 1' })
    await writeFile(path.join(home, 'claude-in'), '')
    await call('./../api/ai-tools/select.post', { id: 'codex' })
    vi.resetModules()
    expect((await call('./../api/ai-tools.get')).result).toMatchObject({
      statuses: { codex: { state: 'logged-out' } },
      selected: 'codex',
    })
  })

  it('取消的 API 停掉等待中的登入', async () => {
    await install({ claude: WAIT })
    const { result } = await call('./../api/ai-tools/login.post', { id: 'claude' })
    const pid = await waitForLogin()
    expect(await call('./../api/ai-tools/cancel-login.post')).toEqual({ status: 200, result: { ok: true } })
    expect(isAlive(pid)).toBe(false)
    expect(await new Response(result as ReadableStream).json()).toEqual({ kind: 'cancelled' })
  }, 15_000)

  it('登入還在等待時，回應每 20 秒送出一段空白', async () => {
    await install({ claude: WAIT })
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      const { result } = await call('./../api/ai-tools/login.post', { id: 'claude' })
      const reader = (result as ReadableStream<Uint8Array>).getReader()
      await waitForLogin()
      await vi.advanceTimersByTimeAsync(20_000)
      expect(new TextDecoder().decode((await reader.read()).value)).toBe(' ')
      await call('./../api/ai-tools/cancel-login.post')
      expect(JSON.parse(new TextDecoder().decode((await reader.read()).value))).toEqual({ kind: 'cancelled' })
    }
    finally {
      vi.useRealTimers()
    }
  }, 15_000)
})

describe('網頁版的檢查時間上限', () => {
  async function checkPastTimeLimit(ready: () => Promise<unknown>) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const { checkAiTools } = await import('./ai-tools')
      let settled = false
      const result = checkAiTools().finally(() => settled = true)
      await ready()
      await vi.advanceTimersByTimeAsync(15_000)
      await vi.waitFor(async () => {
        await vi.advanceTimersByTimeAsync(100)
        expect(settled).toBe(true)
      }, { timeout: 5_000 })
      return await result
    }
    finally {
      vi.useRealTimers()
    }
  }

  const timedOut = { state: 'unknown', reason: 'The check did not finish within 15 seconds.' }

  it('一家沒回應時，另一家照常寫出結果，沒回應的工具被停掉', async () => {
    await install({ claude: 'exit 1', codex: 'exit 1' })
    await writeFile(path.join(home, 'claude-in'), '')
    await writeFile(path.join(home, 'bin', 'codex'), `#!/bin/sh\n${WAIT}\n`)
    let pid = 0
    const result = await checkPastTimeLimit(async () => pid = await waitForLogin())
    expect(result).toMatchObject({ ok: true, statuses: { claude: { state: 'logged-in' }, codex: timedOut } })
    await vi.waitFor(() => expect(isAlive(pid)).toBe(false))
  }, 15_000)

  it.runIf(process.platform === 'darwin')('終端機設定檔載入不完時，兩家都寫檢查逾時', async () => {
    await writeFile(path.join(home, '.zshrc'), `echo $$ >> "$HOME/pids"\nsleep 8\n`)
    let pid = 0
    const result = await checkPastTimeLimit(async () => pid = await waitForLogin())
    expect(result).toMatchObject({ ok: true, statuses: { claude: timedOut, codex: timedOut } })
    expect(isAlive(pid)).toBe(false)
  }, 15_000)
})
