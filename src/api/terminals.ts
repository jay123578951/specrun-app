import type { AiToolCommand, AiToolHost, AiToolId } from './ai-tools'
import { isAiToolId, toolOf } from './ai-tools'
import { cutText } from './cut-text'
import { stripAnsi } from './normalize'
import { projectDisplayNames } from './project-display-names'

export const TERMINAL_DETECT_TIMEOUT_MS = 2_000
// Ghostty 與 iTerm 第一次使用時，`osascript` 要等使用者回答 macOS 的權限詢問
export const TERMINAL_OPEN_TIMEOUT_MS = 60_000
const MAX_REASON_LENGTH = 300
export const TERMINAL_MAX_TEXT_BYTES = 512 * 1024
export const INVALID_TERMINAL_REQUEST = 'The request is not valid.'

export interface TerminalPrograms {
  open: string
  osascript: string
}

const SYSTEM_PROGRAMS: TerminalPrograms = { open: '/usr/bin/open', osascript: '/usr/bin/osascript' }

const GHOSTTY_SCRIPT = `on run argv
  set wasRunning to application id "com.mitchellh.ghostty" is running
  tell application id "com.mitchellh.ghostty"
    set c to new surface configuration
    set command of c to "/bin/sh " & quoted form of (item 1 of argv)
    set initial working directory of c to (item 2 of argv)
    if wasRunning and (count of windows) > 0 then
      new tab in front window with configuration c
    else
      new window with configuration c
    end if
    activate
  end tell
end run`

const ITERM_SCRIPT = `on run argv
  set cmd to "/bin/sh " & quoted form of (item 1 of argv)
  set wasRunning to application id "com.googlecode.iterm2" is running
  tell application id "com.googlecode.iterm2"
    launch
    if not wasRunning then
      repeat 20 times
        if (count of windows) > 0 then exit repeat
        delay 0.1
      end repeat
    end if
    if (count of windows) > 0 then
      tell current window to create tab with default profile command cmd
    else
      create window with default profile command cmd
    end if
    activate
  end tell
end run`

// `sh` 等前景指令與 `$(…)` 結束時不處理 trap，用 `wait` 等才會馬上處理
const CLEAN_FUNCTION = `child=
trap '[ -n "$child" ] && kill -9 $child 2>/dev/null; exit 143' TERM
launch() {
  exec /usr/bin/env -i HOME="$HOME" USER="$USER" LOGNAME="\${LOGNAME:-$USER}" SHELL="\${SHELL:-/bin/zsh}" TMPDIR="\${TMPDIR:-/tmp}" \${SSH_AUTH_SOCK:+SSH_AUTH_SOCK="$SSH_AUTH_SOCK"} PATH=/usr/bin:/bin:/usr/sbin:/sbin "$@"
}
clean() { launch "$@" & child=$!; wait $child; }`

// `rex new` 與 `rex run` 用 `set -m` 啟動：`sh` 沒開它時，背景執行的程式會忽略 Ctrl+C，那個程式啟動的程式也沿用
export const TERMINALS = [
  {
    id: 'rex',
    name: 'Rex',
    bundleId: 'com.superlogical.rex',
    open: `rex="$HOME/Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex"
[ -x "$rex" ] || { clean "\${SHELL:-/bin/zsh}" -ilc 'command -v rex' > "$dir/out" 2>/dev/null; rex=$(tail -n 1 "$dir/out"); }
[ -x "$rex" ] || { echo "Error: the rex command was not found." >&2; exit 1; }
clean "$rex" ls -q --short=false > "$dir/out" || exit 1
sessions=$(cat "$dir/out")
start_rex() { set -m; launch "$rex" "$@" & child=$!; set +m; wait $child; }
if [ -z "$sessions" ]; then
  start_rex new -c "$project" --shell=none -- /bin/sh "$dir/open.command" || exit 1
else
  session=$(printf '%s\\n' "$sessions" | head -n 1)
  for each in $sessions; do
    clean "$rex" client ls -s "$each" -q > "$dir/out"
    if [ -n "$(cat "$dir/out")" ]; then session=$each; break; fi
  done
  start_rex run -s "$session" -c "$project" --shell=none -- /bin/sh "$dir/open.command" || exit 1
fi
clean "$open_program" -b com.superlogical.rex || true`,
  },
  {
    id: 'ghostty',
    name: 'Ghostty',
    bundleId: 'com.mitchellh.ghostty',
    open: `clean "$osascript_program" -e '${forShell(GHOSTTY_SCRIPT)}' "$dir/open.command" "$project"`,
  },
  {
    id: 'iterm',
    name: 'iTerm',
    bundleId: 'com.googlecode.iterm2',
    open: `clean "$osascript_program" -e '${forShell(ITERM_SCRIPT)}' "$dir/open.command" "$project"`,
  },
  {
    id: 'terminal',
    name: 'Terminal',
    bundleId: 'com.apple.Terminal',
    open: `clean "$open_program" -b com.apple.Terminal "$dir/open.command"`,
  },
] as const

export type TerminalId = (typeof TERMINALS)[number]['id']

export function isTerminalId(value: unknown): value is TerminalId {
  return TERMINALS.some(terminal => terminal.id === value)
}

const DETECT_SCRIPT = `ObjC.import('AppKit')
function run(ids) { return ids.filter(id => !$.NSWorkspace.sharedWorkspace.URLForApplicationWithBundleIdentifier(id).isNil()).join('\\n') }`

export type TerminalHost = Pick<AiToolHost, 'run'>

export async function listTerminalsWith(host: TerminalHost, isMacOS: boolean, programs = SYSTEM_PROGRAMS): Promise<TerminalId[]> {
  if (!isMacOS)
    return []
  const command = {
    program: '/bin/sh',
    args: ['-c', `${CLEAN_FUNCTION}\nclean "$@"`, 'sh', programs.osascript, '-l', 'JavaScript', '-e', DETECT_SCRIPT, ...TERMINALS.map(terminal => terminal.bundleId)],
  }
  try {
    const run = await host.run(command, TERMINAL_DETECT_TIMEOUT_MS)
    const installed = run.exitCode === 0 && !run.timedOut ? run.stdout.split('\n') : []
    const found = TERMINALS.filter(terminal => installed.includes(terminal.bundleId)).map(terminal => terminal.id)
    return found.length > 0 ? found : ['terminal']
  }
  catch {
    return ['terminal']
  }
}

// `trap : INT`：非互動的 `sh` 在前景指令被 Ctrl+C 結束時，沒有 trap 就跟著結束
function openScript(open: string): string {
  return `project=$1 command=$2 missing=$3 install=$4 open_program=$5 osascript_program=$6
${CLEAN_FUNCTION}
quote() { printf "'"; printf %s "$1" | sed "s/'/'\\\\\\\\''/g"; printf "'"; }
umask 077
find "\${TMPDIR:-/tmp}/" -mindepth 1 -maxdepth 1 -type d -name 'specrun-handoff.*' -user "$(id -u)" -mmin +60 -exec rm -rf {} + 2>/dev/null
dir=$(mktemp -d "\${TMPDIR:-/tmp}/specrun-handoff.XXXXXXXX") || exit 1
trap 'rm -rf "$dir"' EXIT
cat > "$dir/prompt" || exit 1
cat > "$dir/run" <<RUN || exit 1
prompt=\\$(cat $(quote "$dir/prompt"))
rm -rf $(quote "$dir")
cd $(quote "$project") || exec "\\\${SHELL:-/bin/zsh}" -il
trap : INT
if command -v $command >/dev/null 2>&1; then
  $command -- "\\$prompt"
else
  printf '%s\\\\n' $(quote "$missing") $(quote "$install")
fi
exec "\\\${SHELL:-/bin/zsh}" -il
RUN
cat > "$dir/open.command" <<OPEN || exit 1
#!/bin/sh
exec "\\\${SHELL:-/bin/zsh}" -ilc $(quote "exec /bin/sh $(quote "$dir/run")")
OPEN
chmod 700 "$dir/open.command" || exit 1
${open}
status=$?
[ $status -eq 0 ] && trap - EXIT
exit $status`
}

export interface OpenTerminalRequest {
  terminal: TerminalId
  tool: AiToolId
  project: string
  text: string
}

export type OpenTerminalResult
  = { ok: true }
    | { ok: false, reason: string }

export async function openTerminalWith(host: TerminalHost, { terminal, tool, project, text }: OpenTerminalRequest, programs = SYSTEM_PROGRAMS): Promise<OpenTerminalResult> {
  const { name, open } = terminalOf(terminal)
  const ai = toolOf(tool)
  const command: AiToolCommand = {
    program: '/bin/sh',
    args: ['-c', openScript(open), 'sh', project, ai.command, `${ai.product} was not found.`, ai.installCommand, programs.open, programs.osascript],
  }
  try {
    const run = await host.run(command, TERMINAL_OPEN_TIMEOUT_MS, undefined, ai.protectInput(text))
    if (run.timedOut)
      return { ok: false, reason: `${name} did not open within ${TERMINAL_OPEN_TIMEOUT_MS / 1000} seconds.` }
    if (run.exitCode === 0)
      return { ok: true }
    return { ok: false, reason: failureReason(name, run.stderr, run.exitCode) }
  }
  catch (error) {
    return { ok: false, reason: `${name} could not be opened: ${error instanceof Error ? error.message : String(error)}` }
  }
}

export interface ListedTerminalHost extends TerminalHost {
  listed: () => Promise<string[]>
  isFolder: (path: string) => Promise<boolean>
}

export async function openListedProjectWith(host: ListedTerminalHost, value: unknown, programs = SYSTEM_PROGRAMS): Promise<OpenTerminalResult> {
  const { terminal, tool, project, text } = (value ?? {}) as Record<string, unknown>
  if (!isTerminalId(terminal) || !isAiToolId(tool) || typeof project !== 'string' || typeof text !== 'string' || !text)
    return { ok: false, reason: INVALID_TERMINAL_REQUEST }
  const name = projectDisplayNames([project])[0]!
  try {
    if (!(await host.listed()).includes(project))
      return { ok: false, reason: `${name} is no longer in the project list.` }
    if (!(await host.isFolder(project)))
      return { ok: false, reason: `Could not find or open the folder of ${name}.` }
  }
  catch (error) {
    return { ok: false, reason: `Could not check the folder of ${name}: ${error instanceof Error ? error.message : String(error)}` }
  }
  if (new TextEncoder().encode(toolOf(tool).protectInput(text)).length > TERMINAL_MAX_TEXT_BYTES)
    return { ok: false, reason: `This is longer than ${TERMINAL_MAX_TEXT_BYTES / 1024} KB, too long to open in a terminal.` }
  return openTerminalWith(host, { terminal, tool, project, text }, programs)
}

function failureReason(name: string, stderr: string, exitCode: number | null): string {
  // -1743 是 macOS 拒絕一個 App 用 Apple Event 控制另一個時的錯誤代碼
  if (stderr.includes('(-1743)'))
    return `macOS did not allow Specrun to control ${name}. Turn it on in System Settings › Privacy & Security › Automation.`
  const lines = stripAnsi(stderr).split('\n').map(line => line.trim()).filter(Boolean)
  const printed = lines.find(line => /error/i.test(line)) ?? lines.at(-1)
  return printed
    ? `${name} could not be opened: ${cutText(printed.replace(/^error:\s*/i, ''), MAX_REASON_LENGTH)}`
    : `${name} could not be opened${exitCode === null ? '' : ` (exit code ${exitCode})`}.`
}

function forShell(text: string): string {
  return text.replaceAll('\'', '\'\\\'\'')
}

function terminalOf(id: TerminalId) {
  const terminal = TERMINALS.find(each => each.id === id)
  if (!terminal)
    throw new Error(`Unknown terminal: ${id}`)
  return terminal
}
