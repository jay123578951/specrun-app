import type { AskRecordsResult } from '../../../src/api/ask/types'
import { listAskRecords } from '../../utils/ask-records'

export default defineEventHandler((): Promise<AskRecordsResult> => listAskRecords())
