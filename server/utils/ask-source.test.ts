import type { IncomingMessage, Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { webGateway } from '../../src/api/web-gateway'

const listed = vi.hoisted(() => ({ paths: [] as string[] }))
vi.mock('./project-state', () => ({
  projectEntries: async () => listed.paths.map(path => ({ path, current: false, temporary: false })),
  selectAiTool: vi.fn(),
  selectedAiTool: vi.fn(),
}))

const realFetch = globalThis.fetch

let ds: string
let base: string
let server: Server

beforeEach(async () => {
  ds = realpathSync(mkdtempSync(join(tmpdir(), 'ask-source-')))
  listed.paths = [ds]
  vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
  vi.stubGlobal('getHeader', (req: IncomingMessage, name: string) => req.headers[name])
  vi.stubGlobal('createError', (error: { statusCode: number }) => error)
  vi.stubGlobal('getQuery', (req: IncomingMessage) => {
    const { searchParams } = new URL(req.url!, 'http://localhost')
    return Object.fromEntries([...searchParams.keys()].map((key) => {
      const values = searchParams.getAll(key)
      return [key, values.length > 1 ? values : values[0]]
    }))
  })
  type Handler = (req: IncomingMessage) => unknown
  const localOnly = (await import('../middleware/local-only')).default as unknown as Handler
  const route = (await import('../api/ask/source.get')).default as unknown as Handler
  server = createServer(async (req, res) => {
    try {
      localOnly(req)
      res.end(JSON.stringify(await route(req)))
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
  rmSync(ds, { recursive: true, force: true })
})

describe('網頁版讀來源', () => {
  it('檔名含中文、空白與網址的符號', async () => {
    mkdirSync(join(ds, '文件 a+b'))
    writeFileSync(join(ds, '文件 a+b/審核 100%&x=#1.md'), '三十天')
    expect(await webGateway.readAskSource(ds, '文件 a+b/審核 100%&x=#1.md')).toEqual({
      ok: true,
      path: '文件 a+b/審核 100%&x=#1.md',
      fullPath: join(ds, '文件 a+b/審核 100%&x=#1.md'),
      text: '三十天',
      modifiedAt: expect.any(Number),
    })
  })

  it('不在清單的專案與少了參數的要求被拒絕', async () => {
    writeFileSync(join(ds, 'a.md'), '內容')
    listed.paths = []
    expect(await webGateway.readAskSource(ds, 'a.md')).toEqual({ ok: false, reason: expect.stringContaining('is no longer in the project list') })
    for (const query of ['', '?path=a.md', `?project=${ds}`, `?project=${ds}&path=a.md&path=b.md`])
      expect(await (await fetch(`/api/ask/source${query}`)).json()).toEqual({ ok: false, reason: 'The request is not valid.' })
  })

  it('其他網站的要求被擋', async () => {
    writeFileSync(join(ds, 'a.md'), '不能外流')
    const res = await fetch(`/api/ask/source?project=${ds}&path=a.md`, { headers: { origin: 'https://evil.example' } })
    expect(res.status).toBe(403)
    expect(await res.text()).not.toContain('不能外流')
  })
})
