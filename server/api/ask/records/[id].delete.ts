import type { AskRecordActionResult } from '../../../../src/api/ask/types'
import { deleteAskRecord } from '../../../utils/ask-records'

export default defineEventHandler(async (event): Promise<AskRecordActionResult> => {
  const result = await deleteAskRecord(getRouterParam(event, 'id', { decode: true }))
  if (!result.ok)
    setResponseStatus(event, 400)
  return result
})
