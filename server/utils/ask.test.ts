import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { FoundStep } from '../../src/api/ask/events'
import type { AskRequest, AskResult } from '../../src/api/ask/types'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findCitedLines } from '../../src/api/ask/cited-lines'
import { createFakeTools, isAlive, WAIT } from '../../src/api/commit/fake-tools'
import { webGateway } from '../../src/api/web-gateway'

const listed = vi.hoisted(() => ({ paths: [] as string[] }))
vi.mock('./project-state', () => ({
  projectEntries: async () => listed.paths.map(path => ({ path, current: false, temporary: false })),
  selectAiTool: vi.fn(),
  selectedAiTool: vi.fn(),
}))

const ID = '11111111-1111-4111-8111-111111111111'

let home: string
let ds: string
let ui: string
let tools: ReturnType<typeof createFakeTools>
let server: Server
let base: string

beforeEach(async () => {
  home = realpathSync(mkdtempSync(join(tmpdir(), 'ask-')))
  ds = join(home, 'ds')
  ui = join(home, 'ui')
  write('ds/openspec/specs/badge/spec.md', '# 標章')
  write('ui/openspec/config.yaml', 'context: 畫面元件')
  listed.paths = [ds, ui]
  tools = createFakeTools(home)
  tools.put('.zshrc', `echo Welcome\nexport PATH="${tools.searchPath}"\n`)
  for (const [name, value] of Object.entries({ HOME: home, PATH: tools.searchPath, SHELL: '/bin/zsh', XDG_CONFIG_HOME: join(home, '.config'), CLAUDE_CONFIG_DIR: join(home, 'claude') }))
    vi.stubEnv(name, value)
  expect(homedir()).toBe(home)
  vi.resetModules()
  await startServer()
})

afterEach(() => {
  server.closeAllConnections()
  server.close()
  for (const pid of tools.pids()) {
    if (isAlive(pid))
      process.kill(pid, 'SIGKILL')
  }
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  rmSync(home, { recursive: true, force: true })
})

function write(path: string, content: string) {
  mkdirSync(dirname(join(home, path)), { recursive: true })
  writeFileSync(join(home, path), content)
}

async function startServer() {
  vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
  vi.stubGlobal('getHeader', (event: FakeEvent, name: string) => event.node.req.headers[name])
  vi.stubGlobal('setResponseHeader', (event: FakeEvent, name: string, value: string) => event.node.res.setHeader(name, value))
  vi.stubGlobal('setResponseStatus', (event: FakeEvent, status: number) => event.node.res.statusCode = status)
  vi.stubGlobal('readBody', async (event: FakeEvent) => {
    let body = ''
    for await (const chunk of event.node.req)
      body += chunk
    return JSON.parse(body)
  })
  const { default: handler } = await import('../api/ask.post')
  server = createServer(async (req, res) => {
    const answer = await (handler as unknown as (event: unknown) => Promise<ReadableStream | string>)({ node: { req, res } })
    if (typeof answer === 'string')
      res.end(answer)
    else
      Readable.fromWeb(answer as never).pipe(res)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const realFetch = globalThis.fetch
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => realFetch(new URL(url, base), init))
}

interface FakeEvent {
  node: {
    req: AsyncIterable<unknown> & { headers: Record<string, string> }
    res: { statusCode: number, setHeader: (name: string, value: string) => void }
  }
}

function ask(over: Partial<AskRequest> = {}, onStep: (step: FoundStep) => void = () => {}, signal = new AbortController().signal): Promise<AskResult> {
  return webGateway.askQuestion({ id: ID, tool: 'claude', question: '標章怎麼申請？', scope: 'auto', earlier: [], ...over }, onStep, signal)
}

function reads(path: string): string {
  return JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: path, name: 'Read', input: { file_path: path } }] } })
}

function answers(result: string, is_error = false): string {
  return `${JSON.stringify({ type: 'result', is_error, result })}\n`
}

function waitForPids(count: number): Promise<number[]> {
  return vi.waitFor(() => {
    expect(tools.pids()).toHaveLength(count)
    return tools.pids()
  }, { timeout: 8_000 })
}

describe('網頁版提問', () => {
  it.each([
    ['有介紹', (path: string) => JSON.stringify({ version: 1, intros: [{ path, text: '標章管理系統', by: 'ai' }] }), 'Intro: 標章管理系統', '開發指令'],
    ['介紹讀不到', () => '{', '開發指令', 'Intro: '],
  ])('%s：提問照常', async (_, contents, included, excluded) => {
    write('ds/CLAUDE.md', '開發指令')
    const { configFilePath } = await import('./app-config')
    mkdirSync(join(dirname(configFilePath()), 'ask'), { recursive: true })
    writeFileSync(join(dirname(configFilePath()), 'ask', 'intros.json'), contents(ds))
    tools.claude(tools.print('out', answers('好')))
    expect(await ask()).toMatchObject({ kind: 'answered' })
    expect(tools.read('input')).toContain(included)
    expect(tools.read('input')).not.toContain(excluded)
  })

  it('動作在回答完成前就收到；回答寫出專案與來源；內容含全部專案的說明', async () => {
    const spec = join(ds, 'openspec/specs/badge/spec.md')
    tools.claude([
      tools.print('step', `${reads(spec)}\n`),
      'while [ ! -f "$HOME/go" ]; do sleep 0.05; done',
      tools.print('out', answers(`@projects\n${ds}\n@answer\n分兩步。\n@sources\n${spec}:1 | 流程\n${join(ds, 'gone.ts')} | 不存在`)),
    ].join('\n'))
    const steps: FoundStep[] = []
    expect(await ask({}, (step) => {
      steps.push(step)
      tools.put('go', '')
    })).toEqual({
      kind: 'answered',
      answer: { projects: [{ path: ds, name: 'ds' }], conclusion: '分兩步。', body: '', sources: [{ project: { path: ds, name: 'ds' }, path: 'openspec/specs/badge/spec.md', name: 'badge', notes: [{ text: '流程', line: 1, mark: expect.any(String) }] }] },
    })
    expect(steps).toEqual([{ kind: 'read', project: 'ds', label: 'badge spec' }])
    for (const part of ['標章怎麼申請？', `Path: ${ds}`, `Path: ${ui}`, '畫面元件'])
      expect(tools.read('input')).toContain(part)
  }, 15_000)

  it('檔案開頭有 BOM 時，回答當時記下的第一行跟打開來源時比對得上', async () => {
    write('ds/a.md', '\uFEFF第一行\r\n第二行\n')
    tools.claude(tools.print('out', answers(`@answer\n好\n@sources\n${join(ds, 'a.md')}:1 | 開頭`)))
    const result = await ask()
    const { readAskSource } = await import('./ask')
    const source = await readAskSource(ds, 'a.md')
    if (result.kind !== 'answered' || !source.ok)
      throw new Error('讀不到')
    expect(source.text).toBe('第一行\r\n第二行\n')
    expect(findCitedLines(source.text, result.answer.sources[0]!.notes[0]!)).toEqual({ kind: 'found', start: 1, end: 1 })
  }, 15_000)

  it('指定一個專案時，只讓 AI 讀那一個，內容裡也沒有其他專案', async () => {
    tools.claude(tools.print('out', answers('好')))
    expect(await ask({ scope: [ui] })).toMatchObject({ kind: 'answered' })
    expect(tools.args().join('\n')).not.toContain(ds)
    expect(tools.read('input')).toContain('The user chose the projects in this list.')
    expect(tools.read('input')).not.toContain(ds)
  }, 15_000)

  it('查全部時略過資料夾已經不在的專案；指定的都不在時不執行 AI', async () => {
    tools.claude(tools.print('out', answers('好')))
    listed.paths = [join(home, 'moved'), ds]
    expect(await ask()).toMatchObject({ kind: 'answered' })
    rmSync(join(home, 'args'))
    expect(await ask({ scope: [join(home, 'moved')] })).toEqual({ kind: 'failed', reason: 'Could not find or open the folder of moved.', toolFailed: false })
    expect(existsSync(join(home, 'args'))).toBe(false)
  }, 15_000)

  it('額度用完、限制套用不了', async () => {
    tools.claude(`${tools.print('out', answers('You\'ve hit your limit. key sk-abc123', true))}; exit 1`)
    expect(await ask()).toEqual({ kind: 'failed', reason: 'You\'ve hit your limit. key sk-***', toolFailed: true })
    rmSync(join(home, 'args'))
    tools.codex('touch "$HOME/ran"', 'echo "Error: broken config" >&2; exit 1')
    expect(await ask({ tool: 'codex' })).toEqual({ kind: 'failed', reason: 'Error: broken config', toolFailed: true })
    expect(existsSync(join(home, 'ran'))).toBe(false)
  }, 15_000)

  it('兩題同時：瀏覽器中斷其中一題的連線時停掉那一題的 AI，另一題照常回答', async () => {
    tools.claude(WAIT)
    const controller = new AbortController()
    const first = ask({}, undefined, controller.signal)
    const [pid] = await waitForPids(1)
    tools.claude(`echo $$ >> "$HOME/pids"; while [ ! -f "$HOME/go" ]; do sleep 0.05; done; ${tools.print('out', answers('第二題'))}`)
    const second = ask({ id: ID.replace('1', '2') })
    await waitForPids(2)
    controller.abort()
    expect(await first).toEqual({ kind: 'cancelled' })
    await vi.waitFor(() => expect(isAlive(pid!)).toBe(false), { timeout: 4_000 })
    tools.put('go', '')
    expect(await second).toMatchObject({ kind: 'answered', answer: { body: '第二題' } })
  }, 20_000)

  it('不在清單的專案、不認得的工具、代號不是 UUID、空白的問題都被拒絕，沒有執行 AI', async () => {
    tools.claude(tools.print('out', answers('好')))
    expect(await ask({ scope: [ds, home] })).toEqual({ kind: 'failed', reason: 'This project is not in the project list.', toolFailed: false })
    for (const over of [{ tool: 'other' as 'claude' }, { id: '../x' }, { question: ' \n' }, { scope: [] }])
      expect(await ask(over)).toEqual({ kind: 'failed', reason: 'The request is not valid.', toolFailed: false })
    expect(tools.args()).toEqual([])
  }, 15_000)

  it('前面的問答傳得到 AI，前一次沒有回答也收', async () => {
    tools.claude(tools.print('out', answers('好')))
    const earlier = [
      { question: '第一題', scope: 'auto' as const, projects: ['ds'], answer: '30 天' },
      { question: '第二題', scope: ['ui'], projects: [], answer: null },
    ]
    expect(await ask({ earlier })).toMatchObject({ kind: 'answered' })
    for (const part of ['Question: 第一題', 'Answer:\n30 天', 'Question: 第二題', 'Answer: (no answer)'])
      expect(tools.read('input')).toContain(part)
  }, 15_000)

  it('改用 Codex 追問時前面的問答交給 Codex，`$名稱` 不會被當成 skill', async () => {
    const events = [{ type: 'item.completed', item: { type: 'agent_message', text: '好' } }, { type: 'turn.completed' }]
    tools.codex(tools.print('out', events.map(event => `${JSON.stringify(event)}\n`).join('')))
    const earlier = [{ question: '$deploy 怎麼跑？', scope: 'auto' as const, projects: ['ds'], answer: '看 `$HOME`' }]
    expect(await ask({ tool: 'codex', earlier })).toMatchObject({ kind: 'answered' })
    for (const part of ['Question: $\u200Bdeploy 怎麼跑？', 'Answer:\n看 `$\u200BHOME`'])
      expect(tools.read('input')).toContain(part)
  }, 15_000)

  it('前面的問答格式不對時回 400，沒有執行 AI', async () => {
    tools.claude(tools.print('out', answers('好')))
    const body = JSON.stringify({ id: ID, tool: 'claude', question: '標章？', scope: 'auto', earlier: [{ question: 'q' }] })
    const res = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body })
    expect(res.status).toBe(400)
    expect(tools.args()).toEqual([])
  })

  it('不是 application/json 的要求回 400，沒有執行 AI', async () => {
    tools.claude(tools.print('out', answers('好')))
    const body = JSON.stringify({ id: ID, tool: 'claude', question: '標章？', scope: 'auto', earlier: [] })
    const res = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'text/plain' }, body })
    expect(res.status).toBe(400)
    expect(tools.args()).toEqual([])
  })

  it('超過 5 分鐘時停掉並寫出原因', async () => {
    tools.claude(WAIT)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const result = ask()
      const [pid] = await waitForPids(1)
      await vi.advanceTimersByTimeAsync(5 * 60_000)
      expect(await result).toEqual({ kind: 'failed', reason: 'Claude Code did not finish within 5 minutes.', toolFailed: true })
      expect(isAlive(pid!)).toBe(false)
    }
    finally {
      vi.useRealTimers()
    }
  }, 15_000)
})
