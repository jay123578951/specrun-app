import type { AskHost, AskLine } from '../../src/api/ask/ask'
import type { AskRequest } from '../../src/api/ask/types'
import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import { answerQuestion } from '../../src/api/ask/ask'
import { readWithAiTool } from './ai-tools'
import { projectEntries } from './project-state'

const KEEP_ALIVE_MS = 20_000

const host: AskHost = {
  listed: async () => (await projectEntries()).map(entry => entry.path),
  openProject: resolvePath,
  realPath: resolvePath,
  isFile: async path => (await stat(path)).isFile(),
  readText: path => readFile(path, 'utf8'),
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

export function lineOf(line: AskLine): string {
  return `${JSON.stringify(line)}\n`
}

function resolvePath(path: string): Promise<string | null> {
  return realpath(path).catch(() => null)
}
