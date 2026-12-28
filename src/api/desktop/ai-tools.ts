import type { AiToolHost, AiToolId, AiToolLoginResult } from '../ai-tools'
import type { AiToolsCheckResult, AiToolSelectResult } from '../types'
import { checkWith, loginWith } from '../ai-tools'
import { config, persist } from './config-store'
import { cancelBin, homePath, isMacOS, spawnBin } from './shell'

const MAX_OUTPUT_BYTES = 1024 * 1024
const OUTPUT_GRACE_MS = 500
const LOGIN_ID = 'ai-tool-login'

let login: AbortController | null = null

export async function checkAiTools(): Promise<AiToolsCheckResult> {
  try {
    return { ok: true, statuses: await checkWith(await createHost()), selected: (await config({ rereadAiTool: true })).aiTool }
  }
  catch (error) {
    return { ok: false, message: `Could not check the AI tools: ${error instanceof Error ? error.message : String(error)}` }
  }
}

export async function selectAiTool(id: AiToolId): Promise<AiToolSelectResult> {
  await saveSelection(id)
  return { ok: true }
}

export async function loginAiTool(id: AiToolId): Promise<AiToolLoginResult> {
  const current = new AbortController()
  login?.abort()
  login = current
  try {
    const host = await createHost()
    await cancelBin(LOGIN_ID)
    return await loginWith(host, id, current.signal)
  }
  catch (error) {
    return { kind: 'failed', reason: error instanceof Error ? error.message : String(error) }
  }
}

export async function cancelAiToolLogin(): Promise<void> {
  login?.abort()
  await cancelBin(LOGIN_ID)
}

async function createHost(): Promise<AiToolHost> {
  const [viaLoginShell, home] = await Promise.all([isMacOS(), homePath()])
  return {
    viaLoginShell,
    async run({ program, args }, timeoutMs, signal) {
      const outcome = await spawnBin(program, args, home, { timeoutMs, maxOutputBytes: MAX_OUTPUT_BYTES, outputGraceMs: OUTPUT_GRACE_MS }, undefined, signal && LOGIN_ID)
      if (!outcome.ok)
        throw new Error(outcome.message)
      const { status, stdout, stderr, timedOut } = outcome.result
      return { exitCode: status, stdout, stderr, timedOut }
    },
    select: saveSelection,
  }
}

async function saveSelection(id: AiToolId): Promise<void> {
  (await config()).aiTool = id
  await persist(id)
}
