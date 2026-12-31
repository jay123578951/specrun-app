import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeTools, isAlive, WAIT } from '../../src/api/commit/fake-tools'
import * as desktop from '../../src/api/desktop/ask'
import { webGateway } from '../../src/api/web-gateway'
import { configFilePath } from './app-config'
import { listProjectIntros, saveProjectIntro } from './ask'
import { listAskRecords } from './ask-records'

const desktopRoot = vi.hoisted(() => ({ path: '' }))
const listed = vi.hoisted(() => ({ paths: [] as string[] }))

vi.mock('./project-state', () => ({ projectEntries: async () => listed.paths.map(path => ({ path })), selectAiTool: vi.fn() }))
vi.mock('../../src/api/desktop/config-store', () => ({
  config: async () => ({ projects: ['/專案/ds'] }),
  configDirPath: async () => desktopRoot.path,
}))
vi.mock('../../src/api/desktop/projects', () => ({ currentProjectPath: async () => '/專案/暫時', ensureAccess: async () => {} }))
vi.mock('../../src/api/desktop/shell', async () => {
  const { existsSync } = await import('node:fs')
  const fs = await import('node:fs/promises')
  const { join } = await import('node:path')
  return {
    joinPath: async (...parts: string[]) => join(...parts),
    makeDir: (path: string) => fs.mkdir(path, { recursive: true }),
    pathExists: async (path: string) => existsSync(path),
    readDir: (path: string) => fs.readdir(path, { withFileTypes: true }),
    readTextFile: (path: string) => fs.readFile(path, 'utf8'),
    writeTextFile: (path: string, contents: string) => fs.writeFile(path, contents),
    renamePath: (from: string, to: string) => fs.rename(from, to),
    removePath: (path: string) => fs.rm(path),
  }
})

const JSON_TYPE = 'application/json; charset=utf-8'

let home: string
let folder: string

beforeEach(() => {
  listed.paths = ['/專案/ds']
  home = mkdtempSync(join(tmpdir(), 'ask-intros-'))
  vi.stubEnv('HOME', home)
  vi.stubEnv('XDG_CONFIG_HOME', join(home, '.config'))
  expect(homedir()).toBe(home)
  folder = join(dirname(configFilePath()), 'ask')
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true, force: true })
})

describe('網頁版的介紹', () => {
  it('存在設定資料夾的 ask/intros.json，讀得回來', async () => {
    expect(await listProjectIntros()).toEqual({ ok: true, intros: [] })
    expect(await saveProjectIntro(JSON_TYPE, { path: '/專案/ds', text: '介紹' })).toEqual({ ok: true })
    expect(await listProjectIntros()).toEqual({ ok: true, intros: [{ path: '/專案/ds', text: '介紹', by: 'user' }] })
    expect(existsSync(join(folder, 'intros.json'))).toBe(true)
  })

  it.each([undefined, 'text/plain', 'application/x-www-form-urlencoded'])('內容型別是 %s：不存', async (type) => {
    expect(await saveProjectIntro(type, { path: '/專案/ds', text: '介紹' })).toMatchObject({ ok: false })
    expect(existsSync(folder)).toBe(false)
  })

  it('不在清單的專案、沒有內容的要求：不存', async () => {
    expect(await saveProjectIntro(JSON_TYPE, { path: '/別的', text: '介紹' })).toMatchObject({ ok: false })
    expect(await saveProjectIntro(JSON_TYPE, null)).toMatchObject({ ok: false })
    expect(existsSync(folder)).toBe(false)
  })

  it('桌面版還沒有介紹：清單是空的，不建立資料夾', async () => {
    desktopRoot.path = dirname(configFilePath())
    expect(await desktop.listProjectIntros()).toEqual({ ok: true, intros: [] })
    expect(existsSync(folder)).toBe(false)
  })

  it('問過的問題清單不受 intros.json 影響', async () => {
    await saveProjectIntro(JSON_TYPE, { path: '/專案/ds', text: '介紹' })
    expect(await listAskRecords()).toEqual({ ok: true, records: [] })
  })

  it('網頁版與桌面版讀寫同一個檔案；桌面版收目前開著的暫時專案，拒絕清單外的', async () => {
    desktopRoot.path = dirname(configFilePath())

    expect(await saveProjectIntro(JSON_TYPE, { path: '/專案/ds', text: '網頁版寫的' })).toEqual({ ok: true })
    expect(await desktop.saveProjectIntro('/專案/暫時', '桌面版寫的')).toEqual({ ok: true })
    expect(await desktop.saveProjectIntro('/別的', '介紹')).toMatchObject({ ok: false })

    const both = { ok: true, intros: [{ path: '/專案/ds', text: '網頁版寫的', by: 'user' }, { path: '/專案/暫時', text: '桌面版寫的', by: 'user' }] }
    expect(await listProjectIntros()).toEqual(both)
    expect(await desktop.listProjectIntros()).toEqual(both)
  })

  it('檔案壞掉時回報原因', async () => {
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'intros.json'), '{')
    expect(await listProjectIntros()).toEqual({ ok: false, message: expect.stringMatching(/^Could not read the project intros: /) })
  })
})

interface FakeEvent {
  node: {
    req: AsyncIterable<unknown> & { method: string, headers: Record<string, string> }
    res: { statusCode: number }
  }
}

type Handler = (event: FakeEvent) => unknown

describe('/api/ask/intros', () => {
  let server: Server
  let base: string
  let project: string
  const realFetch = globalThis.fetch

  beforeEach(async () => {
    project = join(home, 'ds')
    mkdirSync(project)
    writeFileSync(join(project, 'README.md'), '# ds')
    listed.paths = [project]

    vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
    vi.stubGlobal('getHeader', (event: FakeEvent, name: string) => event.node.req.headers[name])
    vi.stubGlobal('setResponseHeader', (event: { node: { res: { setHeader: (name: string, value: string) => void } } }, name: string, value: string) => event.node.res.setHeader(name, value))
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
      GET: (await import('../api/ask/intros.get')).default as unknown as Handler,
      POST: (await import('../api/ask/intros.post')).default as unknown as Handler,
    }
    const write = (await import('../api/ask/intros/write.post')).default as unknown as Handler

    server = createServer(async (req, res) => {
      const event = { node: { req, res } } as unknown as FakeEvent
      try {
        await guard(event)
        if (req.url !== '/api/ask/intros/write') {
          res.end(JSON.stringify(await routes[req.method!]!(event)))
          return
        }
        const answer = await write(event) as ReadableStream | string
        if (typeof answer === 'string')
          res.end(answer)
        else
          Readable.fromWeb(answer as never).pipe(res)
      }
      catch (error) {
        res.statusCode = (error as { statusCode?: number }).statusCode ?? 500
        res.end()
      }
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => realFetch(new URL(url, base), init))
  })

  afterEach(() => {
    server.closeAllConnections()
    server.close()
    vi.unstubAllGlobals()
  })

  function post(headers: Record<string, string>, body: string) {
    return realFetch(`${base}/api/ask/intros`, { method: 'POST', headers, body })
  }

  const request = () => JSON.stringify({ path: project, text: '別人寫的' })
  const stored = () => readFileSync(join(folder, 'intros.json'), 'utf8')

  it('網頁版存了再列出；專案資料夾沒有改變', async () => {
    expect(await webGateway.saveProjectIntro(project, '介紹')).toEqual({ ok: true })
    expect(await webGateway.listProjectIntros()).toEqual({ ok: true, intros: [{ path: project, text: '介紹', by: 'user' }] })
    expect(JSON.parse(stored())).toEqual({ version: 1, intros: [{ path: project, text: '介紹', by: 'user' }] })
    expect(readdirSync(project)).toEqual(['README.md'])
    expect(readFileSync(join(project, 'README.md'), 'utf8')).toBe('# ds')
  })

  it('不在清單的專案被拒絕，畫面收到原因', async () => {
    expect(await webGateway.saveProjectIntro('/別的', '介紹')).toEqual({ ok: false, message: 'Could not save this intro: This project is not in the project list.' })
    expect(existsSync(folder)).toBe(false)
  })

  it('讀不到時列出的要求交出原因', async () => {
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'intros.json'), '{')
    expect(await webGateway.listProjectIntros()).toEqual({ ok: false, message: expect.stringMatching(/^Could not read the project intros: /) })
  })

  it('其他網站的要求被擋：讀不到也改不了', async () => {
    await webGateway.saveProjectIntro(project, '原本的')
    const before = stored()
    const origin = 'http://evil.example'

    expect((await realFetch(`${base}/api/ask/intros`, { headers: { origin } })).status).toBe(403)
    expect((await post({ origin, 'content-type': 'application/json' }, request())).status).toBe(403)
    expect(stored()).toBe(before)
  })

  it.each(['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data'])('不用事先詢問就能送出的 %s：回 400，不存', async (type) => {
    const res = await post({ 'content-type': type }, request())
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ ok: false })
    expect(existsSync(folder)).toBe(false)
  })

  it('內容不是 JSON：回 400，不存', async () => {
    const res = await post({ 'content-type': 'application/json' }, '{')
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ ok: false })
    expect(existsSync(folder)).toBe(false)
  })

  describe('請 AI 寫', () => {
    let tools: ReturnType<typeof createFakeTools>

    beforeEach(() => {
      tools = createFakeTools(home)
      tools.put('.zshrc', `export PATH="${tools.searchPath}"\n`)
      for (const [name, value] of Object.entries({ PATH: tools.searchPath, SHELL: '/bin/zsh', CLAUDE_CONFIG_DIR: join(home, 'claude') }))
        vi.stubEnv(name, value)
    })

    afterEach(() => {
      for (const pid of tools.pids()) {
        if (isAlive(pid))
          process.kill(pid, 'SIGKILL')
      }
    })

    const writeIntro = (signal = new AbortController().signal) => webGateway.writeProjectIntro({ path: project, tool: 'claude', sample: '會員？', replace: false }, signal)

    it('寫好後存起來，專案資料夾沒有改變', async () => {
      tools.claude(tools.print('out', `${JSON.stringify({ type: 'result', is_error: false, result: '@intro\n會員系統' })}\n`))
      expect(await writeIntro()).toEqual({ kind: 'written', intro: { path: project, text: '會員系統', by: 'ai' } })
      expect(JSON.parse(stored()).intros).toEqual([{ path: project, text: '會員系統', by: 'ai' }])
      expect(readdirSync(project)).toEqual(['README.md'])
    }, 15_000)

    it('瀏覽器中斷連線時停掉 AI', async () => {
      tools.claude(WAIT)
      const controller = new AbortController()
      const writing = writeIntro(controller.signal)
      const pid = await vi.waitFor(() => {
        expect(tools.pids()).toHaveLength(1)
        return tools.pids()[0]!
      }, { timeout: 8_000 })
      controller.abort()
      expect(await writing).toEqual({ kind: 'cancelled' })
      await vi.waitFor(() => expect(isAlive(pid)).toBe(false), { timeout: 4_000 })
      expect(existsSync(join(folder, 'intros.json'))).toBe(false)
    }, 20_000)

    const answers = (result: string, is_error = false) => `${JSON.stringify({ type: 'result', is_error, result })}\n`

    it('只讓 AI 讀這一個專案，清單上的另一個讀不到', async () => {
      const other = join(home, 'ui')
      mkdirSync(other)
      listed.paths = [project, other]
      tools.claude(tools.print('out', answers('@intro\n會員系統')))
      expect(await writeIntro()).toMatchObject({ kind: 'written' })
      expect(tools.args()).toEqual(expect.arrayContaining(['--restricted', '--tools', 'Read,Grep,Glob']))
      const settings = tools.args()[tools.args().indexOf('--settings') + 1]!
      expect(JSON.parse(settings).permissions.additionalDirectories).toEqual([realpathSync(project)])
      expect(tools.read('input')).not.toContain(other)
    }, 15_000)

    it('工具回報錯誤：畫面收到原因，沒有介紹', async () => {
      tools.claude(`${tools.print('out', answers('You\'ve hit your limit.', true))}; exit 1`)
      expect(await writeIntro()).toEqual({ kind: 'failed', reason: 'You\'ve hit your limit.', toolFailed: true })
      expect(existsSync(join(folder, 'intros.json'))).toBe(false)
    }, 15_000)

    it('讀取限制套用不了：不執行 AI', async () => {
      tools.codex('touch "$HOME/ran"', 'echo "Error: broken config" >&2; exit 1')
      const result = await webGateway.writeProjectIntro({ path: project, tool: 'codex', sample: null, replace: false }, new AbortController().signal)
      expect(result).toEqual({ kind: 'failed', reason: 'Error: broken config', toolFailed: true })
      expect(existsSync(join(home, 'ran'))).toBe(false)
      expect(existsSync(join(folder, 'intros.json'))).toBe(false)
    }, 15_000)

    it('超過 5 分鐘時停掉並寫出原因', async () => {
      tools.claude(WAIT)
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      try {
        const writing = writeIntro()
        await vi.waitFor(() => expect(tools.pids()).toHaveLength(1), { timeout: 8_000 })
        const [pid] = tools.pids()
        await vi.advanceTimersByTimeAsync(5 * 60_000)
        expect(await writing).toEqual({ kind: 'failed', reason: 'Claude Code did not finish within 5 minutes.', toolFailed: true })
        expect(isAlive(pid!)).toBe(false)
        expect(existsSync(join(folder, 'intros.json'))).toBe(false)
      }
      finally {
        vi.useRealTimers()
      }
    }, 15_000)

    it('其他網站的要求被擋，不執行 AI', async () => {
      tools.claude(tools.print('out', answers('@intro\n會員系統')))
      const res = await realFetch(`${base}/api/ask/intros/write`, { method: 'POST', headers: { 'origin': 'http://evil.example', 'content-type': 'application/json' }, body: JSON.stringify({ path: project, tool: 'claude', sample: null, replace: true }) })
      expect(res.status).toBe(403)
      expect(tools.args()).toEqual([])
      expect(existsSync(folder)).toBe(false)
    })

    it('不用事先詢問就能送出的內容型別：回 400，不執行 AI', async () => {
      tools.claude(tools.print('out', ''))
      const res = await realFetch(`${base}/api/ask/intros/write`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ path: project, tool: 'claude', sample: null, replace: false }) })
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ kind: 'failed', reason: 'The request is not valid.', toolFailed: false })
      expect(tools.args()).toEqual([])
    })
  })
})
