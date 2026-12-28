import type { GitHistoryResult } from '../../../src/api/git/types'
import { projectGitHistory } from '../../utils/git'

export default defineEventHandler((event): Promise<GitHistoryResult> => {
  return projectGitHistory(getQuery(event).path)
})
