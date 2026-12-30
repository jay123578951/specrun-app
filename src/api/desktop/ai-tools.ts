import type { AiToolAnswer, AiToolCommand, AiToolHost, AiToolId, AiToolLoginResult, LoginRun, ReadRequest } from '../ai-tools'
import type { AiToolsCheckResult, AiToolSelectResult } from '../types'
import { AI_TOOL_READ_OUTPUT_BYTES, answerWith, checkWith, loginWith, readWith } from '../ai-tools'
import { config, configDirPath, persist } from './config-store'
import { cancelBin, canonicalPath, homePath, isMacOS, joinPath, makeDir, spawnBin } from './shell'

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

export function askAiTool(id: AiToolId, input: string, runId: string, signal: AbortSignal): Promise<AiToolAnswer> {
  return runIn(configDirPath(), runId, signal, host => answerWith(host, id, input, signal))
}

export function readWithAiTool(id: AiToolId, request: ReadRequest, runId: string, onLine: (line: string) => void, signal: AbortSignal): Promise<AiToolAnswer> {
  const emptyFolder = configDirPath().then(folder => joinPath(folder, 'ask', 'empty'))
  return runIn(emptyFolder, runId, signal, host => readWith({ ...host, realPath: canonicalPath }, id, request, onLine, signal))
}

async function runIn(folder: Promise<string>, runId: string, signal: AbortSignal, start: (host: Pick<AiToolHost, 'viaLoginShell' | 'run'>) => Promise<AiToolAnswer>): Promise<AiToolAnswer> {
  try {
    const [viaLoginShell, cwd] = await Promise.all([isMacOS(), folder])
    await makeDir(cwd)
    if (signal.aborted)
      return { kind: 'cancelled' }
    await cancelBin(runId)
    return await start({
      viaLoginShell,
      run: (command, timeoutMs, _signal, text, onLine) => stopOnAbort(runId, signal, spawnTool(command, cwd, timeoutMs, runId, text, onLine)),
    })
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

export async function spawnTool({ program, args, env }: AiToolCommand, cwd: string, timeoutMs: number, runId?: string, input?: string, onLine?: (line: string) => void): Promise<LoginRun> {
  const maxOutputBytes = onLine ? AI_TOOL_READ_OUTPUT_BYTES : MAX_OUTPUT_BYTES
  const outcome = await spawnBin(program, args, cwd, { timeoutMs, maxOutputBytes, outputGraceMs: OUTPUT_GRACE_MS }, env, runId, input, onLine)
  if (!outcome.ok)
    throw new Error(outcome.message)
  const { status, stdout, stderr, timedOut, truncated } = outcome.result
  return { exitCode: status, stdout, stderr, timedOut, truncated }
}

async function createHost(): Promise<AiToolHost> {
  const [viaLoginShell, home] = await Promise.all([isMacOS(), homePath()])
  return {
    viaLoginShell,
    run: (command, timeoutMs, signal) => spawnTool(command, home, timeoutMs, signal && LOGIN_ID),
    select: saveSelection,
  }
}

async function saveSelection(id: AiToolId): Promise<void> {
  (await config()).aiTool = id
  await persist(id)
}
