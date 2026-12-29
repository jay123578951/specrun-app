import type { AiToolId } from '../../src/api/ai-tools'
import type { CommitDraftChange, CommitDraftRequest, CommitDraftResult } from '../../src/api/commit/types'
import { readdir, readFile, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { isAiToolId, toolOf } from '../../src/api/ai-tools'
import { draftMessage } from '../../src/api/commit/draft'
import { askAiTool } from './ai-tools'
import { INVALID_REQUEST, isJson, NOT_LISTED, runnerFor } from './git'

const writing = new Map<string, AbortController>()

export async function draftInProject(contentType: string | undefined, body: unknown, signal: AbortSignal): Promise<CommitDraftResult> {
  const request = isJson(contentType) ? draftRequestOf(body) : null
  if (!request)
    return { kind: 'failed', reason: INVALID_REQUEST }
  const project = (body as { path?: unknown }).path
  const git = await runnerFor(project)
  if (!git || typeof project !== 'string')
    return { kind: 'failed', reason: NOT_LISTED }

  writing.get(project)?.abort()
  const replaced = new AbortController()
  writing.set(project, replaced)
  try {
    const result = await draftMessage({
      projectPath: await realpath(project),
      git,
      realPath: file => realpath(file).catch(() => null),
      readText: file => readFile(file, 'utf8'),
      listFolders,
      readPersonalRules,
      answer: askAiTool,
    }, request, AbortSignal.any([signal, replaced.signal]))
    return result.kind === 'cancelled' && !signal.aborted
      ? { kind: 'failed', reason: 'Stopped because this project started writing in another window.' }
      : result
  }
  catch (error) {
    return { kind: 'failed', reason: error instanceof Error ? error.message : String(error) }
  }
  finally {
    if (writing.get(project) === replaced)
      writing.delete(project)
  }
}

export function readPersonalRules(tool: AiToolId): Promise<string | null> {
  const { personalRulesFolder, rulesFile } = toolOf(tool)
  return orMissing(readFile(path.join(homedir(), personalRulesFolder, rulesFile), 'utf8'), null)
}

async function listFolders(folder: string): Promise<string[]> {
  const entries = await orMissing(readdir(folder, { withFileTypes: true }), [])
  return entries.filter(entry => entry.isDirectory()).map(entry => entry.name)
}

async function orMissing<T, U>(reading: Promise<T>, missing: U): Promise<T | U> {
  try {
    return await reading
  }
  catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? ''))
      return missing
    throw error
  }
}

function draftRequestOf(body: unknown): CommitDraftRequest | null {
  const { tool, change } = (body ?? {}) as Record<string, unknown>
  if (!isAiToolId(tool))
    return null
  if (change === null)
    return { tool, change }
  const picked = changeOf(change)
  return picked && { tool, change: picked }
}

function changeOf(value: unknown): CommitDraftChange | null {
  const { kind, name, dir } = (value ?? {}) as Record<string, unknown>
  if (kind === 'active' && typeof name === 'string')
    return { kind, name }
  return kind === 'archived' && typeof dir === 'string' ? { kind, dir } : null
}
