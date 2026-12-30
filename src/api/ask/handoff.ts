import type { Source, Turn } from './types'
import MarkdownIt from 'markdown-it'

const INTRO = 'Below is what I looked up in Specrun. An AI wrote the answers, so they may be wrong. Read the sources first and check them.'
const ASK_ME = 'Then ask me what I want to do next, and act only after you have confirmed what I mean.'
const RULES = 'Do not change any file until I ask you to. Reply in the language I use.'

const markdown = new MarkdownIt()

export function handoffText(turns: Turn[]): string {
  const current = turns.at(-1)
  if (current?.status !== 'done')
    throw new Error('Only an answered question can be continued in a terminal.')
  const earlier = turns.slice(0, -1)
  const sources = sourceList(current.answer.sources)
  return [
    `${INTRO} ${ASK_ME} ${RULES}`,
    earlier.length > 0 && ['## Earlier questions', ...earlier.map(describeEarlier)].join('\n\n'),
    `## My question\n${current.question}`,
    `## Answer\n${answerOf(current)}`,
    sources && `## Sources\n${sources}`,
  ].filter(Boolean).join('\n\n')
}

function describeEarlier(turn: Turn, index: number): string {
  const sources = turn.status === 'done' ? sourceList(turn.answer.sources) : ''
  return [
    `### ${index + 1}. ${turn.question}`,
    turn.status === 'done' ? answerOf(turn) : '(no answer)',
    ...(sources ? [`Sources:\n${sources}`] : []),
  ].join('\n')
}

function answerOf({ answer }: Extract<Turn, { status: 'done' }>): string {
  return demoteHeadings([answer.conclusion, answer.body].filter(Boolean).join('\n\n'))
}

// markdown-it 的 `heading_open` 不包含程式碼區塊裡的 `#`，`map` 是標題所在的行。
// 底線寫法的標題 `markup` 是 `=` 或 `-`，`map` 包含底線那一行
function demoteHeadings(text: string): string {
  const lines: (string | null)[] = text.split('\n')
  const tokens = markdown.parse(text, {})
  tokens.forEach(({ type, tag, markup, map }, index) => {
    // Markdown 最多六個 `#`
    if (type !== 'heading_open' || tag === 'h1' || tag === 'h6')
      return
    const [start, end] = map!
    const first = lines[start]!
    if (markup.startsWith('#')) {
      lines[start] = first.replace(markup, `#${markup}`)
      return
    }
    const title = tokens[index + 1]!.content.split('\n')
    lines[start] = `${first.slice(0, first.indexOf(title[0]!))}### ${title.join(' ')}`
    lines.fill(null, start + 1, end)
  })
  return lines.filter(line => line !== null).join('\n')
}

function sourceList(sources: Source[]): string {
  return sources.flatMap(({ project, path, notes }) => {
    const file = `${project.path}/${path}`
    if (notes.length === 0)
      return [`- ${file}`]
    return notes.map(({ text, line, endLine }) => {
      const lines = line ? `:${line}${endLine ? `-${endLine}` : ''}` : ''
      return `- ${file}${lines}${text ? `（${text}）` : ''}`
    })
  }).join('\n')
}
