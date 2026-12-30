import type { AskFileHost } from './places'
import type { AskSourceResult } from './types'
import { isInside, toRelative } from '../desktop/paths'
import { splitDatePrefix } from '../normalize-archived'
import { APP_DIR, PARKED_DIR } from '../parked-folder'
import { projectDisplayNames } from '../project-display-names'
import { isSecretInProject } from './read-limits'

export const MAX_SOURCE_BYTES = 2 * 1024 * 1024

export interface SourceFileHost extends Pick<AskFileHost, 'openProject' | 'listFolder' | 'stat'> {
  listed: () => Promise<string[]>
  resolve: (path: string) => Promise<string>
  readBytes: (path: string) => Promise<Uint8Array>
}

const CHANGE_FILE = /^openspec\/changes\/(?!archive\/)([^/]+)\/(.+)$/
const ARCHIVE_FOLDER = 'openspec/changes/archive'
const PARKED_FOLDER = `.git/${APP_DIR}/${PARKED_DIR}`
const PARKED_CHANGE = new RegExp(`^${PARKED_FOLDER.replace('.', '\\.')}/(?=[^/]+/)`)
const GIT_FOLDER = /(?:^|\/)\.git(?:\/|$)/i

const NOT_FOUND = failed('Could not find this file. It may have been moved or removed.')
const OUTSIDE = failed('This file is outside the project, so Specrun does not open it.')
const SECRET = failed('This file may contain passwords or keys, so Specrun does not open it.')

// Node 寫 `ENOENT: no such file or directory`，Rust 寫 `No such file or directory (os error 2)`
const MISSING_ERROR = /no such file or directory|not a directory/i
// Tauri 的 fs plugin 不放行時寫 `forbidden path`，其他是作業系統的說法
const PERMISSION_ERROR = /permission denied|operation not permitted|forbidden path/i

export async function readSourceFile(host: SourceFileHost, projectPath: string, path: string): Promise<AskSourceResult> {
  try {
    const project = projectDisplayNames([projectPath])[0]!
    if (!(await host.listed()).includes(projectPath))
      return failed(`${project} is no longer in the project list. Add it back to open this file.`)
    if (path.startsWith('/') || path.split('/').includes('..'))
      return OUTSIDE
    if (mayHoldSecrets(path))
      return SECRET
    const root = await host.openProject(projectPath)
    if (root === null)
      return failed(`Could not find or open the folder of ${project}.`)

    const fullPath = await locate(host, root, path)
    if (fullPath === null)
      return NOT_FOUND
    if (!isInside(fullPath, root))
      return OUTSIDE
    const place = toRelative(fullPath, root)
    if (mayHoldSecrets(place))
      return SECRET

    const { isFile, size, modifiedAt } = await host.stat(fullPath)
    if (!isFile)
      return failed('This is not a file.')
    if (size > MAX_SOURCE_BYTES)
      return failed('This file is larger than 2 MB, so it cannot be shown here.')
    const text = textIn(await host.readBytes(fullPath))
    return text === null
      ? failed('This is not a text file, so it cannot be shown here.')
      : { ok: true, path: place, fullPath, text, modifiedAt }
  }
  catch (error) {
    const message = messageOf(error)
    if (MISSING_ERROR.test(message))
      return NOT_FOUND
    return failed(PERMISSION_ERROR.test(message) ? 'Specrun does not have permission to read this file.' : `Could not read this file: ${message}`)
  }
}

function mayHoldSecrets(place: string): boolean {
  return isSecretInProject(place) || GIT_FOLDER.test(place.replace(PARKED_CHANGE, ''))
}

async function locate(host: SourceFileHost, root: string, path: string): Promise<string | null> {
  const find = (place: string) => host.resolve(`${root}/${place}`).catch((error) => {
    if (MISSING_ERROR.test(messageOf(error)))
      return null
    throw error
  })
  const original = await find(path)
  if (original !== null)
    return original
  const [, change, rest] = CHANGE_FILE.exec(path) ?? []
  if (!change || !rest)
    return null

  const archive = await find(ARCHIVE_FOLDER)
  const names = archive === null ? [] : (await host.listFolder(archive)).map(entry => entry.name)
  const places = [...archivesOf(change, names).map(name => `${ARCHIVE_FOLDER}/${name}`), `${PARKED_FOLDER}/${change}`]
  for (const place of places) {
    const moved = await find(`${place}/${rest}`)
    if (moved !== null)
      return moved
  }
  return null
}

// OpenSpec 封存時在 change 名稱前面加日期；名稱本來就以日期開頭時不加，資料夾名稱跟 change 一樣
function archivesOf(change: string, names: string[]): string[] {
  const dateOf = (name: string) => splitDatePrefix(name).archivedAt ?? ''
  return names
    .filter(name => name === change || splitDatePrefix(name).name === change)
    .sort((a, b) => dateOf(b).localeCompare(dateOf(a)))
}

function textIn(bytes: Uint8Array): string | null {
  if (bytes.includes(0))
    return null
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  }
  catch {
    return null
  }
}

function failed(reason: string): AskSourceResult {
  return { ok: false, reason }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
