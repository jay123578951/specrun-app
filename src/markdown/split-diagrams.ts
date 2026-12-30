import MarkdownIt from 'markdown-it'

export interface AnswerPart {
  kind: 'text' | 'diagram'
  source: string
}

const parser = new MarkdownIt({ html: false })

export function splitDiagrams(markdown: string): AnswerPart[] {
  const lines = markdown.split(/\r\n?|\n/)
  const parts: AnswerPart[] = []
  let from = 0
  function addText(to: number): void {
    const source = lines.slice(from, to).join('\n')
    if (source.trim())
      parts.push({ kind: 'text', source })
  }

  for (const token of parser.parse(markdown, {})) {
    if (token.type !== 'fence' || token.level !== 0 || token.info.trim().split(/\s+/)[0]!.toLowerCase() !== 'mermaid')
      continue
    const [start, end] = token.map!
    addText(start)
    parts.push({ kind: 'diagram', source: token.content.replace(/\n$/, '') })
    from = end
  }
  addText(lines.length)
  return parts
}
