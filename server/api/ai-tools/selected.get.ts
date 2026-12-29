import type { AiToolId } from '../../../src/api/ai-tools'
import { selectedAiTool } from '../../utils/project-state'

export default defineEventHandler(async (): Promise<{ selected: AiToolId | null }> => ({ selected: await selectedAiTool() }))
