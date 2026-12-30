import { describe, expect, it } from 'vitest'
import { findCitedLines, markNote } from './cited-lines'

const file = (...lines: string[]) => lines.map(line => `${line}\n`).join('')
const answered = file('a', 'b', 'c', 'd', 'e')
const cite = (line: number, endLine?: number, text = answered) => markNote({ text: '', line, ...(endLine && { endLine }) }, text)

describe('findCitedLines', () => {
  const note = cite(2, 3)

  it.each([
    ['沒變', answered, { kind: 'found', start: 2, end: 3 }],
    ['往下移', file('x', 'y', 'a', 'b', 'c'), { kind: 'found', start: 4, end: 5 }],
    ['往上移', file('b', 'c', 'd'), { kind: 'found', start: 1, end: 2 }],
    ['改一個字', file('a', 'b', 'C', 'd'), { kind: 'changed', near: 2 }],
    ['只差結尾空白', file('a', 'b', 'c ', 'd'), { kind: 'changed', near: 2 }],
    ['換成 CRLF', answered.replaceAll('\n', '\r\n'), { kind: 'found', start: 2, end: 3 }],
    ['檔案變成空的', '', { kind: 'changed', near: 2 }],
  ])('%s', (_, text, expected) => {
    expect(findCitedLines(text, note)).toEqual(expected)
  })

  it('好幾處相同：取離原本行號最近的', () => {
    const one = cite(5, undefined, file('a', 'b', 'c', 'd', '}'))
    expect(findCitedLines(file('}', 'b', 'c', '}', 'x', 'x', 'x', 'x', '}'), one)).toEqual({ kind: 'found', start: 4, end: 4 })
    expect(findCitedLines(file('x', 'x', 'x', '}', 'x', '}'), one)).toEqual({ kind: 'found', start: 4, end: 4 })
  })

  it('往下移 20 行：40 到 45 行的引用找到 60 到 65 行', () => {
    const lines = Array.from({ length: 80 }, (_, index) => `line ${index + 1}`)
    const moved = cite(40, 45, file(...lines))
    expect(findCitedLines(file(...Array.from<string>({ length: 20 }).fill('new'), ...lines), moved)).toEqual({ kind: 'found', start: 60, end: 65 })
  })

  it('相同內容只在原本位置的後面比較近時，取後面那一處', () => {
    const one = cite(5, 6, file('a', 'b', 'c', 'd', '{', '}'))
    expect(findCitedLines(file('{', '}', 'x', 'x', 'x', 'x', '{', '}'), one)).toEqual({ kind: 'found', start: 7, end: 8 })
  })

  it.each([
    ['行的順序對調', file('a', 'c', 'b', 'd', 'e')],
    ['中間插了一行', file('a', 'b', 'x', 'c', 'd')],
    ['只差開頭縮排', file('a', '  b', 'c', 'd', 'e')],
    ['字在兩行之間搬動', file('a', 'bc', '', 'd', 'e')],
    ['檔案剩下的行數比引用的少', file('b')],
  ])('%s：算改過', (_, text) => {
    expect(findCitedLines(text, cite(2, 3))).toEqual({ kind: 'changed', near: 2 })
  })

  it('回答當時是 CRLF、現在是 LF：仍然相同', () => {
    const note = cite(2, 3, answered.replaceAll('\n', '\r\n'))
    expect(findCitedLines(answered, note)).toEqual({ kind: 'found', start: 2, end: 3 })
  })

  it('引用到檔案結尾、超過結尾的收到最後一行、沒有結尾換行', () => {
    expect(cite(4, 9)).toMatchObject({ line: 4, endLine: 5 })
    expect(cite(5, 9)).not.toHaveProperty('endLine')
    expect(findCitedLines('a\nb\nc\nd\ne', cite(4, 9))).toEqual({ kind: 'found', start: 4, end: 5 })
  })

  it('整段空白、行號超出檔案、行號是 0：不寫代碼', () => {
    for (const note of [cite(1, 2, file('', '  ')), cite(9), cite(0)])
      expect(note).not.toHaveProperty('mark')
  })

  it('沒有代碼、沒有行號', () => {
    expect(findCitedLines(answered, { text: '', line: 2, endLine: 3 })).toEqual({ kind: 'unknown', start: 2, end: 3 })
    expect(findCitedLines(answered, { text: '', line: 4, endLine: 9 })).toEqual({ kind: 'unknown', start: 4, end: 5 })
    expect(findCitedLines(answered, { text: '', line: 6 })).toEqual({ kind: 'out-of-range' })
    expect(findCitedLines('', { text: '', line: 1 })).toEqual({ kind: 'out-of-range' })
    expect(findCitedLines(answered, { text: '說明' })).toEqual({ kind: 'none' })
  })

  it('2 MB 的檔案找不到相同內容時，花的時間不超過逐字算一遍的 30 倍', () => {
    const lines = Array.from({ length: 50_000 }, (_, index) => `${index}`.padEnd(41, '.'))
    const text = file(...lines)
    const big = cite(100, 137, text)
    const changed = text.replace(`\n${lines[99]}`, '\nchanged')
    expect(text.length).toBeGreaterThanOrEqual(2 * 1024 * 1024)

    const timed = (work: () => unknown) => {
      const started = performance.now()
      work()
      return performance.now() - started
    }
    const onePass = () => {
      let code = 0
      for (let index = 0; index < changed.length; index++)
        code = Math.imul(code ^ changed.charCodeAt(index), 2654435761)
      return code
    }
    let unit = Infinity
    let spent = Infinity
    for (let round = 0; round < 5; round++) {
      unit = Math.min(unit, timed(onePass))
      spent = Math.min(spent, timed(() => expect(findCitedLines(changed, big)).toEqual({ kind: 'changed', near: 100 })))
    }
    expect(spent / unit).toBeLessThan(30)
  })
})
