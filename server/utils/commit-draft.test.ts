import type { AddressInfo } from 'node:net'
import type { CommitDraftResult } from '../../src/api/commit/types'
import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { claudeAnswer, codexAnswer, createFakeTools, isAlive, WAIT } from '../../src/api/commit/fake-tools'
import { createTestRepo } from '../../src/api/commit/test-repo'
import { configFilePath } from './app-config'

const listed = vi.hoisted(() => ({ paths: [] as string[] }))
vi.mock('./project-state', () => ({
  projectEntries: async () => listed.paths.map(path => ({ path, current: false, temporary: false })),
  selectAiTool: vi.fn(),
  selectedAiTool: vi.fn(),
}))
const prompts = vi.hoisted(() => ({ tooLong: false }))
vi.mock('../../src/api/commit/prompt', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/api/commit/prompt')>()
  return { ...actual, buildPrompt: (...args: Parameters<typeof actual.buildPrompt>) => prompts.tooLong ? null : actual.buildPrompt(...args) }
})
vi.mock('./cli-resolver', () => ({ canUseLoginShell: () => process.platform === 'darwin', cliSettings: async () => ({ env: undefined }) }))

const JSON_TYPE = 'application/json'
let t: ReturnType<typeof createTestRepo>
let tools: ReturnType<typeof createFakeTools>

beforeEach(() => {
  prompts.tooLong = false
  t = createTestRepo()
  const home = t.root
  tools = createFakeTools(home)
  tools.put('.zshrc', `echo 'Welcome {"message": "noise"}'\nexport PATH="${tools.searchPath}"\n`)
  vi.stubEnv('XDG_CONFIG_HOME', join(home, '.config'))
  vi.stubEnv('SHELL', '/bin/zsh')
  for (const [name, value] of Object.entries(t.env))
    vi.stubEnv(name, value)
  expect(homedir()).toBe(home)
  listed.paths = [t.repo]

  t.write('a.ts', 'one\n')
  t.write('.gitignore', '')
  t.commitAll('fix: 第一筆\n\n- 內文')
  t.write('a.ts', 'two\n')
  t.write('README.md', 'readme\n')
})

afterEach(() => {
  for (const pid of tools.pids()) {
    if (isAlive(pid))
      process.kill(pid, 'SIGKILL')
  }
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  t.destroy()
})

async function draft(over: object = {}, { type = JSON_TYPE, signal = new AbortController().signal } = {}) {
  const { draftInProject } = await import('./commit-draft')
  return draftInProject(type, { path: t.repo, tool: 'claude', change: null, ...over }, signal)
}

function waitForPid(): Promise<number> {
  return vi.waitFor(() => {
    expect(tools.pids()).toHaveLength(1)
    return tools.pids()[0]!
  }, { timeout: 8_000 })
}

describe('網頁版請 AI 寫訊息', () => {
  it('claude Code：從 stdin 傳內容，在 App 的設定資料夾執行，工具都關掉；.zshrc 印的文字不影響', async () => {
    tools.claude(tools.print('out', claudeAnswer('feat: 改 a', [{ path: 'README.md', reason: 'x' }])))
    tools.put('.claude/CLAUDE.md', '個人規則')
    t.write('CLAUDE.md', '專案規則')
    const before = t.status()

    const result = await draft()
    expect(result).toMatchObject({ kind: 'written', tool: 'claude', branch: 'main', message: 'feat: 改 a' })
    expect((result as Extract<CommitDraftResult, { kind: 'written' }>).files).toEqual([
      expect.objectContaining({ path: 'CLAUDE.md', leftOut: null }),
      expect.objectContaining({ path: 'README.md', leftOut: null }),
      { path: 'a.ts', status: 'M', otherRepo: false, id: expect.stringMatching(/index [\da-f]{40}\.\.[\da-f]{40}/), leftOut: null, partlyRead: false },
    ])

    expect(tools.args()).toEqual(['-p', '--safe-mode', '--output-format', 'json', '--no-session-persistence', '--tools', '', '--strict-mcp-config'])
    expect(tools.read('env')).toContain('CLAUDE_CODE_DISABLE_ATTACHMENTS=1\n')
    expect(tools.read('cwd').trim()).toBe(realpathSync(dirname(configFilePath())))
    const input = tools.read('input')
    for (const part of ['個人規則', '專案規則', 'fix: 第一筆\n\n- 內文', '-one', '+two', '+readme'])
      expect(input).toContain(part)
    expect(t.status()).toBe(before)
  }, 15_000)

  it('選了 change：附上 proposal 與 tasks，排除的檔案寫出原因', async () => {
    t.write('openspec/changes/add-report/proposal.md', 'why-report')
    t.write('openspec/changes/add-report/tasks.md', 'task-report')
    t.write('openspec/changes/other/proposal.md', 'other-proposal')
    t.git('add', '-A')
    t.git('commit', '-q', '-m', 'x')
    t.write('a.ts', 'three\n')
    t.write('README.md', 'changed\n')
    tools.claude(tools.print('out', claudeAnswer('m', [{ path: 'README.md', reason: '無關' }, { path: 'nope', reason: 'x' }])))

    const result = await draft({ change: { kind: 'active', name: 'add-report' } })
    expect(result).toMatchObject({ kind: 'written', files: [{ path: 'README.md', leftOut: { kind: 'unrelated', reason: '無關' } }, { path: 'a.ts', leftOut: null }] })
    const input = tools.read('input')
    expect(input).toContain('why-report')
    expect(input).toContain('task-report')
    expect(input).not.toContain('other-proposal')
  }, 15_000)

  it('剛封存、還沒 commit 的 change 找得到文件；已經 commit 的不收', async () => {
    t.write('openspec/changes/archive/2026-01-01-old/proposal.md', 'old')
    t.git('add', 'openspec')
    t.git('commit', '-q', '-m', 'x')
    t.write('openspec/changes/archive/2026-02-02-new/proposal.md', 'why-new')
    tools.claude(tools.print('out', claudeAnswer('m')))

    expect(await draft({ change: { kind: 'archived', dir: '2026-02-02-new' } })).toMatchObject({ kind: 'written' })
    expect(tools.read('input')).toContain('Name: 2026-02-02-new\n\nproposal.md:\nwhy-new\n\ntasks.md:\n(none)')
    expect(await draft({ change: { kind: 'archived', dir: '2026-01-01-old' } })).toEqual({ kind: 'failed', reason: 'This change is no longer in the list.' })
  }, 15_000)

  it.each(['nope', '../../..', 'add-report/../other', 'archive', '', '.', '/etc'])('清單以外的 change 名稱 %j 被拒絕，沒有執行 AI', async (name) => {
    t.write('openspec/changes/other/proposal.md', 'x')
    t.write('openspec/changes/archive/2026-01-01-old/proposal.md', 'x')
    tools.claude(tools.print('out', claudeAnswer('m')))
    for (const change of [{ kind: 'active', name }, { kind: 'archived', dir: name }])
      expect(await draft({ change })).toEqual({ kind: 'failed', reason: 'This change is no longer in the list.' })
    expect(tools.args()).toEqual([])
  })

  it('像密碼的檔案沒有出現在傳出的內容裡，包含規則文件與 proposal 連到它；結果標明原因', async () => {
    t.write('.env.old', 'TOKEN=moved\n')
    t.commitAll('second')
    t.git('mv', '.env.old', 'settings.txt')
    t.write('.env', 'TOKEN=abc\n')
    t.write('a.ts', 'three\n')
    t.write('openspec/changes/c/tasks.md', 'tasks')
    symlinkSync('.env', join(t.repo, 'CLAUDE.md'))
    symlinkSync(join(t.root, 'outside.md'), join(t.repo, 'AGENTS.md'))
    tools.put('outside.md', 'OUTSIDE')
    symlinkSync('../../../.env', join(t.repo, 'openspec/changes/c/proposal.md'))
    tools.claude(tools.print('out', claudeAnswer('m')))

    expect(await draft({ change: { kind: 'active', name: 'c' } })).toMatchObject({
      kind: 'written',
      files: expect.arrayContaining([
        expect.objectContaining({ path: '.env', leftOut: { kind: 'secret' } }),
        expect.objectContaining({ path: 'settings.txt', from: '.env.old', leftOut: { kind: 'secret' } }),
      ]),
    })
    expect(tools.read('input')).toContain('+three')
    expect(tools.read('input')).not.toMatch(/TOKEN|settings\.txt|\.env\.old|OUTSIDE/)
  }, 15_000)

  it('沒有檔案可以傳時不執行 AI', async () => {
    tools.claude(tools.print('out', claudeAnswer('m')))
    t.commitAll('all')
    expect(await draft()).toEqual({ kind: 'failed', reason: 'There are no uncommitted files.' })
    t.write('.env', 'A=1')
    expect(await draft()).toEqual({ kind: 'failed', reason: 'None of the uncommitted files can be sent to an AI tool.' })
    expect(tools.args()).toEqual([])
  })

  it.each([
    ['claude', 'Claude'],
    ['codex', 'OpenAI'],
  ])('檔案多到 %s 一次讀不完：原因寫出名稱', async (tool, name) => {
    prompts.tooLong = true
    expect(await draft({ tool })).toEqual({ kind: 'failed', reason: `There are too many files for ${name} to read at once.` })
  })

  it('沒寫成：額度用完、結束代碼不是 0、回答沒有訊息、沒安裝', async () => {
    tools.claude(`${tools.print('out', `${JSON.stringify({ type: 'result', is_error: true, result: 'You\'ve hit your limit' })}\n`)}; exit 1`)
    expect(await draft()).toEqual({ kind: 'failed', reason: 'You\'ve hit your limit' })
    tools.claude('echo "Error: broken" >&2; exit 3')
    expect(await draft()).toEqual({ kind: 'failed', reason: 'Error: broken' })
    tools.claude(tools.print('out', claudeAnswer('')))
    expect(await draft()).toEqual({ kind: 'failed', reason: 'Claude answered, but the answer has no commit message.' })
    expect(await draft({ tool: 'codex' })).toEqual({ kind: 'failed', reason: 'Error: codex was not found.' })
  }, 20_000)

  it('傳 1 MB 以上的中文，內容完整；工具沒讀完就結束時照它的結果', async () => {
    for (let index = 0; index < 12; index++)
      t.write(`long-${index}.md`, `${'中文內容'.repeat(14_000)}\n`)
    tools.claude(tools.print('out', claudeAnswer('m')))
    expect(await draft()).toMatchObject({ kind: 'written' })
    expect(tools.read('input').match(/中文內容/g)).toHaveLength(12 * 14_000)

    tools.install('claude', tools.print('out', claudeAnswer('early')))
    expect(await draft()).toMatchObject({ kind: 'written', message: 'early' })
  }, 20_000)

  it.each([
    [{ tool: 'gemini' }, {}],
    [{ tool: ['claude'] }, {}],
    [{ change: undefined }, {}],
    [{ change: 'add-report' }, {}],
    [{ change: { kind: 'parked', name: 'x' } }, {}],
    [{ change: { kind: 'active', name: 1 } }, {}],
    [{}, { type: 'text/plain' }],
  ])('拒絕格式不對的要求 %j', async (over, options) => {
    expect(await draft(over, options)).toEqual({ kind: 'failed', reason: 'The request is not valid.' })
  })

  it('拒絕不在清單裡的專案', async () => {
    expect(await draft({ path: t.root })).toEqual({ kind: 'failed', reason: 'This project is not in the project list.' })
  })
})

describe('網頁版請 Codex 寫', () => {
  const SERVERS = JSON.stringify([{ name: 'my "db"', enabled: true }, { name: 'docs', enabled: true }], null, 2)

  it('關掉工具與使用者的每一個 MCP，$ 後面插入的字元在回答裡拿掉', async () => {
    t.write('a.ts', '$skill\n')
    tools.codex(tools.print('out', codexAnswer('feat: $\u200Bskill')), tools.print('servers', SERVERS))
    expect(await draft({ tool: 'codex' })).toMatchObject({ kind: 'written', tool: 'codex', message: 'feat: $skill' })

    const args = tools.args()
    expect(args[0]).toBe('exec')
    expect(args.at(-1)).toBe('-')
    expect(args).toContain('mcp_servers={"my \\"db\\""={enabled=false},"docs"={enabled=false}}')
    expect(args).toContain('approval_policy="never"')
    expect(args.join(' ')).toContain('--sandbox read-only --disable shell_tool')
    expect(tools.read('mcp-args')).toBe('mcp list --json --disable plugins\n')
    expect(tools.read('env')).toContain('CODEX_EXEC_SERVER_URL=none\n')
    expect(tools.read('input')).toContain('+$\u200Bskill')
  }, 15_000)

  it('沒有 MCP 時照常執行', async () => {
    tools.codex(tools.print('out', codexAnswer('m')))
    expect(await draft({ tool: 'codex' })).toMatchObject({ kind: 'written' })
    expect(tools.args()).toContain('mcp_servers={}')
  }, 15_000)

  it.each([
    ['列不出來', 'echo "Error loading config.toml: bad" >&2; false', 'Error loading config.toml: bad'],
    ['格式看不懂', 'echo "{\\"servers\\": 1}"', 'Error: the MCP servers set up in OpenAI could not be read.'],
  ])('mcp 的名字%s時沒有執行 codex exec', async (_, servers, reason) => {
    tools.codex(tools.print('out', codexAnswer('m')), servers)
    expect(await draft({ tool: 'codex' })).toEqual({ kind: 'failed', reason })
    expect(tools.args()).toEqual([])
  }, 15_000)
})

describe('網頁版停止寫', () => {
  it('取消後沒有留下行程', async () => {
    tools.claude(WAIT)
    const controller = new AbortController()
    const result = draft({}, { signal: controller.signal })
    const pid = await waitForPid()
    controller.abort()
    expect(await result).toEqual({ kind: 'cancelled' })
    expect(isAlive(pid)).toBe(false)
  }, 15_000)

  it('一開始就取消時不執行 AI', async () => {
    tools.claude(WAIT)
    expect(await draft({}, { signal: AbortSignal.abort() })).toEqual({ kind: 'cancelled' })
    expect(tools.args()).toEqual([])
  })

  it('超過 2 分鐘時停掉並寫出原因', async () => {
    tools.claude(WAIT)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const result = draft()
      const pid = await waitForPid()
      await vi.advanceTimersByTimeAsync(2 * 60_000)
      expect(await result).toEqual({ kind: 'failed', reason: 'Claude did not finish within 2 minutes.' })
      expect(isAlive(pid)).toBe(false)
    }
    finally {
      vi.useRealTimers()
    }
  }, 15_000)

  it('同一個專案又開始寫時，停掉前一次', async () => {
    tools.claude(WAIT)
    const first = draft()
    const pid = await waitForPid()
    tools.claude(tools.print('out', claudeAnswer('second')))
    expect(await draft()).toMatchObject({ kind: 'written', message: 'second' })
    expect(await first).toEqual({ kind: 'failed', reason: 'Stopped because this project started writing in another window.' })
    expect(isAlive(pid)).toBe(false)
  }, 15_000)

  it('瀏覽器中斷連線時停掉 AI；正常完成時回傳結果', async () => {
    vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
    vi.stubGlobal('getHeader', (event: { node: { req: { headers: Record<string, string> } } }, name: string) => event.node.req.headers[name])
    vi.stubGlobal('readBody', async (event: { node: { req: AsyncIterable<unknown> } }) => {
      let body = ''
      for await (const chunk of event.node.req)
        body += chunk
      return JSON.parse(body)
    })
    vi.stubGlobal('setResponseStatus', (event: { node: { res: { statusCode: number } } }, status: number) => event.node.res.statusCode = status)
    const { default: handler } = await import('../api/git/draft-message.post')
    const server = createServer(async (req, res) => {
      res.end(JSON.stringify(await (handler as unknown as (event: unknown) => Promise<unknown>)({ node: { req, res } })))
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const send = (body: object, signal?: AbortSignal) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, {
      method: 'POST',
      headers: { 'content-type': JSON_TYPE },
      body: JSON.stringify(body),
      signal,
    })
    try {
      tools.claude(WAIT)
      const controller = new AbortController()
      const response = send({ path: t.repo, tool: 'claude', change: null }, controller.signal)
      const pid = await waitForPid()
      controller.abort()
      await expect(response).rejects.toThrow()
      await vi.waitFor(() => expect(isAlive(pid)).toBe(false), { timeout: 4_000 })

      tools.claude(tools.print('out', claudeAnswer('done')))
      const done = await send({ path: t.repo, tool: 'claude', change: null })
      expect([done.status, await done.json()]).toEqual([200, expect.objectContaining({ kind: 'written', message: 'done' })])
      expect((await send({ path: t.repo, tool: 'x', change: null })).status).toBe(400)
    }
    finally {
      server.close()
    }
  }, 20_000)
})

describe('讀取個人的規則文件', () => {
  it('只有其中一份時，另一份回沒有內容；讀不到時丟出原因', async () => {
    const { readPersonalRules } = await import('./commit-draft')
    tools.put('.claude/CLAUDE.md', '# 規則\n')
    expect(await readPersonalRules('claude')).toBe('# 規則\n')
    expect(await readPersonalRules('codex')).toBeNull()
    mkdirSync(join(t.root, '.codex/AGENTS.md'), { recursive: true })
    await expect(readPersonalRules('codex')).rejects.toThrow('EISDIR')
  })

  it('清單以外的代號被拒絕', async () => {
    const { readPersonalRules } = await import('./commit-draft')
    expect(() => readPersonalRules('settings.json' as 'claude')).toThrow('Unknown AI tool')
  })
})

describe('網頁版停止寫：Codex 還在列 MCP', () => {
  it('取消後，列 MCP 的行程也結束', async () => {
    tools.codex(tools.print('out', codexAnswer('m')), WAIT)
    const controller = new AbortController()
    const result = draft({ tool: 'codex' }, { signal: controller.signal })
    const pid = await waitForPid()
    controller.abort()
    expect(await result).toEqual({ kind: 'cancelled' })
    await vi.waitFor(() => expect(isAlive(pid)).toBe(false), { timeout: 3_000 })
    expect(tools.args()).toEqual([])
  }, 15_000)
})

describe('網頁版：規則文件、刪除的密碼檔、多個專案', () => {
  it('用 Codex：專案用 AGENTS.md，個人只有 CLAUDE.md 時用它', async () => {
    t.write('AGENTS.md', 'PROJECT-AGENTS')
    t.write('CLAUDE.md', 'PROJECT-CLAUDE\n')
    t.git('add', 'CLAUDE.md')
    t.git('commit', '-q', '-m', 'x')
    tools.put('.claude/CLAUDE.md', 'PERSONAL-CLAUDE')
    tools.codex(tools.print('out', codexAnswer('m')))

    expect(await draft({ tool: 'codex' })).toMatchObject({ kind: 'written' })
    const input = tools.read('input')
    expect(input).toContain('name="project rules">\nFile: AGENTS.md\nPROJECT-AGENTS\n')
    expect(input).toContain('name="personal rules">\nFile: CLAUDE.md\nPERSONAL-CLAUDE\n')
    expect(input).not.toContain('PROJECT-CLAUDE')
  }, 15_000)

  it('專案的 CLAUDE.md 是指向專案內 AGENTS.md 的 symlink 時照常讀', async () => {
    t.write('AGENTS.md', 'LINKED-RULES')
    symlinkSync('AGENTS.md', join(t.repo, 'CLAUDE.md'))
    tools.claude(tools.print('out', claudeAnswer('m')))

    expect(await draft()).toMatchObject({ kind: 'written' })
    expect(tools.read('input')).toContain('name="project rules">\nFile: CLAUDE.md\nLINKED-RULES\n')
  }, 15_000)

  it('刪除已經 commit 的 .env 與金鑰：原本的內容與檔名都不傳', async () => {
    t.write('.env', 'OLD-TOKEN=1\n')
    t.write('deploy/server.pem', 'OLD-KEY\n')
    t.commitAll('second')
    t.remove('.env')
    t.git('rm', '-q', 'deploy/server.pem')
    t.write('a.ts', 'three\n')
    tools.claude(tools.print('out', claudeAnswer('m')))

    expect(await draft()).toMatchObject({
      kind: 'written',
      files: [
        { path: '.env', status: 'D', leftOut: { kind: 'secret' } },
        { path: 'a.ts', leftOut: null },
        { path: 'deploy/server.pem', status: 'D', leftOut: { kind: 'secret' } },
      ],
    })
    expect(tools.read('input')).toContain('+three')
    expect(tools.read('input')).not.toMatch(/OLD-|\.env|server\.pem/)
  }, 15_000)

  it.each([
    ['分支不在任何一條上', () => t.git('checkout', '-q', '--detach')],
    ['merge 做到一半', () => t.write('.git/MERGE_HEAD', `${t.git('rev-parse', 'HEAD')}\n`)],
  ])('%s：不執行 AI', async (_, arrange) => {
    arrange()
    tools.claude(tools.print('out', claudeAnswer('m')))
    expect(await draft()).toMatchObject({ kind: 'failed' })
    expect(tools.args()).toEqual([])
  })

  it('另一個專案開始寫時，不停掉這個專案正在寫的', async () => {
    const other = join(t.root, 'other')
    t.git('clone', '-q', t.repo, other)
    writeFileSync(join(other, 'a.ts'), 'other\n')
    listed.paths = [t.repo, other]
    tools.claude(WAIT)
    const controller = new AbortController()
    const first = draft({}, { signal: controller.signal })
    const pid = await waitForPid()

    tools.claude(tools.print('out', claudeAnswer('second')))
    expect(await draft({ path: other })).toMatchObject({ kind: 'written', message: 'second' })
    expect(isAlive(pid)).toBe(true)

    controller.abort()
    expect(await first).toEqual({ kind: 'cancelled' })
  }, 15_000)
})
