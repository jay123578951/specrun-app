import type { AskHost, AskLine } from '../../src/api/ask/ask'
import type { AskRecordActionResult, AskRequest, AskSourceResult, ProjectIntroRequest, ProjectIntroResult, ProjectIntrosResult } from '../../src/api/ask/types'
import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import { answerQuestion } from '../../src/api/ask/ask'
import { listIntros, saveIntro, writeIntro } from '../../src/api/ask/intros'
import { readSourceFile } from '../../src/api/ask/source-file'
import { readWithAiTool } from './ai-tools'
import { files } from './ask-records'
import { INVALID_REQUEST, isJson } from './git'
import { projectEntries } from './project-state'

const KEEP_ALIVE_MS = 20_000

const host: AskHost = {
  listed: async () => (await projectEntries()).map(entry => entry.path),
  intros: () => listIntros(files),
  openProject: resolvePath,
  realPath: resolvePath,
  isFile: async path => (await stat(path)).isFile(),
  async stat(path) {
    const found = await stat(path)
    return { isFile: found.isFile(), size: found.size, modifiedAt: found.mtimeMs }
  },
  // `readFile(path, 'utf8')` 會留下檔案開頭的 BOM，`TextDecoder` 會去掉
  readText: async path => new TextDecoder().decode(await readFile(path)),
  listFolder: async path => (await readdir(path, { withFileTypes: true })).map(entry => ({ name: entry.name, isDirectory: entry.isDirectory(), isFile: entry.isFile() })),
  read: readWithAiTool,
}

export function streamAnswer(request: AskRequest, signal: AbortSignal): ReadableStream {
  return keptAlive(async (send) => {
    const result = await answerQuestion(host, request, step => send({ step }), signal)
    send({ result })
  })
}

// 回應開頭的空行不影響 `res.json()`
export function streamProjectIntro(request: ProjectIntroRequest, signal: AbortSignal): ReadableStream {
  return keptAlive(async send => send(await writeIntro(host, files, request, signal)))
}

// 瀏覽器太久沒收到內容會自己中斷（Firefox 預設 5 分鐘），所以定時送出空行
function keptAlive(work: (send: (line: AskLine | ProjectIntroResult) => void) => Promise<void>): ReadableStream {
  const encoder = new TextEncoder()
  let timer: ReturnType<typeof setInterval>
  return new ReadableStream({
    start(controller) {
      const send = (line: AskLine | ProjectIntroResult) => controller.enqueue(encoder.encode(lineOf(line)))
      timer = setInterval(() => controller.enqueue(encoder.encode('\n')), KEEP_ALIVE_MS)
      void work(send).then(() => {
        clearInterval(timer)
        controller.close()
      }).catch(() => {})
    },
    cancel() {
      clearInterval(timer)
    },
  })
}

export async function readAskSource(project: unknown, path: unknown): Promise<AskSourceResult> {
  if (typeof project !== 'string' || typeof path !== 'string')
    return { ok: false, reason: INVALID_REQUEST }
  return readSourceFile({
    ...host,
    resolve: file => realpath(file),
    readBytes: file => readFile(file),
  }, project, path)
}

export function listProjectIntros(): Promise<ProjectIntrosResult> {
  return listIntros(files)
}

export async function saveProjectIntro(contentType: string | undefined, body: unknown): Promise<AskRecordActionResult> {
  const { path, text } = (isJson(contentType) ? body ?? {} : {}) as Record<string, unknown>
  return saveIntro(files, host.listed, path, text)
}

export function lineOf(line: AskLine | ProjectIntroResult): string {
  return `${JSON.stringify(line)}\n`
}

function resolvePath(path: string): Promise<string | null> {
  return realpath(path).catch(() => null)
}
