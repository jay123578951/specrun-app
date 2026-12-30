import { describe, expect, it } from 'vitest'
import { splitDiagrams } from './split-diagrams'

const fence = (body: string) => `\`\`\`mermaid\n${body}\n\`\`\``
const kinds = (markdown: string) => splitDiagrams(markdown).map(part => [part.kind, part.source])

describe('補充內容切段', () => {
  it('圖在開頭、中間、結尾', () => {
    expect(kinds(`${fence('A')}\n後`)).toEqual([['diagram', 'A'], ['text', '後']])
    expect(kinds(`前\n\n${fence('A\nB')}\n\n後`)).toEqual([['text', '前\n'], ['diagram', 'A\nB'], ['text', '\n後']])
    expect(kinds(`前\n${fence('A')}`)).toEqual([['text', '前'], ['diagram', 'A']])
  })

  it('兩張圖', () => {
    expect(kinds(`${fence('A')}\n\n${fence('B')}`)).toEqual([['diagram', 'A'], ['diagram', 'B']])
  })

  it('清單、引言裡的與其他語言的區塊不切', () => {
    const markdown = `- 項目\n\n  \`\`\`mermaid\n  A\n  \`\`\`\n\n> \`\`\`mermaid\n> B\n> \`\`\`\n\n\`\`\`ts\nc\n\`\`\``
    expect(kinds(markdown)).toEqual([['text', markdown]])
  })
})

describe('圖的區塊的其他寫法', () => {
  it('波浪號、大寫、後面帶說明、CRLF 都認得', () => {
    expect(kinds('~~~mermaid\nA\n~~~')).toEqual([['diagram', 'A']])
    expect(kinds('```Mermaid title\nA\n```')).toEqual([['diagram', 'A']])
    expect(kinds('前\r\n```mermaid\r\nA\r\nB\r\n```\r\n後')).toEqual([['text', '前'], ['diagram', 'A\nB'], ['text', '後']])
  })
})
