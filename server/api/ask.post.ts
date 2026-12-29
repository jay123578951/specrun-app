import { askRequestOf, INVALID_ASK } from '../../src/api/ask/ask'
import { lineOf, streamAnswer } from '../utils/ask'
import { isJson } from '../utils/git'

export default defineEventHandler(async (event): Promise<ReadableStream | string> => {
  const disconnected = new AbortController()
  event.node.res.once('close', () => disconnected.abort())

  const body = await readBody(event).catch(() => null)
  const request = isJson(getHeader(event, 'content-type')) ? askRequestOf(body) : null
  setResponseHeader(event, 'content-type', 'application/x-ndjson')
  if (!request) {
    setResponseStatus(event, 400)
    return lineOf({ result: INVALID_ASK })
  }

  return streamAnswer(request, disconnected.signal)
})
