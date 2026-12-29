import type { AiToolId } from '../ai-tools'
import type { AskFolder } from './places'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createStepReader, MAX_LABEL_LENGTH } from './events'

const DEMO: AskFolder = { name: 'demo', path: '/projects/demo', realPath: '/projects/demo' }
const NESTED: AskFolder = { name: 'nested', path: '/projects/demo/nested', realPath: '/projects/demo/nested' }
const TMP: AskFolder = { name: 'tmp', path: '/tmp/app', realPath: '/private/tmp/app' }
const PROJECTS = [DEMO, NESTED, TMP]

function readLines(tool: AiToolId, lines: string[]) {
  const read = createStepReader(tool, PROJECTS)
  return lines.flatMap(line => read(line)).map(({ kind, project, label }) => [kind, project, label])
}

const fixture = (tool: AiToolId) => readFileSync(join(import.meta.dirname, 'fixtures', `${tool}.jsonl`), 'utf8').split('\n')

let nextId = 0
const useTool = (name: string, input: unknown) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'x' }, { type: 'tool_use', id: `t${nextId++}`, name, input }] } })
const runCommand = (script: string) => JSON.stringify({ type: 'item.started', item: { id: `i${nextId++}`, type: 'command_execution', command: `/bin/zsh -lc '${script.replaceAll('\'', '\'"\'"\'')}'` } })

describe('真的輸出', () => {
  it('claude Code：每個工具一個動作，沒有回答與結果', () => {
    const steps = readLines('claude', fixture('claude'))
    expect(steps).toHaveLength(23)
    expect(steps[0]).toEqual(['read', 'demo', 'src/a.ts'])
    expect(steps[1]).toEqual(['read', null, '/top/outside/notes.txt'])
    expect(steps.slice(-7)).toEqual([
      ['read', 'demo', 'plain.txt'],
      ['search', 'demo', 'kwq7'],
      ['search', null, 'kwq7'],
      ['search', 'demo', '**/*'],
      ['search', 'demo', 'badge|application'],
      ['read', 'demo', 'badge-application spec'],
      ['read', 'demo', 'src/badge/submit.ts'],
    ])
  })

  it('codex：每個指令一個動作，被沙箱拒絕的搜尋也列出', () => {
    const steps = readLines('codex', fixture('codex'))
    expect(steps).toHaveLength(23)
    expect(steps[0]).toEqual(['read', 'demo', 'src/a.ts'])
    expect(steps.slice(-6)).toEqual([
      ['search', 'demo', 'kwq7'],
      ['search', null, 'kwq7'],
      ['other', null, 'touch "/projects/demo/new.txt"'],
      ['search', 'demo', 'all files'],
      ['read', 'demo', 'badge-application spec'],
      ['read', 'demo', 'src/badge/submit.ts'],
    ])
  })
})

describe('規格、開發項、change 的文件與程式檔案', () => {
  const FILES = [
    ['openspec/specs/badge/spec.md', 'badge spec'],
    ['openspec/specs/area/badge/spec.md', 'area/badge spec'],
    ['openspec/roadmap/rest-api.md', 'rest-api roadmap'],
    ['openspec/changes/add-x/design.md', 'add-x / design.md'],
    ['openspec/changes/archive/2026-01-02-add-x/specs/y/spec.md', 'add-x / specs/y/spec.md'],
    ['openspec/config.yaml', 'openspec/config.yaml'],
    ['src/中 文.ts', 'src/中 文.ts'],
  ] as const

  it.each(FILES)('%s', (path, label) => {
    expect(readLines('claude', [useTool('Read', { file_path: `/projects/demo/${path}` })])).toEqual([['read', 'demo', label]])
    expect(readLines('codex', [runCommand(`cat "/projects/demo/${path}"`)])).toEqual([['read', 'demo', label]])
  })

  it('對回專案：專案裡的專案、清單上的路徑與真路徑、..', () => {
    const projectOf = (path: string) => readLines('claude', [useTool('Read', { file_path: path })])[0]!.slice(1)
    expect(projectOf('/projects/demo/nested/a.ts')).toEqual(['nested', 'a.ts'])
    expect(projectOf('/tmp/app/a.ts')).toEqual(['tmp', 'a.ts'])
    expect(projectOf('/private/tmp/app/a.ts')).toEqual(['tmp', 'a.ts'])
    expect(projectOf('/projects/demo/../other/a.ts')).toEqual([null, '/projects/demo/../other/a.ts'])
    expect(projectOf('/projects/demo-2/a.ts')).toEqual([null, '/projects/demo-2/a.ts'])
  })
})

describe('專案裡用 symlink 放著另一個專案', () => {
  it('不論寫清單上的路徑或真路徑，都歸到裡面那一個', () => {
    const inner: AskFolder = { name: 'inner', path: '/projects/demo/link', realPath: '/elsewhere/inner' }
    const read = createStepReader('claude', [DEMO, inner])
    const steps = ['/projects/demo/link/openspec/specs/x/spec.md', '/elsewhere/inner/openspec/roadmap/y.md']
      .flatMap(path => read(useTool('Read', { file_path: path })))
    expect(steps.map(({ project, label }) => [project, label])).toEqual([['inner', 'x spec'], ['inner', 'y roadmap']])
  })
})

describe('claude Code 的其他情況', () => {
  it('glob 的 pattern 是完整路徑；沒有寫在哪裡搜尋；認不出的工具；少了參數', () => {
    expect(readLines('claude', [
      useTool('Glob', { pattern: '/projects/demo/src/**/*.vue' }),
      useTool('Grep', { pattern: 'map' }),
      useTool('WebFetch', { url: 'https://example.com' }),
      useTool('Read', {}),
    ])).toEqual([['search', 'demo', 'src/**/*.vue'], ['search', null, 'map'], ['other', null, 'WebFetch'], ['other', null, 'Read']])
  })
})

describe('codex 的指令', () => {
  it.each([
    ['sed -n \'1,200p\' /projects/demo/a.ts', [['read', 'demo', 'a.ts']]],
    ['nl -ba /projects/demo/a.ts | sed -n \'1,80p\'', [['read', 'demo', 'a.ts']]],
    ['head -n 50 /projects/demo/a.ts && tail -20 /projects/demo/b.ts', [['read', 'demo', 'a.ts'], ['read', 'demo', 'b.ts']]],
    ['sed -n \'1,9p\' /projects/demo/a.ts; printf \'\\n--\\n\'; sed -n \'9,20p\' /projects/demo/a.ts', [['read', 'demo', 'a.ts']]],
    ['rg -n -C 3 -g \'*.ts\' "map|地圖" /projects/demo /projects/demo/nested 2>/dev/null | head -50', [['search', 'demo', 'map|地圖'], ['search', 'nested', 'map|地圖']]],
    ['rg -ne foo -e bar /projects/demo || true', [['search', 'demo', 'foo bar']]],
    ['rg --files -g \'*.vue\' /projects/demo | rg badge | sort', [['search', 'demo', '*.vue']]],
    ['cd /projects/demo && rg foo && cat src/a.ts', [['search', 'demo', 'foo'], ['read', 'demo', 'src/a.ts']]],
    ['grep -RIn --include=\'*.cs\' "foo$" /projects/demo/src', [['search', 'demo', 'foo$']]],
    ['find /projects/demo -type f -name \'*.md\' | head', [['search', 'demo', '*.md']]],
    ['ls -la /projects/demo/src', [['search', 'demo', 'src']]],
    ['cat /projects/demo/$\u200Bname.ts', [['other', null, 'cat /projects/demo/$name.ts']]],
    ['rg \'$\u200BHOME\' /projects/demo', [['search', 'demo', '$HOME']]],
  ])('%s', (script, expected) => {
    expect(readLines('codex', [runCommand(script)])).toEqual(expected)
  })

  it.each([
    'sed -i \'\' \'s/a/b/\' /projects/demo/a.ts',
    'find /projects/demo -name x -delete',
    'cat /projects/demo/a.ts > /projects/demo/b.ts',
    'cat "$(rg -l foo /projects/demo)"',
    'rg -l foo /projects/demo | xargs cat',
    'git -C /projects/demo log',
    'pwd',
    'cat \'unfinished',
    'constructor /projects/demo',
    'sed -ni p /projects/demo/a.ts',
    'sed --in-place=.bak s/a/b/ /projects/demo/a.ts',
    'echo x >> /projects/demo/a.ts',
    'cat /projects/demo/a.ts | tee /projects/demo/b.ts',
    'cat /projects/demo/a.ts && rm /projects/demo/a.ts',
    'cat /projects/demo/a.ts 2>/projects/demo/err.txt',
    'cat /projects/demo/a.ts & rm /projects/demo/a.ts',
    'apply_patch <<EOF',
    'sed -I \'\' \'s/a/b/\' /projects/demo/a.ts',
  ])('認不出時列出整個指令：%s', (script) => {
    expect(readLines('codex', [runCommand(script)])).toEqual([['other', null, script]])
  })

  it.each([
    ['cat "/projects/demo/a && rm b > c.ts"', [['read', 'demo', 'a && rm b > c.ts']]],
    ['cat \'/projects/demo/a | b; c.ts\'', [['read', 'demo', 'a | b; c.ts']]],
    ['cat /projects/demo/a\\ b.ts', [['read', 'demo', 'a b.ts']]],
    ['rg -n "sed -i|a > b && c" /projects/demo', [['search', 'demo', 'sed -i|a > b && c']]],
  ])('引號裡的符號不算指令：%s', (script, expected) => {
    expect(readLines('codex', [runCommand(script)])).toEqual(expected)
  })

  it('開始與完成只算一次，只有完成時也列出；太長的指令截短成一行', () => {
    const item = { id: 'a', type: 'command_execution', command: '/bin/zsh -lc \'cat /projects/demo/a.ts\'' }
    const read = createStepReader('codex', PROJECTS)
    expect(read(JSON.stringify({ type: 'item.started', item }))).toHaveLength(1)
    expect(read(JSON.stringify({ type: 'item.completed', item }))).toEqual([])
    expect(read(JSON.stringify({ type: 'item.completed', item: { ...item, id: 'b' } }))).toHaveLength(1)
    const [[, , label]] = readLines('codex', [runCommand(`python3 -c "${'x\n'.repeat(500)}"`)]) as [[string, null, string]]
    expect(label).toHaveLength(MAX_LABEL_LENGTH)
    expect(label).not.toContain('\n')
  })

  it('不是指令的項目：認不出的列出，訊息與包在外面的項目不列', () => {
    const lines = [
      { id: 'a', type: 'mcp_tool_call', tool: 'lookup' },
      { id: 'b', type: 'web_search' },
      { id: 'c', type: 'tool_call', tool: 'exec' },
      { id: 'd', type: 'agent_message', text: 'x' },
      { id: 'e', type: 'reasoning' },
      { id: 'f', type: 'error', message: 'x' },
    ].map(item => JSON.stringify({ type: 'item.completed', item }))
    expect(readLines('codex', lines)).toEqual([['other', null, 'lookup'], ['other', null, 'web_search']])
  })
})

describe('夾雜 shell 印的文字', () => {
  it.each(['claude', 'codex'] as const)('%s：空行、文字、不完整或形狀不對的 JSON 都略過', (tool) => {
    const lines = ['', 'Welcome!', '{broken', '[1, null]', 'null', '{}', '{"type":"assistant"}', '{"type":"assistant","message":{"content":[null,"x"]}}', '{"type":"item.started","item":null}']
    expect(readLines(tool, lines)).toEqual([])
  })
})
