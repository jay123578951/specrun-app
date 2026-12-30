import type { AiToolAnswer, ReadRequest } from '../ai-tools'
import type { TestFiles } from '../ask/test-files'
import type { AskRequest } from '../ask/types'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestFiles } from '../ask/test-files'

const ID = '11111111-1111-4111-8111-111111111111'

let t: TestFiles
let granted: string[]
let projects: string[]
let current: string
const readWithAiTool = vi.fn<(tool: string, request: ReadRequest, runId: string, onLine: (line: string) => void, signal: AbortSignal) => Promise<AiToolAnswer>>()

beforeEach(() => {
  t = createTestFiles()
  t.write({ 'real/openspec/specs/badge/spec.md': '# 標章', 'real/.github/ci.yml': 'on: push', 'ui/README.md': '畫面' })
  t.link('ds', 'real')
  granted = []
  projects = [join(t.root, 'ds'), join(t.root, 'ui')]
  current = projects[0]!
  vi.resetModules()
  readWithAiTool.mockReset().mockResolvedValue({ kind: 'answered', text: '好' })
  const inScope = (path: string) => granted.some(folder => `${path}/`.startsWith(`${folder}/`)) && !/\/\.[^/]*/.test(path.slice(t.root.length))
  const guarded = <T>(read: (path: string) => T) => async (path: string) => {
    if (!inScope(path))
      throw new Error(`forbidden path: ${path}`)
    return read(path)
  }
  vi.doMock('./shell', () => ({
    canonicalPath: async (path: string) => realpathSync(path),
    allowDirListing: async (path: string) => statSync(path).isDirectory(),
    readTextFile: guarded(path => readFileSync(path, 'utf8')),
    readDir: guarded(path => t.host.listFolder(path)),
  }))
  vi.doMock('./ai-tools', () => ({ readWithAiTool }))
  vi.doMock('./config-store', () => ({ config: async () => ({ projects }) }))
  vi.doMock('./projects', () => ({ currentProjectPath: async () => current, ensureAccess: async (path: string) => void granted.push(path) }))
})

afterEach(() => t.destroy())

async function ask(over: Partial<AskRequest> = {}, signal = new AbortController().signal) {
  const { askQuestion } = await import('./ask')
  const onStep = vi.fn()
  return { result: await askQuestion({ id: ID, tool: 'claude', question: '標章？', scope: 'auto', earlier: [], ...over }, onStep, signal), onStep }
}

describe('桌面版提問', () => {
  it('授權解開 symlink 的資料夾後讀說明，每次執行的代號以 ask 與那一題開頭而且不重複', async () => {
    readWithAiTool.mockImplementation(async (_tool, _request, _id, onLine) => {
      onLine(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: '1', name: 'Read', input: { file_path: join(t.root, 'real/openspec/specs/badge/spec.md') } }] } }))
      return { kind: 'answered', text: '好' }
    })
    const { result, onStep } = await ask()
    expect(result).toMatchObject({ kind: 'answered', answer: { body: '好' } })
    expect(onStep.mock.calls).toEqual([[{ kind: 'read', project: 'ds', label: 'badge spec' }]])
    await ask()
    const [first, second] = readWithAiTool.mock.calls
    expect(first![1].folders).toEqual([join(t.root, 'real'), join(t.root, 'ui')])
    expect(first![1].input).toContain('Specs: badge')
    expect(first![1].input).toContain('畫面')
    expect(first![2]).toMatch(new RegExp(`^ask:${ID}:.+`))
    expect(second![2]).not.toBe(first![2])
  })

  it('只授權指定的專案', async () => {
    await ask({ scope: [projects[1]!] })
    expect(granted).toEqual([join(t.root, 'ui')])
  })

  it('`.` 開頭的資料夾裡的檔案可以當來源，資料夾不行', async () => {
    readWithAiTool.mockResolvedValue({ kind: 'answered', text: `@answer\n好\n@sources\n${t.root}/ds/.github/ci.yml | 流程\n${t.root}/ds/.github | 資料夾` })
    const { result } = await ask()
    expect(result).toMatchObject({ kind: 'answered', answer: { sources: [{ path: '.github/ci.yml' }] } })
    expect((result as { answer: { sources: unknown[] } }).answer.sources).toHaveLength(1)
  })

  it('目前專案不在清單上時也查；不在清單的專案與不合法的要求被拒絕', async () => {
    projects = projects.slice(1)
    expect((await ask({ scope: [current] })).result).toMatchObject({ kind: 'answered' })
    readWithAiTool.mockClear()
    expect((await ask({ scope: [t.root] })).result).toEqual({ kind: 'failed', reason: 'This project is not in the project list.', toolFailed: false })
    expect((await ask({ id: 'x' })).result).toEqual({ kind: 'failed', reason: 'The request is not valid.', toolFailed: false })
    expect(readWithAiTool).not.toHaveBeenCalled()
  })

  it('前面的問答傳得到 AI', async () => {
    await ask({ earlier: [{ question: '第一題', scope: 'auto', projects: ['ds'], answer: '30 天' }] })
    expect(readWithAiTool.mock.calls[0]![1].input).toContain('Question: 第一題')
  })

  it('上一次指定過專案，追問沒有指定時讀得到全部，也沒有寫成使用者指定的', async () => {
    await ask({ earlier: [{ question: '第一題', scope: ['ds'], projects: ['ds'], answer: '30 天' }] })
    const [, reading] = readWithAiTool.mock.calls[0]!
    expect(reading.folders).toEqual([join(t.root, 'real'), join(t.root, 'ui')])
    expect(reading.input).not.toContain('The user chose the projects')
  })

  it('追問時指定專案，只讀那一個，前面查過別的專案也一樣', async () => {
    await ask({ scope: [projects[1]!], earlier: [{ question: '第一題', scope: ['ds'], projects: ['ds'], answer: '30 天' }] })
    expect(readWithAiTool.mock.calls[0]![1].folders).toEqual([join(t.root, 'ui')])
    expect(granted).toEqual([join(t.root, 'ui')])
  })

  it.each<[string, unknown]>([
    ['沒有 earlier', undefined],
    ['不是陣列', {}],
    ['某一次是 null', [null]],
    ['沒有問題', [{ scope: 'auto', projects: [], answer: null }]],
    ['指定的專案是空的', [{ question: 'q', scope: [], projects: [], answer: null }]],
    ['專案名稱不是文字', [{ question: 'q', scope: 'auto', projects: [1], answer: null }]],
    ['沒有 answer', [{ question: 'q', scope: 'auto', projects: [] }]],
  ])('前面的問答格式不對（%s）時拒絕', async (_, earlier) => {
    expect((await ask({ earlier: earlier as AskRequest['earlier'] })).result).toEqual({ kind: 'failed', reason: 'The request is not valid.', toolFailed: false })
    expect(readWithAiTool).not.toHaveBeenCalled()
  })

  it('已經停止時不執行 AI', async () => {
    expect((await ask({}, AbortSignal.abort())).result).toEqual({ kind: 'cancelled' })
    expect(readWithAiTool).not.toHaveBeenCalled()
  })

  it('查到一半停止時，停止的通知傳給執行 AI 的那一端，晚到的回答不算', async () => {
    const controller = new AbortController()
    let seen: AbortSignal | undefined
    let finish!: (answer: AiToolAnswer) => void
    readWithAiTool.mockImplementation((_tool, _request, _id, _onLine, signal) => {
      seen = signal
      return new Promise(resolve => finish = resolve)
    })
    const asking = ask({}, controller.signal)
    await vi.waitFor(() => expect(seen).toBeDefined())
    controller.abort()
    expect(seen!.aborted).toBe(true)
    finish({ kind: 'answered', text: '晚到' })
    expect((await asking).result).toEqual({ kind: 'cancelled' })
  })

  it('回答失敗時交出原因，並標明是工具那邊失敗', async () => {
    readWithAiTool.mockResolvedValue({ kind: 'failed', reason: 'You have hit your limit.' })
    expect((await ask()).result).toEqual({ kind: 'failed', reason: 'You have hit your limit.', toolFailed: true })
  })
})
