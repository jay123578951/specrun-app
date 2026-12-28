import type { GitCommitResult } from '../../../src/api/git/types'
import { projectGitCommit } from '../../utils/git'

export default defineEventHandler((event): Promise<GitCommitResult> => {
  const { path, sha } = getQuery(event)
  return projectGitCommit(path, sha)
})
