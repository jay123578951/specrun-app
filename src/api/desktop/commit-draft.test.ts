import type { ChildProcess } from 'node:child_process'
import type { CommitDraftRequest } from '../commit/types'
import type { SpawnLimits, SpawnOutcome } from './shell'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { claudeAnswer, codexAnswer, createFakeTools, isAlive, WAIT } from '../commit/fake-tools'
import { createTestRepo } from '../commit/test-repo'

let t: ReturnType<typeof createTestRepo>
let tools: ReturnType<typeof createFakeTools>
let macOS: boolean
let timeoutMs: number | undefined
let spawns: { program: string, limits: SpawnLimits, cancelId?: string }[]
const running = new Map<string, { child: ChildProcess, cancelled: boolean, ended: Promise<void> }>()

beforeEach(() => {
  t = createTestRepo()
  tools = createFakeTools(t.root)
  tools.put('.zshrc', `echo 'Welcome {"message": "noise"}'\nexport PATH="${tools.searchPath}"\n`)
  macOS = false
  timeoutMs = undefined
  spawns = []
  vi.resetModules()
  vi.doMock('./shell', () => ({
    spawnBin,
    cancelBin: async (id: string) => {
      const entry = running.get(id)
      if (!entry)
        return
      entry.cancelled = true
      entry.child.kill()
      await entry.ended
    },
    isMacOS: async () => macOS,
    homePath: async () => t.root,
    makeDir: async (path: string) => void mkdirSync(path, { recursive: true }),
    canonicalPath: async (path: string) => realpathSync(path),
    pathExists: async (path: string) => existsSync(path),
    statPath: async (path: string) => ({ isDirectory: statSync(path).isDirectory(), mtime: 1, size: 1 }),
    readTextFile: async (path: string) => readFileSync(path, 'utf8'),
    removePath: async (path: string) => rmSync(path),
    readDir: async (path: string) => readdirSync(path, { withFileTypes: true }).map(entry => ({ name: entry.name, isDirectory: entry.isDirectory(), isFile: entry.isFile(), isSymlink: entry.isSymbolicLink() })),
    readPersonalRules: async (tool: string) => tool === 'codex' ? '個人 AGENTS' : null,
  }))
  vi.doMock('./config-store', () => ({
    config: async () => ({ projects: [t.repo] }),
    configDirPath: async () => join(t.root, 'config'),
    persist: vi.fn(),
  }))
  vi.doMock('./projects', () => ({ currentProjectPath: async () => null, ensureAccess: async () => {} }))
  vi.doMock('./cli', () => ({ cliSettings: async () => ({ env: undefined }) }))

  t.write('a.ts', 'one\n')
  t.commitAll('fix: 第一筆')
  t.write('a.ts', 'two\n')
  t.write('README.md', 'readme\n')
})

afterEach(() => {
  for (const { child } of running.values())
    child.kill('SIGKILL')
  running.clear()
  t.destroy()
})

function spawnBin(program: string, args: string[], cwd: string, limits: SpawnLimits, extra: Record<string, string | null> = {}, cancelId?: string, input?: string): Promise<SpawnOutcome> {
  spawns.push({ program, limits, cancelId })
  return new Promise((resolve) => {
    if (cancelId && running.has(cancelId))
      return resolve({ ok: false, message: 'already running' })
    const env = { ...t.env, PATH: program === 'git' || macOS ? t.env.PATH : tools.searchPath, SHELL: '/bin/zsh', ...extra }
    const child = spawn(program, args, { cwd, env: Object.fromEntries(Object.entries(env).filter((entry): entry is [string, string] => entry[1] !== null)) })
    const entry = { child, cancelled: false, ended: new Promise<void>(done => child.once('close', () => done())) }
    if (cancelId)
      running.set(cancelId, entry)
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8').on('data', chunk => stdout += chunk)
    child.stderr.setEncoding('utf8').on('data', chunk => stderr += chunk)
    child.stdin.on('error', () => {})
    child.stdin.end(input)
    const timer = cancelId && timeoutMs !== undefined ? setTimeout(() => child.kill(), timeoutMs) : undefined
    child.once('close', (code) => {
      clearTimeout(timer)
      if (cancelId)
        running.delete(cancelId)
      resolve({ ok: true, result: { status: code, stdout, stderr, timedOut: timer !== undefined, cancelled: entry.cancelled, truncated: false } })
    })
  })
}

async function draft(over: Partial<CommitDraftRequest> = {}, { path = t.repo, signal = new AbortController().signal } = {}) {
  const { draftCommitMessage } = await import('./commit-draft')
  return draftCommitMessage(path, { tool: 'claude', change: null, ...over }, signal)
}

function waitForPid(): Promise<number> {
  return vi.waitFor(() => {
    expect(tools.pids()).toHaveLength(1)
    return tools.pids()[0]!
  }, { timeout: 8_000 })
}

describe('桌面版請 AI 寫訊息', () => {
  it('從 stdin 傳內容，在 App 的設定資料夾執行，時間上限 2 分鐘；選了 change 時附上文件', async () => {
    t.write('openspec/changes/add-report/proposal.md', 'why-report')
    t.write('openspec/changes/archive/2026-01-01-old/tasks.md', 'old-task')
    tools.claude(tools.print('out', claudeAnswer('feat: 改 a', [{ path: 'README.md', reason: '無關' }])))
    t.write('CLAUDE.md', '專案規則')

    expect(await draft({ change: { kind: 'active', name: 'add-report' } })).toMatchObject({
      kind: 'written',
      tool: 'claude',
      branch: 'main',
      message: 'feat: 改 a',
      files: expect.arrayContaining([expect.objectContaining({ path: 'README.md', leftOut: { kind: 'unrelated', reason: '無關' } })]),
    })
    expect(tools.args()).toEqual(['-p', '--safe-mode', '--output-format', 'json', '--no-session-persistence', '--tools', '', '--strict-mcp-config'])
    expect(tools.read('cwd').trim()).toBe(join(t.root, 'config'))
    const input = tools.read('input')
    for (const part of ['why-report', '專案規則', '個人 AGENTS', 'fix: 第一筆', '+two'])
      expect(input).toContain(part)
    expect(spawns.find(each => each.program !== 'git')).toMatchObject({ limits: { timeoutMs: 120_000, outputGraceMs: 500 }, cancelId: `commit-draft:${t.repo}` })

    expect(await draft({ change: { kind: 'archived', dir: '2026-01-01-old' } })).toMatchObject({ kind: 'written' })
    expect(tools.read('input')).toContain('old-task')
  }, 15_000)

  it.runIf(process.platform === 'darwin')('透過登入 shell 執行 Codex：.zshrc 印的文字不影響，MCP 逐一關掉', async () => {
    macOS = true
    tools.codex(tools.print('out', codexAnswer('feat: codex')), tools.print('servers', JSON.stringify([{ name: 'docs', enabled: true }], null, 2)))
    expect(await draft({ tool: 'codex' })).toMatchObject({ kind: 'written', tool: 'codex', message: 'feat: codex' })
    expect(tools.args()).toContain('mcp_servers={"docs"={enabled=false}}')
  }, 15_000)

  it('mcp 的名字讀不出來時沒有執行 codex exec', async () => {
    tools.codex(tools.print('out', codexAnswer('m')), 'echo "Error: broken config" >&2; exit 1')
    expect(await draft({ tool: 'codex' })).toEqual({ kind: 'failed', reason: 'Error: broken config' })
    expect(tools.args()).toEqual([])
  })

  it('像密碼的檔案沒有出現在傳出的內容裡，包含規則文件連到它', async () => {
    t.write('.env', 'TOKEN=abc\n')
    t.write('.github/rules.md', 'HIDDEN')
    symlinkSync('.env', join(t.repo, 'CLAUDE.md'))
    symlinkSync('.github/rules.md', join(t.repo, 'AGENTS.md'))
    t.git('add', '-N', '.github', 'AGENTS.md', 'CLAUDE.md')
    tools.claude(tools.print('out', claudeAnswer('m')))
    expect(await draft()).toMatchObject({ kind: 'written', files: expect.arrayContaining([expect.objectContaining({ path: '.env', leftOut: { kind: 'secret' } })]) })
    expect(tools.read('input')).not.toContain('TOKEN')
    expect(tools.read('input')).toContain('name="project rules">\n(none)\n')
  })

  it('清單以外的 change 名稱與專案被拒絕，沒有執行 AI', async () => {
    tools.claude(tools.print('out', claudeAnswer('m')))
    t.write('openspec/changes/archive/2026-01-01-old/tasks.md', 'old-task')
    for (const name of ['nope', '../..', 'archive', ''])
      expect(await draft({ change: { kind: 'active', name } })).toEqual({ kind: 'failed', reason: 'This change is no longer in the list.' })
    expect(await draft({ change: { kind: 'archived', dir: '../archive/2026-01-01-old' } })).toMatchObject({ kind: 'failed' })
    expect(await draft({}, { path: t.root })).toEqual({ kind: 'failed', reason: 'This project is not in the project list.' })
    expect(tools.args()).toEqual([])
  })

  it('沒寫成：額度用完、結束代碼不是 0、沒安裝、逾時', async () => {
    const limit = JSON.stringify({ type: 'turn.failed', error: { message: 'You\'ve hit your usage limit.' } })
    tools.codex(`${tools.print('out', `${limit}\n`)}; exit 1`)
    expect(await draft({ tool: 'codex' })).toEqual({ kind: 'failed', reason: 'You\'ve hit your usage limit.' })
    expect(await draft()).toEqual({ kind: 'failed', reason: 'Error: claude was not found.' })
    tools.claude('exit 3')
    expect(await draft()).toEqual({ kind: 'failed', reason: 'Claude Code stopped without an answer (exit code 3).' })
    tools.claude(WAIT)
    timeoutMs = 500
    expect(await draft()).toEqual({ kind: 'failed', reason: 'Claude Code did not finish within 2 minutes.' })
  }, 15_000)

  it('取消後沒有留下行程，馬上再寫一次照常執行', async () => {
    tools.claude(WAIT)
    const controller = new AbortController()
    const first = draft({}, { signal: controller.signal })
    const pid = await waitForPid()
    controller.abort()
    tools.claude(tools.print('out', claudeAnswer('second')))
    expect(await draft()).toMatchObject({ kind: 'written', message: 'second' })
    expect(await first).toEqual({ kind: 'cancelled' })
    expect(isAlive(pid)).toBe(false)
    expect(running.size).toBe(0)
  }, 15_000)

  it('取消比啟動先到外殼時，會再取消到停止為止', async () => {
    const { cancelBin } = await import('./shell')
    let early = true
    const { askAiTool } = await import('./ai-tools')
    vi.spyOn(await import('./shell'), 'cancelBin').mockImplementation(async (id) => {
      if (early || !running.has(id))
        early = false
      else
        await cancelBin(id)
    })
    tools.claude(WAIT)
    const controller = new AbortController()
    const result = askAiTool('claude', 'x', 'run', controller.signal)
    await waitForPid()
    early = true
    controller.abort()
    expect(await result).toEqual({ kind: 'cancelled' })
    expect(running.size).toBe(0)
  }, 15_000)
})

describe('桌面版：同一個專案只有一次在寫', () => {
  it('前一次沒有取消就又開始寫時，停掉前一次', async () => {
    tools.claude(WAIT)
    const first = draft()
    const pid = await waitForPid()
    tools.claude(tools.print('out', claudeAnswer('second')))
    expect(await draft()).toMatchObject({ kind: 'written', message: 'second' })
    expect(await first).toMatchObject({ kind: 'failed' })
    expect(isAlive(pid)).toBe(false)
  }, 15_000)

  it('已經取消的要求不會停掉正在寫的那一次', async () => {
    const { askAiTool } = await import('./ai-tools')
    tools.claude(WAIT)
    const controller = new AbortController()
    const current = askAiTool('claude', 'x', 'run', controller.signal)
    const pid = await waitForPid()

    expect(await askAiTool('claude', 'x', 'run', AbortSignal.abort())).toEqual({ kind: 'cancelled' })
    const survived = isAlive(pid)
    controller.abort()
    await current
    expect(survived).toBe(true)
  }, 15_000)
})
