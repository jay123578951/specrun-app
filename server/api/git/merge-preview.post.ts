import type { GitMergePreview } from '../../../src/api/git/types'
import { previewInProject } from '../../utils/git'

export default defineEventHandler(async (event): Promise<GitMergePreview> => {
  const body = await readBody(event).catch(() => null)
  return previewInProject(getHeader(event, 'content-type'), body)
})
