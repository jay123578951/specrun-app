import type { GitStateResult } from '../../src/api/git/types'
import { projectGitState } from '../utils/git'

export default defineEventHandler((event): Promise<GitStateResult> => {
  const { path, compare, target } = getQuery(event)
  return projectGitState(path, { compareAll: compare === 'all', rememberedTarget: typeof target === 'string' ? target : null })
})
