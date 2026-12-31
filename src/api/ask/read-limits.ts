import type { AiToolId } from '../ai-tools'
import { CODEX_READ_MCP_NAMES, CODEX_TURN_OFF } from '../codex-parts'

export const READ_LIMITS_VARIABLE = 'SPECRUN_ASK_SETTINGS'

const SECRET_FILES = [
  '.env*',
  '*.pem',
  '*.key',
  '*.p12',
  '*.pfx',
  'id_rsa*',
  'id_dsa*',
  'id_ecdsa*',
  'id_ed25519*',
  '*credential*',
  '*secret*',
  '.npmrc',
]

const REQUIRE_SETTINGS = `[ -n "$${READ_LIMITS_VARIABLE}" ] || { echo "Error: the reading limits are missing." >&2; exit 1; }`

const CODEX_PERMISSIONS = `-c "default_permissions=\\"specrun-ask\\"" -c "permissions.specrun-ask=$${READ_LIMITS_VARIABLE}"`

// `codex sandbox` 照 `-c` 給的權限執行指令，不呼叫模型，結束碼是那個指令的。
// macOS 的 `mktemp` 把檔案放在使用者的暫存資料夾，`:minimal` 不放行那裡
const CODEX_REQUIRE_LIMITS = [
  'probe=',
  'trap "kill \\$! 2>/dev/null; rm -f \\"\\$probe\\"; exit 143" TERM',
  'probe=$(mktemp) || { echo "Error: a temporary file could not be created." >&2; exit 1; }',
  `codex sandbox ${CODEX_PERMISSIONS} -- /bin/sh -c "/bin/cat /dev/null || exit 3; /bin/cat \\"\\$0\\" && exit 4; exit 42" "$probe" </dev/null >/dev/null 2>&1 &`,
  'wait $!',
  'checked=$?',
  'rm -f "$probe"',
  '[ "$checked" = 42 ] || { echo "Error: the reading limits could not be applied in OpenAI." >&2; exit 1; }',
]

export interface ReadLimits {
  script: string
  settings: (folders: string[]) => string
}

export const READ_LIMITS: Record<AiToolId, ReadLimits> = {
  claude: {
    script: [
      REQUIRE_SETTINGS,
      'export CLAUDE_CODE_DISABLE_ATTACHMENTS=1',
      // `--restricted` 不讀使用者的設定檔，模型要另外帶。Claude Code 以 `ANTHROPIC_MODEL` 優先，但 `--model` 會蓋過它
      // eslint-disable-next-line no-template-curly-in-string -- 由 /bin/sh 展開
      'model=$(plutil -extract model raw -o - "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/settings.json" 2>/dev/null) || model=',
      '[ -z "$ANTHROPIC_MODEL" ] || model=',
      `exec claude -p --restricted --safe-mode --output-format stream-json --verbose --no-session-persistence --tools Read,Grep,Glob --strict-mcp-config --settings "$${READ_LIMITS_VARIABLE}" \${model:+--model "$model"}`,
    ].join('\n'),
    settings: folders => JSON.stringify({
      permissions: {
        additionalDirectories: folders,
        blockReadsOutsideWorkingDirectories: true,
        deny: folders.flatMap(folder => SECRET_FILES.map(name => `Read(/${folderPattern(folder)}/**/${name})`)),
      },
    }),
  },
  codex: {
    script: [
      REQUIRE_SETTINGS,
      ...CODEX_READ_MCP_NAMES,
      ...CODEX_REQUIRE_LIMITS,
      // Codex 在沙箱裡執行自己的程式來讀 AGENTS.md，沙箱不准讀那個程式時就啟動不了。`project_doc_max_bytes=0` 讓它不讀
      `exec codex exec --json --ephemeral --skip-git-repo-check --ignore-rules --disable view_image ${CODEX_TURN_OFF} -c "project_doc_max_bytes=0" -c "shell_environment_policy.inherit=\\"core\\"" ${CODEX_PERMISSIONS} -`,
    ].join('\n'),
    settings: (folders) => {
      const names = SECRET_FILES.map(anyCase)
      const denied = [
        ...names.map(name => `/**/${name}`),
        ...folders.flatMap(folder => names.map(name => `${folderPattern(folder)}/**/${name}/**`)),
      ]
      const roots = folders.map(folder => `${tomlString(folder)}=true`)
      const rules = ['":minimal"="read"', '":workspace_roots"={"."="read"}', ...denied.map(path => `${tomlString(path)}="deny"`)]
      return `{workspace_roots={${roots}},filesystem={${rules}},network={enabled=false}}`
    },
  },
}

const SECRET_NAMES = SECRET_FILES.map(name => new RegExp(`^${name.replaceAll('.', '\\.').replaceAll('*', '.*')}$`, 'isu'))

export function isSecretInProject(path: string): boolean {
  return path.split('/').some(name => SECRET_NAMES.some(pattern => pattern.test(name)))
}

// 兩家的規則都把 `[`、`*`、`(` 這類字元當成語法。Codex 的規則含 `"` 時，macOS 的 sandbox-exec 讀不懂整份設定。
// 兩家比對前都把路徑換成磁碟上存的寫法，用 NFC、NFD 或相容字讀同一個檔案時，非 ASCII 的規則一樣對得上
function folderPattern(folder: string): string {
  return folder.replace(/[^\w.\- /\P{ASCII}]/gu, '?')
}

// Codex 的規則分大小寫，Claude Code 的不分
function anyCase(name: string): string {
  return name.replace(/[a-z]/g, letter => `[${letter}${letter.toUpperCase()}]`)
}

// TOML 的字串跟 JSON 的寫法相同，只差 TOML 不接受 DEL 字元
function tomlString(text: string): string {
  return JSON.stringify(text).replaceAll('\x7F', '\\u007f')
}
