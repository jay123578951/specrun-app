import type { AskHost } from '../ask/ask'
import type { FoundStep } from '../ask/events'
import type { AskRecordActionResult, AskRequest, AskResult, AskSourceResult, ProjectIntroRequest, ProjectIntroResult, ProjectIntrosResult } from '../ask/types'
import { answerQuestion, askRequestOf, INVALID_ASK } from '../ask/ask'
import { listIntros, saveIntro, writeIntro } from '../ask/intros'
import { readSourceFile } from '../ask/source-file'
import { readWithAiTool } from './ai-tools'
import { files as askFiles } from './ask-records'
import { config } from './config-store'
import { currentProjectPath, ensureAccess } from './projects'
import { allowDirListing, canonicalPath, readDir, readFileBytes, readTextFile, statPath } from './shell'

const files: Omit<AskHost, 'read'> = {
  async listed() {
    const [{ projects }, current] = await Promise.all([config(), currentProjectPath()])
    return current && !projects.includes(current) ? [current, ...projects] : projects
  },
  intros: () => listIntros(askFiles),
  async openProject(path) {
    try {
      const real = await canonicalPath(path)
      await ensureAccess(real)
      return real
    }
    catch {
      return null
    }
  },
  realPath: path => canonicalPath(path).catch(() => null),
  // Tauri 的 fs plugin 讀不到 `.github` 這類 `.` 開頭的檔案，`stat` 會失敗
  isFile: async path => !(await allowDirListing(path)),
  async stat(path) {
    const { isFile, size, mtime } = await statPath(path)
    return { isFile, size, modifiedAt: mtime ?? Date.now() }
  },
  readText: readTextFile,
  listFolder: readDir,
}

export async function askQuestion(value: AskRequest, onStep: (step: FoundStep) => void, signal: AbortSignal): Promise<AskResult> {
  const request = askRequestOf(value)
  if (!request)
    return INVALID_ASK
  return answerQuestion({
    ...files,
    read: (tool, reading, onLine, stop) => readWithAiTool(tool, reading, `ask:${request.id}:${crypto.randomUUID()}`, onLine, stop),
  }, request, onStep, signal)
}

export function listProjectIntros(): Promise<ProjectIntrosResult> {
  return listIntros(askFiles)
}

export function saveProjectIntro(path: string, text: string): Promise<AskRecordActionResult> {
  return saveIntro(askFiles, files.listed, path, text)
}

export function writeProjectIntro(request: ProjectIntroRequest, signal: AbortSignal): Promise<ProjectIntroResult> {
  return writeIntro({
    ...files,
    read: (tool, reading, onLine, stop) => readWithAiTool(tool, reading, `ask:intro:${crypto.randomUUID()}`, onLine, stop),
  }, askFiles, request, signal)
}

export function readAskSource(projectPath: string, path: string): Promise<AskSourceResult> {
  return readSourceFile({
    ...files,
    resolve: canonicalPath,
    readBytes: readFileBytes,
  }, projectPath, path)
}
