import type { OpenTerminalResult } from '../../src/api/terminals'
import type { TerminalListResult } from '../../src/api/types'
import { stat } from 'node:fs/promises'
import process from 'node:process'
import { listTerminalsWith, openListedProjectWith } from '../../src/api/terminals'
import { run } from './ai-tools'
import { projectEntries, selectedTerminal } from './project-state'

export async function listTerminals(): Promise<TerminalListResult> {
  return { terminals: await listTerminalsWith({ run }, process.platform === 'darwin'), selected: await selectedTerminal() }
}

export function openInTerminal(request: unknown): Promise<OpenTerminalResult> {
  return openListedProjectWith({
    run,
    listed: async () => (await projectEntries()).map(entry => entry.path),
    isFolder: path => stat(path).then(found => found.isDirectory(), () => false),
  }, request)
}
