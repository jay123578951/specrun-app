import type { GitStateResult } from '../../src/api/git/types'
import { projectGitState } from '../utils/git'

export default defineEventHandler((event): Promise<GitStateResult> => {
  const { path, compare, count, target } = getQuery(event)
  return projectGitState(path, { compareAll: compare === 'all', countAll: count === 'all', rememberedTarget: typeof target === 'string' ? target : null })
})
