import type { AiToolAnswer, AiToolCommand, AiToolHost, AiToolId, AiToolLoginResult, AiToolStatuses, LoginRun, ReadRequest } from '../../src/api/ai-tools'
import type { AiToolsCheckResult } from '../../src/api/types'
import { Buffer } from 'node:buffer'
import { spawn } from 'node:child_process'
import { mkdir, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { AI_TOOL_READ_OUTPUT_BYTES, answerWith, checkWith, loginWith, readWith } from '../../src/api/ai-tools'
import { configFilePath } from './app-config'
import { canUseLoginShell } from './cli-resolver'
import { selectAiTool, selectedAiTool } from './project-state'

const MAX_OUTPUT_CHARS = 1024 * 1024
const KILL_GRACE_MS = 1_000
const OUTPUT_GRACE_MS = 500
const TREE_POLL_MS = 200

const KILL_TREE = String.raw`read _
ps -p $$ >/dev/null 2>&1 || { kill -TERM "$1"; sleep 1; kill -KILL "$1"; exit; }
scan() {
  LC_ALL=C ps -A -o pid= -o ppid= -o pgid= -o stat= -o lstart= | awk -v root="$1" -v first="$2" -v known="$3" '
    BEGIN { n = split(known, rows, ";"); for (i = 1; i < n; i++) { split(rows[i], row, "="); start[row[1]] = row[2] } }
    { parent[$1] = $2; group[$1] = $3; state[$1] = $4; time[$1] = $5 $6 $7 $8 $9 }
    END {
      own = first || !(root in time) || start[root] == time[root]
      for (id in time)
        if (start[id] == time[id] || (own && group[id] == root) || (first && id == root)) found[id] = 1
      do {
        more = 0
        for (id in time)
          if (!(id in found) && (parent[id] in found)) { found[id] = 1; more = 1 }
      } while (more)
      for (id in found)
        if (state[id] !~ /^Z/) printf "%s=%s;", id, time[id]
    }'
}
pids() { printf "%s" "$1" | sed "s/=[^;]*;/ /g"; }
found=$(scan "$1" 1 "")
[ -n "$found" ] || exit 0
kill -TERM $(pids "$found")
i=0
while [ $i -lt "$2" ]; do
  sleep 0.2
  i=$((i + 1))
  found=$(scan "$1" 0 "$found")
  [ -n "$found" ] || exit 0
done
kill -KILL $(pids "$found")`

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
  return answerWith(hostIn(path.dirname(configFilePath())), id, input, signal)
}

export function readWithAiTool(id: AiToolId, request: ReadRequest, onLine: (line: string) => void, signal: AbortSignal): Promise<AiToolAnswer> {
  const emptyFolder = path.join(path.dirname(configFilePath()), 'ask', 'empty')
  return readWith({ ...hostIn(emptyFolder), realPath: realpath }, id, request, onLine, signal)
}

function hostIn(cwd: string): Pick<AiToolHost, 'viaLoginShell' | 'run'> {
  return {
    viaLoginShell: host.viaLoginShell,
    async run(...command) {
      await mkdir(cwd, { recursive: true })
      return runIn(cwd, ...command)
    },
  }
}

export function run(...command: Parameters<AiToolHost['run']>): Promise<LoginRun> {
  return runIn(homedir(), ...command)
}

function runIn(cwd: string, { program, args, env }: AiToolCommand, timeoutMs: number, signal?: AbortSignal, input?: string, onLine?: (line: string) => void): Promise<LoginRun> {
  return new Promise((resolve, reject) => {
    // `detached` 開新的 session。只換行程群組時，有控制終端機的互動 zsh 會停住
    const inOwnSession = Boolean(onLine) && process.platform !== 'win32'
    const child = spawn(program, args, { cwd, env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, detached: inOwnSession })
    child.once('error', reject)
    if (!child.pid)
      return
    // 程式沒讀完就結束時，Node 在 stdin 上觸發 `EPIPE`，沒有人接就變成 uncaught exception
    child.stdin.on('error', () => {})
    child.stdin.end(input)

    const output = { stdout: '', stderr: '' }
    for (const name of onLine ? ['stderr'] as const : ['stdout', 'stderr'] as const) {
      child[name].setEncoding('utf8').on('data', (chunk: string) => {
        output[name] = (output[name] + chunk).slice(0, MAX_OUTPUT_CHARS)
      })
    }

    const tree = inOwnSession ? spawnWatchdog(KILL_TREE, String(child.pid), String(KILL_GRACE_MS / TREE_POLL_MS)) : undefined
    const treeEnded = tree && new Promise(ended => tree.once('exit', ended))
    let stoppingTree = false

    let timedOut = false
    let killTimer: ReturnType<typeof setTimeout> | undefined
    // zsh 與 bash 以 `-i` 執行時不理會 SIGTERM，載入設定檔的期間只能用 SIGKILL
    const stop = () => {
      // 行程結束後，作業系統會把它的子行程換到別的父行程底下。這裡先送訊號的話，watchdog 會找不到它們
      if (tree?.pid) {
        stoppingTree = true
        tree.stdin?.end()
        return
      }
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
    let truncated = false
    let received = 0
    let unfinished = ''
    if (onLine) {
      child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
        received += Buffer.byteLength(chunk)
        if (truncated || received > AI_TOOL_READ_OUTPUT_BYTES) {
          truncated = true
          stop()
          return
        }
        const [first, ...rest] = chunk.split('\n')
        unfinished += first
        for (const next of rest) {
          onLine(unfinished)
          unfinished = next
        }
      })
    }
    const releaseWatchdog = inOwnSession ? undefined : stopWhenServerEnds(child.pid)

    child.once('exit', () => {
      clearTimeout(timeout)
      clearTimeout(killTimer)
      signal?.removeEventListener('abort', stop)
      releaseWatchdog?.()
      // 設定檔在背景啟動的程式會繼續開著 stdout，Node 要等它關閉才送出 `close`
      setTimeout(() => {
        child.stdout.destroy()
        child.stderr.destroy()
      }, OUTPUT_GRACE_MS).unref()
    })
    child.once('close', async (exitCode) => {
      if (stoppingTree)
        await treeEnded
      else
        tree?.kill('SIGKILL')
      if (unfinished && !timedOut && !truncated && !signal?.aborted)
        onLine?.(unfinished)
      resolve({ exitCode, ...output, timedOut, truncated })
    })
  })
}

// nitro 在開發模式把伺服器放在 worker 執行緒，行程結束時不會執行 worker 的 `exit` 與 `close`。
// 作業系統會關閉已結束行程的 pipe，`read` 因此返回。`detached` 讓終端機的 Ctrl+C 不會一併停掉它
function stopWhenServerEnds(pid: number): () => void {
  if (process.platform === 'win32')
    return () => {}
  const watchdog = spawnWatchdog('read _; kill -TERM "$1"; sleep 1; kill -KILL "$1"', String(pid))
  return () => watchdog.kill('SIGKILL')
}

function spawnWatchdog(script: string, ...args: string[]) {
  const watchdog = spawn('/bin/sh', ['-c', script, 'sh', ...args], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] })
  watchdog.on('error', () => {})
  return watchdog
}
