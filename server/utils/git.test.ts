import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchInProject, mergeInProject, previewInProject, projectGitCommit, projectGitHistory, projectGitState, pushInProject } from './git'

const listed = vi.hoisted(() => ({ paths: [] as string[] }))
const loginShell = vi.hoisted(() => ({ env: undefined as { PATH: string } | undefined }))
const push = vi.hoisted(() => ({ cutTo: undefined as number | undefined, limits: [] as (number | undefined)[] }))
vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>()
  const execFile = (file: string, args: string[], options: { timeout?: number }, callback: () => void) => {
    if (file !== 'git' || args[0] !== 'push')
      return actual.execFile(file, args, options, callback)
    push.limits.push(options.timeout)
    return actual.execFile(file, args, { ...options, timeout: push.cutTo ?? options.timeout }, callback)
  }
  return { ...actual, execFile }
})
vi.mock('./project-state', () => ({ projectEntries: async () => listed.paths.map(path => ({ path, current: false, temporary: false })) }))
vi.mock('./cli-resolver', () => ({ cliSettings: async () => ({ env: loginShell.env }) }))

const JSON_TYPE = 'application/json; charset=utf-8'
let root: string
let repo: string

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'specrun-server-git-')))
  repo = join(root, 'repo')
  for (const [key, value] of Object.entries({
    HOME: root,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@example.com',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@example.com',
  }))
    vi.stubEnv(key, value)
  mkdirSync(repo)
  git('init', '-q', '-b', 'dev')
  git('commit', '-q', '--allow-empty', '-m', 'a')
  git('switch', '-q', '-c', 'feat/x')
  git('commit', '-q', '--allow-empty', '-m', 'b')
  listed.paths = [repo]
  loginShell.env = undefined
  push.cutTo = undefined
  push.limits = []
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true })
})

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: process.env }).trim()
}

const refs = () => git('for-each-ref', '--format=%(refname) %(objectname)')

function mergeBody(over: object = {}) {
  return {
    path: repo,
    branch: 'feat/x',
    head: git('rev-parse', 'feat/x'),
    target: 'dev',
    targetSha: git('rev-parse', 'dev'),
    deleteBranch: true,
    ...over,
  }
}

function pushBody(over: object = {}) {
  return { path: repo, branch: 'dev', sha: git('rev-parse', 'dev'), destination: { remote: 'origin', branch: 'dev', setUpstream: true }, ...over }
}

describe('server/utils/git', () => {
  it('讀 History：樹狀圖、讀一筆 commit、fetch；只收清單內的專案，fetch 只收 JSON', async () => {
    const origin = join(root, 'origin.git')
    git('init', '-q', '--bare', origin)
    git('remote', 'add', 'origin', origin)

    expect(await projectGitHistory(repo)).toMatchObject({ kind: 'ready', graph: { branch: 'feat/x' }, fetchedAt: null })
    expect(await projectGitCommit(repo, git('rev-parse', 'HEAD'))).toMatchObject({ kind: 'ready', commit: { subject: 'b' } })
    expect(await fetchInProject(JSON_TYPE, { path: repo })).toEqual({ failures: [] })

    expect(await fetchInProject('text/plain', { path: repo })).toMatchObject({ failures: [{ remote: null }] })
    expect(await fetchInProject(JSON_TYPE, { path: root })).toMatchObject({ failures: [{ remote: null }] })
    expect(await projectGitHistory(root)).toMatchObject({ kind: 'read-failed' })
    expect(await projectGitCommit(root, git('rev-parse', 'HEAD'))).toMatchObject({ kind: 'read-failed' })
    expect(await projectGitCommit(repo, ['a'])).toMatchObject({ kind: 'read-failed' })
  })

  it('讀取、合併、推送走完一次', async () => {
    const origin = join(root, 'origin.git')
    git('init', '-q', '--bare', origin)
    git('remote', 'add', 'origin', origin)

    mkdirSync(join(repo, 'openspec/changes/archive/2026-01-01-a'), { recursive: true })
    writeFileSync(join(repo, 'openspec/changes/archive/2026-01-01-a/proposal.md'), 'a')
    expect(await projectGitState(repo)).toMatchObject({
      kind: 'ready',
      state: { branch: 'feat/x', openArchives: [{ dir: '2026-01-01-a', stage: 'uncommitted' }], archiveDirs: ['2026-01-01-a'] },
    })
    expect(await mergeInProject(JSON_TYPE, mergeBody())).toEqual({ ok: true })
    expect(await pushInProject(JSON_TYPE, pushBody())).toEqual({ ok: true })

    expect(git('branch', '--format=%(refname:short)')).toBe('dev')
    expect(git('rev-parse', 'origin/dev')).toBe(git('rev-parse', 'dev'))
  })

  it('要算全部分支時，別條分支也有 commit 數；推別條分支不切換分支，沒帶 sha 就不推', async () => {
    const origin = join(root, 'origin.git')
    git('init', '-q', '--bare', origin)
    git('remote', 'add', 'origin', origin)

    const read = await projectGitState(repo, { countAll: true })
    expect(read.kind === 'ready' && read.state.branches.map(each => [each.name, each.unpushedCount])).toEqual([['dev', 1], ['feat/x', 2]])

    expect(await pushInProject(JSON_TYPE, pushBody({ sha: undefined }))).toMatchObject({ ok: false, failure: { action: 'push' } })
    expect(git('--git-dir', origin, 'for-each-ref')).toBe('')

    expect(await pushInProject(JSON_TYPE, pushBody())).toEqual({ ok: true })
    expect(git('--git-dir', origin, 'for-each-ref', '--format=%(refname)')).toBe('refs/heads/dev')
    expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/feat/x')
  })

  it('事前檢查衝突：只收清單內的專案、commit 編號與 JSON', async () => {
    const body = { path: repo, head: git('rev-parse', 'feat/x'), targetSha: git('rev-parse', 'dev') }

    expect(await previewInProject(JSON_TYPE, body)).toMatchObject({ kind: 'clean' })
    for (const over of [{ path: root }, { path: undefined }, { head: 'feat/x' }, { targetSha: '--all' }, { targetSha: 1 }])
      expect(await previewInProject(JSON_TYPE, { ...body, ...over })).toEqual({ kind: 'unknown' })
    for (const type of [undefined, 'text/plain', 'application/x-www-form-urlencoded'])
      expect(await previewInProject(type, body)).toEqual({ kind: 'unknown' })
    expect(await previewInProject(JSON_TYPE, null)).toEqual({ kind: 'unknown' })
  })

  it.each<[string, () => object]>([
    ['清單外的專案', () => ({ path: root })],
    ['沒有專案路徑', () => ({ path: undefined })],
    ['不存在的目標', () => ({ target: 'nope' })],
    ['不存在的分支', () => ({ branch: 'nope' })],
    ['- 開頭的目標', () => ({ target: '--detach' })],
    ['- 開頭的分支', () => ({ branch: '-D' })],
    ['型別不對', () => ({ deleteBranch: 'yes' })],
  ])('合併拒絕%s，repo 不變', async (_name, over) => {
    const before = refs()

    expect(await mergeInProject(JSON_TYPE, mergeBody(over()))).toMatchObject({ ok: false, failure: { action: 'merge' } })

    expect(refs()).toBe(before)
    expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/feat/x')
  })

  it('- 開頭的分支就算真的存在也拒絕', async () => {
    git('update-ref', 'refs/heads/-foo', 'dev')
    const before = refs()

    expect(await mergeInProject(JSON_TYPE, mergeBody({ target: '-foo' }))).toMatchObject({ ok: false })

    expect(refs()).toBe(before)
  })

  it.each<[string, () => object]>([
    ['清單外的專案', () => ({ path: root })],
    ['不是目前分支', () => ({ branch: 'feat/x' })],
    ['不存在的分支', () => ({ branch: 'nope' })],
    ['- 開頭的分支', () => ({ branch: '--mirror' })],
    ['不存在的遠端', () => ({ destination: { remote: '--all', branch: 'dev', setUpstream: true } })],
    ['沒有目的地', () => ({ destination: undefined })],
  ])('推送拒絕%s，遠端不變', async (_name, over) => {
    const origin = join(root, 'origin.git')
    git('init', '-q', '--bare', origin)
    git('remote', 'add', 'origin', origin)
    git('switch', '-q', 'dev')

    expect(await pushInProject(JSON_TYPE, pushBody(over()))).toMatchObject({ ok: false, failure: { action: 'push' } })

    expect(git('--git-dir', origin, 'for-each-ref')).toBe('')
  })

  it.each([undefined, 'text/plain', 'application/x-www-form-urlencoded', 'application/jsonp'])('只收 JSON：%s 被拒絕', async (type) => {
    const before = refs()

    expect(await mergeInProject(type, mergeBody())).toMatchObject({ ok: false })
    expect(await pushInProject(type, pushBody())).toMatchObject({ ok: false })

    expect(refs()).toBe(before)
  })

  it('body 不是物件時拒絕', async () => {
    for (const body of [null, 'x', []])
      expect(await mergeInProject(JSON_TYPE, body)).toMatchObject({ ok: false })
  })

  it('讀取：清單外拒絕；資料夾不見了不當成沒有安裝 git', async () => {
    expect(await projectGitState(root)).toMatchObject({ kind: 'read-failed', output: expect.stringContaining('project list') })
    expect(await projectGitState([repo, repo])).toMatchObject({ kind: 'read-failed' })

    listed.paths = [join(root, 'gone')]
    expect(await projectGitState(join(root, 'gone'))).toMatchObject({ kind: 'read-failed', output: expect.stringContaining('not an existing folder') })
  })

  it('記住的合併目標跟本地分支比對，對不上就不算', async () => {
    const targetOf = async (rememberedTarget: string) => {
      const read = await projectGitState(repo, { rememberedTarget })
      return read.kind === 'ready' ? read.state.mergeTarget : read
    }

    expect(await targetOf('dev')).toBe('dev')
    for (const name of ['nope', '--all', 'refs/heads/dev', `--output=${join(root, 'x')}`])
      expect(await targetOf(name)).toBeNull()
    expect(existsSync(join(root, 'x'))).toBe(false)
  })

  it('環境的 GIT_DIR 指向別的 repo：仍讀、仍合併專案自己的', async () => {
    const other = join(root, 'other')
    git('init', '-q', '-b', 'main', other)
    git('-C', other, 'commit', '-q', '--allow-empty', '-m', 'other')
    const body = mergeBody()
    vi.stubEnv('GIT_DIR', join(other, '.git'))
    vi.stubEnv('GIT_WORK_TREE', other)
    vi.stubEnv('GIT_COMMON_DIR', join(other, '.git'))
    vi.stubEnv('GIT_INDEX_FILE', join(other, '.git/index'))
    vi.stubEnv('GIT_OBJECT_DIRECTORY', join(other, '.git/objects'))

    const read = await projectGitState(repo)
    const merged = await mergeInProject(JSON_TYPE, body)
    for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY'])
      delete process.env[name]

    expect(read).toMatchObject({ kind: 'ready', state: { branch: 'feat/x' } })
    expect(merged).toEqual({ ok: true })
    expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/dev')
    expect(git('-C', other, 'log', '--format=%s', 'main')).toBe('other')
  })

  it('找不到 git 執行檔：沒有安裝', async () => {
    vi.stubEnv('PATH', root)

    expect(await projectGitState(repo)).toEqual({ kind: 'not-installed' })
    vi.unstubAllEnvs()
  })
})

function script(path: string, body: string) {
  writeFileSync(path, `#!/bin/sh\n${body}\n`)
  chmodSync(path, 0o755)
}

describe('server/utils/git: 帶給 git 的環境', () => {
  it('pre-push 程式找得到登入 shell PATH 上的指令', async () => {
    const origin = join(root, 'origin.git')
    git('init', '-q', '--bare', origin)
    git('remote', 'add', 'origin', origin)
    git('switch', '-q', 'dev')
    const bin = join(root, 'bin')
    mkdirSync(bin)
    script(join(bin, 'only-on-login-path'), `touch '${join(root, 'ran')}'`)
    script(join(repo, '.git/hooks/pre-push'), 'only-on-login-path')
    loginShell.env = { PATH: `${bin}:${process.env.PATH}` }

    expect(await pushInProject(JSON_TYPE, pushBody())).toEqual({ ok: true })

    expect(existsSync(join(root, 'ran'))).toBe(true)
  })

  it('遠端要求登入：直接失敗、不跳詢問程式、原因不受中文語系影響、看不到密碼', async () => {
    const server = createServer((_request, response) => {
      response.writeHead(401, { 'www-authenticate': 'Basic realm="x"' }).end()
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as { port: number }
    const asked = join(root, 'asked')
    const askpass = join(root, 'askpass')
    script(askpass, `echo x >> '${asked}'; echo nobody`)
    for (const [key, value] of Object.entries({ LANG: 'zh_TW.UTF-8', LC_ALL: 'zh_TW.UTF-8', LANGUAGE: 'zh_TW', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1', GIT_ASKPASS: askpass, SSH_ASKPASS: askpass }))
      vi.stubEnv(key, value)
    git('config', 'core.askPass', askpass)
    git('remote', 'add', 'origin', `http://127.0.0.1:${port}/x.git`)
    git('switch', '-q', 'dev')

    try {
      const result = await pushInProject(JSON_TYPE, pushBody())

      expect(result).toMatchObject({ ok: false, failure: { action: 'push', reason: 'Could not sign in to origin.' } })
      expect(existsSync(asked)).toBe(false)

      git('remote', 'set-url', 'origin', `http://user:s3cr3t@127.0.0.1:${port}/x.git`)
      const withPassword = await pushInProject(JSON_TYPE, pushBody())

      expect(withPassword).toMatchObject({ ok: false })
      expect(JSON.stringify(withPassword)).not.toContain('s3cr3t')
      expect(readFileSync(join(repo, '.git/config'), 'utf8')).toContain('s3cr3t')
    }
    finally {
      server.close()
    }
  }, 20_000)

  it('ssh 遠端要密碼：ssh 拿到的詢問程式一定失敗，不從終端機讀', async () => {
    const seen = join(root, 'seen')
    const ssh = join(root, 'ssh')
    script(ssh, [
      `echo "$SSH_ASKPASS_REQUIRE $GCM_INTERACTIVE $GIT_TERMINAL_PROMPT [$GIT_ASKPASS]" > '${seen}'`,
      `"$SSH_ASKPASS" 'password:' || echo 'git@example.com: Permission denied (publickey,password).' >&2`,
      'exit 255',
    ].join('\n'))
    const asked = join(root, 'asked')
    const askpass = join(root, 'askpass')
    script(askpass, `echo x >> '${asked}'; echo nobody`)
    for (const [key, value] of Object.entries({ GIT_SSH_COMMAND: ssh, SSH_ASKPASS: askpass, GIT_ASKPASS: askpass, SSH_ASKPASS_REQUIRE: 'never', GCM_INTERACTIVE: 'always', GIT_TERMINAL_PROMPT: '1' }))
      vi.stubEnv(key, value)
    git('remote', 'add', 'origin', 'git@example.com:x.git')
    git('switch', '-q', 'dev')

    const result = await pushInProject(JSON_TYPE, pushBody())

    expect(result).toMatchObject({ ok: false, failure: { action: 'push', reason: 'Could not sign in to origin.' } })
    expect(readFileSync(seen, 'utf8')).toBe('force never 0 []\n')
    expect(existsSync(asked)).toBe(false)
  })

  it('推送超過時間上限：上限是 5 分鐘，到了就中止並回報失敗', async () => {
    const origin = join(root, 'origin.git')
    git('init', '-q', '--bare', origin)
    git('remote', 'add', 'origin', origin)
    git('switch', '-q', 'dev')
    script(join(repo, '.git/hooks/pre-push'), 'exec sleep 5')
    push.cutTo = 500

    const result = await pushInProject(JSON_TYPE, pushBody())

    expect(push.limits).toEqual([300_000])
    expect(result).toMatchObject({ ok: false, failure: { action: 'push', reason: 'It did not finish within 5 minutes.' } })
    expect(git('--git-dir', origin, 'for-each-ref')).toBe('')
  }, 20_000)

  it('fetch 遇到要求登入的遠端：直接失敗、不等輸入、另一個遠端照常拿到、看不到密碼', async () => {
    const requests: (string | undefined)[] = []
    const server = createServer((request, response) => {
      requests.push(request.headers.authorization)
      response.writeHead(401, { 'www-authenticate': 'Basic realm="x"' }).end()
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as { port: number }
    const asked = join(root, 'asked')
    const askpass = join(root, 'askpass')
    script(askpass, `echo x >> '${asked}'; echo nobody`)
    for (const [key, value] of Object.entries({ NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1', GIT_CONFIG_COUNT: '0', GIT_CONFIG_PARAMETERS: '', GIT_TERMINAL_PROMPT: '1', GIT_ASKPASS: askpass, SSH_ASKPASS: askpass }))
      vi.stubEnv(key, value)
    // 空字串讓 git 清掉前面設定檔列的 credential helper，不讀也不寫鑰匙圈
    git('config', 'credential.helper', '')
    git('config', 'core.askPass', askpass)

    const origin = join(root, 'origin.git')
    const other = join(root, 'other')
    git('init', '-q', '--bare', '-b', 'dev', origin)
    git('remote', 'add', 'origin', origin)
    git('push', '-q', 'origin', 'dev')
    git('clone', '-q', origin, other)
    git('-C', other, 'switch', '-q', '-c', 'fresh')
    git('-C', other, 'commit', '-q', '--allow-empty', '-m', 'fresh')
    git('-C', other, 'push', '-q', 'origin', 'fresh')
    git('remote', 'add', 'gitlab', `http://127.0.0.1:${port}/x.git`)

    try {
      for (const url of [`http://127.0.0.1:${port}/x.git`, `http://user:s3cr3t@127.0.0.1:${port}/x.git`]) {
        git('remote', 'set-url', 'gitlab', url)
        git('update-ref', '-d', 'refs/remotes/origin/fresh')
        const started = Date.now()

        const { failures } = await fetchInProject(JSON_TYPE, { path: repo })

        expect(Date.now() - started).toBeLessThan(10_000)
        expect(failures).toEqual([{ remote: 'gitlab', output: expect.stringMatching(/Authentication failed|terminal prompts disabled/) }])
        expect(git('rev-parse', 'origin/fresh')).toBe(git('--git-dir', origin, 'rev-parse', 'fresh'))
        expect(JSON.stringify(failures)).not.toContain('s3cr3t')
      }
      expect(requests).toContain(`Basic ${Buffer.from('user:s3cr3t').toString('base64')}`)
      expect(existsSync(asked)).toBe(false)
    }
    finally {
      server.closeAllConnections()
      server.close()
    }
  }, 30_000)

  it('推送的是傳入路徑的專案，不是清單裡的另一個', async () => {
    const other = join(root, 'other')
    git('init', '-q', '-b', 'dev', other)
    git('-C', other, 'commit', '-q', '--allow-empty', '-m', 'other')
    const origin = join(root, 'origin.git')
    const otherOrigin = join(root, 'other-origin.git')
    git('init', '-q', '--bare', origin)
    git('init', '-q', '--bare', otherOrigin)
    git('remote', 'add', 'origin', origin)
    git('-C', other, 'remote', 'add', 'origin', otherOrigin)
    listed.paths = [repo, other]

    expect(await pushInProject(JSON_TYPE, pushBody({ path: other, sha: git('-C', other, 'rev-parse', 'dev') }))).toEqual({ ok: true })

    expect(git('--git-dir', otherOrigin, 'log', '--format=%s', 'dev')).toBe('other')
    expect(git('--git-dir', origin, 'for-each-ref')).toBe('')
  })
})

describe('server/utils/git: 外部指令的結果轉換', () => {
  afterEach(() => {
    vi.doUnmock('node:child_process')
    vi.resetModules()
  })

  async function loadWith(fake: (program: string) => Error | null) {
    const programs: string[] = []
    vi.resetModules()
    vi.doMock('node:child_process', () => ({
      execFile: (program: string, _args: string[], _options: object, done: (error: Error | null, stdout: string, stderr: string) => void) => {
        programs.push(program)
        done(fake(program), '', '')
      },
    }))
    return { programs, ...await import('./git') }
  }

  it.skipIf(process.platform !== 'darwin')('macOS 沒裝開發工具：回報沒有安裝，不執行 git', async () => {
    const { projectGitState, programs } = await loadWith(() => Object.assign(new Error('no tools'), { code: 2 }))

    expect(await projectGitState(repo)).toEqual({ kind: 'not-installed' })

    expect(programs).toEqual(['/usr/bin/xcode-select'])
  })

  it('git 超過時間上限被終止：讀取失敗並說明逾時', async () => {
    const { projectGitState } = await loadWith(program => program === 'git' ? Object.assign(new Error('killed'), { killed: true }) : null)

    expect(await projectGitState(repo)).toEqual({ kind: 'read-failed', output: 'git did not finish within 15 seconds.' })
  })
})
