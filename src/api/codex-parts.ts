// `codex mcp list --json` 的每一筆以縮排 2 格的 `{` 開始，名稱各佔一行、縮排 4 格。`-c "mcp_servers={}"` 不會關掉任何一個
export const CODEX_READ_MCP_NAMES = [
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
]

// eslint-disable-next-line no-template-curly-in-string -- `${off%,}` 由 /bin/sh 展開
export const CODEX_TURN_OFF = '--disable apps --disable plugins --disable hooks --disable multi_agent --disable multi_agent_v2 --disable image_generation --disable goals --disable unbounded_connection_retries --web-search disabled --no-subagents --no-read-memories -c "approval_policy=\\"never\\"" -c "notify=[]" -c "skills.include_instructions=false" -c "mcp_servers={${off%,}}"'
