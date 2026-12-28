import type { AiToolLoginResult } from '../../../src/api/ai-tools'
import { isAiToolId } from '../../../src/api/ai-tools'
import { loginAiTool } from '../../utils/ai-tools'

const KEEP_ALIVE_MS = 20_000

export default defineEventHandler(async (event): Promise<AiToolLoginResult | ReadableStream> => {
  const body = await readBody<{ id?: unknown }>(event).catch(() => null)
  if (!isAiToolId(body?.id)) {
    setResponseStatus(event, 400)
    return { kind: 'failed', reason: 'The request is not valid.' }
  }

  const result = loginAiTool(body.id)
  setResponseHeader(event, 'content-type', 'application/json')
  return keepAliveUntil(result)
})

// 瀏覽器等回應太久會自己中斷（Firefox 預設 5 分鐘），登入最久等 10 分鐘，所以先送出空白。
// `Response.json()` 會略過開頭的空白
function keepAliveUntil(result: Promise<AiToolLoginResult>): ReadableStream {
  const encoder = new TextEncoder()
  let timer: ReturnType<typeof setInterval>
  return new ReadableStream({
    start(controller) {
      timer = setInterval(() => controller.enqueue(encoder.encode(' ')), KEEP_ALIVE_MS)
      void result.then((value) => {
        clearInterval(timer)
        controller.enqueue(encoder.encode(JSON.stringify(value)))
        controller.close()
      }).catch(() => {})
    },
    cancel() {
      clearInterval(timer)
    },
  })
}
