import type { GitChangesResult } from '../../../src/api/git/types'
import { projectUncommittedChanges } from '../../utils/git'

export default defineEventHandler((event): Promise<GitChangesResult> => {
  return projectUncommittedChanges(getQuery(event).path)
})
