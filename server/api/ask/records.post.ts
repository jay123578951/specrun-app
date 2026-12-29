import type { AskRecordActionResult } from '../../../src/api/ask/types'
import { saveAskRecord } from '../../utils/ask-records'

export default defineEventHandler(async (event): Promise<AskRecordActionResult> => {
  const body = await readBody(event).catch(() => null)
  const result = await saveAskRecord(getHeader(event, 'content-type'), body)
  if (!result.ok)
    setResponseStatus(event, 400)
  return result
})
