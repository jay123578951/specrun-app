import type { ProjectIntrosResult } from '../../../src/api/ask/types'
import { listProjectIntros } from '../../utils/ask'

export default defineEventHandler((): Promise<ProjectIntrosResult> => listProjectIntros())
