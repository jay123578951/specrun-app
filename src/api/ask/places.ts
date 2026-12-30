import type { AskProject } from './types'
import { isInside, join, toRelative } from '../desktop/paths'
import { splitDatePrefix } from '../normalize-archived'

export interface AskFolder extends AskProject {
  realPath: string
}

export interface FolderEntry {
  name: string
  isDirectory: boolean
  isFile: boolean
}

export interface AskFileHost {
  openProject: (path: string) => Promise<string | null>
  realPath: (path: string) => Promise<string | null>
  isFile: (path: string) => Promise<boolean>
  stat: (path: string) => Promise<{ isFile: boolean, size: number, modifiedAt: number }>
  readText: (path: string) => Promise<string>
  listFolder: (path: string) => Promise<FolderEntry[]>
}

export interface Place<T extends AskFolder = AskFolder> {
  project: T
  path: string
}

export function placeOf<T extends AskFolder>(projects: T[], path: string): Place<T> | null {
  const target = join(path)
  const [closest] = projects
    .flatMap(project => [project.realPath, project.path].map(root => ({ project, root: join(root) })))
    .filter(({ root }) => target === root || isInside(target, root))
    .sort((a, b) => b.root.length - a.root.length)
  return closest ? { project: closest.project, path: toRelative(target, closest.root) } : null
}

export interface FileDescription {
  kind: 'spec' | 'roadmap' | 'change' | 'file'
  name: string
}

const SPEC = /^openspec\/specs\/(.+)\/spec\.md$/
const ROADMAP = /^openspec\/roadmap\/([^/]+)\.md$/
const ARCHIVED = /^openspec\/changes\/archive\/([^/]+)\/(.+)$/
const CHANGE = /^openspec\/changes\/([^/]+)\/(.+)$/

export function describeFile(path: string): FileDescription {
  const spec = SPEC.exec(path)
  if (spec)
    return { kind: 'spec', name: spec[1]! }
  const roadmap = ROADMAP.exec(path)
  if (roadmap)
    return { kind: 'roadmap', name: roadmap[1]! }
  const archived = ARCHIVED.exec(path)
  if (archived)
    return { kind: 'change', name: `${splitDatePrefix(archived[1]!).name} / ${archived[2]}` }
  const change = CHANGE.exec(path)
  if (change && change[1] !== 'archive')
    return { kind: 'change', name: `${change[1]} / ${change[2]}` }
  return { kind: 'file', name: path.slice(path.lastIndexOf('/') + 1) }
}
