import { cancelAiToolLogin } from '../../utils/ai-tools'

export default defineEventHandler(async () => {
  await cancelAiToolLogin()
  return { ok: true }
})
