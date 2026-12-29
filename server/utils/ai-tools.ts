import type { AiToolAnswer, AiToolCommand, AiToolHost, AiToolId, AiToolLoginResult, AiToolStatuses, LoginRun } from '../../src/api/ai-tools'
import type { AiToolsCheckResult } from '../../src/api/types'
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { answerWith, checkWith, loginWith } from '../../src/api/ai-tools'
import { configFilePath } from './app-config'
import { canUseLoginShell } from './cli-resolver'
import { selectAiTool, selectedAiTool } from './project-state'

const MAX_OUTPUT_CHARS = 1024 * 1024
const KILL_GRACE_MS = 1_000
const OUTPUT_GRACE_MS = 500

const host: AiToolHost = {
  viaLoginShell: canUseLoginShell(),
  run,
  select: selectAiTool,
}

let login: { controller: AbortController, done: Promise<AiToolLoginResult> } | null = null

let checking: Promise<AiToolStatuses> | null = null

export async function checkAiTools(): Promise<AiToolsCheckResult> {
  return { ok: true, statuses: await sharedCheck(), selected: await selectedAiTool() }
}

function sharedCheck(): Promise<AiToolStatuses> {
  if (checking)
    return checking
  const current = checkWith(host).finally(() => {
    if (checking === current)
      checking = null
  })
  checking = current
  return current
}

export function loginAiTool(id: AiToolId): Promise<AiToolLoginResult> {
  const previous = login
  previous?.controller.abort()
  const controller = new AbortController()
  const done = (async () => {
    await previous?.done
    try {
      return await loginWith(host, id, controller.signal)
    }
    finally {
      checking = null
    }
  })()
  login = { controller, done }
  return done
}

export async function cancelAiToolLogin(): Promise<void> {
  login?.controller.abort()
  await login?.done
}

export async function askAiTool(id: AiToolId, input: string, signal: AbortSignal): Promise<AiToolAnswer> {
  const cwd = path.dirname(configFilePath())
  return answerWith({
    viaLoginShell: host.viaLoginShell,
    async run(...command) {
      await mkdir(cwd, { recursive: true })
      return runIn(cwd, ...command)
    },
  }, id, input, signal)
}

function run(...command: Parameters<AiToolHost['run']>): Promise<LoginRun> {
  return runIn(homedir(), ...command)
}

function runIn(cwd: string, { program, args }: AiToolCommand, timeoutMs: number, signal?: AbortSignal, input?: string): Promise<LoginRun> {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    child.once('error', reject)
    if (!child.pid)
      return
    // 程式沒讀完就結束時，Node 在 stdin 上觸發 `EPIPE`，沒有人接就變成 uncaught exception
    child.stdin.on('error', () => {})
    child.stdin.end(input)

    const output = { stdout: '', stderr: '' }
    for (const name of ['stdout', 'stderr'] as const) {
      child[name].setEncoding('utf8').on('data', (chunk: string) => {
        output[name] = (output[name] + chunk).slice(0, MAX_OUTPUT_CHARS)
      })
    }

    let timedOut = false
    let killTimer: ReturnType<typeof setTimeout> | undefined
    // zsh 與 bash 以 `-i` 執行時不理會 SIGTERM，載入設定檔的期間只能用 SIGKILL
    const stop = () => {
      child.kill('SIGTERM')
      killTimer ??= setTimeout(() => child.kill('SIGKILL'), KILL_GRACE_MS)
    }
    const timeout = setTimeout(() => {
      timedOut = true
      stop()
    }, timeoutMs)
    signal?.addEventListener('abort', stop, { once: true })
    if (signal?.aborted)
      stop()
    const releaseWatchdog = stopWhenServerEnds(child.pid)

    child.once('exit', () => {
      clearTimeout(timeout)
      clearTimeout(killTimer)
      signal?.removeEventListener('abort', stop)
      releaseWatchdog()
      // 設定檔在背景啟動的程式會繼續開著 stdout，Node 要等它關閉才送出 `close`
      setTimeout(() => {
        child.stdout.destroy()
        child.stderr.destroy()
      }, OUTPUT_GRACE_MS).unref()
    })
    child.once('close', exitCode => resolve({ exitCode, ...output, timedOut }))
  })
}

// nitro 在開發模式把伺服器放在 worker 執行緒，行程結束時不會執行 worker 的 `exit` 與 `close`。
// 作業系統會關閉已結束行程的 pipe，`read` 因此返回。`detached` 讓終端機的 Ctrl+C 不會一併停掉它
function stopWhenServerEnds(pid: number): () => void {
  if (process.platform === 'win32')
    return () => {}
  const watchdog = spawn(
    '/bin/sh',
    ['-c', 'read _; kill -TERM "$1"; sleep 1; kill -KILL "$1"', 'sh', String(pid)],
    { detached: true, stdio: ['pipe', 'ignore', 'ignore'] },
  )
  watchdog.on('error', () => {})
  return () => watchdog.kill('SIGKILL')
}
