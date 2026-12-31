import type { Token } from 'markdown-it'
import MarkdownIt from 'markdown-it'
import { isCheckedLine, isTaskLine, lineTexts } from './task-line'

export interface TaskSection {
  title: string
  completedTasks: number
  totalTasks: number
}

const SECTION_HEADING = /^##[ \t]+(\S.*)$/
const LEADING_NUMBER = /^\d+(?:\.\d+)*[a-z]?(?:\.(?!\d)|\)\s|、)\s*(?=\S)/i
const UNTITLED = 'Tasks'
const markdown = new MarkdownIt()

function textOf(tokens: Token[]): string {
  return tokens.map(token => token.children ? textOf(token.children) : token.content).join('')
}

function plainText(headingLine: string): string {
  return textOf(markdown.parse(headingLine, {})).replace(/\s+/g, ' ').trim()
}

export function taskSections(source: string): TaskSection[] {
  const sections: TaskSection[] = []
  let current: TaskSection = { title: UNTITLED, completedTasks: 0, totalTasks: 0 }

  for (const text of lineTexts(source)) {
    const heading = SECTION_HEADING.exec(text)
    if (heading) {
      current = { title: plainText(text).replace(LEADING_NUMBER, '') || heading[1]!, completedTasks: 0, totalTasks: 0 }
      continue
    }
    if (!isTaskLine(text))
      continue
    if (current.totalTasks === 0)
      sections.push(current)
    current.totalTasks++
    if (isCheckedLine(text))
      current.completedTasks++
  }
  return sections
}

export function currentSection(sections: readonly TaskSection[]): TaskSection | null {
  if (sections.every(section => section.completedTasks === 0))
    return null
  return sections.find(section => section.completedTasks < section.totalTasks) ?? null
}
