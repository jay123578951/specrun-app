import type { TerminalSelectResult } from '../../../src/api/types'
import { INVALID_TERMINAL_REQUEST, isTerminalId } from '../../../src/api/terminals'
import { isJson } from '../../utils/git'
import { selectTerminal } from '../../utils/project-state'

export default defineEventHandler(async (event): Promise<TerminalSelectResult> => {
  const body = await readBody<{ id?: unknown }>(event).catch(() => null)
  if (!isJson(getHeader(event, 'content-type')) || !isTerminalId(body?.id)) {
    setResponseStatus(event, 400)
    return { ok: false, message: INVALID_TERMINAL_REQUEST }
  }
  await selectTerminal(body.id)
  return { ok: true }
})
