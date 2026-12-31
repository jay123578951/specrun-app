import type { TaskSection } from './task-sections'
import { describe, expect, it } from 'vitest'
import { countTasks } from '../api/task-progress'
import { currentSection, taskSections } from './task-sections'

function parse(source: string): TaskSection[] {
  const sections = taskSections(source)
  const sum = (key: 'completedTasks' | 'totalTasks') => sections.reduce((total, section) => total + section[key], 0)
  expect({ completedTasks: sum('completedTasks'), totalTasks: sum('totalTasks') }).toEqual(countTasks(source))
  return sections
}

const titles = (source: string) => parse(source).map(section => section.title)

describe('taskSections', () => {
  it('11 段中第 8 段做一部分：目前分段是第 8 段', () => {
    const source = ['# Tasks', '']
    for (let n = 1; n <= 11; n++) {
      const second = n < 8 ? 'x' : ' '
      const first = n <= 8 ? 'x' : ' '
      source.push(`## ${n}. 第 ${n} 段`, '', `- [${first}] ${n}.1 前半`, `- [${second}] ${n}.2 後半`, '')
    }
    const sections = parse(source.join('\n'))

    expect(sections).toHaveLength(11)
    expect(sections[6]).toEqual({ title: '第 7 段', completedTasks: 2, totalTasks: 2 })
    expect(currentSection(sections)).toEqual({ title: '第 8 段', completedTasks: 1, totalTasks: 2 })
    expect(sections.indexOf(currentSection(sections)!)).toBe(7)
  })

  it.each([
    ['1. 後端：欄位', '後端：欄位'],
    ['10. 前端：提報', '前端：提報'],
    ['1b. 形態修正', '形態修正'],
    ['2.1. Wiring', 'Wiring'],
    ['3) Docs', 'Docs'],
    ['4、文件', '文件'],
    ['Workflow follow-up', 'Workflow follow-up'],
    ['3 retries on failure', '3 retries on failure'],
    ['1.5x 縮放', '1.5x 縮放'],
    ['1.後端', '後端'],
    ['2.1 標題', '2.1 標題'],
    ['1.', '1.'],
    ['1. `task-line.ts` 的 **判斷**', 'task-line.ts 的 判斷'],
    ['1. 照 [design](design.md) 改 *兩處*', '照 design 改 兩處'],
    ['**1. `ParkButton.vue` 抽出**', 'ParkButton.vue 抽出'],
    ['`src/*.ts` 與 `src/*.vue`', 'src/*.ts 與 src/*.vue'],
    ['snake_case_name 與 src/* 與 dist/*', 'snake_case_name 與 src/* 與 dist/*'],
  ])('標題 `%s` → `%s`', (heading, title) => {
    expect(titles(`## ${heading}\n\n- [ ] a\n`)).toEqual([title])
  })

  it.each([
    ['__粗體__ 標題', '粗體 標題'],
    ['_斜體_ 標題', '斜體 標題'],
    ['~~舊做法~~ 新做法', '舊做法 新做法'],
    ['後端 ##', '後端'],
    ['src/**/*.ts 的檢查', 'src/**/*.ts 的檢查'],
  ])('標題 `%s` 顯示的字跟 markdown 畫出來的一樣：`%s`', (heading, title) => {
    expect(titles(`## ${heading}\n\n- [ ] a\n`)).toEqual([title])
  })

  it('沒有任務的分段不計', () => {
    expect(titles('## 1. A\n\n- [x] a\n\n## 2. 說明\n\n只有文字\n\n- 一般清單\n\n## 3. C\n\n- [ ] c\n')).toEqual(['A', 'C'])
  })

  it('沒有 `##`：一段 Tasks；`#` 與 `###` 不分段', () => {
    expect(parse('# 標題\n\n- [x] a\n\n### 小標\n\n- [ ] b\n'))
      .toEqual([{ title: 'Tasks', completedTasks: 1, totalTasks: 2 }])
  })

  it('第一個 `##` 之前的任務自成一段 Tasks，不會漏算', () => {
    expect(titles('- [ ] 先做這個\n\n## 1. A\n\n- [ ] a\n')).toEqual(['Tasks', 'A'])
  })

  it('全部做完：沒有目前分段', () => {
    const sections = parse('## 1. A\n- [x] a\n## 2. B\n- [x] b\n')
    expect(sections).toHaveLength(2)
    expect(currentSection(sections)).toBeNull()
  })

  it('目前分段是第一個沒做完的，後面的分段已經勾了一部分也一樣', () => {
    const sections = parse('## 1. A\n- [x] a\n## 2. B\n- [ ] b\n## 3. C\n- [x] c\n- [ ] d\n## 4. D\n- [x] e\n')

    expect(currentSection(sections)?.title).toBe('B')
  })

  it.each([
    ['全部沒勾', '## 1. A\n- [ ] a\n## 2. B\n- [ ] b\n', undefined],
    ['只有一段且沒勾', '## 1. A\n- [ ] a\n', undefined],
    ['先勾了後面的分段', '## 1. A\n- [ ] a\n## 2. B\n- [x] b\n- [ ] c\n', 'A'],
    ['一次勾完第 1 段', '## 1. A\n- [x] a\n- [x] b\n## 2. B\n- [ ] c\n', 'B'],
  ])('%s', (_, source, title) => {
    expect(currentSection(parse(source))?.title).toBe(title)
  })

  it('沒有任務：沒有分段，也沒有目前分段', () => {
    expect(parse('')).toEqual([])
    expect(parse('## 1. A\n\n文字\n')).toEqual([])
    expect(currentSection([])).toBeNull()
  })

  it('`*` 清單、大寫 `X`、縮排子項都算', () => {
    expect(parse('## A\n* [X] a\n* [ ] b\n  - [x] c\n'))
      .toEqual([{ title: 'A', completedTasks: 2, totalTasks: 3 }])
  })

  it('行尾為 CRLF 的檔案：標題不帶行尾符，數字相同', () => {
    expect(parse('## 1. A\r\n\r\n- [x] a\r\n\r\n## 2. B\r\n\r\n- [ ] b\r\n')).toEqual([
      { title: 'A', completedTasks: 1, totalTasks: 1 },
      { title: 'B', completedTasks: 0, totalTasks: 1 },
    ])
  })
})
