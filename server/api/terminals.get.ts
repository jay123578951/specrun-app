import type { TerminalListResult } from '../../src/api/types'
import { listTerminals } from '../utils/terminals'

export default defineEventHandler((): Promise<TerminalListResult> => listTerminals())
