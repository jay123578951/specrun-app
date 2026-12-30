import type { OpenTerminalRequest, OpenTerminalResult, TerminalHost, TerminalId } from '../terminals'
import type { TerminalListResult, TerminalSelectResult } from '../types'
import { INVALID_TERMINAL_REQUEST, isTerminalId, listTerminalsWith, openListedProjectWith } from '../terminals'
import { spawnTool } from './ai-tools'
import { config, persist } from './config-store'
import { currentProjectPath } from './projects'
import { allowDirListing, homePath, isMacOS } from './shell'

const host: TerminalHost = {
  run: async (command, timeoutMs, _signal, input) => spawnTool(command, await homePath(), timeoutMs, undefined, input),
}

export async function listTerminals(): Promise<TerminalListResult> {
  const selected = (await config()).terminal ?? null
  try {
    return { terminals: await listTerminalsWith(host, await isMacOS()), selected }
  }
  catch {
    return { terminals: ['terminal'], selected }
  }
}

export async function selectTerminal(id: TerminalId): Promise<TerminalSelectResult> {
  if (!isTerminalId(id))
    return { ok: false, message: INVALID_TERMINAL_REQUEST }
  const current = await config()
  current.terminal = id
  await persist()
  return { ok: true }
}

export function openInTerminal(request: OpenTerminalRequest): Promise<OpenTerminalResult> {
  return openListedProjectWith({
    ...host,
    async listed() {
      const [{ projects }, current] = await Promise.all([config(), currentProjectPath()])
      return current && !projects.includes(current) ? [current, ...projects] : projects
    },
    isFolder: path => allowDirListing(path).catch(() => false),
  }, request)
}
