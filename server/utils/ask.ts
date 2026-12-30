import type { AskHost, AskLine } from '../../src/api/ask/ask'
import type { AskRequest, AskSourceResult } from '../../src/api/ask/types'
import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import { answerQuestion } from '../../src/api/ask/ask'
import { readSourceFile } from '../../src/api/ask/source-file'
import { readWithAiTool } from './ai-tools'
import { INVALID_REQUEST } from './git'
import { projectEntries } from './project-state'

const KEEP_ALIVE_MS = 20_000

const host: AskHost = {
  listed: async () => (await projectEntries()).map(entry => entry.path),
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

// 瀏覽器太久沒收到內容會自己中斷（Firefox 預設 5 分鐘），所以定時送出空行
export function streamAnswer(request: AskRequest, signal: AbortSignal): ReadableStream {
  const encoder = new TextEncoder()
  let timer: ReturnType<typeof setInterval>
  return new ReadableStream({
    start(controller) {
      const send = (line: AskLine) => controller.enqueue(encoder.encode(lineOf(line)))
      timer = setInterval(() => controller.enqueue(encoder.encode('\n')), KEEP_ALIVE_MS)
      void answerQuestion(host, request, step => send({ step }), signal).then((result) => {
        clearInterval(timer)
        send({ result })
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

export function lineOf(line: AskLine): string {
  return `${JSON.stringify(line)}\n`
}

function resolvePath(path: string): Promise<string | null> {
  return realpath(path).catch(() => null)
}
