import type { GitActionResult } from '../../../src/api/git/types'
import { mergeInProject } from '../../utils/git'

export default defineEventHandler(async (event): Promise<GitActionResult> => {
  const body = await readBody(event).catch(() => null)
  const result = await mergeInProject(getHeader(event, 'content-type'), body)
  if (!result.ok)
    setResponseStatus(event, 400)
  return result
})
