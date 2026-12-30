import type { OpenTerminalResult } from '../../../src/api/terminals'
import { INVALID_TERMINAL_REQUEST } from '../../../src/api/terminals'
import { isJson } from '../../utils/git'
import { openInTerminal } from '../../utils/terminals'

export default defineEventHandler(async (event): Promise<OpenTerminalResult> => {
  if (!isJson(getHeader(event, 'content-type'))) {
    setResponseStatus(event, 400)
    return { ok: false, reason: INVALID_TERMINAL_REQUEST }
  }
  return openInTerminal(await readBody(event).catch(() => null))
})
