import type { AiToolsCheckResult } from '../../src/api/types'
import { checkAiTools } from '../utils/ai-tools'

export default defineEventHandler((): Promise<AiToolsCheckResult> => checkAiTools())
