import type { TestFiles } from './test-files'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AI_TOOLS } from '../ai-tools'
import { parseAnswer } from './answer'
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
    expect(await parse(`@projects\n${at('ds')}\n@answer\n送出後等縣市審核。\n@body\n## 流程\n\n- 一\n@sources\n${at('ds/openspec/specs/badge/spec.md')}:4-9 | 審核流程\n${at('ds/src/submit.ts')} | 送出`)).toEqual({
      projects: [ds],
      conclusion: '送出後等縣市審核。',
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

  it('路徑有空白與中文', async () => {
    mkdirSync(at('ds/文件 夾'))
    t.write({ 'ds/文件 夾/說 明.md': '' })
    expect(await pathsOf(`${at('ds/文件 夾/說 明.md')}:1 | x`)).toEqual(['文件 夾/說 明.md'])
  })
})
