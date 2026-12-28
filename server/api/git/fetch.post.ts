import type { GitFetchResult } from '../../../src/api/git/types'
import { fetchInProject } from '../../utils/git'

export default defineEventHandler(async (event): Promise<GitFetchResult> => {
  const body = await readBody(event).catch(() => null)
  return fetchInProject(getHeader(event, 'content-type'), body)
})
