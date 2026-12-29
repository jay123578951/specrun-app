import type { CommitDraftRequest, CommitDraftResult } from '../commit/types'
import { draftMessage } from '../commit/draft'
import { askAiTool } from './ai-tools'
import { runnerFor } from './git'
import { canonicalPath, pathExists, readDir, readPersonalRules, readTextFile } from './shell'

export async function draftCommitMessage(projectPath: string, request: CommitDraftRequest, signal: AbortSignal): Promise<CommitDraftResult> {
  const runner = await runnerFor(projectPath)
  if (!runner.ok)
    return { kind: 'failed', reason: runner.message }

  return draftMessage({
    projectPath: await canonicalPath(projectPath),
    git: runner.git,
    realPath: path => canonicalPath(path).catch(() => null),
    readText: readTextFile,
    listFolders: async path => await pathExists(path) ? (await readDir(path)).filter(entry => entry.isDirectory).map(entry => entry.name) : [],
    readPersonalRules,
    answer: (tool, input, stop) => askAiTool(tool, input, `commit-draft:${projectPath}`, stop),
  }, request, signal)
}
