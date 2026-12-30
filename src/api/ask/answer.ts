import type { AskFileHost, AskFolder } from './places'
import type { Answer, AskProject, Source, SourceNote } from './types'
import { ZERO_WIDTH_SPACE } from '../ai-tools'
import { markNote } from './cited-lines'
import { describeFile, placeOf } from './places'
import { DOLLAR_MARK } from './prompt'
import { isSecretInProject } from './read-limits'
import { MAX_SOURCE_BYTES } from './source-file'

type Mark = 'projects' | 'answer' | 'body' | 'sources'

type Sections = Record<Mark, string>

type SourceHost = Pick<AskFileHost, 'realPath' | 'isFile' | 'stat' | 'readText'>

type ReadContent = (path: string) => Promise<string | null>

const MARK = /^@(projects|answer|body|sources)(?=[ \t:]|$)/
const FENCE = /^ {0,3}(`{3,}|~{3,})/

export async function parseAnswer(host: SourceHost, projects: AskFolder[], text: string): Promise<Answer> {
  const plain = text.replaceAll(ZERO_WIDTH_SPACE, '').replaceAll(DOLLAR_MARK, '$')
  const sections = splitSections(plain)
  if (!sections || !(sections.answer || sections.body))
    return { projects: [], conclusion: '', body: plain, sources: [] }
  return {
    projects: projectsIn(sections.projects, projects),
    conclusion: sections.answer,
    body: sections.body,
    sources: await sourcesIn(host, sections.sources, projects),
  }
}

function splitSections(text: string): Sections | null {
  const lines = text.split(/\r?\n/)
  const inCode = linesInCode(lines)
  const marks = lines.flatMap((line, index) => {
    const mark = inCode.has(index) ? null : MARK.exec(line)
    return mark ? [{ name: mark[1] as Mark, rest: line.slice(mark[0].length).replace(/^[ \t:]+/, ''), index }] : []
  })
  const used = marks.filter(({ name, index }) => index === (name === 'sources'
    ? marks.findLast(mark => mark.name === name)
    : marks.find(mark => mark.name === name))!.index)
  if (!used.some(mark => mark.name === 'answer'))
    return null
  const sections: Sections = { projects: '', answer: '', body: '', sources: '' }
  used.forEach(({ name, rest, index }, order) => {
    sections[name] = [rest, ...lines.slice(index + 1, used[order + 1]?.index)].join('\n').trim()
  })
  return sections
}

function linesInCode(lines: string[]): Set<number> {
  const inside = new Set<number>()
  const first = lines.findIndex(line => MARK.test(line))
  if (first === -1)
    return inside
  for (let start = first + 1; start < lines.length; start++) {
    const fence = FENCE.exec(lines[start]!)?.[1]
    if (!fence)
      continue
    const end = lines.findIndex((line, index) => {
      const closing = FENCE.exec(line)?.[1]
      return index > start && !!closing?.startsWith(fence) && line.trim() === closing
    })
    if (end === -1)
      continue
    for (let index = start; index <= end; index++)
      inside.add(index)
    start = end
  }
  return inside
}

function listItems(section: string): string[] {
  return section.split('\n').map(line => line.trim().replace(/^[-*]\s+/, '').replaceAll('`', '')).filter(Boolean)
}

function projectsIn(section: string, projects: AskFolder[]): AskProject[] {
  const named = listItems(section).flatMap((line) => {
    const matching = (text: string) => projects.filter(({ name, path, realPath }) => [name, path, realPath].includes(text))
    const whole = matching(line)
    return whole.length > 0 ? whole : line.split(/[,，、]/).flatMap(part => matching(part.trim()))
  })
  return [...new Set(named)].map(({ path, name }) => ({ path, name }))
}

async function sourcesIn(host: SourceHost, section: string, projects: AskFolder[]): Promise<Source[]> {
  const contents = new Map<string, Promise<string | null>>()
  const readOnce: ReadContent = (path) => {
    const content = contents.get(path) ?? contentToMark(host, path)
    contents.set(path, content)
    return content
  }
  const found = await Promise.all(listItems(section).map(line => readSource(host, line, projects, readOnce).catch(() => null)))
  const sources = new Map<string, Source>()
  for (const source of found) {
    if (!source)
      continue
    const key = `${source.project.path}/${source.path}`
    const same = sources.get(key)
    if (same)
      same.notes.push(...source.notes)
    else
      sources.set(key, source)
  }
  return [...sources.values()]
}

async function contentToMark(host: SourceHost, path: string): Promise<string | null> {
  try {
    const { size } = await host.stat(path)
    return size > MAX_SOURCE_BYTES ? null : await host.readText(path)
  }
  catch {
    return null
  }
}

async function readSource(host: SourceHost, line: string, projects: AskFolder[], readContent: ReadContent): Promise<Source | null> {
  const [location = '', ...rest] = line.split('|')
  const { path, ...lines } = splitLines(location.trim())
  if (!path.startsWith('/'))
    return null
  const written = placeOf(projects, path)
  const real = await host.realPath(path)
  const place = real === null ? null : placeOf(projects, real)
  if (!place || isSecretInProject(place.path) || (written && isSecretInProject(written.path)) || !(await host.isFile(real!)))
    return null
  const note: SourceNote = { text: rest.join('|').trim(), ...lines }
  const content = lines.line ? await readContent(real!) : null
  return {
    project: { path: place.project.path, name: place.project.name },
    path: place.path,
    name: describeFile(place.path).name,
    notes: note.text || lines.line ? [content === null ? note : markNote(note, content)] : [],
  }
}

function splitLines(location: string): { path: string } & Omit<SourceNote, 'text'> {
  const match = /^(.+?):L?(\d+)(?::\d+)?(?:[-–]L?(\d+)(?::\d+)?)?(?:,.*)?$/.exec(location)
  if (!match)
    return { path: location }
  const line = Number(match[2])
  const endLine = Number(match[3])
  return { path: match[1]!, line, ...(endLine > line && { endLine }) }
}
