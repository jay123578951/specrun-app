import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import process from 'node:process'

export const WAIT = 'echo $$ >> "$HOME/pids"; exec sleep 30'

export function createFakeTools(home: string) {
  const file = (name: string) => join(home, name)
  const read = (name: string) => existsSync(file(name)) ? readFileSync(file(name), 'utf8') : ''
  const put = (name: string, content: string) => {
    mkdirSync(dirname(file(name)), { recursive: true })
    writeFileSync(file(name), content)
  }
  const install = (name: string, body: string) => {
    put(`bin/${name}`, `#!/bin/sh\n${body}\n`)
    chmodSync(file(`bin/${name}`), 0o755)
  }
  const capture = 'for each in "$@"; do printf "%s\\n" "$each" >> "$HOME/args"; done; pwd > "$HOME/cwd"; env > "$HOME/env"; cat > "$HOME/input"'

  return {
    put,
    read,
    searchPath: `${file('bin')}:/usr/bin:/bin`,
    install,
    claude: (body: string) => install('claude', `${capture}\n${body}`),
    codex: (body: string, servers = 'echo "[]"', sandbox = 'exit 42') => install('codex', [
      `if [ "$1" = mcp ]; then echo "$*" >> "$HOME/mcp-args"; ${servers}; exit; fi`,
      `if [ "$1" = sandbox ]; then printf "%s\\n" "$@" > "$HOME/sandbox-args"; for probe; do :; done; echo "$probe" > "$HOME/probe"; ${sandbox}; fi`,
      capture,
      body,
    ].join('\n')),
    print(name: string, content: string) {
      put(name, content)
      return `cat "$HOME/${name}"`
    },
    args: () => read('args').split('\n').slice(0, -1),
    pids: () => read('pids').split('\n').filter(Boolean).map(Number),
  }
}

export function claudeAnswer(message: string, leftOut: { path: string, reason: string }[] = []): string {
  return `${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: JSON.stringify({ message, leftOut }) })}\n`
}

export function codexAnswer(message: string, leftOut: { path: string, reason: string }[] = []): string {
  return [
    { type: 'turn.started' },
    { type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify({ message, leftOut }) } },
    { type: 'turn.completed' },
  ].map(event => `${JSON.stringify(event)}\n`).join('')
}

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  }
  catch {
    return false
  }
}
