import type { TestFiles } from './test-files'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { askProjects, contextIn, readOverviews } from './overview'
import { createTestFiles } from './test-files'

let t: TestFiles
beforeEach(() => t = createTestFiles())
afterEach(() => t.destroy())

const overviewsOf = (...paths: string[]) => readOverviews(t.host, askProjects(paths.map(path => join(t.root, path))))
const descriptionsOf = async (path: string) => (await overviewsOf(path))[0]!.descriptions

describe('專案的簡短說明', () => {
  it('名稱、位置、規格、開發項、最上層與下一層的套件', async () => {
    t.write({
      'ds/openspec/specs/b/spec.md': '',
      'ds/openspec/specs/a/spec.md': '',
      'ds/openspec/specs/area/nested/spec.md': '',
      'ds/openspec/specs/empty/notes.md': '',
      'ds/openspec/roadmap/rest-api.md': '',
      'ds/openspec/roadmap/.hidden.md': '',
      'ds/openspec/roadmap/image.png': '',
      'ds/package.json': '{"dependencies":{"vue":"1","pinia":"1"},"devDependencies":{"vitest":"1"}}',
      'ds/frontend/package.json': '{"dependencies":{"vue":"1","nuxt":"git+https://token@example.com"}}',
      'ds/broken/package.json': '{',
      'ds/list/package.json': '{"dependencies":["x"]}',
      'ds/a/deep/package.json': '{"dependencies":{"too-deep":"1"}}',
      'ds/node_modules/package.json': '{"dependencies":{"skipped":"1"}}',
    })
    const [overview] = await overviewsOf('ds')
    expect(overview).toMatchObject({
      name: 'ds',
      path: join(t.root, 'ds'),
      realPath: join(t.root, 'ds'),
      specs: ['a', 'area/nested', 'b'],
      roadmap: ['rest-api'],
      descriptions: [],
    })
    expect(overview!.packages.sort()).toEqual(['nuxt', 'pinia', 'vue'])
    expect(JSON.stringify(overview)).not.toContain('token')
  })

  it('兩個相似的專案：看得出哪一個是展示版', async () => {
    t.write({ 'ui/CLAUDE.md': '展示版', 'ds/CLAUDE.md': '正式系統', 'ui/openspec/specs/badge/spec.md': '', 'ds/openspec/specs/badge/spec.md': '' })
    expect((await overviewsOf('ui', 'ds')).map(({ name, specs, descriptions }) => [name, specs, descriptions])).toEqual([
      ['ui', ['badge'], [{ file: 'CLAUDE.md', text: '展示版' }]],
      ['ds', ['badge'], [{ file: 'CLAUDE.md', text: '正式系統' }]],
    ])
  })

  it('有 CLAUDE.md 就不傳 README，只剩其他工具寫入的區塊時也一樣', async () => {
    t.write({
      'a/CLAUDE.md': 'about a',
      'a/README.md': 'password',
      'b/CLAUDE.md': '<!-- SPECTRA:START v1.0.2 -->\nrules\n<!-- SPECTRA:END -->\n',
      'b/README.md': 'password',
      'c/README.md': 'about c',
    })
    expect(await descriptionsOf('a')).toEqual([{ file: 'CLAUDE.md', text: 'about a' }])
    expect(await descriptionsOf('b')).toEqual([])
    expect(await descriptionsOf('c')).toEqual([{ file: 'README.md', text: 'about c' }])
  })

  it('拿掉其他工具寫入的每一個區塊；沒有結尾時不動', async () => {
    t.write({
      'a/CLAUDE.md': '<!-- SPECTRA:START v1 -->\nx\n<!-- OTHER:END -->\n<!-- SPECTRA:END -->\nkeep 1\n<!-- OPENSPEC:START -->\ny\n<!-- OPENSPEC:END -->\nkeep 2',
      'b/CLAUDE.md': '<!-- SPECTRA:START -->\nkeep',
    })
    expect((await descriptionsOf('a'))[0]!.text).toBe('keep 1\n\nkeep 2')
    expect((await descriptionsOf('b'))[0]!.text).toContain('keep')
  })

  it('每個檔案各取前 2,000 字，區塊不佔字數，不切開 emoji', async () => {
    t.write({
      'a/CLAUDE.md': `<!-- X:START -->${'x'.repeat(3000)}<!-- X:END -->${'中'.repeat(1999)}😀tail`,
      'a/openspec/config.yaml': `context: |\n  ${'文'.repeat(2500)}`,
    })
    expect(await descriptionsOf('a')).toEqual([
      { file: 'CLAUDE.md', text: '中'.repeat(1999) },
      { file: 'openspec/config.yaml', text: '文'.repeat(2000) },
    ])
  })

  it('有介紹的用介紹，不讀檔案的開頭與 context；沒有介紹的照舊', async () => {
    t.write({
      'ds/CLAUDE.md': '開發指令',
      'ds/openspec/config.yaml': 'context: 會員',
      'ds/openspec/specs/badge/spec.md': '',
      'ds/package.json': '{"dependencies":{"vue":"1"}}',
      'ui/CLAUDE.md': '展示版',
    })
    const [ds, ui] = await readOverviews(t.host, askProjects([join(t.root, 'ds'), join(t.root, 'ui')]), [{ path: join(t.root, 'ds'), text: '會員管理系統', by: 'ai' }])
    expect(ds).toMatchObject({ intro: '會員管理系統', specs: ['badge'], packages: ['vue'], descriptions: [] })
    expect(ui!.descriptions).toEqual([{ file: 'CLAUDE.md', text: '展示版' }])
    expect(ui).not.toHaveProperty('intro')
  })

  it('介紹超過 2,000 字只取前 2,000 字，不切開 emoji', async () => {
    t.write({ 'ds/x': '' })
    const [ds] = await readOverviews(t.host, askProjects([join(t.root, 'ds')]), [{ path: join(t.root, 'ds'), text: `  ${'中'.repeat(1999)}😀tail`, by: 'user' }])
    expect(ds!.intro).toBe('中'.repeat(1999))
  })

  it('資料夾不存在、換成檔案、什麼都沒有：前兩個略過', async () => {
    t.write({ 'file': '', 'empty/x.txt': '', 'gone/x.txt': '' })
    rmSync(join(t.root, 'gone'), { recursive: true })
    const read = await overviewsOf('gone', 'file', 'empty')
    expect(read).toEqual([expect.objectContaining({ name: 'empty', specs: [], roadmap: [], packages: [], descriptions: [] })])
  })

  it('同名的兩個專案：名稱帶上一層；清單上的路徑是 symlink 時另外留真路徑', async () => {
    t.write({ 'one/app/CLAUDE.md': '1', 'two/app/CLAUDE.md': '2' })
    t.link('link', 'two')
    expect((await overviewsOf('one/app', 'link/app')).map(({ name, path, realPath }) => [name, path, realPath])).toEqual([
      ['one/app', join(t.root, 'one/app'), join(t.root, 'one/app')],
      ['link/app', join(t.root, 'link/app'), join(t.root, 'two/app')],
    ])
  })

  it('指到專案裡別的檔案的 CLAUDE.md symlink 照讀', async () => {
    t.write({ 'a/AGENTS.md': 'shared rules', 'a/README.md': 'readme' })
    t.link('a/CLAUDE.md', 'a/AGENTS.md')
    expect(await descriptionsOf('a')).toEqual([{ file: 'CLAUDE.md', text: 'shared rules' }])
  })

  it('不讀指到專案外的 symlink，也不讀像密碼的檔案', async () => {
    t.write({ 'outside/about.md': 'OUTSIDE', 'outside/specs/x/spec.md': '', 'a/.env': 'TOKEN', 'a/AGENTS.md': 'inside', 'a/openspec/x': '', 'b/x': '', 'c/x': '', 'a/secrets/package.json': '{"dependencies":{"hidden":"1"}}' })
    t.link('a/CLAUDE.md', 'outside/about.md')
    t.link('a/README.md', '.env')
    t.link('a/openspec/specs', 'outside/specs')
    t.link('b/README.md', 'a/.env')
    t.link('c/CLAUDE.md', 'c/x')
    expect((await overviewsOf('a'))[0]).toMatchObject({ specs: [], packages: [], descriptions: [] })
    expect(await descriptionsOf('b')).toEqual([])
  })
})

describe('config.yaml 的 context', () => {
  it.each([
    ['多行', 'schema: x\n\ncontext: |\n  one\n\n    two\n# comment\nrules:\n  a: b\n', 'one\n\n  two'],
    ['去掉結尾換行的寫法、CRLF', 'context: >-\r\n  one\r\n  two\r\n', 'one\ntwo'],
    ['一行', 'context: Vue app # note\nschema: x', 'Vue app'],
    ['引號', 'context: "a # b" # note', 'a # b'],
    ['空的', 'context:\nschema: x', ''],
    ['只有註解裡的範例', '# Example:\n#   context: |\n#     Tech stack', ''],
    ['在別的設定底下', 'rules:\n  context: x', ''],
  ])('%s', (_, yaml, expected) => {
    expect(contextIn(yaml)).toBe(expected)
  })
})
