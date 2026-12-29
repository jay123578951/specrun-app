import type { AiToolId } from '../../src/api/ai-tools'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { READ_LIMITS } from '../../src/api/ask/read-limits'
import { createFakeTools, isAlive, WAIT } from '../../src/api/commit/fake-tools'
import { configFilePath } from './app-config'

const RESULT = '{"type":"result","is_error":false,"result":"回答"}'

let home: string
let project: string
let tools: ReturnType<typeof createFakeTools>

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), 'ai-tools-read-')))
  project = join(home, '中文 專案/it\'s "a"')
  mkdirSync(project, { recursive: true })
  tools = createFakeTools(home)
  tools.put('.zshrc', `echo Welcome\nexport PATH="${tools.searchPath}"\n`)
  for (const [name, value] of Object.entries({ HOME: home, PATH: tools.searchPath, SHELL: '/bin/zsh', XDG_CONFIG_HOME: join(home, '.config'), CLAUDE_CONFIG_DIR: join(home, 'claude') }))
    vi.stubEnv(name, value)
  expect(homedir()).toBe(home)
  vi.resetModules()
})

afterEach(() => {
  for (const pid of [...tools.pids(), ...subprocesses()]) {
    if (isAlive(pid))
      process.kill(pid, 'SIGKILL')
  }
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true, force: true })
})

async function read(onLine: (line: string) => void = () => {}, { id = 'claude' as AiToolId, input = '問題', folders = [project], signal = new AbortController().signal } = {}) {
  const { readWithAiTool } = await import('./ai-tools')
  return readWithAiTool(id, { folders, input }, onLine, signal)
}

function subprocesses(): number[] {
  return tools.read('subprocesses').split('\n').filter(Boolean).map(Number)
}

const WITH_SUBPROCESS = 'sleep 30 >/dev/null 2>&1 & echo $! >> "$HOME/subprocesses"; echo $$ >> "$HOME/pids"; wait'

const CODEX_DONE = '{"type":"item.completed","item":{"type":"agent_message","text":"回答","phase":"final_answer"}}'

function waitForPid(): Promise<number> {
  return vi.waitFor(() => {
    expect(tools.pids()).toHaveLength(1)
    return tools.pids()[0]!
  }, { timeout: 8_000 })
}

describe('網頁版讀專案的檔案', () => {
  it('在空的資料夾執行，限制用解開 symlink 的路徑，內容從 stdin 傳', async () => {
    tools.claude(`ls -A > "$HOME/listed"; ${tools.print('out', `${RESULT}\n`)}`)
    const link = join(home, 'link')
    symlinkSync(project, link)
    expect(await read(undefined, { folders: [link] })).toEqual({ kind: 'answered', text: '回答' })
    const args = tools.args()
    expect(args[args.indexOf('--settings') + 1]).toBe(READ_LIMITS.claude.settings([project]))
    expect(tools.read('cwd').trim()).toBe(join(dirname(configFilePath()), 'ask/empty'))
    expect(tools.read('listed')).toBe('')
    expect(tools.read('input')).toBe('問題')
  }, 15_000)

  it('執行中就收到每一行，很長的中文沒有切斷，最後一行沒有換行也收到', async () => {
    const long = '中文內容'.repeat(17_000)
    tools.claude(`echo first; while [ ! -f "$HOME/go" ]; do sleep 0.05; done; ${tools.print('out', `${long}\n\n${RESULT}`)}`)
    const lines: string[] = []
    expect(await read((line) => {
      lines.push(line)
      if (line === 'first')
        tools.put('go', '')
    })).toEqual({ kind: 'answered', text: '回答' })
    expect(lines).toEqual(['first', long, '', RESULT])
  }, 15_000)

  it('停止後沒有留下行程', async () => {
    tools.claude(WAIT)
    const controller = new AbortController()
    const result = read(undefined, { signal: controller.signal })
    const pid = await waitForPid()
    controller.abort()
    expect(await result).toEqual({ kind: 'cancelled' })
    expect(isAlive(pid)).toBe(false)
  }, 15_000)

  it('超過 5 分鐘時停掉並寫出原因', async () => {
    tools.claude(WAIT)
    const realSetTimeout = globalThis.setTimeout
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const result = read()
      const pid = await waitForPid()
      await vi.advanceTimersByTimeAsync(4 * 60_000)
      await new Promise(resolve => realSetTimeout(resolve, 300))
      expect(isAlive(pid)).toBe(true)
      await vi.advanceTimersByTimeAsync(60_000)
      expect(await result).toEqual({ kind: 'failed', reason: 'Claude Code did not finish within 5 minutes.' })
      expect(isAlive(pid)).toBe(false)
    }
    finally {
      vi.useRealTimers()
    }
  }, 15_000)

  it('印超過 64 MB 時停掉並寫出原因', async () => {
    tools.claude(`echo $$ >> "$HOME/pids"; head -c 67108864 /dev/zero; echo; ${WAIT}`)
    expect(await read()).toEqual({ kind: 'failed', reason: 'Claude Code was stopped because it printed more than 64 MB.' })
    expect(tools.pids().filter(isAlive)).toEqual([])
  }, 15_000)

  it('專案資料夾不存在時不執行 AI', async () => {
    tools.claude(tools.print('out', `${RESULT}\n`))
    expect(await read(undefined, { folders: [project, join(home, 'gone')] })).toMatchObject({ kind: 'failed', reason: expect.stringContaining('gone') })
    expect(tools.args()).toEqual([])
  }, 15_000)

  it('多行加起來超過 64 MB 時也停掉', async () => {
    tools.claude(`echo $$ >> "$HOME/pids"; head -c 1048575 /dev/zero > "$HOME/mb"; echo >> "$HOME/mb"; i=0; while [ $i -lt 65 ]; do cat "$HOME/mb"; i=$((i+1)); done; ${WAIT}`)
    let received = 0
    expect(await read(line => received += line.length + 1)).toEqual({ kind: 'failed', reason: 'Claude Code was stopped because it printed more than 64 MB.' })
    expect(received).toBeLessThanOrEqual(64 * 1024 * 1024)
    expect(tools.pids().filter(isAlive)).toEqual([])
  }, 15_000)

  it('背景程式開著輸出時，沒有換行的最後一行仍然在結果之前收到', async () => {
    tools.claude(`sleep 5 & echo $! >> "$HOME/subprocesses"; ${tools.print('out', RESULT)}`)
    const lines: string[] = []
    expect(await read(line => lines.push(line))).toEqual({ kind: 'answered', text: '回答' })
    expect(lines).toEqual([RESULT])
  }, 15_000)

  it.each(['claude', 'codex'] as const)('%s：開頭是特殊符號的問題從 stdin 交出，不出現在參數裡', async (id) => {
    const input = '-x --help @/etc/hosts $skill "雙" \'單\' `id` $(id)\n第二行'
    tools[id](tools.print('out', `${id === 'claude' ? RESULT : CODEX_DONE}\n`))
    expect(await read(undefined, { id, input })).toEqual({ kind: 'answered', text: '回答' })
    expect(tools.read('input')).toBe(id === 'claude' ? input : input.replace('$skill', '$\u200Bskill'))
    expect(tools.read('args')).not.toMatch(/@\/etc\/hosts|第二行|\$skill|--help/)
    if (id === 'claude')
      expect(tools.read('env')).toContain('CLAUDE_CODE_DISABLE_ATTACHMENTS=1\n')
    else
      expect(tools.args().at(-1)).toBe('-')
  }, 15_000)

  it('codex 讀不出 MCP 清單時限制套不上，不執行 AI', async () => {
    tools.codex(tools.print('out', `${CODEX_DONE}\n`), 'echo "Error: broken config" >&2; exit 1')
    expect(await read(undefined, { id: 'codex' })).toEqual({ kind: 'failed', reason: 'Error: broken config' })
    expect(tools.args()).toEqual([])
  }, 15_000)

  const RUN_CHECK = 'while [ "$1" != -- ]; do shift; done; shift; exec "$@"'

  it('codex 的檢查讀不到暫存檔時才執行 AI，檢查與執行用同一份限制，暫存檔刪掉', async () => {
    tools.codex(tools.print('out', `${CODEX_DONE}\n`), undefined, `for last; do :; done; chmod 000 "$last"; ${RUN_CHECK}`)
    expect(await read(undefined, { id: 'codex' })).toEqual({ kind: 'answered', text: '回答' })
    const permissions = `permissions.specrun-ask=${READ_LIMITS.codex.settings([project])}`
    expect(tools.args()).toContain(permissions)
    expect(tools.read('sandbox-args').split('\n')).toEqual(expect.arrayContaining(['default_permissions="specrun-ask"', permissions]))
    expect(tools.read('probe').trim()).not.toBe('')
    expect(existsSync(tools.read('probe').trim())).toBe(false)
  }, 15_000)

  it.each([
    ['讀得到暫存檔', RUN_CHECK],
    ['檢查回 0', 'exit 0'],
    ['檢查回 1', 'exit 1'],
    ['沒有 sandbox 指令', 'echo "error: unrecognized subcommand" >&2; exit 2'],
    ['沙箱裡的指令不存在', 'exit 127'],
  ])('codex %s時不執行 AI，寫出原因', async (_, sandbox) => {
    tools.codex(tools.print('out', `${CODEX_DONE}\n`), undefined, sandbox)
    expect(await read(undefined, { id: 'codex' })).toEqual({ kind: 'failed', reason: 'Error: the reading limits could not be applied in Codex.' })
    expect(tools.args()).toEqual([])
    expect(tools.read('probe').trim()).not.toBe('')
    expect(existsSync(tools.read('probe').trim())).toBe(false)
  }, 15_000)

  it('codex 檢查途中停止：沒有執行 AI，暫存檔刪掉，沒有留下行程', async () => {
    tools.codex(tools.print('out', `${CODEX_DONE}\n`), undefined, WAIT)
    const controller = new AbortController()
    const result = read(undefined, { id: 'codex', signal: controller.signal })
    const pid = await waitForPid()
    const probe = tools.read('probe').trim()
    expect(existsSync(probe)).toBe(true)
    controller.abort()
    expect(await result).toEqual({ kind: 'cancelled' })
    await vi.waitFor(() => expect(isAlive(pid)).toBe(false))
    await vi.waitFor(() => expect(existsSync(probe)).toBe(false))
    expect(tools.args()).toEqual([])
  }, 15_000)

  it('codex 還在讀 MCP 清單時停止，沒有留下行程', async () => {
    tools.codex(tools.print('out', `${CODEX_DONE}\n`), WAIT)
    const controller = new AbortController()
    const result = read(undefined, { id: 'codex', signal: controller.signal })
    const pid = await waitForPid()
    controller.abort()
    expect(await result).toEqual({ kind: 'cancelled' })
    await vi.waitFor(() => expect(isAlive(pid)).toBe(false))
    expect(tools.args()).toEqual([])
  }, 15_000)

  it.each(['claude', 'codex'] as const)('%s：停止後，AI 工具啟動的子行程也不在', async (id) => {
    tools[id](WITH_SUBPROCESS)
    const controller = new AbortController()
    const result = read(undefined, { id, signal: controller.signal })
    await waitForPid()
    controller.abort()
    expect(await result).toEqual({ kind: 'cancelled' })
    await vi.waitFor(() => expect(subprocesses().filter(isAlive)).toEqual([]))
  }, 15_000)

  it.each(['claude', 'codex'] as const)('%s：超過 5 分鐘後，AI 工具啟動的子行程也不在', async (id) => {
    tools[id](WITH_SUBPROCESS)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const result = read(undefined, { id })
      await waitForPid()
      await vi.advanceTimersByTimeAsync(5 * 60_000)
      expect(await result).toMatchObject({ kind: 'failed', reason: expect.stringContaining('within 5 minutes') })
    }
    finally {
      vi.useRealTimers()
    }
    await vi.waitFor(() => expect(subprocesses().filter(isAlive)).toEqual([]))
  }, 15_000)
})
