import type { GitActionResult } from '../../../src/api/git/types'
import { commitInProject } from '../../utils/git'

export default defineEventHandler(async (event): Promise<GitActionResult> => {
  const body = await readBody(event).catch(() => null)
  const result = await commitInProject(getHeader(event, 'content-type'), body)
  if (!result.ok)
    setResponseStatus(event, 400)
  return result
})
