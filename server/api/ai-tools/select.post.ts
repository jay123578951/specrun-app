import type { AiToolSelectResult } from '../../../src/api/types'
import { isAiToolId } from '../../../src/api/ai-tools'
import { selectAiTool } from '../../utils/project-state'

export default defineEventHandler(async (event): Promise<AiToolSelectResult> => {
  const body = await readBody<{ id?: unknown }>(event).catch(() => null)
  if (!isAiToolId(body?.id)) {
    setResponseStatus(event, 400)
    return { ok: false, message: 'The request is not valid.' }
  }
  await selectAiTool(body.id)
  return { ok: true }
})
