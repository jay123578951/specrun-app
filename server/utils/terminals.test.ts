import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const run = vi.hoisted(() => vi.fn())
vi.mock('./ai-tools', () => ({ run }))

type Handler = (event: unknown) => unknown

interface FakeEvent {
  node: { req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse }
}

let home: string
let project: string
let file: string
let server: Server
let base: string

beforeEach(async () => {
  home = await realpath(await mkdtemp(path.join(tmpdir(), 'terminal-routes-')))
  project = path.join(home, 'ds')
  await mkdir(path.join(project, 'openspec'), { recursive: true })
  for (const [name, value] of Object.entries({ HOME: home, XDG_CONFIG_HOME: path.join(home, '.config'), APPDATA: home, SPECRUN_PROJECT_PATH: '' }))
    vi.stubEnv(name, value)
  expect(homedir()).toBe(home)
  vi.resetModules()
  const { configFilePath } = await import('./app-config')
  file = configFilePath()
  await mkdir(path.dirname(file), { recursive: true })
  await writeConfig({})
  run.mockReset().mockResolvedValue({ exitCode: 0, stdout: 'com.apple.Terminal\ncom.superlogical.rex\n', stderr: '', timedOut: false })
  await startServer()
})

afterEach(async () => {
  server.closeAllConnections()
  server.close()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  await chmod(path.dirname(file), 0o755)
  await rm(home, { recursive: true, force: true })
})

function writeConfig(extra: object) {
  return writeFile(file, JSON.stringify({ projects: [project], lastActivePath: project, openspecBin: null, aiTool: null, ...extra }))
}

async function onDisk() {
  return JSON.parse(await readFile(file, 'utf8'))
}

async function startServer() {
  vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
  vi.stubGlobal('getHeader', (event: FakeEvent, name: string) => event.node.req.headers[name])
  vi.stubGlobal('setResponseStatus', (event: FakeEvent, status: number) => event.node.res.statusCode = status)
  vi.stubGlobal('createError', (options: { statusCode: number }) => Object.assign(new Error('Forbidden'), options))
  vi.stubGlobal('readBody', async (event: FakeEvent) => {
    let body = ''
    for await (const chunk of event.node.req)
      body += chunk
    return JSON.parse(body)
  })
  const guard = (await import('../middleware/local-only')).default as unknown as Handler
  const routes: Record<string, Handler> = {
    '/api/terminals': (await import('../api/terminals.get')).default as unknown as Handler,
    '/api/terminals/select': (await import('../api/terminals/select.post')).default as unknown as Handler,
    '/api/terminals/open': (await import('../api/terminals/open.post')).default as unknown as Handler,
  }
  server = createServer(async (req, res) => {
    const event = { node: { req, res } }
    try {
      await guard(event)
      res.end(JSON.stringify(await routes[req.url!]!(event)))
    }
    catch (error) {
      res.statusCode = (error as { statusCode?: number }).statusCode ?? 500
      res.end()
    }
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

function request(url: string, init?: RequestInit) {
  return fetch(`${base}${url}`, init)
}

function post(url: string, body: unknown, headers: Record<string, string> = { 'content-type': 'application/json' }) {
  return request(url, { method: 'POST', headers, body: JSON.stringify(body) })
}

const open = () => ({ terminal: 'rex', tool: 'claude', project, text: 'hello' })

describe('網頁版的終端機路徑', () => {
  it.runIf(process.platform === 'darwin')('列出有裝的終端機與記住的選擇', async () => {
    expect(await (await request('/api/terminals')).json()).toEqual({ terminals: ['rex', 'terminal'], selected: null })
    await writeConfig({ terminal: 'rex' })
    vi.resetModules()
    const { selectedTerminal } = await import('./project-state')
    expect(await selectedTerminal()).toBe('rex')
  })

  it('打開：內容走 stdin', async () => {
    expect(await (await post('/api/terminals/open', open())).json()).toEqual({ ok: true })
    expect(run).toHaveBeenCalledTimes(1)
    const [command, timeoutMs, , input] = run.mock.calls[0]!
    expect(input).toBe('hello')
    expect(timeoutMs).toBe(60_000)
    expect(command.args).toContain(project)
    expect(command.args).not.toContain('hello')
  })

  it('專案移出清單或資料夾不存在時不執行指令', async () => {
    expect(await (await post('/api/terminals/open', { ...open(), project: home })).json()).toEqual({ ok: false, reason: `${path.basename(home)} is no longer in the project list.` })
    await rm(project, { recursive: true })
    expect(await (await post('/api/terminals/open', open())).json()).toEqual({ ok: false, reason: 'Could not find or open the folder of ds.' })
    expect(run).not.toHaveBeenCalled()
  })

  it.each(['/api/terminals/open', '/api/terminals/select'])('%s 擋掉其他網站與不是 JSON 的要求', async (url) => {
    const body = url.endsWith('open') ? open() : { id: 'rex' }
    expect((await post(url, body, { 'content-type': 'application/json', 'origin': 'https://example.com' })).status).toBe(403)
    expect((await post(url, body, { 'content-type': 'text/plain' })).status).toBe(400)
    expect(run).not.toHaveBeenCalled()
    expect((await onDisk()).terminal).toBeUndefined()
  })

  // Nitro 依 `.post.ts` 的檔名擋掉 GET，這裡的路由不分方法，驗的是路徑本身也不會執行
  it('不帶 JSON 內容的 GET 不會打開', async () => {
    const response = await request('/api/terminals/open')
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ ok: false, reason: 'The request is not valid.' })
    expect(run).not.toHaveBeenCalled()
  })

  it('選擇不在名單的終端機時不寫入', async () => {
    const response = await post('/api/terminals/select', { id: 'kitty' })
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ ok: false, message: 'The request is not valid.' })
    expect((await onDisk()).terminal).toBeUndefined()
  })

  it('選擇會寫進設定檔，改選 AI 工具或加入專案後還在', async () => {
    expect(await (await post('/api/terminals/select', { id: 'rex' })).json()).toEqual({ ok: true })
    expect((await onDisk()).terminal).toBe('rex')
    const state = await import('./project-state')
    await state.selectAiTool('codex')
    const other = path.join(home, 'ui')
    await mkdir(path.join(other, 'openspec'), { recursive: true })
    await state.addProject(other)
    expect(await onDisk()).toMatchObject({ terminal: 'rex', aiTool: 'codex', projects: [project, other] })
    expect(await state.selectedTerminal()).toBe('rex')
  })

  it('寫不進去時仍回成功，這次執行期間有效', async () => {
    const state = await import('./project-state')
    await state.currentProjectPath()
    await chmod(path.dirname(file), 0o500)
    expect(await (await post('/api/terminals/select', { id: 'rex' })).json()).toEqual({ ok: true })
    expect(await state.selectedTerminal()).toBe('rex')
    expect((await onDisk()).terminal).toBeUndefined()
  })

  it.runIf(process.platform === 'darwin')('每次列出都重新查，查詢失敗時只列 Terminal', async () => {
    const list = async () => (await (await request('/api/terminals')).json()).terminals
    expect(await list()).toEqual(['rex', 'terminal'])
    run.mockResolvedValueOnce({ exitCode: 0, stdout: 'com.googlecode.iterm2\ncom.apple.Terminal\n', stderr: '', timedOut: false })
    expect(await list()).toEqual(['iterm', 'terminal'])
    run.mockRejectedValueOnce(new Error('spawn failed'))
    expect(await list()).toEqual(['terminal'])
    expect(run).toHaveBeenCalledTimes(3)
  })

  it('不是 macOS 時沒有終端機，也不執行指令', async () => {
    const original = process.platform
    Object.defineProperty(process, 'platform', { value: 'linux' })
    try {
      const { listTerminals } = await import('./terminals')
      expect(await listTerminals()).toEqual({ terminals: [], selected: null })
      expect(run).not.toHaveBeenCalled()
    }
    finally {
      Object.defineProperty(process, 'platform', { value: original })
    }
  })

  it('移出清單的專案不執行指令', async () => {
    const state = await import('./project-state')
    await state.removeProject(project)
    expect(await (await post('/api/terminals/open', open())).json()).toEqual({ ok: false, reason: 'ds is no longer in the project list.' })
    expect(run).not.toHaveBeenCalled()
  })

  it('目前專案是不在清單的暫時項時可以打開', async () => {
    await writeConfig({ projects: [] })
    expect(await (await post('/api/terminals/open', open())).json()).toEqual({ ok: true })
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('專案的位置變成檔案時不執行指令', async () => {
    await rm(project, { recursive: true })
    await writeFile(project, '')
    expect(await (await post('/api/terminals/open', open())).json()).toEqual({ ok: false, reason: 'Could not find or open the folder of ds.' })
    expect(run).not.toHaveBeenCalled()
  })
})
