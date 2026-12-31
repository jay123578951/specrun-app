import type { TestFiles } from './test-files'
import type { Source } from './types'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AI_TOOLS } from '../ai-tools'
import { parseAnswer } from './answer'
import { findCitedLines } from './cited-lines'
import { MAX_SOURCE_BYTES } from './source-file'
import { createTestFiles } from './test-files'

let t: TestFiles
beforeEach(() => {
  t = createTestFiles()
  t.write({ 'ds/openspec/specs/badge/spec.md': '', 'ds/src/submit.ts': '', 'ui/src/a.ts': '', 'other/a.ts': '' })
})
afterEach(() => t.destroy())

const parse = (text: string, names = ['ds', 'ui']) => parseAnswer(t.host, names.map(name => t.folder(name)), text)
const sourcesOf = async (...lines: string[]) => (await parse(`@answer\nx\n@sources\n${lines.join('\n')}`)).sources
const pathsOf = async (...lines: string[]) => (await sourcesOf(...lines)).map(source => source.path)
const at = (path: string) => join(t.root, path)

describe('回答的格式', () => {
  it('完整的格式', async () => {
    const ds = { path: at('ds'), name: 'ds' }
    expect(await parse(`@projects\n${at('ds')}\n@answer\n送出後等主管審核。\n@body\n## 流程\n\n- 一\n@sources\n${at('ds/openspec/specs/badge/spec.md')}:4-9 | 審核流程\n${at('ds/src/submit.ts')} | 送出`)).toEqual({
      projects: [ds],
      conclusion: '送出後等主管審核。',
      body: '## 流程\n\n- 一',
      sources: [
        { project: ds, path: 'openspec/specs/badge/spec.md', name: 'badge', notes: [{ text: '審核流程', line: 4, endLine: 9 }] },
        { project: ds, path: 'src/submit.ts', name: 'submit.ts', notes: [{ text: '送出' }] },
      ],
    })
  })

  it.each(['只有一段文字\n\n第二段 ', '@body\nx', '@answer\n\n@body\n', ''])('沒有照格式時原樣顯示：%j', async (text) => {
    expect(await parse(text)).toEqual({ projects: [], conclusion: '', body: text, sources: [] })
  })

  it('沒有來源、沒有補充內容、內容接在標記後面、CRLF、前面有別的文字', async () => {
    expect(await parse('Done.\r\n@projects ds, ui\r\n@answer 是。\r\n@body\r\n@sources\r\n')).toMatchObject({ projects: [{ name: 'ds' }, { name: 'ui' }], conclusion: '是。', body: '', sources: [] })
    expect(await parse('@answer\n是。')).toEqual({ projects: [], conclusion: '是。', body: '', sources: [] })
  })

  it('補充內容裡有標記的名稱時不切斷', async () => {
    const { body, sources } = await parse(`@answer\nx\n@body\n\`\`\`\n@answer\n@sources\n\`\`\`\n@bodyguard\n@sources\n${at('ds/src/submit.ts')}`)
    expect(body).toBe('```\n@answer\n@sources\n```\n@bodyguard')
    expect(sources).toHaveLength(1)
  })

  it('程式碼區塊裡的標記不算：不會蓋掉真的來源與補充內容', async () => {
    const real = at('ds/src/submit.ts')
    const after = await parse(`@answer\nx\n@sources\n${real}\n~~~text\n@sources\n${at('ui/src/a.ts')}\n~~~`)
    expect(after.sources.map(source => source.path)).toContain('src/submit.ts')
    const before = await parse('@answer\nx\n```md\n@body\n範例\n````\n@body\ny')
    expect(before).toMatchObject({ conclusion: 'x\n```md\n@body\n範例\n````', body: 'y' })
  })

  it('整份回答被包在程式碼區塊裡：照樣讀得出格式', async () => {
    for (const fence of ['```', '````']) {
      const answer = await parse(`${fence}\n@projects ds\n@answer\n是。\n@body\n\`\`\`ts\nsend()\n\`\`\`\n@sources\n${at('ds/src/submit.ts')} | 送出\n${fence}`)
      expect(answer).toMatchObject({ projects: [{ name: 'ds' }], conclusion: '是。', body: '```ts\nsend()\n```', sources: [{ path: 'src/submit.ts' }] })
      expect(answer.sources).toHaveLength(1)
    }
  })

  it('程式碼區塊漏掉收尾：後面的標記照常認得', async () => {
    const answer = await parse(`@answer\nx\n@body\n\`\`\`ts\nsend()\n@sources\n${at('ds/src/submit.ts')}`)
    expect(answer).toMatchObject({ conclusion: 'x', body: '```ts\nsend()', sources: [{ path: 'src/submit.ts' }] })
  })

  it('專案：寫路徑或名稱都認得，重複的合成一個，不在這次範圍的不列', async () => {
    const { projects } = await parse(`@projects\n- \`${at('ds')}\`\nds\n${at('other')}\nnope\n@answer\nx`)
    expect(projects.map(project => project.name)).toEqual(['ds'])
  })
})

describe('來源', () => {
  it('專案裡的專案：來源歸到裡面那一個，跟清單順序無關', async () => {
    t.write({ 'ds/inner/b.ts': '' })
    const answer = `@projects\n${at('ds/inner')}\n@answer\nx\n@sources\n${at('ds/inner/b.ts')}\n${at('ds/src/submit.ts')}`
    for (const names of [['ds', 'ds/inner'], ['ds/inner', 'ds']]) {
      const { projects, sources } = await parse(answer, names)
      expect(projects.map(project => project.name)).toEqual(['ds/inner'])
      expect(sources.map(({ project, path }) => [project.name, path])).toEqual([['ds/inner', 'b.ts'], ['ds', 'src/submit.ts']])
    }
  })

  it('清單上的路徑是 symlink：AI 照著傳給它的真路徑寫，仍對回清單上的專案', async () => {
    t.link('linked', 'ui')
    const { projects, sources } = await parse(`@projects\n${at('ui')}\n@answer\nx\n@sources\n${at('ui/src/a.ts')}`, ['linked'])
    expect(projects).toEqual([{ path: at('linked'), name: 'linked' }])
    expect(sources.map(source => source.project)).toEqual([{ path: at('linked'), name: 'linked' }])
  })

  // Codex 收到的內容裡，`$` 與名稱之間有零寬空格，它照抄路徑時會一起抄回來
  it('專案資料夾名稱含 $名稱：照抄傳給 Codex 的路徑仍列得出專案與來源', async () => {
    t.write({ '$work/a.ts': '' })
    const sent = AI_TOOLS.find(tool => tool.id === 'codex')!.protectInput(at('$work'))
    const { projects, sources } = await parse(`@projects\n${sent}\n@answer\nx\n@sources\n${sent}/a.ts`, ['$work'])
    expect(projects.map(project => project.name)).toEqual(['$work'])
    expect(sources.map(source => source.path)).toEqual(['a.ts'])
  })

  it('不存在、在別的專案、是資料夾、不是完整路徑：不列，其他照常', async () => {
    expect(await pathsOf(at('ds/nope.ts'), at('other/a.ts'), at('ds/src'), at('ds'), 'src/submit.ts', 'package.json', `${at('ds')}/../other/a.ts`, at('ui/src/a.ts'))).toEqual(['src/a.ts'])
  })

  it('像密碼的檔案不列：大小寫、範例檔、資料夾、指過去的 symlink', async () => {
    t.write({ 'ds/.env.example': '', 'ds/.NPMRC': '', 'ds/keys/ID_rsa.pub': '', 'ds/src/my-Secret.txt': '', 'ds/secrets/plain.md': '' })
    t.link('ds/plain.txt', 'ds/.env.example')
    t.link('ds/credentials.txt', 'ds/src/submit.ts')
    expect(await pathsOf(...['.env.example', '.NPMRC', 'keys/ID_rsa.pub', 'src/my-Secret.txt', 'secrets/plain.md', 'plain.txt', 'credentials.txt', 'src/submit.ts'].map(path => at(`ds/${path}`)))).toEqual(['src/submit.ts'])
  })

  it('專案的上層資料夾名稱像密碼時照常列出', async () => {
    t.write({ 'secret/app/a.ts': '' })
    const { sources } = await parse(`@answer\nx\n@sources\n${at('secret/app/a.ts')}`, ['secret/app'])
    expect(sources).toHaveLength(1)
  })

  it('symlink：指到專案外的不列，專案本身是 symlink 時對得回來', async () => {
    t.link('ds/out.ts', 'other/a.ts')
    t.link('linked', 'ui')
    expect(await pathsOf(at('ds/out.ts'))).toEqual([])
    const { sources } = await parse(`@answer\nx\n@sources\n${at('ui/src/a.ts')}\n${at('linked/src/a.ts')}`, ['linked'])
    expect(sources).toEqual([{ project: { path: at('linked'), name: 'linked' }, path: 'src/a.ts', name: 'a.ts', notes: [] }])
  })

  it('同一個檔案的多個說明合成一筆，兩個專案的同名檔案分開', async () => {
    t.write({ 'ds/src/a.ts': '' })
    const file = at('ds/src/a.ts')
    expect((await sourcesOf(`${file}:3 | one`, `${at('ui/src/a.ts')} | ui`, `- \`${file}:8-12\` | two | three`, file)).map(({ project, notes }) => [project.name, notes])).toEqual([
      ['ds', [{ text: 'one', line: 3 }, { text: 'two | three', line: 8, endLine: 12 }]],
      ['ui', [{ text: 'ui' }]],
    ])
  })

  it.each([
    [':5', { line: 5 }],
    [':5-9', { line: 5, endLine: 9 }],
    [':L5-L9', { line: 5, endLine: 9 }],
    [':5–9', { line: 5, endLine: 9 }],
    [':5-9, 20-30', { line: 5, endLine: 9 }],
    [':9-5', { line: 9 }],
    [':12:5', { line: 12 }],
    [':L12:5', { line: 12 }],
    [':12:5-14:2', { line: 12, endLine: 14 }],
  ])('行號 %s', async (suffix, lines) => {
    expect((await sourcesOf(`${at('ds/src/submit.ts')}${suffix} | x`))[0]!.notes).toEqual([{ text: 'x', ...lines }])
  })

  it('引用的內容記成代碼：一行、範圍、超過檔案結尾的收到最後一行、整段空白不記', async () => {
    t.write({ 'ds/src/a.ts': 'one\ntwo\nthree\n\n \n' })
    const file = at('ds/src/a.ts')
    const [{ notes }] = await sourcesOf(`${file}:2 | 一行`, `${file}:1-3 | 範圍`, `${file}:3-99 | 超過`, `${file}:4-5 | 空白`) as [Source]
    const mark = expect.any(String)
    expect(notes).toStrictEqual([
      { text: '一行', line: 2, mark },
      { text: '範圍', line: 1, endLine: 3, mark },
      { text: '超過', line: 3, endLine: 5, mark },
      { text: '空白', line: 4, endLine: 5 },
    ])
  })

  it('每個引用記的是自己那幾行：檔案改過後各自找得到或算改過，不保存原文', async () => {
    t.write({ 'ds/src/a.ts': 'alpha()\nbravo()\ncharlie()\ndelta()\n' })
    const file = at('ds/src/a.ts')
    const sources = await sourcesOf(`${file}:2 | 一`, `${file}:3-4 | 二`)
    expect(JSON.stringify(sources)).not.toMatch(/alpha|bravo|charlie|delta/)

    const edited = 'new()\nalpha()\nbravo()\ncharlie()\nchanged()\n'
    expect(sources[0]!.notes.map(note => findCitedLines(edited, note))).toEqual([
      { kind: 'found', start: 3, end: 3 },
      { kind: 'changed', near: 3 },
    ])
  })

  it('不能列出的檔案與超出檔案的行號：不讀前者的內容，後者照樣列出、不記代碼', async () => {
    t.write({ 'ds/.env': 'KEY=1\n', 'other/b.ts': 'x\n', 'ds/src/a.ts': 'one\n' })
    t.link('ds/plain.txt', 'ds/.env')
    t.link('ds/out.ts', 'other/b.ts')
    const readText = vi.spyOn(t.host, 'readText')
    expect(await sourcesOf(...['ds/.env', 'ds/plain.txt', 'ds/out.ts', 'other/b.ts'].map(path => `${at(path)}:1 | x`))).toEqual([])
    expect(readText).not.toHaveBeenCalled()
    expect((await sourcesOf(`${at('ds/src/a.ts')}:9 | x`))[0]!.notes).toStrictEqual([{ text: 'x', line: 9 }])
  })

  it('讀不到內容時來源照樣留著，沒有行號時不讀檔', async () => {
    const readText = vi.spyOn(t.host, 'readText').mockRejectedValue(new Error('EACCES'))
    expect((await sourcesOf(`${at('ds/src/submit.ts')} | x`))[0]!.notes).toStrictEqual([{ text: 'x' }])
    expect(readText).not.toHaveBeenCalled()
    expect((await sourcesOf(`${at('ds/src/submit.ts')}:3 | x`))[0]!.notes).toStrictEqual([{ text: 'x', line: 3 }])
    expect(readText).toHaveBeenCalledOnce()
  })

  it('超過 2 MB 的來源照樣列出，不讀內容、不記代碼；剛好 2 MB 仍記', async () => {
    const head = 'one\n'
    t.write({
      'ds/full.md': head + 'a'.repeat(MAX_SOURCE_BYTES - head.length),
      'ds/over.md': head + 'a'.repeat(MAX_SOURCE_BYTES - head.length + 1),
      'ds/wide.md': head + '字'.repeat(Math.ceil(MAX_SOURCE_BYTES / 3)),
    })
    const readText = vi.spyOn(t.host, 'readText')
    const sources = await sourcesOf(...['over.md', 'wide.md', 'full.md'].map(name => `${at(`ds/${name}`)}:1 | x`))

    expect(sources.map(source => source.path)).toEqual(['over.md', 'wide.md', 'full.md'])
    expect(sources.map(source => source.notes)).toStrictEqual([
      [{ text: 'x', line: 1 }],
      [{ text: 'x', line: 1 }],
      [{ text: 'x', line: 1, mark: expect.any(String) }],
    ])
    expect(readText.mock.calls).toEqual([[at('ds/full.md')]])
  })

  it('查不到大小時來源照樣留著，不讀內容、不記代碼', async () => {
    t.write({ 'ds/a.ts': 'one\n', 'ds/b.ts': 'two\n' })
    vi.spyOn(t.host, 'stat').mockRejectedValue(new Error('EACCES'))
    const readText = vi.spyOn(t.host, 'readText')
    const sources = await sourcesOf(`${at('ds/a.ts')}:1 | a`, `${at('ds/b.ts')}:1 | b`)

    expect(sources.map(source => [source.path, source.notes])).toStrictEqual([
      ['a.ts', [{ text: 'a', line: 1 }]],
      ['b.ts', [{ text: 'b', line: 1 }]],
    ])
    expect(readText).not.toHaveBeenCalled()
  })

  it('同一個檔案的好幾個引用只讀一次，每個引用都記自己那幾行；下一次回答重新讀', async () => {
    const original = 'alpha\nbravo\ncharlie\ndelta\n'
    t.write({ 'ds/a.ts': original, 'ds/b.ts': original })
    t.link('ds/alias.ts', 'ds/a.ts')
    const readText = vi.spyOn(t.host, 'readText')
    const lines = [
      `${at('ds/a.ts')}:1 | 一`,
      `${at('ds/a.ts')}:2-3 | 二`,
      `${at('ds/alias.ts')}:4 | 三`,
      `${at('ds/b.ts')}:2 | 四`,
    ]
    const sources = await sourcesOf(...lines)

    expect(readText.mock.calls.map(([path]) => path).sort()).toEqual([at('ds/a.ts'), at('ds/b.ts')])
    const notes = sources.flatMap(source => source.notes)
    expect(notes.map(note => findCitedLines(original, note))).toEqual([
      { kind: 'found', start: 1, end: 1 },
      { kind: 'found', start: 2, end: 3 },
      { kind: 'found', start: 4, end: 4 },
      { kind: 'found', start: 2, end: 2 },
    ])

    await sourcesOf(...lines)
    expect(readText).toHaveBeenCalledTimes(4)
  })

  it('路徑有空白與中文', async () => {
    mkdirSync(at('ds/文件 夾'))
    t.write({ 'ds/文件 夾/說 明.md': '' })
    expect(await pathsOf(`${at('ds/文件 夾/說 明.md')}:1 | x`)).toEqual(['文件 夾/說 明.md'])
  })
})
