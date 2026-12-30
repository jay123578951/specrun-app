import type { AskSourceResult } from '../../../src/api/ask/types'
import { readAskSource } from '../../utils/ask'

export default defineEventHandler((event): Promise<AskSourceResult> => {
  const { project, path } = getQuery(event)
  return readAskSource(project, path)
})
