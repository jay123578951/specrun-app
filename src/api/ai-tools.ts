import { cutText } from './cut-text'
import { redactCredentials } from './git/output'
import { stripAnsi } from './normalize'

export const AI_TOOL_CHECK_TIMEOUT_MS = 15_000
export const AI_TOOL_LOGIN_TIMEOUT_MS = 10 * 60_000
export const AI_TOOL_ANSWER_TIMEOUT_MS = 2 * 60_000
const MAX_REASON_LENGTH = 300

interface ToolOutput {
  exitCode: number
  stdout: string
  stderr: string
}

interface AiTool {
  id: string
  name: string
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
}

type ToolAnswer = { answer: string } | { error: string | undefined }

// Claude Code 會把內容裡的 `@路徑` 換成那個檔案的內容，`--tools ""` 擋不住。
// 設了 `CLAUDE_CODE_DISABLE_ATTACHMENTS` 就當成一般文字
const CLAUDE_ANSWER_SCRIPT = `export CLAUDE_CODE_DISABLE_ATTACHMENTS=1
exec claude -p --safe-mode --output-format json --no-session-persistence --tools "" --strict-mcp-config`

// `codex mcp list --json` 的每一筆以縮排 2 格的 `{` 開始，名稱各佔一行、縮排 4 格。`-c "mcp_servers={}"` 不會關掉任何一個
const CODEX_ANSWER_SCRIPT = [
  'list_file=',
  'trap "kill \\$! 2>/dev/null; rm -f \\"\\$list_file\\"; exit 143" TERM',
  'list_file=$(mktemp) || { echo "Error: a temporary file could not be created." >&2; exit 1; }',
  'codex mcp list --json --disable plugins </dev/null >"$list_file" &',
  'wait $! || { rm -f "$list_file"; exit 1; }',
  'list=$(cat "$list_file")',
  'rm -f "$list_file"',
  'off=$(printf "%s\\n" "$list" | sed -n "s/^    \\"name\\": \\(\\".*\\"\\),\\{0,1\\}\\$/\\1={enabled=false}/p")',
  'entries=$(printf "%s\\n" "$list" | grep -c "^  {")',
  'names=$(printf "%s" "$off" | grep -c .)',
  '[ "$entries" = "$names" ] && { [ "$names" != 0 ] || [ "$list" = "[]" ]; } || { echo "Error: the MCP servers set up in Codex could not be read." >&2; exit 1; }',
  'off=$(printf "%s\\n" "$off" | tr "\\n" ",")',
  'export CODEX_EXEC_SERVER_URL=none',
  // eslint-disable-next-line no-template-curly-in-string -- `${off%,}` 由 /bin/sh 展開
  'exec codex exec --json --ephemeral --skip-git-repo-check --sandbox read-only --disable shell_tool --disable view_image --disable code_mode_host --disable apps --disable plugins --disable hooks --disable multi_agent --disable multi_agent_v2 --disable image_generation --disable goals --disable unbounded_connection_retries --web-search disabled --no-subagents --no-read-memories -c "approval_policy=\\"never\\"" -c "notify=[]" -c "skills.include_instructions=false" -c "mcp_servers={${off%,}}" -',
].join('\n')

const ZERO_WIDTH_SPACE = '\u200B'

export const AI_TOOLS = [
  {
    id: 'claude',
    name: 'Claude Code',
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
  },
  {
    id: 'codex',
    name: 'Codex',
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
    protectInput: text => text.replace(/\$(?=[\w-])/g, dollar => `${dollar}${ZERO_WIDTH_SPACE}`),
    readAnswer: readCodexAnswer,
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
${tool.statusCommand} &
trap "kill $!; exit 143" TERM
wait $!
mark "${tool.id} end $?"
else
mark "${tool.id} end missing"
fi`
}

function shellCommand(script: string, viaLoginShell: boolean): AiToolCommand {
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
}

export interface AiToolHost {
  viaLoginShell: boolean
  run: (command: AiToolCommand, timeoutMs: number, signal?: AbortSignal, input?: string) => Promise<LoginRun>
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

export function readAnswerRun(id: AiToolId, run: LoginRun): Exclude<AiToolAnswer, { kind: 'cancelled' }> {
  const tool = toolOf(id)
  if (run.timedOut)
    return { kind: 'failed', reason: `${tool.name} did not finish within ${AI_TOOL_ANSWER_TIMEOUT_MS / 60_000} minutes.` }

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
  item?: { type?: unknown, text?: unknown }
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

function jsonLines(stdout: string): unknown[] {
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
