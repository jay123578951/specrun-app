import type { GitRunner } from '../git/types'
import type { SpawnLimits, SpawnOutcome } from './shell'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let root: string
let repo: string
let env: Record<string, string>

beforeEach(() => {
  vi.resetModules()
  root = realpathSync(mkdtempSync(join(tmpdir(), 'specrun-desktop-git-')))
  repo = join(root, 'repo')
  mkdirSync(repo)
  env = {
    PATH: process.env.PATH!,
    HOME: root,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@example.com',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@example.com',
  }
  git('init', '-q', '-b', 'dev')
  git('commit', '-q', '--allow-empty', '-m', 'a')
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: repo, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

async function load({ projects = [repo], current = null as string | null, macOS = false, spawn = undefined as ((program: string, args: string[]) => SpawnOutcome | undefined) | undefined } = {}) {
  const granted: string[] = []
  const spawnBin = vi.fn(async (program: string, args: string[], cwd: string, _limits: SpawnLimits, extra?: Record<string, string | null>, _cancelId?: string, input?: string): Promise<SpawnOutcome> => {
    const replaced = spawn?.(program, args)
    if (replaced)
      return replaced
    const childEnv = Object.fromEntries(Object.entries({ ...env, ...extra }).filter((entry): entry is [string, string] => entry[1] !== null))
    const { status, stdout, stderr } = spawnSync(program, args, { cwd, env: childEnv, input, encoding: 'utf8' })
    return { ok: true, result: { status, stdout, stderr, timedOut: false, cancelled: false, truncated: false } }
  })
  const read = <T>(path: string, value: () => T) => {
    if (!granted.some(each => path.startsWith(each)))
      throw new Error(`forbidden path: ${path}`)
    return value()
  }
  const readDir = vi.fn(async (path: string) => read(path, () => readdirSync(path, { withFileTypes: true }).map(entry => ({ name: entry.name, isDirectory: entry.isDirectory(), isFile: entry.isFile(), isSymlink: entry.isSymbolicLink() }))))
  vi.doMock('./shell', () => ({
    spawnBin,
    isMacOS: async () => macOS,
    canonicalPath: async (path: string) => realpathSync(path),
    statPath: async (path: string) => ({ isDirectory: existsSync(path), mtime: existsSync(path) ? statSync(path).mtimeMs : null, size: existsSync(path) ? statSync(path).size : 0 }),
    pathExists: async (path: string) => read(path, () => existsSync(path)),
    readDir,
    readTextFile: async (path: string) => read(path, () => readFileSync(path, 'utf8')),
    removePath: async (path: string) => read(path, () => rmSync(path)),
  }))
  vi.doMock('./config-store', () => ({ config: async () => ({ projects }) }))
  vi.doMock('./projects', () => ({
    currentProjectPath: async () => current,
    ensureAccess: async (path: string) => void granted.push(path),
  }))
  vi.doMock('./cli', () => ({ cliSettings: async () => ({ env: { PATH: `/login-shell:${env.PATH}` } }) }))
  return { spawnBin, readDir, ...await import('./git') }
}

function leftBehind(name: string, hours: number) {
  const path = join(repo, '.git', name)
  writeFileSync(path, '')
  const at = new Date(Date.now() - hours * 60 * 60_000)
  utimesSync(path, at, at)
}

function failWith(result: Partial<Extract<SpawnOutcome, { ok: true }>['result']>): SpawnOutcome {
  return { ok: true, result: { status: 1, stdout: '', stderr: '', timedOut: false, cancelled: false, truncated: false, ...result } }
}

describe('desktop/git', () => {
  async function loadRunner() {
    let git: GitRunner | undefined
    vi.doMock('../git/read', async importOriginal => ({
      ...await importOriginal<typeof import('../git/read')>(),
      readGitState: async (runner: GitRunner) => {
        git = runner
        return { kind: 'not-a-repo' }
      },
    }))
    const { getGitState, spawnBin } = await load()
    await getGitState(repo)
    vi.doUnmock('../git/read')
    spawnBin.mockClear()
    return { git: git!, spawnBin }
  }

  it('傳內容給 git：中文完整送到，沒帶內容時不傳', async () => {
    const { git: runner, spawnBin } = await loadRunner()
    const text = '# 標題\n中文「內容」\n'

    const written = await runner.run(['hash-object', '-w', '--stdin'], { timeoutMs: 5000, input: text })
    const id = written.kind === 'exited' ? written.stdout.trim() : ''

    expect(await runner.run(['cat-file', 'blob', id], { timeoutMs: 5000 })).toEqual({ kind: 'exited', status: 0, stdout: text, stderr: '' })
    expect(spawnBin.mock.calls.map(call => call[6])).toEqual([text, undefined])
  })

  it('git 沒讀完內容就結束：照 git 自己的結束代碼', async () => {
    const { git: runner } = await loadRunner()
    const input = '中文'.repeat(400_000)

    expect(await runner.run(['rev-parse', '--is-inside-work-tree'], { timeoutMs: 5000, input })).toEqual({ kind: 'exited', status: 0, stdout: 'true\n', stderr: '' })
    expect(await runner.run(['rev-parse', '-q', '--verify', 'nope'], { timeoutMs: 5000, input })).toMatchObject({ kind: 'exited', status: 1 })
  })

  it('環境變數只用在那一次，null 會拿掉變數', async () => {
    env.LC_ALL = 'zh_TW.UTF-8'
    const { git: runner, spawnBin } = await loadRunner()
    const show = ['-c', `alias.show-env=!printf "%s|%s|%s" "$GIT_INDEX_FILE" "\${LC_ALL-removed}" "$GIT_TERMINAL_PROMPT"`, 'show-env']
    const other = join(root, 'other-index')

    expect(await runner.run(show, { timeoutMs: 5000, env: { GIT_INDEX_FILE: other, LC_ALL: null } })).toMatchObject({ status: 0, stdout: `${other}|removed|0` })
    expect(await runner.run(show, { timeoutMs: 5000 })).toMatchObject({ status: 0, stdout: '|C|0' })
    expect(spawnBin.mock.calls[0]![4]).toMatchObject({ LC_ALL: null, PATH: `/login-shell:${env.PATH}` })
  })

  it('環境的 GIT_DIR 指向別的 repo：仍讀、仍 commit 專案自己的', async () => {
    const other = join(root, 'other')
    git('init', '-q', '-b', 'main', other)
    git('-C', other, 'commit', '-q', '--allow-empty', '-m', 'other')
    writeFileSync(join(repo, 'a.ts'), 'a')
    const { getGitState, commitFiles } = await load()
    const clean = env
    env = {
      ...env,
      GIT_DIR: join(other, '.git'),
      GIT_WORK_TREE: other,
      GIT_COMMON_DIR: join(other, '.git'),
      GIT_INDEX_FILE: join(other, '.git/index'),
      GIT_OBJECT_DIRECTORY: join(other, '.git/objects'),
      GIT_NAMESPACE: 'other',
    }

    const state = await getGitState(repo)
    const committed = await commitFiles(repo, { branch: 'dev', message: 'feat: a', paths: ['a.ts'] })
    env = clean

    expect(state).toMatchObject({ kind: 'ready', state: { branch: 'dev', uncommittedCount: 1 } })
    expect(committed).toEqual({ ok: true })
    expect(git('log', '--format=%s')).toBe('feat: a\na')
    expect(git('-C', other, 'log', '--format=%s')).toBe('other')
  })

  it('讀 History：樹狀圖、讀一筆 commit、fetch，讀得到 FETCH_HEAD 的時間', async () => {
    const origin = join(root, 'origin.git')
    git('init', '-q', '--bare', origin)
    git('remote', 'add', 'origin', origin)
    const { getGitHistory, getGitCommit, fetchRemotes } = await load()

    expect(await getGitHistory(repo)).toMatchObject({ kind: 'ready', graph: { branch: 'dev' }, fetchedAt: null })
    git('push', '-q', 'origin', 'dev')
    expect(await getGitCommit(repo, git('rev-parse', 'HEAD'))).toMatchObject({ kind: 'ready', commit: { subject: 'a' } })
    expect(await fetchRemotes(repo)).toEqual({ failures: [] })
    expect(await getGitHistory(repo)).toMatchObject({ fetchedAt: expect.any(Number) })
    expect(await fetchRemotes(root)).toMatchObject({ failures: [{ remote: null }] })
  })

  it('合併：在專案資料夾執行，帶登入 shell 的 PATH 與關閉登入詢問的設定', async () => {
    git('switch', '-q', '-c', 'feat/x')
    git('commit', '-q', '--allow-empty', '-m', 'b')
    const { getGitState, mergeBranch, spawnBin } = await load()
    const read = await getGitState(repo)
    const state = read.kind === 'ready' ? read.state : null

    const result = await mergeBranch(repo, {
      branch: 'feat/x',
      head: state!.head!,
      target: 'dev',
      targetSha: state!.branches.find(each => each.name === 'dev')!.sha,
      deleteBranch: true,
    })

    expect(result).toEqual({ ok: true })
    expect(git('branch', '--format=%(refname:short)')).toBe('dev')
    for (const [program, , cwd, limits, extra] of spawnBin.mock.calls) {
      expect([program, cwd]).toEqual(['git', repo])
      expect(limits.outputGraceMs).toBeUndefined()
      expect(extra).toMatchObject({ PATH: `/login-shell:${env.PATH}`, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0' })
    }
  })

  it('讀取：帶著還沒收尾的封存', async () => {
    mkdirSync(join(repo, 'openspec/changes/archive/2026-01-01-a'), { recursive: true })
    writeFileSync(join(repo, 'openspec/changes/archive/2026-01-01-a/proposal.md'), 'a')
    const { getGitState } = await load()

    expect(await getGitState(repo)).toMatchObject({
      kind: 'ready',
      state: { openArchives: [{ dir: '2026-01-01-a', stage: 'uncommitted' }], archiveDirs: ['2026-01-01-a'] },
    })
  })

  it('讀取：帶著記住的合併目標', async () => {
    git('branch', 'jay')
    git('switch', '-q', '-c', 'feat/x')
    const { getGitState } = await load()

    expect(await getGitState(repo, { rememberedTarget: 'jay' })).toMatchObject({ kind: 'ready', state: { mergeTarget: 'jay' } })
  })

  it('讀取：要算全部分支時，別條分支也有 commit 數', async () => {
    git('remote', 'add', 'origin', join(root, 'nowhere.git'))
    git('branch', 'other')
    const { getGitState } = await load()

    const read = await getGitState(repo, { countAll: true })

    expect(read.kind === 'ready' && read.state.branches.map(each => [each.name, each.unpushedCount])).toEqual([['dev', 1], ['other', 1]])
  })

  it('事前檢查衝突：清單內的專案回傳結果，清單外與不是 commit 編號的不執行任何程式', async () => {
    git('switch', '-q', '-c', 'feat/x')
    git('commit', '-q', '--allow-empty', '-m', 'b')
    const head = git('rev-parse', 'HEAD')
    const targetSha = git('rev-parse', 'dev')
    const listed = await load()
    expect(await listed.previewMerge(repo, { head, targetSha })).toMatchObject({ kind: 'clean' })

    listed.spawnBin.mockClear()
    expect(await listed.previewMerge(repo, { head, targetSha: 'dev' })).toEqual({ kind: 'unknown' })
    expect(listed.spawnBin).not.toHaveBeenCalled()

    vi.resetModules()
    const unlisted = await load({ projects: ['/elsewhere'] })
    expect(await unlisted.previewMerge(repo, { head, targetSha })).toEqual({ kind: 'unknown' })
    expect(unlisted.spawnBin).not.toHaveBeenCalled()
  })

  it('推送：送到本機的 bare repo', async () => {
    const origin = join(root, 'origin.git')
    execFileSync('git', ['init', '-q', '--bare', origin], { env })
    git('remote', 'add', 'origin', origin)
    const { pushBranch } = await load()

    const result = await pushBranch(repo, { branch: 'dev', sha: git('rev-parse', 'dev'), destination: { remote: 'origin', branch: 'dev', setUpstream: true } })

    expect(result).toEqual({ ok: true })
    expect(git('rev-parse', 'origin/dev')).toBe(git('rev-parse', 'dev'))
  })

  it('推送：關閉登入詢問、上限 5 分鐘，外殼回報逾時就是失敗', async () => {
    git('remote', 'add', 'origin', join(root, 'origin.git'))
    const { pushBranch, spawnBin } = await load({ spawn: (_, args) => args[0] === 'push' ? failWith({ status: null, timedOut: true }) : undefined })

    const result = await pushBranch(repo, { branch: 'dev', sha: git('rev-parse', 'dev'), destination: { remote: 'origin', branch: 'dev', setUpstream: true } })

    expect(result).toMatchObject({ ok: false, failure: { action: 'push', reason: 'It did not finish within 5 minutes.' } })
    const [, , , limits, extra] = spawnBin.mock.calls.find(([, args]) => args[0] === 'push')!
    expect(limits.timeoutMs).toBe(300_000)
    expect(extra).toMatchObject({ GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_ASKPASS: '', SSH_ASKPASS: 'false', SSH_ASKPASS_REQUIRE: 'force' })
  })

  it('推送的是傳入路徑的專案，不是目前專案', async () => {
    const other = join(root, 'other')
    git('init', '-q', '-b', 'dev', other)
    git('-C', other, 'commit', '-q', '--allow-empty', '-m', 'other')
    const origin = join(root, 'other-origin.git')
    git('init', '-q', '--bare', origin)
    git('-C', other, 'remote', 'add', 'origin', origin)
    const { pushBranch } = await load({ projects: [repo, other], current: repo })

    expect(await pushBranch(other, { branch: 'dev', sha: git('-C', other, 'rev-parse', 'dev'), destination: { remote: 'origin', branch: 'dev', setUpstream: true } })).toEqual({ ok: true })

    expect(git('--git-dir', origin, 'log', '--format=%s', 'dev')).toBe('other')
  })

  it('不在專案清單內：三個方法都不執行任何程式', async () => {
    const { getGitState, mergeBranch, pushBranch, spawnBin } = await load({ projects: ['/elsewhere'] })

    expect(await getGitState(repo)).toEqual({ kind: 'read-failed', output: 'This project is not in the project list.' })
    expect(await mergeBranch(repo, { branch: 'a', head: 'a', target: 'b', targetSha: 'b', deleteBranch: true })).toMatchObject({ ok: false, failure: { action: 'merge' } })
    expect(await pushBranch(repo, { branch: 'a', sha: 'a', destination: { remote: 'origin', branch: 'a', setUpstream: true } })).toMatchObject({ ok: false, failure: { action: 'push' } })
    expect(spawnBin).not.toHaveBeenCalled()
  })

  it('讀出未 commit 的檔案並 commit 勾選的，另建的索引用完就刪', async () => {
    writeFileSync(join(repo, 'a.ts'), 'a\n')
    writeFileSync(join(repo, 'b.ts'), 'b\n')
    leftBehind('specrun-commit-write.lock', 25)
    const { getUncommittedChanges, commitFiles, spawnBin, readDir } = await load()

    expect(await getUncommittedChanges(repo)).toMatchObject({ kind: 'ready', files: [{ path: 'a.ts', status: 'A' }, { path: 'b.ts', status: 'A' }] })
    expect(await commitFiles(repo, { branch: 'dev', message: 'feat: 新增', paths: ['a.ts'] })).toEqual({ ok: true })

    expect(git('show', '--format=%s', '--name-only', 'HEAD')).toBe('feat: 新增\n\na.ts')
    expect(git('status', '--porcelain')).toBe('?? b.ts')
    expect(readdirSync(join(repo, '.git')).filter(name => name.startsWith('specrun'))).toEqual([])
    expect(readDir).toHaveBeenCalledWith(join(repo, '.git'))
    const [, , , limits, extra] = spawnBin.mock.calls.find(([, args]) => args.includes('commit'))!
    expect(limits.timeoutMs).toBeGreaterThan(280_000)
    expect(extra).toMatchObject({ LC_ALL: null, GIT_TERMINAL_PROMPT: '0', PATH: `/login-shell:${env.PATH}` })
  })

  it('別的行程還在用的另建索引（未超過 1 天）：讀取與 commit 都不刪', async () => {
    writeFileSync(join(repo, 'a.ts'), 'a\n')
    const running = ['specrun-commit-read-other', 'specrun-commit-write-other', 'specrun-commit-write-other.lock']
    for (const name of running)
      leftBehind(name, 23)
    leftBehind('specrun-commit-write-stopped', 25)
    const { getUncommittedChanges, commitFiles } = await load()

    expect(await getUncommittedChanges(repo)).toMatchObject({ kind: 'ready' })
    expect(await commitFiles(repo, { branch: 'dev', message: 'feat: a', paths: ['a.ts'] })).toEqual({ ok: true })

    expect(readdirSync(join(repo, '.git')).filter(name => name.startsWith('specrun')).sort()).toEqual(running)
  })

  it('只有 git commit 帶重新載入頁面時停掉用的代號，每次不同', async () => {
    const { commitFiles, spawnBin } = await load()
    for (const name of ['a.ts', 'b.ts']) {
      writeFileSync(join(repo, name), `${name}\n`)
      expect(await commitFiles(repo, { branch: 'dev', message: 'feat: x', paths: [name] })).toEqual({ ok: true })
    }

    const ids = spawnBin.mock.calls.filter(call => call[5] !== undefined)
    expect(ids.map(([, args]) => args.includes('commit'))).toEqual([true, true])
    expect(ids.map(call => call[5])).toEqual([expect.stringMatching(/^git-commit:./), expect.stringMatching(/^git-commit:./)])
    expect(ids[0]![5]).not.toBe(ids[1]![5])
  })

  it('讀出未 commit 的檔案：內容超過上限時改成一個一個讀', async () => {
    writeFileSync(join(repo, 'a.ts'), 'a\n')
    const { getUncommittedChanges, spawnBin } = await load({ spawn: (_, args) => args.includes('diff') && args.at(-1) === '--' ? failWith({ status: 0, truncated: true }) : undefined })

    expect(await getUncommittedChanges(repo)).toMatchObject({ kind: 'ready', files: [{ path: 'a.ts', id: expect.stringContaining('index ') }] })
    expect(spawnBin.mock.calls.filter(([, args]) => args.includes('diff'))).toHaveLength(2)
  })

  it('不在專案清單內：不讀檔案也不 commit', async () => {
    const { getUncommittedChanges, commitFiles, spawnBin } = await load({ projects: ['/elsewhere'] })

    expect(await getUncommittedChanges(repo)).toMatchObject({ kind: 'read-failed' })
    expect(await commitFiles(repo, { branch: 'dev', message: 'x', paths: ['a.ts'] })).toMatchObject({ ok: false, failure: { action: 'commit' } })
    expect(spawnBin).not.toHaveBeenCalled()
  })

  it('清單外但正在看的暫時專案可以讀', async () => {
    const { getGitState } = await load({ projects: [], current: repo })

    expect(await getGitState(repo)).toMatchObject({ kind: 'ready' })
  })

  it('worktree 的 git 目錄在專案外面，仍讀得到做到一半的動作', async () => {
    git('worktree', 'add', '-q', '-b', 'side', join(root, 'side'))
    const gitDir = join(repo, '.git/worktrees/side')
    mkdirSync(join(gitDir, 'rebase-merge'))
    execFileSync('sh', ['-c', `echo refs/heads/side > '${join(gitDir, 'rebase-merge/head-name')}'`])
    const { getGitState } = await load({ projects: [join(root, 'side')] })

    expect(await getGitState(join(root, 'side'))).toMatchObject({ kind: 'ready', state: { operation: 'rebase', operationBranch: 'side' } })
  })

  it('macOS 沒裝開發工具：回報沒有安裝，不執行 git', async () => {
    const { getGitState, spawnBin } = await load({ macOS: true, spawn: () => failWith({ status: 2 }) })

    expect(await getGitState(repo)).toEqual({ kind: 'not-installed' })
    expect(spawnBin.mock.calls.map(([program]) => program)).toEqual(['/usr/bin/xcode-select'])
  })

  it.each<[string, SpawnOutcome, object]>([
    ['找不到 git', { ok: false, message: 'failed to spawn `git`: No such file or directory (os error 2)' }, { kind: 'not-installed' }],
    ['外殼的其他錯誤', { ok: false, message: 'failed to spawn `git`: Permission denied (os error 13)' }, { kind: 'read-failed', output: expect.stringContaining('os error 13') }],
    ['逾時', failWith({ status: null, timedOut: true }), { kind: 'read-failed', output: expect.stringContaining('15 seconds') }],
    ['輸出太多', failWith({ status: 0, truncated: true }), { kind: 'read-failed', output: expect.stringContaining('printed more than') }],
    ['被中止', failWith({ status: null }), { kind: 'read-failed', output: expect.stringContaining('stopped') }],
  ])('%s', async (_name, outcome, expected) => {
    const { getGitState } = await load({ spawn: () => outcome })

    expect(await getGitState(repo)).toEqual(expected)
  })

  it('專案資料夾不見了：讀取失敗，不當成沒有安裝 git', async () => {
    const gone = join(root, 'gone')
    const { getGitState } = await load({ projects: [gone] })

    expect(await getGitState(gone)).toMatchObject({ kind: 'read-failed' })
  })
})
