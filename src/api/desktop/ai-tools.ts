import type { AiToolAnswer, AiToolHost, AiToolId, AiToolLoginResult, LoginRun } from '../ai-tools'
import type { AiToolsCheckResult, AiToolSelectResult } from '../types'
import { answerWith, checkWith, loginWith } from '../ai-tools'
import { config, configDirPath, persist } from './config-store'
import { cancelBin, homePath, isMacOS, makeDir, spawnBin } from './shell'

const MAX_OUTPUT_BYTES = 1024 * 1024
const OUTPUT_GRACE_MS = 500
const LOGIN_ID = 'ai-tool-login'
const CANCEL_RETRY_MS = 100

let login: AbortController | null = null

export async function checkAiTools(): Promise<AiToolsCheckResult> {
  try {
    return { ok: true, statuses: await checkWith(await createHost()), selected: await getSelectedAiTool() }
  }
  catch (error) {
    return { ok: false, message: `Could not check the AI tools: ${error instanceof Error ? error.message : String(error)}` }
  }
}

export async function getSelectedAiTool(): Promise<AiToolId | null> {
  return (await config({ rereadAiTool: true })).aiTool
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

export async function askAiTool(id: AiToolId, input: string, runId: string, signal: AbortSignal): Promise<AiToolAnswer> {
  try {
    const [viaLoginShell, cwd] = await Promise.all([isMacOS(), configDirPath()])
    await makeDir(cwd)
    if (signal.aborted)
      return { kind: 'cancelled' }
    await cancelBin(runId)
    return await answerWith({
      viaLoginShell,
      run: ({ program, args }, timeoutMs, _signal, text) => stopOnAbort(runId, signal, spawnTool(program, args, cwd, timeoutMs, runId, text)),
    }, id, input, signal)
  }
  catch (error) {
    return { kind: 'failed', reason: error instanceof Error ? error.message : String(error) }
  }
}

// tauri 的 async command 不保證照呼叫的順序執行，`cancel_bin` 先執行時停不到還沒啟動的指令
async function stopOnAbort<T>(runId: string, signal: AbortSignal, running: Promise<T>): Promise<T> {
  const run = { ended: false }
  const stop = async () => {
    while (!run.ended) {
      await cancelBin(runId).catch(() => {})
      await new Promise(resolve => setTimeout(resolve, CANCEL_RETRY_MS))
    }
  }
  signal.addEventListener('abort', stop, { once: true })
  try {
    return await running
  }
  finally {
    run.ended = true
    signal.removeEventListener('abort', stop)
  }
}

async function spawnTool(program: string, args: string[], cwd: string, timeoutMs: number, runId?: string, input?: string): Promise<LoginRun> {
  const outcome = await spawnBin(program, args, cwd, { timeoutMs, maxOutputBytes: MAX_OUTPUT_BYTES, outputGraceMs: OUTPUT_GRACE_MS }, undefined, runId, input)
  if (!outcome.ok)
    throw new Error(outcome.message)
  const { status, stdout, stderr, timedOut } = outcome.result
  return { exitCode: status, stdout, stderr, timedOut }
}

async function createHost(): Promise<AiToolHost> {
  const [viaLoginShell, home] = await Promise.all([isMacOS(), homePath()])
  return {
    viaLoginShell,
    run: ({ program, args }, timeoutMs, signal) => spawnTool(program, args, home, timeoutMs, signal && LOGIN_ID),
    select: saveSelection,
  }
}

async function saveSelection(id: AiToolId): Promise<void> {
  (await config()).aiTool = id
  await persist(id)
}
