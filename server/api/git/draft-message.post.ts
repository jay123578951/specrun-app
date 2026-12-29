import type { CommitDraftResult } from '../../../src/api/commit/types'
import { draftInProject } from '../../utils/commit-draft'

export default defineEventHandler(async (event): Promise<CommitDraftResult> => {
  const disconnected = new AbortController()
  event.node.res.once('close', () => disconnected.abort())

  const body = await readBody(event).catch(() => null)
  const result = await draftInProject(getHeader(event, 'content-type'), body, disconnected.signal)
  if (result.kind === 'failed')
    setResponseStatus(event, 400)
  return result
})
