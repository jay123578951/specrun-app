import type { AskFileHost, AskFolder, FolderEntry } from './places'
import type { AskProject, ProjectIntro } from './types'
import { cutText } from '../cut-text'
import { projectDisplayNames } from '../project-display-names'
import { placeOf } from './places'
import { isSecretInProject } from './read-limits'

export const MAX_DESCRIPTION_LENGTH = 2_000

export interface ProjectDescription {
  file: string
  text: string
}

export interface ProjectOverview extends AskFolder {
  specs: string[]
  roadmap: string[]
  packages: string[]
  descriptions: ProjectDescription[]
  intro?: string
}

export function askProjects(listed: string[]): AskProject[] {
  const names = projectDisplayNames(listed)
  return listed.map((path, index) => ({ path, name: names[index]! }))
}

export async function readOverviews(host: AskFileHost, projects: AskProject[], intros: ProjectIntro[] = []): Promise<ProjectOverview[]> {
  const overviews = await Promise.all(projects.map(project => readOverview(host, project, intros.find(intro => intro.path === project.path)?.text).catch(() => null)))
  return overviews.filter(overview => overview !== null)
}

async function readOverview(host: AskFileHost, project: AskProject, saved = ''): Promise<ProjectOverview | null> {
  const realPath = await host.openProject(project.path)
  if (realPath === null)
    return null
  const reader = readerOf(host, { ...project, realPath })
  const top = await host.listFolder(realPath)
  const intro = cutText(saved.trim(), MAX_DESCRIPTION_LENGTH)
  const [specs, roadmap, packages, descriptions] = await Promise.all([
    specNames(reader),
    roadmapNames(reader),
    packageNames(reader, top),
    intro ? [] : readDescriptions(reader, top),
  ])
  return { ...project, realPath, specs, roadmap, packages, descriptions, ...(intro && { intro }) }
}

interface ProjectReader {
  read: (path: string) => Promise<string>
  list: (path: string) => Promise<FolderEntry[]>
}

function readerOf(host: AskFileHost, project: AskFolder): ProjectReader {
  const orEmpty = async <T>(path: string, empty: T, allowed: (inProject: string) => boolean, read: (real: string) => Promise<T>): Promise<T> => {
    try {
      const real = await host.realPath(`${project.realPath}/${path}`)
      const place = real === null ? null : placeOf([project], real)
      return place && allowed(place.path) ? await read(real!) : empty
    }
    catch {
      return empty
    }
  }
  return {
    read: path => orEmpty(path, '', inProject => !isSecretInProject(inProject) && !isSecretInProject(path), host.readText),
    list: path => orEmpty(path, [], () => true, host.listFolder),
  }
}

function visibleFolders(entries: FolderEntry[]): string[] {
  return entries.filter(entry => entry.isDirectory && !entry.name.startsWith('.')).map(entry => entry.name)
}

async function specNames({ list }: ProjectReader): Promise<string[]> {
  const find = async (names: string[]): Promise<string[]> => {
    const entries = await list(['openspec/specs', ...names].join('/'))
    const deeper = await Promise.all(visibleFolders(entries).map(name => find([...names, name])))
    const own = names.length > 0 && entries.some(entry => entry.name === 'spec.md') ? [names.join('/')] : []
    return [...own, ...deeper.flat()]
  }
  return (await find([])).sort()
}

async function roadmapNames({ list }: ProjectReader): Promise<string[]> {
  return (await list('openspec/roadmap'))
    .filter(entry => entry.isFile && entry.name.endsWith('.md') && !entry.name.startsWith('.'))
    .map(entry => entry.name.slice(0, -'.md'.length))
    .sort()
}

async function packageNames({ read }: ProjectReader, top: FolderEntry[]): Promise<string[]> {
  const files = ['package.json', ...visibleFolders(top).filter(name => name !== 'node_modules').map(name => `${name}/package.json`)]
  const names = await Promise.all(files.map(async file => dependenciesIn(await read(file))))
  return [...new Set(names.flat())]
}

function dependenciesIn(json: string): string[] {
  try {
    const dependencies = (JSON.parse(json) as { dependencies?: unknown } | null)?.dependencies
    return typeof dependencies === 'object' && dependencies !== null && !Array.isArray(dependencies) ? Object.keys(dependencies) : []
  }
  catch {
    return []
  }
}

async function readDescriptions({ read }: ProjectReader, top: FolderEntry[]): Promise<ProjectDescription[]> {
  const hasRules = top.some(entry => entry.name.toLowerCase() === 'claude.md')
  const [about, context] = await Promise.all([
    hasRules ? read('CLAUDE.md').then(withoutToolBlocks) : read('README.md'),
    read('openspec/config.yaml').then(contextIn),
  ])
  return [
    { file: hasRules ? 'CLAUDE.md' : 'README.md', text: about },
    { file: 'openspec/config.yaml', text: context },
  ].flatMap(({ file, text }) => {
    const start = cutText(text.trim(), MAX_DESCRIPTION_LENGTH)
    return start ? [{ file, text: start }] : []
  })
}

function withoutToolBlocks(text: string): string {
  return text.replace(/<!--[ \t]*([\w.-]+):START\b[^>]*-->[\s\S]*?<!--[ \t]*\1:END[ \t]*-->/g, '')
}

export function contextIn(yaml: string): string {
  const lines = yaml.split(/\r?\n/)
  const start = lines.findIndex(line => /^context:(?:\s|$)/.test(line))
  if (start === -1)
    return ''
  const after = lines.slice(start + 1)
  const end = after.findIndex(line => /^\S/.test(line))
  const indented = end === -1 ? after : after.slice(0, end)
  const first = lines[start]!.slice('context:'.length).trim()

  if (/^[|>]/.test(first)) {
    const indent = /^ */.exec(indented.find(line => line.trim()) ?? '')![0].length
    return indented.map(line => line.slice(indent)).join('\n').trim()
  }
  const text = [first, ...indented.map(line => line.trim())].join('\n').trim()
  const quoted = /^(["'])([\s\S]*)\1(?:\s+#.*)?$/.exec(text)
  return quoted ? quoted[2]! : text.replace(/(?:^|[ \t])#.*$/gm, '').trim()
}
