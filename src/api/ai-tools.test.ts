import type { AiToolCommand, AiToolId, AiToolStatuses, LoginRun } from './ai-tools'
import { execFile } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { activeAiTool, checkCommand, isAiToolId, loginCommand, loginFailureReason, loginWith, parseCheck, readCommand, readWith } from './ai-tools'
import { READ_LIMITS, READ_LIMITS_VARIABLE } from './ask/read-limits'

const LOGGED_IN = { state: 'logged-in' } as const
const LOGGED_OUT = { state: 'logged-out' } as const
const NOT_INSTALLED = { state: 'not-installed' } as const

const CLAUDE_IN = 'echo \'{ "loggedIn": true, "email": "someone@example.com", "orgName": "Example Org" }\''
const CLAUDE_OUT = 'echo \'{ "loggedIn": false }\'; exit 1'
const CODEX_IN = 'echo "Logged in using ChatGPT" >&2'
const CODEX_OUT = 'echo "Not logged in" >&2; exit 1'

let home: string
let bin: string

beforeEach(async () => {
  home = await mkdtemp(path.join(tmpdir(), 'ai-tools-'))
  bin = path.join(home, 'bin')
  await mkdir(bin)
})

afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

async function install(tools: Partial<Record<AiToolId, string>>) {
  for (const [name, body] of Object.entries(tools)) {
    const file = path.join(bin, name)
    await writeFile(file, `#!/bin/sh\n${body}\n`)
    await chmod(file, 0o755)
  }
}

interface RunOptions {
  shell?: string
  timeoutMs?: number
  env?: Record<string, string>
}

function run({ program, args }: { program: string, args: string[] }, { shell = '/bin/zsh', timeoutMs = 0, env = {} }: RunOptions = {}) {
  return new Promise<{ exitCode: number | null, stdout: string, stderr: string, timedOut: boolean }>((resolve) => {
    const child = execFile(program, args, {
      timeout: timeoutMs,
      env: { HOME: home, SHELL: shell, PATH: `${bin}:/usr/bin:/bin`, ...env },
    }, (error, stdout, stderr) => {
      resolve({ exitCode: child.exitCode, stdout, stderr, timedOut: Boolean(error?.killed) })
    })
  })
}

describe('檢查狀態', () => {
  it.each([
    ['兩家都登入', { claude: CLAUDE_IN, codex: CODEX_IN }, { claude: LOGGED_IN, codex: LOGGED_IN }],
    ['兩家都沒登入', { claude: CLAUDE_OUT, codex: CODEX_OUT }, { claude: LOGGED_OUT, codex: LOGGED_OUT }],
    ['一家登入、一家沒安裝', { claude: CLAUDE_IN }, { claude: LOGGED_IN, codex: NOT_INSTALLED }],
    ['都沒安裝', {}, { claude: NOT_INSTALLED, codex: NOT_INSTALLED }],
  ])('%s', async (_, tools, expected) => {
    await install(tools)
    expect(parseCheck(await run(checkCommand(false)))).toEqual(expected)
  })

  it.runIf(process.platform === 'darwin').each(['/bin/zsh', '/bin/bash'])('透過登入 shell %s 讀得到只寫在設定檔裡的 PATH 與 API key，印出的文字不影響結果', async (shell) => {
    await install({
      claude: 'if [ -n "$ANTHROPIC_API_KEY" ]; then echo \'{ "loggedIn": true }\'; else echo \'{ "loggedIn": false }\'; exit 1; fi',
      codex: CODEX_OUT,
    })
    const rc = `printf 'Welcome! {"loggedIn": false}'\necho 'Not logged in' >&2\nexport PATH="${bin}:/usr/bin:/bin" ANTHROPIC_API_KEY=test\n`
    await writeFile(path.join(home, '.zshrc'), rc)
    await writeFile(path.join(home, '.bash_profile'), rc)

    const result = await run(checkCommand(true), { shell, env: { PATH: '/usr/bin:/bin' } })
    expect(parseCheck(result)).toEqual({ claude: LOGGED_IN, codex: LOGGED_OUT })
  })

  it.runIf(process.platform === 'darwin').each(['/bin/zsh', '/bin/bash'])('透過登入 shell %s 檢查逾時，仍採用已有結果的那一家，並停掉還在執行的工具', async (shell) => {
    const marker = path.join(home, 'survived')
    await install({ claude: CLAUDE_IN, codex: `sleep 3; touch "${marker}"` })
    const rc = `export PATH="${bin}:/usr/bin:/bin"\n`
    await writeFile(path.join(home, '.zshrc'), rc)
    await writeFile(path.join(home, '.bash_profile'), rc)
    const result = await run(checkCommand(true), { shell, timeoutMs: 2_000 })

    expect(result.timedOut).toBe(true)
    expect(parseCheck(result).claude).toEqual(LOGGED_IN)
    expect(parseCheck(result).codex.state).toBe('unknown')
    await new Promise(resolve => setTimeout(resolve, 2_000))
    await expect(run({ program: '/bin/ls', args: [marker] })).resolves.toMatchObject({ exitCode: 1 })
  }, 10_000)

  it.runIf(process.platform === 'darwin')('沒有 SHELL 這個環境變數時用 zsh 登入', async () => {
    await install({ claude: CLAUDE_IN, codex: CODEX_IN })
    await writeFile(path.join(home, '.zshrc'), `export PATH="${bin}:/usr/bin:/bin"\n`)
    const result = await run(checkCommand(true), { shell: '', env: { PATH: '/usr/bin:/bin' } })
    expect(parseCheck(result)).toEqual({ claude: LOGGED_IN, codex: LOGGED_IN })
  })

  it('兩家結果的前面、中間、後面夾雜文字都不影響判斷', async () => {
    await install({ claude: CLAUDE_OUT, codex: CODEX_IN })
    const { stdout, stderr, timedOut } = await run(checkCommand(false))
    const noise = 'Not logged in {"loggedIn": true}'
    const pad = (output: string) => `${noise}\n${output.replace(/(__specrun_ai_tool__ claude end \d+\n)/, `$1${noise}\n`)}${noise}`
    expect(parseCheck({ stdout: pad(stdout), stderr: pad(stderr), timedOut })).toEqual({ claude: LOGGED_OUT, codex: LOGGED_IN })
  })

  it('一家出錯時附上它印的錯誤，不影響另一家', async () => {
    await install({ claude: CLAUDE_IN, codex: 'echo "Error loading configuration: no such directory" >&2; exit 1' })
    expect(parseCheck(await run(checkCommand(false)))).toEqual({
      claude: LOGGED_IN,
      codex: { state: 'unknown', reason: 'Error loading configuration: no such directory' },
    })
  })

  it('工具存在但自己以 127 結束時，不當成沒安裝', async () => {
    await install({ claude: CLAUDE_IN, codex: 'echo "env: node: No such file or directory" >&2; exit 127' })
    expect(parseCheck(await run(checkCommand(false))).codex).toEqual({ state: 'unknown', reason: 'env: node: No such file or directory' })
  })

  it('逾時的時候採用已經有結果的那一家，並停掉還在執行的工具', async () => {
    const marker = path.join(home, 'survived')
    await install({ claude: CLAUDE_IN, codex: `sleep 3; touch "${marker}"` })
    const result = await run(checkCommand(false), { timeoutMs: 2_000 })

    expect(result.timedOut).toBe(true)
    expect(parseCheck(result)).toEqual({
      claude: LOGGED_IN,
      codex: { state: 'unknown', reason: 'The check did not finish within 15 seconds.' },
    })
    await new Promise(resolve => setTimeout(resolve, 1_500))
    await expect(run({ program: '/bin/ls', args: [marker] })).resolves.toMatchObject({ exitCode: 1 })
  }, 15_000)

  it('沒有逾時卻沒印完時，寫成檢查中斷', () => {
    const stopped = { state: 'unknown', reason: 'The check stopped before it finished.' }
    expect(parseCheck({ stdout: 'Welcome!', stderr: '', timedOut: false })).toEqual({ claude: stopped, codex: stopped })
  })

  it.each([
    ['不是 JSON', 'echo "Logged in as someone@example.com"'],
    ['沒有 loggedIn', 'echo \'{ "email": "someone@example.com" }\''],
    ['loggedIn 不是布林值', 'echo \'{ "loggedIn": "yes", "email": "someone@example.com" }\''],
    ['null', 'echo null'],
  ])('輸出%s時不猜 Claude Code 有沒有登入，也不把輸出放進原因', async (_, claude) => {
    await install({ claude, codex: CODEX_IN })
    expect(parseCheck(await run(checkCommand(false))).claude).toEqual({
      state: 'unknown',
      reason: '"claude auth status" gave no clear answer (exit code 0).',
    })
  })

  it('結果不含 email 與組織名稱', async () => {
    await install({ claude: `${CLAUDE_IN}; echo "Error: someone@example.com is blocked" >&2`, codex: 'echo "Error: bad key sk-test-123" >&2; exit 1' })
    const text = JSON.stringify(parseCheck(await run(checkCommand(false))))
    expect(text).not.toMatch(/example\.com|Example Org|sk-test/)
  })
})

describe('登入', () => {
  it.each([
    ['claude', 'auth login'],
    ['codex', 'login'],
  ] as const)('%s 執行官方的登入指令，並傳回它的結束代碼', async (id, args) => {
    const file = path.join(home, 'args')
    await install({ [id]: `echo "$@" > "${file}"; exit 3` })
    expect((await run(loginCommand(id, false))).exitCode).toBe(3)
    expect((await run({ program: '/bin/cat', args: [file] })).stdout.trim()).toBe(args)
  })

  it.runIf(process.platform === 'darwin').each(['/bin/zsh', '/bin/bash'])('透過登入 shell %s 啟動後，SIGTERM 會直接停掉工具', async (shell) => {
    await install({ claude: 'exec sleep 5' })
    const rc = `export PATH="${bin}:/usr/bin:/bin"\n`
    await writeFile(path.join(home, '.zshrc'), rc)
    await writeFile(path.join(home, '.bash_profile'), rc)
    const started = Date.now()
    const result = await run(loginCommand('claude', true), { shell, timeoutMs: 1_500 })
    expect(result.timedOut).toBe(true)
    expect(Date.now() - started).toBeLessThan(3_000)
  })

  it('失敗原因不含登入網址、引出網址的那一行，以及 shell 啟動時印的文字', async () => {
    await install({ codex: [
      'echo "Starting local login server on http://localhost:1455." >&2',
      'echo "If your browser did not open, navigate to this URL to authenticate:" >&2',
      'echo "https://auth.example.com/authorize?code=secret" >&2',
      'echo "Error logging in: network unreachable" >&2',
      'exit 1',
    ].join('\n') })
    const result = await run(loginCommand('codex', false))
    expect(loginFailureReason('codex', { ...result, stderr: `Error: from my shell\n${result.stderr}` })).toBe('Error logging in: network unreachable')
  })

  it('失敗原因不含上了顏色的網址、API key 與 email，顏色碼也拿掉', async () => {
    await install({ claude: [
      'printf "\\033[31mError: login failed\\033[0m\\n" >&2',
      'echo "Error: key sk-ant-abc123 was rejected" >&2',
      'echo "Error: someone@example.com is not allowed" >&2',
      'printf "Error: open \\033[4mhttps://claude.example.com/oauth?code=secret\\033[0m\\n" >&2',
      'exit 1',
    ].join('\n') })
    expect(loginFailureReason('claude', await run(loginCommand('claude', false)))).toBe('Error: login failed')
  })

  it('原因只印在 stdout 時也找得到', async () => {
    await install({ claude: 'echo "Opening browser to sign in"; echo "Login failed: network unreachable"; exit 1' })
    expect(loginFailureReason('claude', await run(loginCommand('claude', false)))).toBe('Login failed: network unreachable')
  })

  it('沒有可以顯示的原因時寫出指令與結束代碼', async () => {
    await install({ claude: 'echo "Visit https://claude.example.com/oauth"; exit 1' })
    expect(loginFailureReason('claude', await run(loginCommand('claude', false)))).toBe('"claude auth login" stopped before the login finished (exit code 1).')
  })

  it('輸出沒有提到 error 或 fail 時，不拿其中一行當原因', async () => {
    await install({ claude: 'echo "Opening browser to sign in"; echo "Goodbye" >&2; exit 2' })
    expect(loginFailureReason('claude', await run(loginCommand('claude', false)))).toBe('"claude auth login" stopped before the login finished (exit code 2).')
  })

  it('登入指令成功、之後的檢查啟動不了時，寫出是檢查啟動不了', async () => {
    let runs = 0
    const select = vi.fn(async () => {})
    const result = await loginWith({
      viaLoginShell: false,
      select,
      run: async () => {
        if (++runs > 1)
          throw new Error('no such file')
        return { exitCode: 0, stdout: '', stderr: '', timedOut: false }
      },
    }, 'codex', new AbortController().signal)

    expect(result).toEqual({ kind: 'failed', reason: 'The check could not start: no such file' })
    expect(select).not.toHaveBeenCalled()
  })

  it('工具不見了', async () => {
    expect(loginFailureReason('codex', await run(loginCommand('codex', false)))).toBe('Error: codex was not found.')
  })

  it('等待超過 10 分鐘', () => {
    expect(loginFailureReason('claude', { exitCode: null, stdout: '', stderr: '', timedOut: true })).toBe('Stopped after waiting 10 minutes for the login to finish.')
  })
})

describe('工具代號', () => {
  it('只認得清單裡的代號', () => {
    expect(['claude', 'codex'].every(isAiToolId)).toBe(true)
    expect(['gemini', 'claude; rm', '', null, undefined, 1, ['claude']].some(isAiToolId)).toBe(false)
  })

  it('清單以外的代號組不出登入指令', () => {
    expect(() => loginCommand('claude; rm' as AiToolId, true)).toThrow('Unknown AI tool')
  })
})

describe('activeAiTool', () => {
  const statuses = (claude: AiToolStatuses['claude'], codex: AiToolStatuses['codex']): AiToolStatuses => ({ claude, codex })

  it('沒選過時，只有一家登入就用那一家', () => {
    expect(activeAiTool(null, statuses(LOGGED_IN, LOGGED_OUT))).toBe('claude')
    expect(activeAiTool(null, statuses(NOT_INSTALLED, LOGGED_IN))).toBe('codex')
  })

  it('沒選過時，兩家或零家登入都不代為決定', () => {
    expect(activeAiTool(null, statuses(LOGGED_IN, LOGGED_IN))).toBeNull()
    expect(activeAiTool(null, statuses(LOGGED_OUT, NOT_INSTALLED))).toBeNull()
  })

  it('選定的那家沒登入時仍然是它', () => {
    expect(activeAiTool('claude', statuses(LOGGED_OUT, LOGGED_IN))).toBe('claude')
    expect(activeAiTool('codex', statuses(LOGGED_IN, LOGGED_OUT))).toBe('codex')
  })

  it('選定的那家沒安裝或檢查不出來時仍然是它', () => {
    expect(activeAiTool('claude', statuses(NOT_INSTALLED, LOGGED_IN))).toBe('claude')
    expect(activeAiTool('codex', statuses(LOGGED_IN, { state: 'unknown', reason: 'x' }))).toBe('codex')
  })
})

describe('讀檔用的執行方式', () => {
  const ODD = '/work/中文 a/it\'s "b" $HOME'

  it.each([
    ['claude', 'printf "%s\\n" "$@"', () => READ_LIMITS.claude.settings([ODD, '/work/b'])],
    ['codex', 'if [ "$1" = mcp ]; then echo "[]"; elif [ "$1" = sandbox ]; then exit 42; else printf "%s\\n" "$@"; fi', () => `permissions.specrun-ask=${READ_LIMITS.codex.settings([ODD, '/work/b'])}`],
  ] as const)('%s：從 zsh 登入 shell 執行時，限制原樣傳到工具', async (id, body, expected) => {
    await install({ [id]: body })
    await writeFile(path.join(home, '.zshrc'), `echo Welcome\nexport PATH="${bin}:/usr/bin:/bin"\n`)
    const command = readCommand(id, [ODD, '/work/b'], true)
    const { exitCode, stdout } = await run(command, { env: command.env })
    expect(exitCode).toBe(0)
    expect(stdout.split('\n')).toContain(expected())
  })

  const MARK = '__specrun_ai_tool__ answer'
  const event = (value: unknown) => JSON.stringify(value)
  const message = (text: string, phase?: string) => event({ type: 'item.completed', item: { type: 'agent_message', text, phase } })

  async function read(id: AiToolId, printed: string[], result: Partial<LoginRun> = {}, { signal = new AbortController().signal, realPath = async (each: string) => `/real${each}` } = {}) {
    const lines: string[] = []
    const calls: { command: AiToolCommand, timeoutMs: number, input?: string }[] = []
    const answer = await readWith({
      viaLoginShell: false,
      realPath,
      run: async (command, timeoutMs, _signal, input, onLine) => {
        calls.push({ command, timeoutMs, input })
        printed.forEach(line => onLine!(line))
        return { exitCode: 0, stdout: '', stderr: '', timedOut: false, ...result }
      },
    }, id, { folders: ['/a', '/b'], input: '問題 $skill' }, line => lines.push(line), signal)
    return { answer, lines, calls }
  }

  it('只傳出標記之後的每一行，回答取自最後的結果', async () => {
    const noise = event({ type: 'result', result: 'noise' })
    const printed = [event({ type: 'system' }), 'not json', '', event({ type: 'result', result: '回答' })]
    const { answer, lines, calls } = await read('claude', ['Welcome', noise, '', MARK, ...printed])
    expect(lines).toEqual(printed)
    expect(answer).toEqual({ kind: 'answered', text: '回答' })
    expect(calls).toEqual([{
      command: expect.objectContaining({ env: { [READ_LIMITS_VARIABLE]: READ_LIMITS.claude.settings(['/real/a', '/real/b']) } }),
      timeoutMs: 300_000,
      input: '問題 $skill',
    }])
  })

  it('codex 的中途說明不是回答', async () => {
    expect((await read('codex', [MARK, message('先找檔案', 'commentary'), message('回答', 'final_answer'), message('補充', 'commentary')])).answer).toEqual({ kind: 'answered', text: '回答' })
    expect((await read('codex', [MARK, message('先找檔案', 'commentary')])).answer).toEqual({ kind: 'failed', reason: 'Codex stopped without an answer (exit code 0).' })
    expect((await read('codex', [MARK, message('沒有 phase 的版本')])).answer).toEqual({ kind: 'answered', text: '沒有 phase 的版本' })
  })

  it.each(['claude', 'codex'] as const)('%s 真的輸出', async (id) => {
    const recorded = (await readFile(path.join(import.meta.dirname, `ask/fixtures/${id}.jsonl`), 'utf8')).trimEnd().split('\n')
    const { answer, lines } = await read(id, [MARK, ...recorded])
    expect(lines).toEqual(recorded)
    expect(answer.kind).toBe('answered')
  })

  it('沒有回答成功的原因：額度用完、逾時、印太多、工具自己的錯誤', async () => {
    const limit = event({ type: 'turn.failed', error: { message: 'You\'ve hit your usage limit.' } })
    expect((await read('codex', [MARK, limit], { exitCode: 1 })).answer).toEqual({ kind: 'failed', reason: 'You\'ve hit your usage limit.' })
    expect((await read('claude', [MARK], { exitCode: null, timedOut: true })).answer).toEqual({ kind: 'failed', reason: 'Claude Code did not finish within 5 minutes.' })
    expect((await read('claude', [MARK], { exitCode: null, truncated: true })).answer).toEqual({ kind: 'failed', reason: 'Claude Code was stopped because it printed more than 64 MB.' })
    expect((await read('claude', [], { exitCode: 1, stderr: `Error: zshrc\n${MARK}\nerror: unknown option\n` })).answer).toEqual({ kind: 'failed', reason: 'error: unknown option' })
  })

  it('停止之後不再傳出任何一行', async () => {
    const controller = new AbortController()
    const lines: string[] = []
    const answer = await readWith({
      viaLoginShell: false,
      realPath: async each => each,
      run: async (_command, _timeoutMs, _signal, _input, onLine) => {
        onLine!(MARK)
        onLine!('one')
        controller.abort()
        onLine!(event({ type: 'result', result: '晚到' }))
        return { exitCode: 0, stdout: '', stderr: '', timedOut: false }
      },
    }, 'claude', { folders: ['/a'], input: '' }, line => lines.push(line), controller.signal)
    expect(lines).toEqual(['one'])
    expect(answer).toEqual({ kind: 'cancelled' })
  })

  it('專案資料夾解不開或一開始就停止時，不執行 AI', async () => {
    const missing = await read('claude', [], {}, { realPath: () => Promise.reject(new Error('no such folder')) })
    expect(missing).toMatchObject({ answer: { kind: 'failed', reason: 'Claude Code could not start: no such folder' }, calls: [] })
    expect(await read('claude', [], {}, { signal: AbortSignal.abort() })).toMatchObject({ answer: { kind: 'cancelled' }, calls: [] })
  })
})
