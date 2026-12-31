import type { AiToolAnswer, ReadRequest } from '../ai-tools'
import type { TestFiles } from '../ask/test-files'
import type { AskRequest } from '../ask/types'
import { mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findCitedLines } from '../ask/cited-lines'
import { createTestFiles } from '../ask/test-files'

const ID = '11111111-1111-4111-8111-111111111111'

let t: TestFiles
let granted: string[]
let projects: string[]
let current: string
const readWithAiTool = vi.fn<(tool: string, request: ReadRequest, runId: string, onLine: (line: string) => void, signal: AbortSignal) => Promise<AiToolAnswer>>()

beforeEach(() => {
  t = createTestFiles()
  t.write({ 'real/openspec/specs/badge/spec.md': '# 會員', 'real/.github/ci.yml': 'on: push', 'ui/README.md': '畫面' })
  t.link('ds', 'real')
  granted = []
  projects = [join(t.root, 'ds'), join(t.root, 'ui')]
  current = projects[0]!
  vi.resetModules()
  readWithAiTool.mockReset().mockResolvedValue({ kind: 'answered', text: '好' })
  const inScope = (path: string) => granted.some(folder => `${path}/`.startsWith(`${folder}/`)) && !/\/\.(?!git(?:\/|$))/.test(path.slice(t.root.length))
  const guarded = <T>(read: (path: string) => T) => async (path: string) => {
    if (!inScope(path))
      throw new Error(`forbidden path: ${path}`)
    return read(path)
  }
  vi.doMock('./shell', () => ({
    // Tauri 的指令失敗時 reject 的是字串，內容是 Rust `std::io::Error` 的寫法
    canonicalPath: async (path: string) => {
      try {
        return realpathSync(path)
      }
      catch {
        // eslint-disable-next-line no-throw-literal
        throw `could not resolve \`${path}\`: No such file or directory (os error 2)`
      }
    },
    allowDirListing: async (path: string) => statSync(path).isDirectory(),
    readTextFile: guarded(path => new TextDecoder().decode(readFileSync(path))),
    readFileBytes: guarded(path => new Uint8Array(readFileSync(path))),
    statPath: guarded((path) => {
      const found = statSync(path)
      return { isFile: found.isFile(), isDirectory: found.isDirectory(), size: found.size, mtime: 1_758_000_000_000 }
    }),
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
  return { result: await askQuestion({ id: ID, tool: 'claude', question: '會員？', scope: 'auto', earlier: [], ...over }, onStep, signal), onStep }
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

describe('桌面版提問時使用介紹', () => {
  let disk: Map<string, string>

  beforeEach(() => {
    disk = new Map()
    t.write({
      'real/CLAUDE.md': 'ds 的開發指令',
      'real/README.md': 'ds 的 README',
      'real/openspec/config.yaml': 'context: ds 的 context',
      'real/openspec/roadmap/rest-api.md': '',
      'real/package.json': '{"dependencies":{"vue":"1"}}',
      'ui/CLAUDE.md': 'ui 的開發指令',
    })
    vi.doMock('./ask-records', () => ({ files: {
      list: async () => [...disk.keys()],
      read: async (name: string) => disk.get(name)!,
      write: async (name: string, contents: string) => void disk.set(name, contents),
      rename: async (from: string, to: string) => {
        disk.set(to, disk.get(from)!)
        disk.delete(from)
      },
      remove: async (name: string) => void disk.delete(name),
    } }))
  })

  const store = (...intros: [string, string][]) => disk.set('intros.json', JSON.stringify({ version: 1, intros: intros.map(([path, text]) => ({ path, text, by: 'ai' })) }))
  const sent = () => readWithAiTool.mock.calls.at(-1)![1].input
  const blockOf = (name: string) => sent().split(/<block-\d+ name="project">\n/).find(part => part.startsWith(`Name: ${name}\n`))!.split(/\n<\/block-\d+>/)[0]!

  it('有介紹：收到介紹、規格、開發項與套件，沒有收到任何檔案的開頭', async () => {
    store([projects[0]!, '會員管理系統'])
    await ask()
    expect(blockOf('ds')).toBe(`Name: ds\nPath: ${join(t.root, 'real')}\nSpecs: badge\nRoadmap items: rest-api\nPackages: vue\nIntro: 會員管理系統`)
  })

  it('有的還沒有介紹：有的用介紹，沒有的用 CLAUDE.md 的開頭', async () => {
    store([projects[0]!, '會員管理系統'])
    await ask()
    expect(blockOf('ds')).toContain('Intro: 會員管理系統')
    expect(blockOf('ds')).not.toContain('The beginning of')
    expect(blockOf('ui')).toContain('The beginning of CLAUDE.md:\nui 的開發指令')
    expect(blockOf('ui')).not.toContain('Intro:')
  })

  it('每個專案拿到自己的介紹，跟存的順序無關', async () => {
    store([projects[1]!, '元件展示'], [projects[0]!, '會員管理系統'])
    await ask()
    expect(blockOf('ds')).toContain('Intro: 會員管理系統')
    expect(blockOf('ds')).not.toContain('元件展示')
    expect(blockOf('ui')).toContain('Intro: 元件展示')
    expect(blockOf('ui')).not.toContain('會員管理系統')
  })

  it('指定專案時只帶那一個的介紹', async () => {
    store([projects[0]!, '會員管理系統'], [projects[1]!, '元件展示'])
    await ask({ scope: [projects[1]!] })
    expect(sent()).toContain('Intro: 元件展示')
    expect(sent()).not.toContain('會員管理系統')
  })

  it('介紹改過之後，下一題用改過的', async () => {
    store([projects[0]!, '舊的介紹'])
    await ask()
    const { saveProjectIntro } = await import('./ask')
    expect(await saveProjectIntro(projects[0]!, '使用者改的介紹')).toEqual({ ok: true })
    await ask()
    expect(sent()).toContain('Intro: 使用者改的介紹')
    expect(sent()).not.toContain('舊的介紹')
  })

  it.each([
    ['內容不完整', '{"version":1,"intros":['],
    ['version 不認得', '{"version":2,"intros":[]}'],
  ])('介紹讀不到（%s）：提問照常，都當成沒有介紹，檔案沒有改變', async (_, contents) => {
    disk.set('intros.json', contents)
    expect((await ask()).result).toMatchObject({ kind: 'answered' })
    expect(blockOf('ds')).toContain('The beginning of CLAUDE.md:\nds 的開發指令')
    expect(blockOf('ui')).toContain('The beginning of CLAUDE.md:\nui 的開發指令')
    expect(sent()).not.toContain('Intro:')
    expect([...disk]).toEqual([['intros.json', contents]])
  })
})

describe('桌面版寫介紹', () => {
  it('授權那一個專案後執行，代號以 ask:intro: 開頭', async () => {
    vi.doMock('./ask-records', () => ({ files: { list: async () => [], write: async () => {}, rename: async () => {}, remove: async () => {} } }))
    readWithAiTool.mockResolvedValue({ kind: 'answered', text: '@intro\n系統' })
    const { writeProjectIntro } = await import('./ask')
    const result = await writeProjectIntro({ path: projects[1]!, tool: 'claude', sample: null, replace: false }, new AbortController().signal)
    expect(result).toMatchObject({ kind: 'written', intro: { text: '系統' } })
    expect(granted).toEqual([join(t.root, 'ui')])
    expect(readWithAiTool.mock.calls[0]![1].folders).toEqual([join(t.root, 'ui')])
    expect(readWithAiTool.mock.calls[0]![2]).toMatch(/^ask:intro:.+/)
  })

  it('停止時的訊號傳到執行 AI 的指令，每次執行的代號不重複', async () => {
    vi.doMock('./ask-records', () => ({ files: { list: async () => [] } }))
    readWithAiTool.mockResolvedValue({ kind: 'cancelled' })
    const { writeProjectIntro } = await import('./ask')
    const request = { path: projects[1]!, tool: 'claude', sample: null, replace: false } as const
    const controller = new AbortController()
    expect(await writeProjectIntro(request, controller.signal)).toEqual({ kind: 'cancelled' })
    await writeProjectIntro(request, controller.signal)
    const [first, second] = readWithAiTool.mock.calls
    expect(first![4]).toBe(controller.signal)
    expect(second![2]).not.toBe(first![2])
  })
})

describe('桌面版讀來源', () => {
  async function read(path: string, project = projects[0]!) {
    const { readAskSource } = await import('./ask')
    return readAskSource(project, path)
  }

  it('先取得專案的授權再讀；檔名含中文與空白', async () => {
    t.write({ 'real/文件/審核 規則.md': '三十天' })
    expect(await read('文件/審核 規則.md')).toEqual({
      ok: true,
      path: '文件/審核 規則.md',
      fullPath: join(t.root, 'real/文件/審核 規則.md'),
      text: '三十天',
      modifiedAt: 1_758_000_000_000,
    })
    expect(granted).toEqual([join(t.root, 'real')])
  })

  it('專案不在清單時沒有取得授權', async () => {
    expect(await read('a.md', join(t.root, 'other'))).toEqual({ ok: false, reason: expect.stringContaining('other is no longer in the project list') })
    expect(granted).toEqual([])
  })

  it('`.` 開頭的資料夾讀不到時寫出沒有權限', async () => {
    expect(await read('.github/ci.yml')).toEqual({ ok: false, reason: 'Specrun does not have permission to read this file.' })
  })

  it('檔案開頭有 BOM 時，回答當時記下的第一行跟打開來源時比對得上', async () => {
    t.write({ 'real/a.md': '\uFEFF第一行\n第二行\n' })
    readWithAiTool.mockResolvedValue({ kind: 'answered', text: `@answer\n好\n@sources\n${t.root}/ds/a.md:1 | 開頭` })
    const { result } = await ask()
    const source = await read('a.md')
    if (result.kind !== 'answered' || !source.ok)
      throw new Error('讀不到')
    expect(source.text).toBe('第一行\n第二行\n')
    expect(findCitedLines(source.text, result.answer.sources[0]!.notes[0]!)).toEqual({ kind: 'found', start: 1, end: 1 })
  })
  it('封存與 Park 之後找得到同一個 change 的文件，回答當時引用的行照樣比對得上', async () => {
    const files = ['proposal.md', 'design.md']
    t.write(Object.fromEntries(files.map(name => [`real/openspec/changes/add-ask/${name}`, `# ${name}\n引用的一行\n`])))
    readWithAiTool.mockResolvedValue({ kind: 'answered', text: `@answer\n好\n@sources\n${files.map(name => `${t.root}/ds/openspec/changes/add-ask/${name}:2 | 依據`).join('\n')}` })
    const { result } = await ask()
    if (result.kind !== 'answered')
      throw new Error('沒有回答')
    expect(result.answer.sources).toHaveLength(2)

    let from = join(t.root, 'real/openspec/changes/add-ask')
    for (const place of ['openspec/changes/archive/2026-12-30-add-ask', '.git/specrun-app/parked/add-ask']) {
      const to = join(t.root, 'real', place)
      mkdirSync(dirname(to), { recursive: true })
      renameSync(from, to)
      from = to
      for (const source of result.answer.sources) {
        const found = await read(source.path)
        if (!found.ok)
          throw new Error(found.reason)
        expect(found.path).toBe(`${place}/${source.path.split('/').at(-1)}`)
        expect(findCitedLines(found.text, source.notes[0]!)).toEqual({ kind: 'found', start: 2, end: 2 })
      }
    }
  })

  it('刪掉的檔案寫出找不到，其他來源照樣能讀', async () => {
    t.write({ 'real/openspec/roadmap/ask.md': '開發項' })
    rmSync(join(t.root, 'real/openspec/roadmap/ask.md'))
    const missing = { ok: false, reason: 'Could not find this file. It may have been moved or removed.' }
    expect(await read('openspec/roadmap/ask.md')).toEqual(missing)
    expect(await read('openspec/changes/gone/proposal.md')).toEqual(missing)
    expect(await read('openspec/specs/badge/spec.md')).toMatchObject({ ok: true, text: '# 會員' })
  })
})
