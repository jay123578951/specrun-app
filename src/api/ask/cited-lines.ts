import type { SourceNote } from './types'

export type CitedLines
  = { kind: 'none' }
    | { kind: 'found', start: number, end: number }
    | { kind: 'changed', near: number }
    | { kind: 'unknown', start: number, end: number }
    | { kind: 'out-of-range' }

export function markNote(note: SourceNote, text: string): SourceNote {
  const { line, endLine, ...rest } = note
  const lines = linesOf(text)
  if (!line || line > lines.length)
    return note
  const end = Math.min(endLine ?? line, lines.length)
  const cited = lines.slice(line - 1, end)
  return {
    ...rest,
    line,
    ...(end > line && { endLine: end }),
    ...(cited.some(one => one.trim()) && { mark: markOf(cited.map(hashOfLine), 0, cited.length) }),
  }
}

export function findCitedLines(text: string, { line, endLine, mark }: SourceNote): CitedLines {
  if (line === undefined)
    return { kind: 'none' }
  const lines = linesOf(text)
  const count = (endLine ?? line) - line + 1
  if (mark === undefined) {
    return line >= 1 && line <= lines.length
      ? { kind: 'unknown', start: line, end: Math.min(line + count - 1, lines.length) }
      : { kind: 'out-of-range' }
  }

  const hashes = lines.map(hashOfLine)
  const last = lines.length - count + 1
  const matches = (start: number) => start >= 1 && start <= last && markOf(hashes, start - 1, count) === mark
  let nearest = matches(line) ? line : null
  if (nearest === null) {
    for (let start = 1; start <= last; start++) {
      if ((nearest === null || Math.abs(start - line) < Math.abs(nearest - line)) && matches(start))
        nearest = start
    }
  }
  return nearest === null
    ? { kind: 'changed', near: line }
    : { kind: 'found', start: nearest, end: nearest + count - 1 }
}

export function linesOf(text: string): string[] {
  const lines = text.replaceAll('\r\n', '\n').split('\n')
  if (lines.at(-1) === '')
    lines.pop()
  return lines
}

function hashOfLine(line: string): number {
  return hash53(line.length, index => line.charCodeAt(index))
}

// `^` 與 `Math.imul` 只取數值的低 32 位元，所以 53 位元的行代碼拆成高低兩次餵
function markOf(hashes: number[], from: number, count: number): string {
  return hash53(count * 2, (index) => {
    const hash = hashes[from + (index >>> 1)]!
    return index % 2 ? hash / 4294967296 : hash
  }).toString(36)
}

function hash53(length: number, codeAt: (index: number) => number): number {
  let a = 0xDEADBEEF
  let b = 0x41C6CE57
  for (let index = 0; index < length; index++) {
    const code = codeAt(index)
    a = Math.imul(a ^ code, 2654435761)
    b = Math.imul(b ^ code, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return 4294967296 * (2097151 & b) + (a >>> 0)
}
