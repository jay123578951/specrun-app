import { introRequestOf, INVALID_INTRO } from '../../../../src/api/ask/intros'
import { lineOf, streamProjectIntro } from '../../../utils/ask'
import { isJson } from '../../../utils/git'

export default defineEventHandler(async (event): Promise<ReadableStream | string> => {
  const disconnected = new AbortController()
  event.node.res.once('close', () => disconnected.abort())

  const body = await readBody(event).catch(() => null)
  const request = isJson(getHeader(event, 'content-type')) ? introRequestOf(body) : null
  setResponseHeader(event, 'content-type', 'application/json')
  if (!request) {
    setResponseStatus(event, 400)
    return lineOf(INVALID_INTRO)
  }

  return streamProjectIntro(request, disconnected.signal)
})
