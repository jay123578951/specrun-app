import { READ_LIMITS, READ_LIMITS_VARIABLE } from './ask/read-limits'
import { CODEX_READ_MCP_NAMES, CODEX_TURN_OFF } from './codex-parts'
import { cutText } from './cut-text'
import { redactCredentials } from './git/output'
import { stripAnsi } from './normalize'

export const AI_TOOL_CHECK_TIMEOUT_MS = 15_000
export const AI_TOOL_LOGIN_TIMEOUT_MS = 10 * 60_000
export const AI_TOOL_ANSWER_TIMEOUT_MS = 2 * 60_000
export const AI_TOOL_READ_TIMEOUT_MS = 5 * 60_000
export const AI_TOOL_READ_OUTPUT_BYTES = 64 * 1024 * 1024
const MAX_REASON_LENGTH = 300

interface ToolOutput {
  exitCode: number
  stdout: string
  stderr: string
}

interface AiTool {
  id: string
  name: string
  product: string
  command: string
  statusCommand: string
  loginCommand: string
  installCommand: string
  readLoggedIn: (output: ToolOutput) => boolean | null
  rulesFile: string
  personalRulesFolder: string
  answerScript: string
  maxInputLength: number
  protectInput: (text: string) => string
  readAnswer: (output: ToolOutput) => ToolAnswer
  holdsAnswer: (event: unknown) => boolean
}

type ToolAnswer = { answer: string } | { error: string | undefined }

// Claude Code 會把內容裡的 `@路徑` 換成那個檔案的內容，`--tools ""` 擋不住。
// 設了 `CLAUDE_CODE_DISABLE_ATTACHMENTS` 就當成一般文字
const CLAUDE_ANSWER_SCRIPT = `export CLAUDE_CODE_DISABLE_ATTACHMENTS=1
exec claude -p --safe-mode --output-format json --no-session-persistence --tools "" --strict-mcp-config`

const CODEX_ANSWER_SCRIPT = [
  ...CODEX_READ_MCP_NAMES,
  'export CODEX_EXEC_SERVER_URL=none',
  `exec codex exec --json --ephemeral --skip-git-repo-check --sandbox read-only --disable shell_tool --disable view_image --disable code_mode_host ${CODEX_TURN_OFF} -`,
].join('\n')

export const ZERO_WIDTH_SPACE = '\u200B'
// Codex 把 `$` 後面接英數字、底線、連字號的文字當成 skill 的名稱
export const SKILL_DOLLAR = /\$(?=[\w-])/g

export const AI_TOOLS = [
  {
    id: 'claude',
    name: 'Claude',
    product: 'Claude Code',
    command: 'claude',
    statusCommand: 'claude auth status',
    loginCommand: 'claude auth login',
    installCommand: 'curl -fsSL https://claude.ai/install.sh | bash',
    readLoggedIn: readClaudeLoggedIn,
    rulesFile: 'CLAUDE.md',
    personalRulesFolder: '.claude',
    answerScript: CLAUDE_ANSWER_SCRIPT,
    maxInputLength: Number.POSITIVE_INFINITY,
    protectInput: text => text,
    readAnswer: readClaudeAnswer,
    holdsAnswer: event => (event as ClaudeResult | null)?.type === 'result',
  },
  {
    id: 'codex',
    name: 'OpenAI',
    product: 'Codex',
    command: 'codex',
    statusCommand: 'codex login status',
    loginCommand: 'codex login',
    installCommand: 'curl -fsSL https://chatgpt.com/codex/install.sh | sh',
    readLoggedIn: readCodexLoggedIn,
    rulesFile: 'AGENTS.md',
    personalRulesFolder: '.codex',
    answerScript: CODEX_ANSWER_SCRIPT,
    // Codex 用 Rust 的 `chars().count()` 算，一個 emoji 算 1；JS 的 `length` 算 2
    maxInputLength: 1_048_576,
    // `$` 後面接 skill 的名稱時，Codex 會讀那份 `SKILL.md` 一起傳出去
    protectInput: text => text.replace(SKILL_DOLLAR, dollar => `${dollar}${ZERO_WIDTH_SPACE}`),
    readAnswer: readCodexAnswer,
    holdsAnswer: holdsCodexAnswer,
  },
] as const satisfies readonly AiTool[]

export type AiToolId = (typeof AI_TOOLS)[number]['id']

export type AiToolStatus
  = { state: 'logged-in' }
    | { state: 'logged-out' }
    | { state: 'not-installed' }
    | { state: 'unknown', reason: string }

export type AiToolStatuses = Record<AiToolId, AiToolStatus>

export function isAiToolId(value: unknown): value is AiToolId {
  return AI_TOOLS.some(tool => tool.id === value)
}

export function activeAiTool(selected: AiToolId | null, statuses: AiToolStatuses): AiToolId | null {
  if (selected)
    return selected
  const loggedIn = AI_TOOLS.filter(tool => statuses[tool.id].state === 'logged-in')
  return loggedIn.length === 1 ? loggedIn[0]!.id : null
}

export interface AiToolCommand {
  program: string
  args: string[]
  env?: Record<string, string>
}

const MARKER = '__specrun_ai_tool__'

// 登入 shell 可能是 fish，它的語法跟 sh 不同，所以內容交給 /bin/sh 執行。
// 在 zsh、bash、fish 的單引號裡，`$`、`"` 與 `\n` 都會原樣傳給 /bin/sh
const MARK_FUNCTION = `mark() { printf "\\n%s\\n" "${MARKER} $1"; printf "\\n%s\\n" "${MARKER} $1" >&2; }`

export function checkCommand(viaLoginShell: boolean): AiToolCommand {
  return shellCommand([MARK_FUNCTION, ...AI_TOOLS.map(checkSteps)].join('\n'), viaLoginShell)
}

export function loginCommand(id: AiToolId, viaLoginShell: boolean): AiToolCommand {
  const tool = toolOf(id)
  return toolCommand(tool, 'login', `exec ${tool.loginCommand}`, viaLoginShell)
}

export function answerCommand(id: AiToolId, viaLoginShell: boolean): AiToolCommand {
  const tool = toolOf(id)
  return toolCommand(tool, 'answer', tool.answerScript, viaLoginShell)
}

export function readCommand(id: AiToolId, folders: string[], viaLoginShell: boolean): AiToolCommand {
  const { script, settings } = READ_LIMITS[id]
  return {
    ...toolCommand(toolOf(id), 'answer', script, viaLoginShell),
    env: { [READ_LIMITS_VARIABLE]: settings(folders) },
  }
}

function toolCommand(tool: AiTool, mark: string, script: string, viaLoginShell: boolean): AiToolCommand {
  return shellCommand([
    MARK_FUNCTION,
    `mark ${mark}`,
    `command -v ${tool.command} >/dev/null 2>&1 || { echo "Error: ${tool.command} was not found." >&2; exit 127; }`,
    script,
  ].join('\n'), viaLoginShell)
}

// sh 等前景指令結束時不處理 trap，用 `wait` 等才會馬上處理
function checkSteps(tool: AiTool): string {
  return `mark "${tool.id} begin"
if command -v ${tool.command} >/dev/null 2>&1; then
trap "kill \\$!; exit 143" TERM
${tool.statusCommand} &
wait $!
mark "${tool.id} end $?"
else
mark "${tool.id} end missing"
fi`
}

export function shellCommand(script: string, viaLoginShell: boolean): AiToolCommand {
  if (!viaLoginShell)
    return { program: '/bin/sh', args: ['-c', script] }
  return {
    program: '/bin/sh',
    // eslint-disable-next-line no-template-curly-in-string -- `${SHELL:-/bin/zsh}` 由 /bin/sh 展開
    args: ['-c', 'exec "${SHELL:-/bin/zsh}" -ilc "$1"', 'sh', `exec /bin/sh -c '${script}'`],
  }
}

export interface CheckRun {
  stdout: string
  stderr: string
  timedOut: boolean
}

export function parseCheck(run: CheckRun): AiToolStatuses {
  return Object.fromEntries(AI_TOOLS.map(tool => [tool.id, statusOf(tool, run)])) as AiToolStatuses
}

function statusOf(tool: AiTool, run: CheckRun): AiToolStatus {
  const stdout = readSection(run.stdout, tool.id)
  if (!stdout) {
    return {
      state: 'unknown',
      reason: run.timedOut
        ? `The check did not finish within ${AI_TOOL_CHECK_TIMEOUT_MS / 1000} seconds.`
        : 'The check stopped before it finished.',
    }
  }
  if (stdout.end === 'missing')
    return { state: 'not-installed' }

  const output = {
    exitCode: Number(stdout.end),
    stdout: stdout.text,
    stderr: readSection(run.stderr, tool.id)?.text ?? '',
  }
  const loggedIn = tool.readLoggedIn(output)
  if (loggedIn !== null)
    return { state: loggedIn ? 'logged-in' : 'logged-out' }
  const lines = readableLines(output.stderr)
  return {
    state: 'unknown',
    reason: lines.find(isErrorLine) ?? lines.at(-1) ?? `"${tool.statusCommand}" gave no clear answer (exit code ${output.exitCode}).`,
  }
}

function readSection(output: string, id: string): { text: string, end: string } | null {
  const lines = output.split('\n')
  const begin = lines.indexOf(`${MARKER} ${id} begin`)
  if (begin === -1)
    return null
  const endPrefix = `${MARKER} ${id} end `
  const end = lines.findIndex((line, index) => index > begin && line.startsWith(endPrefix))
  if (end === -1)
    return null
  return { text: lines.slice(begin + 1, end).join('\n'), end: lines[end]!.slice(endPrefix.length) }
}

// `claude auth status` 的 JSON 含 email 與組織名稱，只取 `loggedIn`
function readClaudeLoggedIn({ stdout }: ToolOutput): boolean | null {
  try {
    const loggedIn = (JSON.parse(stdout) as { loggedIn?: unknown } | null)?.loggedIn
    return typeof loggedIn === 'boolean' ? loggedIn : null
  }
  catch {
    return null
  }
}

function readCodexLoggedIn({ exitCode, stdout, stderr }: ToolOutput): boolean | null {
  if (exitCode === 0)
    return true
  return `${stdout}\n${stderr}`.includes('Not logged in') ? false : null
}

export interface LoginRun {
  exitCode: number | null
  stdout: string
  stderr: string
  timedOut: boolean
  truncated?: boolean
}

export interface AiToolHost {
  viaLoginShell: boolean
  run: (command: AiToolCommand, timeoutMs: number, signal?: AbortSignal, input?: string, onLine?: (line: string) => void) => Promise<LoginRun>
  select: (id: AiToolId) => Promise<void>
}

export async function checkWith(host: AiToolHost, signal?: AbortSignal): Promise<AiToolStatuses> {
  try {
    return parseCheck(await host.run(checkCommand(host.viaLoginShell), AI_TOOL_CHECK_TIMEOUT_MS, signal))
  }
  catch (error) {
    const status: AiToolStatus = { state: 'unknown', reason: `The check could not start: ${messageOf(error)}` }
    return Object.fromEntries(AI_TOOLS.map(tool => [tool.id, status])) as AiToolStatuses
  }
}

export type AiToolLoginResult
  = { kind: 'logged-in', statuses: AiToolStatuses }
    | { kind: 'failed', reason: string }
    | { kind: 'cancelled' }

export async function loginWith(host: AiToolHost, id: AiToolId, signal: AbortSignal): Promise<AiToolLoginResult> {
  try {
    if (signal.aborted)
      return { kind: 'cancelled' }
    const login = await host.run(loginCommand(id, host.viaLoginShell), AI_TOOL_LOGIN_TIMEOUT_MS, signal)
    if (signal.aborted)
      return { kind: 'cancelled' }
    if (login.timedOut || login.exitCode !== 0)
      return { kind: 'failed', reason: loginFailureReason(id, login) }

    const statuses = await checkWith(host, signal)
    if (signal.aborted)
      return { kind: 'cancelled' }
    const status = statuses[id]
    if (status.state === 'unknown')
      return { kind: 'failed', reason: status.reason }
    if (status.state !== 'logged-in')
      return { kind: 'failed', reason: loginFailureReason(id, { ...login, stdout: '', stderr: '' }) }

    await host.select(id)
    return { kind: 'logged-in', statuses }
  }
  catch (error) {
    return { kind: 'failed', reason: `"${toolOf(id).loginCommand}" could not start: ${messageOf(error)}` }
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function loginFailureReason(id: AiToolId, run: LoginRun): string {
  if (run.timedOut)
    return `Stopped after waiting ${AI_TOOL_LOGIN_TIMEOUT_MS / 60_000} minutes for the login to finish.`
  return readableLines(afterMark(run.stderr, 'login')).find(isErrorLine)
    ?? readableLines(afterMark(run.stdout, 'login')).find(isErrorLine)
    ?? `"${toolOf(id).loginCommand}" stopped before the login finished${run.exitCode === null ? '' : ` (exit code ${run.exitCode})`}.`
}

export type AiToolAnswer
  = { kind: 'answered', text: string }
    | { kind: 'failed', reason: string }
    | { kind: 'cancelled' }

export async function answerWith(host: Pick<AiToolHost, 'viaLoginShell' | 'run'>, id: AiToolId, input: string, signal: AbortSignal): Promise<AiToolAnswer> {
  const tool = toolOf(id)
  try {
    if (signal.aborted)
      return { kind: 'cancelled' }
    const run = await host.run(answerCommand(id, host.viaLoginShell), AI_TOOL_ANSWER_TIMEOUT_MS, signal, tool.protectInput(input))
    return signal.aborted ? { kind: 'cancelled' } : readAnswerRun(id, run)
  }
  catch (error) {
    return signal.aborted ? { kind: 'cancelled' } : { kind: 'failed', reason: `${tool.name} could not start: ${messageOf(error)}` }
  }
}

export interface ReadHost extends Pick<AiToolHost, 'viaLoginShell' | 'run'> {
  realPath: (path: string) => Promise<string>
}

export interface ReadRequest {
  folders: string[]
  input: string
}

export async function readWith(host: ReadHost, id: AiToolId, { folders, input }: ReadRequest, onLine: (line: string) => void, signal: AbortSignal): Promise<AiToolAnswer> {
  const tool = toolOf(id)
  const begin = `${MARKER} answer`
  const kept: string[] = []
  const receive = (line: string) => {
    if (!kept.length) {
      if (line === begin)
        kept.push(line)
      return
    }
    if (jsonLines(line).some(tool.holdsAnswer))
      kept.push(line)
    if (!signal.aborted)
      onLine(line)
  }
  try {
    const realFolders = await Promise.all(folders.map(folder => host.realPath(folder)))
    if (signal.aborted)
      return { kind: 'cancelled' }
    const run = await host.run(readCommand(id, realFolders, host.viaLoginShell), AI_TOOL_READ_TIMEOUT_MS, signal, tool.protectInput(input), receive)
    if (signal.aborted)
      return { kind: 'cancelled' }
    if (run.truncated)
      return { kind: 'failed', reason: `${tool.name} was stopped because it printed more than ${AI_TOOL_READ_OUTPUT_BYTES / 1024 / 1024} MB.` }
    return readAnswerRun(id, { ...run, stdout: kept.join('\n') }, AI_TOOL_READ_TIMEOUT_MS)
  }
  catch (error) {
    return signal.aborted ? { kind: 'cancelled' } : { kind: 'failed', reason: `${tool.name} could not start: ${messageOf(error)}` }
  }
}

export function readAnswerRun(id: AiToolId, run: LoginRun, timeoutMs = AI_TOOL_ANSWER_TIMEOUT_MS): Exclude<AiToolAnswer, { kind: 'cancelled' }> {
  const tool = toolOf(id)
  if (run.timedOut)
    return { kind: 'failed', reason: `${tool.name} did not finish within ${timeoutMs / 60_000} minutes.` }

  const read = tool.readAnswer({
    exitCode: run.exitCode ?? 1,
    stdout: afterMark(run.stdout, 'answer'),
    stderr: stripAnsi(afterMark(run.stderr, 'answer')),
  })
  if ('answer' in read && run.exitCode === 0)
    return { kind: 'answered', text: read.answer }
  const printed = 'error' in read ? readableReason(read.error) : ''
  return {
    kind: 'failed',
    reason: printed || `${tool.name} stopped without an answer${run.exitCode === null ? '' : ` (exit code ${run.exitCode})`}.`,
  }
}

function readableReason(text = ''): string {
  const safe = redactCredentials(stripAnsi(text)).replace(/\bsk-[\w*-]+/g, 'sk-***').trim()
  return cutText(safe, MAX_REASON_LENGTH)
}

interface ClaudeResult {
  type?: unknown
  is_error?: unknown
  result?: unknown
}

// 登入失效、額度用完時，`is_error` 為 true，`result` 是說明，`subtype` 仍是 `success`
function readClaudeAnswer({ stdout, stderr }: ToolOutput): ToolAnswer {
  // 使用者把 `verbose` 設成 true 時，印的是所有訊息的陣列，不是單一個結果
  const result = (jsonLines(stdout).flat() as ClaudeResult[]).findLast(each => each?.type === 'result')
  const text = typeof result?.result === 'string' ? result.result : undefined
  if (text && result?.is_error !== true)
    return { answer: text }
  return { error: text || stderr.trim().split(/\n\s*\n/).at(-1) }
}

interface CodexEvent {
  type?: unknown
  item?: { type?: unknown, text?: unknown, phase?: unknown }
  error?: { message?: unknown }
}

function readCodexAnswer({ stdout, stderr }: ToolOutput): ToolAnswer {
  const events = jsonLines(stdout) as CodexEvent[]
  const failed = events.findLast(event => event?.type === 'turn.failed')
  if (typeof failed?.error?.message === 'string')
    return { error: failed.error.message }
  const text = events.findLast(event => event?.type === 'item.completed' && event.item?.type === 'agent_message')?.item?.text
  if (!failed && typeof text === 'string' && text)
    return { answer: text.replaceAll(ZERO_WIDTH_SPACE, '') }
  return { error: stderr.split('\n').findLast(line => line.startsWith('Error')) }
}

// Codex 的 `agent_message` 在 `phase` 為 `commentary` 時是中途說明，不是回答
function holdsCodexAnswer(event: unknown): boolean {
  const { type, item } = (event ?? {}) as CodexEvent
  return type === 'turn.failed' || (type === 'item.completed' && item?.type === 'agent_message' && item.phase !== 'commentary')
}

export function jsonLines(stdout: string): unknown[] {
  return stdout.split('\n').flatMap((line) => {
    if (!/^\s*[[{]/.test(line))
      return []
    try {
      return [JSON.parse(line) as unknown]
    }
    catch {
      return []
    }
  })
}

function afterMark(output: string, mark: string): string {
  const lines = output.split('\n')
  const begin = lines.indexOf(`${MARKER} ${mark}`)
  return begin === -1 ? '' : lines.slice(begin + 1).join('\n')
}

// Anthropic 與 OpenAI 的 API key 都以 `sk-` 開頭
const PRIVATE_LINE = /:\/\/|\S@\S+\.\S|\bsk-/

// Codex 會先印出以冒號結尾的「請打開這個網址：」，網址那行拿掉後它就沒有意義
function readableLines(output: string): string[] {
  return stripAnsi(output)
    .split('\n')
    .map(line => line.trim())
    .filter(line => line && !line.endsWith(':') && !PRIVATE_LINE.test(line))
    .map(line => line.slice(0, 500))
}

function isErrorLine(line: string): boolean {
  return /error|fail/i.test(line)
}

export function toolOf(id: AiToolId): AiTool {
  const tool = AI_TOOLS.find(each => each.id === id)
  if (!tool)
    throw new Error(`Unknown AI tool: ${id}`)
  return tool
}
