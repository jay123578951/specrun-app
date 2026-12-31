import type { AiToolId } from '../ai-tools'
import { execFile } from 'node:child_process'
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AI_TOOLS, shellCommand } from '../ai-tools'
import { isSecretPath } from '../commit/left-out'
import { isSecretInProject, READ_LIMITS, READ_LIMITS_VARIABLE } from './read-limits'

const CLAUDE_NAMES = ['.env*', '*.pem', '*.key', '*.p12', '*.pfx', 'id_rsa*', 'id_dsa*', 'id_ecdsa*', 'id_ed25519*', '*credential*', '*secret*', '.npmrc']

const CODEX_NAMES = [
  '.[eE][nN][vV]*',
  '*.[pP][eE][mM]',
  '*.[kK][eE][yY]',
  '*.[pP]12',
  '*.[pP][fF][xX]',
  '[iI][dD]_[rR][sS][aA]*',
  '[iI][dD]_[dD][sS][aA]*',
  '[iI][dD]_[eE][cC][dD][sS][aA]*',
  '[iI][dD]_[eE][dD]25519*',
  '*[cC][rR][eE][dD][eE][nN][tT][iI][aA][lL]*',
  '*[sS][eE][cC][rR][eE][tT]*',
  '.[nN][pP][mM][rR][cC]',
]

const PLAIN = '/work/demo-1.0'
const SPACED = '/work/my app'
const ODD = '/work/中文/a "b" \'c\' [x] (y) $HOME *'
const ODD_IN_RULES = '/work/中文/a ?b? ?c? ?x? ?y? ?HOME ?'

describe('claude settings', () => {
  const settings = JSON.parse(READ_LIMITS.claude.settings([PLAIN, SPACED, ODD])).permissions

  it('allows every chosen folder as written and blocks reads elsewhere', () => {
    expect(settings.additionalDirectories).toEqual([PLAIN, SPACED, ODD])
    expect(settings.blockReadsOutsideWorkingDirectories).toBe(true)
  })

  it('denies every secret file name in every folder', () => {
    expect(settings.deny).toEqual([PLAIN, SPACED, ODD_IN_RULES].flatMap(folder => CLAUDE_NAMES.map(name => `Read(/${folder}/**/${name})`)))
  })
})

describe('files left out of commit messages as secrets', () => {
  const paths = [
    '.env',
    '.ENV.local',
    '.env.production',
    '.environment',
    '.env.example.bak',
    'server.pem',
    'a.KEY',
    'cert.p12',
    'cert.PFX',
    'id_rsa',
    'ID_DSA.pub',
    'id_ecdsa_old',
    'id_ed25519',
    'credentials.json',
    'my-Credential.txt',
    'SECRET',
    'app.secrets.yml',
    'deep/folder/client_secret.json',
  ]

  it.each(paths)('%s cannot be read by Ask either', (file) => {
    expect(isSecretPath(file)).toBe(true)
    expect(isSecretInProject(file)).toBe(true)
  })
})

describe('codex settings', () => {
  const settings = READ_LIMITS.codex.settings([PLAIN, ODD])

  it('is a single line that turns the network off and lists every folder as a quoted root', () => {
    expect(settings).not.toContain('\n')
    expect(settings).toContain(`workspace_roots={"/work/demo-1.0"=true,"/work/中文/a \\"b\\" 'c' [x] (y) $HOME *"=true}`)
    expect(settings).toContain('network={enabled=false}')
    expect(settings).toContain('":minimal"="read",":workspace_roots"={"."="read"}')
    expect(settings).not.toContain('"write"')
  })

  it('denies every secret file name in any letter case, as a file and as a folder of each project', () => {
    const denied = [...settings.matchAll(/"(\/[^"]*)"="deny"/g)].map(match => match[1])
    expect(denied).toEqual([
      ...CODEX_NAMES.map(name => `/**/${name}`),
      ...[PLAIN, ODD_IN_RULES].flatMap(folder => CODEX_NAMES.map(name => `${folder}/**/${name}/**`)),
    ])
  })

  it('escapes the DEL character that TOML does not accept', () => {
    const withDelete = READ_LIMITS.codex.settings(['/work/a\x7Fb'])
    expect(withDelete).not.toContain('\x7F')
    expect(withDelete).toContain('"/work/a\\u007fb"=true')
  })
})

function globMatches(rule: string, file: string): boolean {
  const source = rule.replace(/\/\*\*\/|\/\*\*$|[*?.+^${}()|\\]|\[[^\]]+\]/g, (token) => {
    if (token === '/**/')
      return '/(?:.*/)?'
    if (token === '/**')
      return '/.*'
    if (token === '*')
      return '[^/]*'
    if (token === '?')
      return '[^/]'
    return token.startsWith('[') ? token : `\\${token}`
  })
  return new RegExp(`^${source}$`, 'u').test(file)
}

describe('a Chinese project next to a project under a folder named like a secret', () => {
  const folders = ['/work/中文', '/work/clients/secret-plans/app']
  const rulesOf = {
    claude: (JSON.parse(READ_LIMITS.claude.settings(folders)).permissions.deny as string[]).map(rule => rule.slice('Read(/'.length, -1)),
    codex: [...READ_LIMITS.codex.settings(folders).matchAll(/"(\/[^"]*)"="deny"/g)].map(match => match[1]!),
  }

  it.each(['claude', 'codex'] as const)('%s: ordinary files of both stay readable, secret ones of both are denied', (id) => {
    // Claude Code 的規則符合到資料夾時，裡面的檔案一併擋下
    const covered = (file: string) => id === 'codex' ? [file] : file.split('/').map((_, index, parts) => parts.slice(0, index + 1).join('/'))
    const denied = (file: string) => covered(file).some(each => rulesOf[id].some(rule => globMatches(rule, each)))
    for (const folder of folders) {
      expect([`${folder}/README.md`, `${folder}/src/a.ts`].filter(denied)).toEqual([])
      expect(denied(`${folder}/.env`)).toBe(true)
      expect(denied(`${folder}/deep/my-secret.txt`)).toBe(true)
    }
  })
})

describe('the scripts, with stand-in tools', () => {
  let home: string
  let bin: string

  beforeEach(async () => {
    home = await mkdtemp(path.join(tmpdir(), 'read-limits-'))
    bin = path.join(home, 'bin')
    await mkdir(bin)
    await mkdir(path.join(home, '.claude'))
  })

  afterEach(async () => {
    await rm(home, { recursive: true, force: true })
  })

  async function install(name: string, body: string) {
    await writeFile(path.join(bin, name), `#!/bin/sh\n${body}\n`)
    await chmod(path.join(bin, name), 0o755)
  }

  function run(id: AiToolId, env: Record<string, string> = {}) {
    const { program, args } = shellCommand(READ_LIMITS[id].script, false)
    return new Promise<{ exitCode: number | null, args: string[], stderr: string }>((resolve) => {
      const child = execFile(program, args, { env: { HOME: home, PATH: `${bin}:/usr/bin:/bin`, ...env } }, (_, stdout, stderr) => {
        resolve({ exitCode: child.exitCode, args: stdout.split('\n'), stderr })
      })
    })
  }

  const printArgs = 'printf "%s\\n" "$@"'
  const after = (args: string[], flag: string) => args[args.indexOf(flag) + 1]

  it.each(['claude', 'codex'] as const)('does not run %s when the limits are missing', async (id) => {
    await install(id, 'echo ran')
    const result = await run(id)
    expect(result.exitCode).toBe(1)
    expect(result.args).toEqual([''])
    expect(result.stderr).toContain('the reading limits are missing')
  })

  it('hands claude the settings unchanged, with only the reading tools', async () => {
    await install('claude', printArgs)
    const settings = READ_LIMITS.claude.settings([ODD])
    const { args } = await run('claude', { [READ_LIMITS_VARIABLE]: settings })
    expect(after(args, '--settings')).toBe(settings)
    expect(after(args, '--tools')).toBe('Read,Grep,Glob')
    expect(args).toEqual(expect.arrayContaining(['--restricted', '--safe-mode', '--strict-mcp-config', '--no-session-persistence']))
    expect(args).not.toContain('--model')
  })

  // plutil 只有 macOS 有
  describe.skipIf(process.platform !== 'darwin')('the model chosen in Claude Code', () => {
    async function modelWith(settings: object, env: Record<string, string> = {}, folder = path.join(home, '.claude')) {
      await install('claude', printArgs)
      await mkdir(folder, { recursive: true })
      await writeFile(path.join(folder, 'settings.json'), JSON.stringify(settings))
      const { args } = await run('claude', { [READ_LIMITS_VARIABLE]: '{}', ...env })
      return args.includes('--model') ? after(args, '--model') : undefined
    }

    it('is passed on from the settings file', async () => {
      expect(await modelWith({ model: 'claude-opus-x[1m]' })).toBe('claude-opus-x[1m]')
    })

    it('is read from CLAUDE_CONFIG_DIR when set', async () => {
      const folder = path.join(home, 'other config')
      expect(await modelWith({ model: 'from-config-dir' }, { CLAUDE_CONFIG_DIR: folder }, folder)).toBe('from-config-dir')
    })

    it('is left out when the settings file has none', async () => {
      expect(await modelWith({ theme: 'dark' })).toBeUndefined()
    })

    it('gives way to ANTHROPIC_MODEL', async () => {
      expect(await modelWith({ model: 'from-file' }, { ANTHROPIC_MODEL: 'from-env' })).toBeUndefined()
    })
  })

  const codex = (list: string) => `if [ "$1" = mcp ]; then cat <<'EOF'\n${list}\nEOF\nelif [ "$1" = sandbox ]; then exit 42\nelse ${printArgs}; fi`

  it('hands codex the permissions unchanged and turns off every MCP server', async () => {
    await install('codex', codex('[\n  {\n    "name": "mine",\n    "enabled": true\n  },\n  {\n    "name": "other",\n    "enabled": true\n  }\n]'))
    const settings = READ_LIMITS.codex.settings([ODD])
    const { args, exitCode } = await run('codex', { [READ_LIMITS_VARIABLE]: settings })
    expect(exitCode).toBe(0)
    expect(args).toContain(`permissions.specrun-ask=${settings}`)
    expect(args).toContain('default_permissions="specrun-ask"')
    expect(args).toContain('mcp_servers={"mine"={enabled=false},"other"={enabled=false}}')
    expect(args).toContain('shell_environment_policy.inherit="core"')
    expect(args).not.toContain('--sandbox')
  })

  it.each([
    ['the probe can be read', 'exit 0'],
    ['the check fails', 'exit 1'],
    ['codex has no sandbox command', 'echo "error: unrecognized subcommand" >&2; exit 2'],
    ['the command inside the sandbox cannot run', 'exit 127'],
  ])('does not run codex exec when %s', async (_, sandbox) => {
    await install('codex', `if [ "$1" = mcp ]; then echo "[]"; elif [ "$1" = sandbox ]; then ${sandbox}; else echo ran; fi`)
    const result = await run('codex', { [READ_LIMITS_VARIABLE]: '{}' })
    expect(result.exitCode).toBe(1)
    expect(result.args).toEqual([''])
    expect(result.stderr).toBe('Error: the reading limits could not be applied in OpenAI.\n')
  })

  it('does not run codex when the MCP servers cannot be read', async () => {
    await install('codex', codex('[{"name":"mine"}]'))
    const result = await run('codex', { [READ_LIMITS_VARIABLE]: '{}' })
    expect(result.exitCode).toBe(1)
    expect(result.args).toEqual([''])
  })
})

describe('the scripts that write commit messages', () => {
  const script = (id: AiToolId) => AI_TOOLS.find(tool => tool.id === id)!.answerScript

  it('stay exactly as before', () => {
    expect(script('claude')).toBe([
      'export CLAUDE_CODE_DISABLE_ATTACHMENTS=1',
      'exec claude -p --safe-mode --output-format json --no-session-persistence --tools "" --strict-mcp-config',
    ].join('\n'))
    expect(script('codex')).toBe([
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
      '[ "$entries" = "$names" ] && { [ "$names" != 0 ] || [ "$list" = "[]" ]; } || { echo "Error: the MCP servers set up in OpenAI could not be read." >&2; exit 1; }',
      'off=$(printf "%s\\n" "$off" | tr "\\n" ",")',
      'export CODEX_EXEC_SERVER_URL=none',
      // eslint-disable-next-line no-template-curly-in-string -- `${off%,}` 由 /bin/sh 展開
      'exec codex exec --json --ephemeral --skip-git-repo-check --sandbox read-only --disable shell_tool --disable view_image --disable code_mode_host --disable apps --disable plugins --disable hooks --disable multi_agent --disable multi_agent_v2 --disable image_generation --disable goals --disable unbounded_connection_retries --web-search disabled --no-subagents --no-read-memories -c "approval_policy=\\"never\\"" -c "notify=[]" -c "skills.include_instructions=false" -c "mcp_servers={${off%,}}" -',
    ].join('\n'))
  })
})
