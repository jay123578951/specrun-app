import type { AiToolCommand, AiToolId, LoginRun } from './ai-tools'
import type { TerminalHost, TerminalId, TerminalPrograms } from './terminals'
import { execFile, spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ZERO_WIDTH_SPACE } from './ai-tools'
import { listTerminalsWith, openListedProjectWith, openTerminalWith } from './terminals'

let root: string
let home: string
let temp: string
let project: string
let programs: TerminalPrograms

beforeEach(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'terminals-')))
  home = path.join(root, 'home')
  temp = path.join(root, 'tmp dir')
  project = path.join(root, '專案 it\'s 測試 $HOME')
  for (const folder of [home, temp, project, path.join(home, 'bin')])
    await mkdir(folder)
  await writeFile(path.join(home, '.zshrc'), `export PATH="${path.join(home, 'bin')}:/usr/bin:/bin"\n`)
  programs = { open: path.join(root, 'open'), osascript: path.join(root, 'osascript') }
  await script(programs.open, `${record('open')}
env > ${sh(log('env'))}
if [ "$3" ]; then
  stat -f '%Lp %N' "$(dirname "$3")" "$(dirname "$3")"/* > ${sh(log('modes'))}
  echo ${sh(`pwd > ${sh(log('shell-cwd'))}`)} | /bin/sh "$3" > ${sh(log('screen'))} 2>&1
fi`)
  await script(programs.osascript, record('osascript'))
})

afterEach(async () => {
  if (existsSync(log('pid')))
    stop(Number(readFileSync(log('pid'), 'utf8')))
  await rm(root, { recursive: true, force: true })
})

function stop(pid: number) {
  try {
    process.kill(pid, 'SIGKILL')
  }
  catch {}
}

const hang = () => `echo $$ > ${sh(log('pid'))}; exec sleep 30`

async function expectStopped() {
  const pid = Number(await read('pid'))
  expect(pid).toBeGreaterThan(1)
  await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow('ESRCH'))
  await rm(log('pid'))
}

function sh(text: string): string {
  return `'${text.replaceAll('\'', '\'\\\'\'')}'`
}

function log(name: string): string {
  return path.join(root, `${name}.log`)
}

function record(name: string): string {
  return `for each in "$@"; do printf '%s\\n' "$each"; done >> ${sh(log(name))}`
}

async function script(file: string, body: string) {
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, `#!/bin/sh\n${body}\n`)
  await chmod(file, 0o755)
}

function read(name: string): Promise<string> {
  return readFile(log(name), 'utf8')
}

async function installAi(...ids: AiToolId[]) {
  for (const id of ids) {
    await script(path.join(home, 'bin', id), `echo ${id} > ${sh(log('tool'))}
printf %s "$1" > ${sh(log('first-argument'))}
printf %s "$2" > ${sh(log('received'))}
pwd > ${sh(log('cwd'))}
ls ${sh(temp)} > ${sh(log('temp-at-start'))}`)
  }
}

function host(env: Record<string, string> = {}): TerminalHost {
  return {
    run: ({ program, args }: AiToolCommand, timeoutMs, _signal, input) => new Promise<LoginRun>((resolve) => {
      const child = execFile(program, args, {
        timeout: timeoutMs,
        maxBuffer: 4 * 1024 * 1024,
        env: { HOME: home, SHELL: '/bin/zsh', TMPDIR: temp, PATH: '/usr/bin:/bin', ...env },
      }, (error, stdout, stderr) => {
        resolve({ exitCode: child.exitCode, stdout, stderr, timedOut: Boolean(error?.killed) })
      })
      child.stdin!.end(input)
    }),
  }
}

function open(terminal: TerminalId = 'terminal', { tool = 'claude' as AiToolId, text = 'hello', env = {} } = {}) {
  return openTerminalWith(host(env), { terminal, tool, project, text }, programs)
}

const SPECIAL = '-n 開頭 "雙" \'單\' $(touch pwned) `touch pwned` \\n \\\\ $HOME %s\n第二行\nEOF\nRUN\nOPEN'

describe('列出哪些終端機', () => {
  const ALL = ['com.superlogical.rex', 'com.mitchellh.ghostty', 'com.googlecode.iterm2', 'com.apple.Terminal']

  async function osascriptPrints(body: string) {
    await script(programs.osascript, `${record('osascript')}\n${body}`)
  }

  it('全部有裝時照固定的順序列出', async () => {
    await osascriptPrints(`printf '%s\\n' ${[...ALL].reverse().join(' ')}`)
    await expect(listTerminalsWith(host(), true, programs)).resolves.toEqual(['rex', 'ghostty', 'iterm', 'terminal'])
    const args = await read('osascript')
    expect(args.startsWith('-l\nJavaScript\n-e\n')).toBe(true)
    expect(args.endsWith(`${ALL.join('\n')}\n`)).toBe(true)
  })

  it('只有 Terminal', async () => {
    await osascriptPrints('echo com.apple.Terminal')
    await expect(listTerminalsWith(host(), true, programs)).resolves.toEqual(['terminal'])
  })

  it('查詢失敗時只列 Terminal', async () => {
    await osascriptPrints('echo com.superlogical.rex; exit 1')
    await expect(listTerminalsWith(host(), true, programs)).resolves.toEqual(['terminal'])
    await expect(listTerminalsWith({ run: () => Promise.reject(new Error('no shell')) }, true, programs)).resolves.toEqual(['terminal'])
  })

  it('超過 2 秒沒有結果時只列 Terminal', async () => {
    await osascriptPrints(`echo com.superlogical.rex; ${hang()}`)
    const started = Date.now()
    await expect(listTerminalsWith(host(), true, programs)).resolves.toEqual(['terminal'])
    expect(Date.now() - started).toBeLessThan(4_500)
    await expectStopped()
  })

  it('不是 macOS 時沒有任何終端機，也不執行指令', async () => {
    await expect(listTerminalsWith(host(), false, programs)).resolves.toEqual([])
    await expect(read('osascript')).rejects.toThrow()
  })
})

describe('打開終端機', () => {
  it.each(['claude', 'codex'] as const)('%s 收到原樣的內容，在專案資料夾開始，結束後停在那裡', async (tool) => {
    await installAi('claude', 'codex')
    await expect(open('terminal', { tool, text: SPECIAL })).resolves.toEqual({ ok: true })
    expect(await read('tool')).toBe(`${tool}\n`)
    expect(await read('first-argument')).toBe('--')
    expect(await read('received')).toBe(tool === 'codex' ? SPECIAL.replace('$HOME', () => `$${ZERO_WIDTH_SPACE}HOME`) : SPECIAL)
    expect(await read('cwd')).toBe(`${project}\n`)
    expect(await read('shell-cwd')).toBe(`${project}\n`)
    expect(await readdir(project)).toEqual([])
    expect((await read('open')).split('\n').slice(0, 2)).toEqual(['-b', 'com.apple.Terminal'])
  })

  it('codex 收到的 `$名稱` 不會被當成 skill', async () => {
    await installAi('codex')
    await open('terminal', { tool: 'codex', text: '用 $deploy 與 $(date)' })
    expect(await read('received')).toBe(`用 $${ZERO_WIDTH_SPACE}deploy 與 $(date)`)
  })

  it('帶得過去 200 KB 以上的中文', async () => {
    await installAi('claude')
    const text = '中文內容'.repeat(20_000)
    await expect(open('terminal', { text })).resolves.toEqual({ ok: true })
    expect(await read('received')).toBe(text)
  })

  it('暫存的檔案只有自己讀得到，AI 工具開始時已經刪掉', async () => {
    await installAi('claude')
    await open()
    const modes = (await read('modes')).trim().split('\n').map(line => `${line.split(' ')[0]} ${path.basename(line)}`)
    expect(modes.slice(1)).toEqual(['700 open.command', '600 prompt', '600 run'])
    expect(modes[0]).toMatch(/^700 specrun-handoff\./)
    expect(await read('temp-at-start')).toBe('')
    expect(await readdir(temp)).toEqual([])
  })

  it('清掉一小時以前留下的，不刪剛建立的與別的程式的', async () => {
    const hoursAgo = new Date(Date.now() - 2 * 60 * 60_000)
    for (const name of ['specrun-handoff.old', 'specrun-handoff.new', 'other.old']) {
      await mkdir(path.join(temp, name))
      await writeFile(path.join(temp, name, 'prompt'), 'x')
      if (name.endsWith('.old'))
        await utimes(path.join(temp, name), hoursAgo, hoursAgo)
    }
    await installAi('claude')
    await open()
    expect((await readdir(temp)).sort()).toEqual(['other.old', 'specrun-handoff.new'])
  })

  it('啟動者多出來的環境變數沒有帶進去', async () => {
    await installAi('claude')
    await open('terminal', { env: { CLAUDECODE: '1', REX_BLOCK: 'block:1', SSH_AUTH_SOCK: '/tmp/agent', PATH: `${home}:/usr/bin:/bin` } })
    const env = Object.fromEntries((await read('env')).trim().split('\n').map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]))
    // `PWD`、`SHLVL`、`_` 與 `OLDPWD` 是假的 `open` 本身這個 `/bin/sh` 加的
    expect(Object.keys(env).filter(name => !['PWD', 'SHLVL', '_', 'OLDPWD'].includes(name)).sort())
      .toEqual(['HOME', 'LOGNAME', 'PATH', 'SHELL', 'SSH_AUTH_SOCK', 'TMPDIR', 'USER'])
    expect(env.PATH).toBe('/usr/bin:/bin:/usr/sbin:/sbin')
  })

  it.each([
    ['claude', 'Claude Code', 'curl -fsSL https://claude.ai/install.sh | bash'],
    ['codex', 'Codex', 'curl -fsSL https://chatgpt.com/codex/install.sh | sh'],
  ] as const)('找不到 %s 時在終端機裡寫明，停在專案資料夾', async (tool, name, install) => {
    await expect(open('terminal', { tool })).resolves.toEqual({ ok: true })
    expect(await read('screen')).toContain(`${name} was not found.\n${install}\n`)
    expect(await read('shell-cwd')).toBe(`${project}\n`)
  })

  it('打開失敗時回傳原因並刪掉暫存的檔案', async () => {
    await script(programs.open, 'echo "Error: unable to find application" >&2; exit 1')
    await expect(open()).resolves.toEqual({ ok: false, reason: 'Terminal could not be opened: unable to find application' })
    expect(await readdir(temp)).toEqual([])
  })

  it('逾時時回傳原因', async () => {
    const timedOut: TerminalHost = { run: async () => ({ exitCode: null, stdout: '', stderr: '', timedOut: true }) }
    await expect(openTerminalWith(timedOut, { terminal: 'iterm', tool: 'claude', project, text: 'x' }, programs))
      .resolves
      .toEqual({ ok: false, reason: 'iTerm did not open within 60 seconds.' })
  })

  it.each([
    ['ghostty', 'Ghostty', 'com.mitchellh.ghostty'],
    ['iterm', 'iTerm', 'com.googlecode.iterm2'],
  ] as const)('%s 用 AppleScript 打開，檔案與專案的位置當成參數傳入', async (terminal, name, bundleId) => {
    await expect(open(terminal)).resolves.toEqual({ ok: true })
    const args = await read('osascript')
    expect(args.startsWith('-e\non run argv\n')).toBe(true)
    expect(args).toContain(`application id "${bundleId}"`)
    expect(args).toMatch(/end run\n.*\/specrun-handoff\.\w+\/open\.command\n/)
    expect(args.endsWith(`/open.command\n${project}\n`)).toBe(true)
    expect(args).not.toContain('hello')
    expect(await readdir(temp)).toHaveLength(1)

    await script(programs.osascript, `echo "0:1: execution error: Not authorized to send Apple events to ${name}. (-1743)" >&2; exit 1`)
    await expect(open(terminal)).resolves.toEqual({
      ok: false,
      reason: `macOS did not allow Specrun to control ${name}. Turn it on in System Settings › Privacy & Security › Automation.`,
    })
  })
})

describe('打開 Rex', () => {
  const fixed = () => path.join(home, 'Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex')

  async function installRex(sessions: string[], { attached = '', failure = '', file = fixed() } = {}) {
    await script(file, `${record('rex')}
case "$1" in
  ls) printf '%s' ${sh(sessions.map(id => `${id}\n`).join(''))} ;;
  client) [ "$4" = ${sh(attached)} ] && echo client:1; exit 0 ;;
  *) ${failure ? `echo ${sh(failure)} >&2; exit 3` : ':'} ;;
esac`)
  }

  async function rexCalls(): Promise<string> {
    return (await read('rex')).replace(/^.*\/specrun-handoff\.\w+\/open\.command$/gm, 'OPEN')
  }

  const started = (...args: string[]) => `${[...args, '-c', project, '--shell=none', '--', '/bin/sh', 'OPEN'].join('\n')}\n`

  it('沒有 session 時用 `rex new`，之後把 Rex 移到最前面', async () => {
    await installRex([])
    await expect(open('rex')).resolves.toEqual({ ok: true })
    expect(await rexCalls()).toBe(`ls\n-q\n--short=false\n${started('new')}`)
    expect(await read('open')).toBe('-b\ncom.superlogical.rex\n')
  })

  it('一個 session 時指定它', async () => {
    await installRex(['session:one'])
    await open('rex')
    expect(await rexCalls()).toContain(started('run', '-s', 'session:one'))
  })

  it.each([
    ['選 App 正在顯示的那一個', 'session:two', 'session:two'],
    ['都沒有 App 時選第一個', '', 'session:one'],
  ])('兩個 session 時%s', async (_, attached, chosen) => {
    await installRex(['session:one', 'session:two'], { attached })
    await open('rex')
    expect(await rexCalls()).toContain(started('run', '-s', chosen))
  })

  it('rex 回報錯誤時回傳原因，不移動視窗，暫存的檔案刪掉', async () => {
    await installRex(['session:one'], { failure: 'Error: session target default not found' })
    await expect(open('rex')).resolves.toEqual({ ok: false, reason: 'Rex could not be opened: session target default not found' })
    await expect(read('open')).rejects.toThrow()
    expect(await readdir(temp)).toEqual([])
  })

  it('固定的位置沒有 rex 時，用登入 shell 找到的那一個', async () => {
    await installRex([], { file: path.join(home, 'bin', 'rex') })
    await expect(open('rex')).resolves.toEqual({ ok: true })
    expect(await rexCalls()).toContain(started('new'))
  })

  it('兩個地方都沒有 rex 時寫出原因', async () => {
    const shell = path.join(root, 'shell')
    await script(shell, 'exit 1')
    await expect(open('rex', { env: { SHELL: shell } })).resolves.toEqual({ ok: false, reason: 'Rex could not be opened: the rex command was not found.' })
    expect(await readdir(temp)).toEqual([])
  })
})

describe('列出哪些終端機：有裝的才列，每次重新查', () => {
  async function installed(...ids: string[]) {
    await script(programs.osascript, ids.length ? `printf '%s\\n' ${ids.join(' ')}` : ':')
  }

  it('沒裝的不列，裝好後下一次查詢就列出，查詢不打開任何 App', async () => {
    await installed('com.superlogical.rex', 'com.apple.Terminal')
    await expect(listTerminalsWith(host(), true, programs)).resolves.toEqual(['rex', 'terminal'])
    await installed('com.superlogical.rex', 'com.mitchellh.ghostty', 'com.apple.Terminal')
    await expect(listTerminalsWith(host(), true, programs)).resolves.toEqual(['rex', 'ghostty', 'terminal'])
    await expect(read('open')).rejects.toThrow()
  })

  it('查詢成功但一個都沒回時列 Terminal', async () => {
    await installed()
    await expect(listTerminalsWith(host(), true, programs)).resolves.toEqual(['terminal'])
  })
})

describe('每個終端機交出去的檔案都能跑完', () => {
  const TERMINAL_IDS = ['rex', 'ghostty', 'iterm', 'terminal'] as const
  const rexPath = () => path.join(home, 'Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex')
  const RUN_COMMAND_FILE = 'for each in "$@"; do case "$each" in */open.command) echo "$each" > COMMAND ;; esac; done'

  async function fakeTerminals() {
    const command = sh(log('command'))
    const remember = RUN_COMMAND_FILE.replace('COMMAND', () => command)
    const dumpEnv = (name: string) => `env > ${sh(log(`env-${name}`))}`
    await script(rexPath(), `${dumpEnv('rex')}\n${remember}`)
    await script(programs.osascript, `${dumpEnv('osascript')}\n${remember}`)
    await script(programs.open, `${dumpEnv('open')}\n${remember}`)
  }

  async function runCommandFile() {
    const file = (await read('command')).trimEnd()
    const [opener, content] = [await readFile(file, 'utf8'), await readFile(path.join(path.dirname(file), 'run'), 'utf8')]
    await new Promise<void>((resolve) => {
      const child = execFile('/bin/sh', [file], { env: { HOME: home, SHELL: '/bin/zsh', TMPDIR: temp, PATH: '/usr/bin:/bin' } }, () => resolve())
      child.stdin!.end(`pwd > ${sh(log('shell-cwd'))}\n`)
    })
    return opener + content
  }

  it.each(TERMINAL_IDS)('%s：AI 收到原樣的內容，內容不在指令與寫出的指令檔裡', async (terminal) => {
    await fakeTerminals()
    await installAi('claude')
    const commands: string[] = []
    const recording: TerminalHost = {
      run: (command, timeoutMs, signal, input) => {
        commands.push(command.args.join('\n'))
        return host().run(command, timeoutMs, signal, input)
      },
    }
    const text = `${SPECIAL}\n私密標記`
    await expect(openTerminalWith(recording, { terminal, tool: 'claude', project, text }, programs)).resolves.toEqual({ ok: true })
    expect(await runCommandFile()).not.toContain('私密標記')
    expect(commands.join('\n')).not.toContain('私密標記')
    expect(await read('received')).toBe(text)
    expect(await read('cwd')).toBe(`${project}\n`)
    expect(await read('shell-cwd')).toBe(`${project}\n`)
    expect(await read('temp-at-start')).toBe('')
  })

  it.each([
    ['rex', ['rex', 'open']],
    ['ghostty', ['osascript']],
    ['iterm', ['osascript']],
    ['terminal', ['open']],
  ] as const)('%s：執行的每個程式都沒有收到多餘的環境變數', async (terminal, called) => {
    await fakeTerminals()
    await open(terminal, { env: { CLAUDECODE: '1', REX_BLOCK: 'block:1', LANG: 'zh_TW.UTF-8', PATH: `${home}:/usr/bin:/bin` } })
    for (const name of called) {
      const names = (await read(`env-${name}`)).trim().split('\n').map(line => line.slice(0, line.indexOf('=')))
      expect(names.filter(each => !['PWD', 'SHLVL', '_', 'OLDPWD'].includes(each)).sort())
        .toEqual(['HOME', 'LOGNAME', 'PATH', 'SHELL', 'TMPDIR', 'USER'])
    }
  })

  it('偵測時執行的 `osascript` 沒有收到多餘的環境變數', async () => {
    await script(programs.osascript, `env > ${sh(log('env-detect'))}`)
    await listTerminalsWith(host({ CLAUDECODE: '1', REX_BLOCK: 'block:1' }), true, programs)
    const env = await read('env-detect')
    expect(env).toContain(`HOME=${home}\n`)
    expect(env).not.toMatch(/CLAUDECODE|REX_BLOCK/)
  })

  it('512 KB 的內容完整交給 AI', async () => {
    await installAi('claude')
    const text = 'a'.repeat(512 * 1024)
    await expect(open('terminal', { text })).resolves.toEqual({ ok: true })
    expect((await read('received')).length).toBe(text.length)
  })

  it('暫存資料夾的位置含單引號與 `$` 時照樣能跑', async () => {
    temp = path.join(root, 'it\'s $HOME tmp')
    await mkdir(temp)
    await installAi('claude')
    await expect(open()).resolves.toEqual({ ok: true })
    expect(await read('received')).toBe('hello')
    expect(await readdir(temp)).toEqual([])
  })

  it('登入 shell 是 bash 時照樣找得到 AI 工具', async () => {
    await writeFile(path.join(home, '.bash_profile'), `export PATH="${path.join(home, 'bin')}:/usr/bin:/bin"\n`)
    await fakeTerminals()
    await installAi('claude')
    await open('ghostty', { env: { SHELL: '/bin/bash' } })
    const file = (await read('command')).trimEnd()
    await new Promise<void>((resolve) => {
      const child = execFile('/bin/sh', [file], { env: { HOME: home, SHELL: '/bin/bash', TMPDIR: temp, PATH: '/usr/bin:/bin' } }, () => resolve())
      child.stdin!.end()
    })
    expect(await read('received')).toBe('hello')
  })
})

describe('打不開時的原因與清理', () => {
  it.each(['ghostty', 'iterm'] as const)('%s 回報其他錯誤時照印出的原因回傳，暫存的檔案刪掉', async (terminal) => {
    await script(programs.osascript, 'echo "0:9: execution error: window missing (-1728)" >&2; exit 1')
    await expect(open(terminal)).resolves.toEqual({ ok: false, reason: `${terminal === 'ghostty' ? 'Ghostty' : 'iTerm'} could not be opened: 0:9: execution error: window missing (-1728)` })
    expect(await readdir(temp)).toEqual([])
  })

  it.each(['ls', 'new'])('`rex %s` 失敗時回傳原因，不移動視窗，暫存的檔案刪掉', async (failing) => {
    await script(path.join(home, 'Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex'), `[ "$1" = ${failing} ] && { echo "Error: ${failing} broke" >&2; exit 2; }; :`)
    await expect(open('rex')).resolves.toEqual({ ok: false, reason: `Rex could not be opened: ${failing} broke` })
    await expect(read('open')).rejects.toThrow()
    expect(await readdir(temp)).toEqual([])
  })

  it('沒有印任何訊息時寫出結束代碼', async () => {
    await script(programs.open, 'exit 7')
    await expect(open()).resolves.toEqual({ ok: false, reason: 'Terminal could not be opened (exit code 7).' })
  })

  it('指令本身執行不起來時回傳原因', async () => {
    const broken: TerminalHost = { run: () => Promise.reject(new Error('spawn failed')) }
    await expect(openTerminalWith(broken, { terminal: 'ghostty', tool: 'claude', project, text: 'x' }, programs))
      .resolves
      .toEqual({ ok: false, reason: 'Ghostty could not be opened: spawn failed' })
  })
})

describe('打開前的檢查', () => {
  const LIMIT = 512 * 1024

  async function check(value: Record<string, unknown>, { listed = ['/w/ds'], isFolder = true, timedOut = false } = {}) {
    const inputs: (string | undefined)[] = []
    const result = await openListedProjectWith({
      listed: async () => listed,
      isFolder: async () => isFolder,
      run: async (_command, _timeoutMs, _signal, input) => {
        inputs.push(input)
        return { exitCode: timedOut ? null : 0, stdout: '', stderr: '', timedOut }
      },
    }, { terminal: 'rex', tool: 'claude', project: '/w/ds', text: 'hello', ...value }, programs)
    return { result, inputs }
  }

  it('通過時把內容交給打開的指令', async () => {
    await expect(check({})).resolves.toEqual({ result: { ok: true }, inputs: ['hello'] })
  })

  it.each([
    ['不在名單的終端機', { terminal: 'kitty' }],
    ['不在名單的工具', { tool: 'gemini' }],
    ['專案不是文字', { project: 1 }],
    ['沒有內容', { text: '' }],
  ])('%s時不執行任何指令', async (_, value) => {
    await expect(check(value)).resolves.toEqual({ result: { ok: false, reason: 'The request is not valid.' }, inputs: [] })
  })

  it('不在清單的專案', async () => {
    await expect(check({}, { listed: ['/w/ui'] })).resolves.toEqual({ result: { ok: false, reason: 'ds is no longer in the project list.' }, inputs: [] })
  })

  it('資料夾不存在', async () => {
    await expect(check({}, { isFolder: false })).resolves.toEqual({ result: { ok: false, reason: 'Could not find or open the folder of ds.' }, inputs: [] })
  })

  it.each([
    ['claude', 'a'.repeat(LIMIT), true],
    ['claude', 'a'.repeat(LIMIT + 1), false],
    ['claude', `${'中'.repeat(Math.floor(LIMIT / 3))}ab`, true],
    ['claude', '中'.repeat(Math.floor(LIMIT / 3) + 1), false],
    ['codex', `${'a'.repeat(LIMIT - 5)}$x`, true],
    ['codex', `${'a'.repeat(LIMIT - 2)}$x`, false],
  ])('%s 的內容以 UTF-8 位元組數算，剛好 512 KB 可以，超過不行（%#）', async (tool, text, ok) => {
    const { result, inputs } = await check({ tool, text })
    expect(result.ok).toBe(ok)
    expect(inputs).toHaveLength(ok ? 1 : 0)
    if (!result.ok)
      expect(result.reason).toBe('This is longer than 512 KB, too long to open in a terminal.')
  })

  it('逾時', async () => {
    const { result } = await check({}, { timedOut: true })
    expect(result).toEqual({ ok: false, reason: 'Rex did not open within 60 seconds.' })
  })
})

const REX = 'Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex'

describe('逾時時停掉正在跑的程式，暫存的檔案不留下', () => {
  function timingOutHost(env: Record<string, string>): TerminalHost {
    return {
      run: ({ program, args }, _timeoutMs, _signal, input) => new Promise<LoginRun>((resolve) => {
        let timedOut = false
        let poll: ReturnType<typeof setInterval> | undefined
        const child = execFile(program, args, {
          timeout: 4_000,
          env: { HOME: home, SHELL: '/bin/zsh', TMPDIR: temp, PATH: '/usr/bin:/bin', ...env },
        }, (_error, stdout, stderr) => {
          clearInterval(poll)
          resolve({ exitCode: child.exitCode, stdout, stderr, timedOut })
        })
        poll = setInterval(() => {
          if (!existsSync(log('pid')) || !readFileSync(log('pid'), 'utf8').endsWith('\n'))
            return
          clearInterval(poll)
          setTimeout(() => {
            timedOut = true
            child.kill('SIGTERM')
          }, 100)
        }, 10)
        // 沒被停掉的子行程會一直開著 pipe，`execFile` 要等它關閉才回呼
        child.on('exit', () => setTimeout(() => {
          child.stdout!.destroy()
          child.stderr!.destroy()
        }, 500).unref())
        child.stdin!.end(input)
      }),
    }
  }

  async function timesOut(terminal: TerminalId, name: string, env: Record<string, string> = {}) {
    await expect(openTerminalWith(timingOutHost(env), { terminal, tool: 'claude', project, text: 'hello' }, programs))
      .resolves
      .toEqual({ ok: false, reason: `${name} did not open within 60 seconds.` })
    await expectStopped()
    expect(await readdir(temp)).toEqual([])
  }

  it.each([
    ['ghostty', 'Ghostty', 'osascript'],
    ['iterm', 'iTerm', 'osascript'],
    ['terminal', 'Terminal', 'open'],
  ] as const)('%s', async (terminal, name, program) => {
    await script(programs[program], hang())
    await timesOut(terminal, name)
  })

  it('rex：找指令時的登入 shell', async () => {
    const shell = path.join(root, 'shell')
    await script(shell, hang())
    await timesOut('rex', 'Rex', { SHELL: shell })
  })

  it.each([
    ['ls', 'ls', ''],
    ['client ls', 'client', 'session:one'],
    ['new', 'new', ''],
    ['run', 'run', 'session:one'],
  ])('rex %s', async (_, hanging, session) => {
    await script(path.join(home, REX), `case "$1" in
  ${hanging}) ${hang()} ;;
  ls) printf '%s' ${sh(session)} ;;
esac`)
    await timesOut('rex', 'Rex')
  })

  it('rex：最後把 Rex 移到最前面的 `open -b`', async () => {
    await script(path.join(home, REX), ':')
    await script(programs.open, hang())
    await timesOut('rex', 'Rex')
  })
})

describe('打開 Rex：分頁開好之後', () => {
  it.each([
    ['new', ''],
    ['run', 'session:one'],
  ])('`rex %s` 成功、`open -b` 失敗仍算打開成功，`open.command` 還在', async (_, session) => {
    await script(path.join(home, REX), `[ "$1" = ls ] && printf '%s' ${sh(session)}; exit 0`)
    await script(programs.open, `${record('open')}; echo "Error: no such app" >&2; exit 1`)
    await expect(open('rex')).resolves.toEqual({ ok: true })
    expect(await read('open')).toBe('-b\ncom.superlogical.rex\n')
    const [folder, ...others] = await readdir(temp)
    expect(others).toEqual([])
    expect(await readdir(path.join(temp, folder!))).toContain('open.command')
  })

  it.each([
    ['new', ''],
    ['run', 'session:one'],
  ])('`rex %s` 啟動的程式沒有忽略 Ctrl+C', async (command, session) => {
    // 忽略 `SIGINT` 的行程，它啟動的 `sh` 送訊號給自己後不會結束，會印出下一行
    await script(path.join(home, REX), `case "$1" in
  ls) printf '%s' ${sh(session)} ;;
  ${command}) /bin/sh -c 'kill -INT $$; echo ignored' > ${sh(log('sigint'))}; : ;;
esac`)
    await expect(open('rex')).resolves.toEqual({ ok: true })
    expect(await read('sigint')).toBe('')
  })
})

describe('執行中的 AI 工具收到 Ctrl+C', () => {
  it('仍進到互動 shell，停在專案資料夾', async () => {
    await script(programs.open, `echo "$3" > ${sh(log('command'))}`)
    await script(path.join(home, 'bin', 'claude'), `echo $$ > ${sh(log('ai'))}; exec sleep 30`)
    await expect(open()).resolves.toEqual({ ok: true })

    const child = spawn('/bin/sh', [(await read('command')).trimEnd()], {
      // Node 的 `detached` 讓子行程自成一個行程群組，`kill` 傳負的 pid 會送給整組
      detached: true,
      env: { HOME: home, SHELL: '/bin/zsh', TMPDIR: temp, PATH: '/usr/bin:/bin' },
      stdio: ['pipe', 'ignore', 'ignore'],
    })
    const exited = new Promise(resolve => child.once('exit', resolve))
    try {
      await vi.waitFor(async () => expect(await read('ai')).toMatch(/\n$/), { timeout: 4_000 })
      process.kill(-child.pid!, 'SIGINT')
      child.stdin!.on('error', () => {})
      child.stdin!.end(`pwd > ${sh(log('shell-cwd'))}\n`)
      await exited
      expect(await read('shell-cwd')).toBe(`${project}\n`)
    }
    finally {
      if (child.exitCode === null && child.signalCode === null)
        stop(-child.pid!)
    }
  })
})
