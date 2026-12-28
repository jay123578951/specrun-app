import type { GitCommitDetail, GitGraph, GitRunner, GitRunOutcome } from './types'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { GIT_ENV } from './args'
import { fetchGitRemotes, readGitCommit, readGitHistory } from './history'

let root: string
let repo: string
let env: Record<string, string>

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'specrun-git-history-')))
  repo = join(root, 'repo')
  mkdirSync(repo)
  env = {
    PATH: process.env.PATH!,
    HOME: root,
    GIT_CONFIG_GLOBAL: join(root, 'gitconfig'),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@example.com',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@example.com',
  }
  git('init', '-q', '-b', 'dev')
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function gitIn(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function git(...args: string[]): string {
  return gitIn(repo, ...args)
}

function commit(file: string, content: string | Uint8Array = `${file}\n`, cwd = repo) {
  writeFileSync(join(cwd, file), content)
  gitIn(cwd, 'add', '-A')
  gitIn(cwd, 'commit', '-q', '-m', file)
}

type Override = (args: string[]) => GitRunOutcome | void

function runner(override: Override = () => {}, cwd = repo): GitRunner & { calls: { args: string[], timeoutMs: number }[] } {
  const calls: { args: string[], timeoutMs: number }[] = []
  return {
    calls,
    async run(args, { timeoutMs }) {
      calls.push({ args, timeoutMs })
      const replaced = override(args)
      if (replaced)
        return replaced
      const { status, stdout, stderr } = spawnSync('git', args, { cwd, env: { ...env, ...GIT_ENV }, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
      return { kind: 'exited', status: status!, stdout, stderr }
    },
    exists: async path => existsSync(path),
    readText: async path => readFileSync(path, 'utf8'),
    stat: async path => existsSync(path) ? statSync(path) : null,
  }
}

async function history(): Promise<{ graph: GitGraph, fetchedAt: number | null }> {
  const result = await readGitHistory(runner())
  if (result.kind !== 'ready')
    throw new Error(result.output)
  return result
}

async function detail(sha: string): Promise<GitCommitDetail> {
  const result = await readGitCommit(runner(), sha)
  if (result.kind !== 'ready')
    throw new Error(result.output)
  return result.commit
}

function addRemote(name: string): string {
  const bare = join(root, `${name}.git`)
  const other = join(root, `${name}-other`)
  execFileSync('git', ['init', '-q', '--bare', '-b', 'dev', bare], { env })
  git('remote', 'add', name, bare)
  git('push', '-q', name, 'dev')
  execFileSync('git', ['clone', '-q', bare, other], { env })
  return other
}

function pushBranch(other: string, branch: string) {
  gitIn(other, 'switch', '-q', '-c', branch)
  commit(branch, undefined, other)
  gitIn(other, 'push', '-q', 'origin', branch)
}

describe('readGitHistory', () => {
  it('兩個遠端、標籤、合併的 commit；本地分支帶對應的遠端', async () => {
    git('config', 'user.name', 'me')
    git('config', 'log.showSignature', 'true')
    commit('a')
    addRemote('origin')
    addRemote('gitlab')
    git('fetch', '-q', 'origin')
    git('branch', '-q', '--set-upstream-to=origin/dev', 'dev')
    git('remote', 'set-head', 'origin', 'dev')
    git('tag', 'light')
    git('tag', '-a', '-m', 'note', 'v1')
    git('switch', '-q', '-c', 'feat')
    commit('b')
    git('switch', '-q', 'dev')
    commit('c')
    git('merge', '-q', '--no-ff', '-m', 'merge feat', 'feat')

    const { graph } = await history()
    const sha = (rev: string) => git('rev-parse', rev)

    expect(graph.commits.map(each => each.subject).sort()).toEqual(['a', 'b', 'c', 'merge feat'])
    expect(graph.commits[0]).toMatchObject({ sha: sha('dev'), parents: [sha('dev~'), sha('feat')], author: 't' })
    expect(graph.commits[0]!.committedAt).toBe(Number(git('log', '-1', '--no-show-signature', '--format=%ct')) * 1000)
    expect(graph.commits.at(-1)!.parents).toEqual([])
    expect(graph.branches).toEqual([
      { name: 'dev', sha: sha('dev'), kind: 'local', upstream: 'origin/dev' },
      { name: 'feat', sha: sha('feat'), kind: 'local', upstream: null },
      { name: 'gitlab/dev', sha: sha('gitlab/dev'), kind: 'remote', upstream: null },
      { name: 'origin/dev', sha: sha('origin/dev'), kind: 'remote', upstream: null },
    ])
    expect(graph.tags).toEqual([{ name: 'light', sha: sha('dev~2') }, { name: 'v1', sha: sha('dev~2') }])
    expect(graph).toMatchObject({ head: sha('dev'), branch: 'dev', userName: 'me', remotes: ['gitlab', 'origin'], truncated: false })
  })

  it('簽出單一 commit 時，不在任何分支上的 commit 也讀得到', async () => {
    commit('a')
    git('switch', '-q', '--detach')
    commit('b')

    const { graph } = await history()

    expect(graph).toMatchObject({ branch: null, head: git('rev-parse', 'HEAD'), userName: null })
    expect(graph.commits.map(each => each.subject)).toEqual(['b', 'a'])
  })

  it('沒有任何 commit', async () => {
    expect((await history()).graph).toMatchObject({ commits: [], branches: [], head: null, branch: 'dev' })
  })

  it('超過 10,000 筆只留最近的 10,000 筆', async () => {
    const stream = Array.from({ length: 10_001 }, (_, index) => `commit refs/heads/dev\ncommitter t <t@example.com> ${1_700_000_000 + index} +0000\ndata <<END\nc${index}\nEND\n`).join('')
    execFileSync('git', ['fast-import', '--quiet'], { cwd: repo, env, input: stream })

    const { graph } = await history()

    expect(graph.truncated).toBe(true)
    expect(graph.commits).toHaveLength(10_000)
    expect([graph.commits[0]!.subject, graph.commits.at(-1)!.subject]).toEqual(['c10000', 'c1'])
  })

  it('剛好 10,000 筆不算超過', async () => {
    const stream = Array.from({ length: 10_000 }, (_, index) => `commit refs/heads/dev\ncommitter t <t@example.com> ${1_700_000_000 + index} +0000\ndata <<END\nc${index}\nEND\n`).join('')
    execFileSync('git', ['fast-import', '--quiet'], { cwd: repo, env, input: stream })

    const { graph } = await history()

    expect(graph.truncated).toBe(false)
    expect(graph.commits).toHaveLength(10_000)
  })

  it('不是 git repo', async () => {
    const plain = join(root, 'plain')
    mkdirSync(plain)

    expect(await readGitHistory(runner(() => {}, plain))).toMatchObject({ kind: 'read-failed' })
  })

  it('上次的時間是 `FETCH_HEAD` 的修改時間，別的程式 fetch 的也算', async () => {
    commit('a')
    addRemote('origin')
    git('fetch', '-q', 'origin')
    const then = new Date(Date.now() - 4 * 60_000)
    utimesSync(join(repo, '.git/FETCH_HEAD'), then, then)

    expect(Math.abs((await history()).fetchedAt! - then.getTime())).toBeLessThan(1000)
  })

  it('讀樹狀圖與 commit 不改動 index、分支與工作區', async () => {
    commit('a')
    utimesSync(join(repo, 'a'), new Date(0), new Date(0))
    writeFileSync(join(repo, 'dirty'), 'x')
    const snapshot = () => [readFileSync(join(repo, '.git/index')).toString('base64'), git('for-each-ref'), git('symbolic-ref', 'HEAD')]
    const before = snapshot()

    const { graph } = await history()
    await detail(graph.head!)

    expect(snapshot()).toEqual(before)
  })

  it('git 失敗時回原因', async () => {
    const result = await readGitHistory(runner(() => ({ kind: 'exited', status: 128, stdout: '', stderr: 'fatal: broken' })))

    expect(result).toEqual({ kind: 'read-failed', output: 'fatal: broken' })
  })
})

describe('readGitCommit', () => {
  it('第一筆 commit：檔名含中文與空白、二進位檔', async () => {
    git('config', 'log.showRoot', 'false')
    writeFileSync(join(repo, '中文 檔名.txt'), '一\n二\n')
    commit('logo.bin', new Uint8Array([0, 1, 2]))

    const found = await detail(git('rev-parse', 'HEAD'))

    expect(found).toMatchObject({ parents: [], author: 't', email: 't@example.com', subject: 'logo.bin', body: '' })
    expect(found.files).toEqual([
      { path: 'logo.bin', status: 'A', added: null, deleted: null },
      { path: '中文 檔名.txt', status: 'A', added: 2, deleted: 0 },
    ])
  })

  it('完整訊息，改與刪', async () => {
    commit('a')
    commit('b')
    writeFileSync(join(repo, 'a'), 'x\ny\n')
    rmSync(join(repo, 'b'))
    git('add', '-A')
    git('commit', '-q', '-m', 'title', '-m', 'line 1\nline 2', '-m', 'line 3')

    const found = await detail(git('rev-parse', 'HEAD'))

    expect(found).toMatchObject({ subject: 'title', body: 'line 1\nline 2\n\nline 3', parents: [git('rev-parse', 'HEAD~')] })
    expect(found.files).toEqual([
      { path: 'a', status: 'M', added: 2, deleted: 1 },
      { path: 'b', status: 'D', added: 0, deleted: 1 },
    ])
  })

  it('合併的 commit 列出這次帶進來的檔案', async () => {
    commit('a')
    git('switch', '-q', '-c', 'feat')
    commit('from-feat')
    git('switch', '-q', 'dev')
    commit('on-dev')
    git('merge', '-q', '--no-ff', '-m', 'merge', 'feat')
    git('config', 'log.diffMerges', 'combined')

    const found = await detail(git('rev-parse', 'HEAD'))

    expect(found.parents).toHaveLength(2)
    expect(found.files).toEqual([{ path: 'from-feat', status: 'A', added: 1, deleted: 0 }])
  })

  it('`diff.relative` 開著、專案是 repo 的子資料夾時，仍列出整筆 commit 的檔案', async () => {
    mkdirSync(join(repo, 'sub'))
    writeFileSync(join(repo, 'sub/inside'), 'x\n')
    commit('outside')
    git('config', 'diff.relative', 'true')
    git('config', 'log.showRoot', 'false')

    const result = await readGitCommit(runner(() => {}, join(repo, 'sub')), git('rev-parse', 'HEAD'))

    expect(result.kind === 'ready' && result.commit.files.map(each => each.path)).toEqual(['outside', 'sub/inside'])
  })

  it('不合格式的編號不跑 git', async () => {
    const spy = runner()

    for (const sha of ['HEAD', 'abc1234', '-p', `${'a'.repeat(40)} `, 'A'.repeat(40), 'a'.repeat(41), 'a'.repeat(63), 'a'.repeat(65)])
      expect(await readGitCommit(spy, sha)).toMatchObject({ kind: 'read-failed' })
    expect(spy.calls).toEqual([])
  })

  it('不存在的 commit', async () => {
    commit('a')

    expect(await readGitCommit(runner(), '0'.repeat(40))).toMatchObject({ kind: 'read-failed' })
  })
})

describe('以 SHA-256 建立的專案', () => {
  beforeEach(() => {
    repo = join(root, 'sha256')
    execFileSync('git', ['init', '-q', '-b', 'dev', '--object-format=sha256', repo], { env })
    commit('a')
    commit('b')
  })

  it('樹狀圖與 commit 內容都讀得到', async () => {
    const { graph } = await history()
    expect(graph.head).toMatch(/^[\da-f]{64}$/)
    expect(graph.commits.map(each => each.subject)).toEqual(['b', 'a'])

    const found = await detail(graph.head!)

    expect(found).toMatchObject({ subject: 'b', parents: [graph.commits[1]!.sha] })
    expect(found.files).toEqual([{ path: 'b', status: 'A', added: 1, deleted: 0 }])
  })
})

describe('partial clone', () => {
  beforeEach(() => {
    commit('a', 'one\n')
    commit('b', 'one\n'.repeat(2))
    commit('a', 'two\nthree\n')
    commit('b', 'four\n')
    git('config', 'uploadpack.allowFilter', 'true')
    const source = repo
    repo = join(root, 'partial')
    execFileSync('git', ['clone', '-q', '--filter=blob:none', `file://${source}`, repo], { env, stdio: 'ignore' })
  })

  const missing = () => git('rev-list', '--objects', '--all', '--missing=print').split('\n').filter(line => line.startsWith('?')).length

  it('缺少檔案內容時讀得到檔案與行數，git 自己補抓', async () => {
    const before = missing()

    const found = await detail(git('rev-parse', 'HEAD~'))

    expect(found.files).toEqual([{ path: 'a', status: 'M', added: 2, deleted: 1 }])
    expect(missing()).toBeLessThan(before)
  })

  it('連不到遠端時，沒抓過的 commit 算讀取失敗', async () => {
    await detail(git('rev-parse', 'HEAD~'))
    git('remote', 'set-url', 'origin', join(root, 'nowhere.git'))
    expect(missing()).toBeGreaterThan(0)

    expect(await readGitCommit(runner(), git('rev-parse', 'HEAD'))).toMatchObject({ kind: 'read-failed' })
  })
})

describe('fetchGitRemotes', () => {
  beforeEach(() => commit('a'))

  const localState = () => [git('for-each-ref', 'refs/heads'), git('rev-parse', 'HEAD'), git('status', '--porcelain')]

  it('沒有新東西也更新時間；還沒 fetch 過沒有時間', async () => {
    addRemote('origin')
    expect((await history()).fetchedAt).toBeNull()

    const before = Date.now()
    expect(await fetchGitRemotes(runner())).toEqual({ failures: [] })

    expect((await history()).fetchedAt).toBeGreaterThan(before - 2000)
  })

  it('拿到新分支，本地分支與工作區不變；fetch.prune=true 也不清掉', async () => {
    const other = addRemote('origin')
    pushBranch(other, 'gone')
    await fetchGitRemotes(runner())
    gitIn(other, 'push', '-q', 'origin', '--delete', 'gone')
    gitIn(other, 'switch', '-q', 'dev')
    pushBranch(other, 'fresh')
    git('config', 'fetch.prune', 'true')
    git('config', 'fetch.pruneTags', 'true')
    git('config', 'remote.origin.prune', 'true')
    git('tag', 'mine')
    writeFileSync(join(repo, 'dirty'), 'x')
    const before = localState()

    expect(await fetchGitRemotes(runner())).toEqual({ failures: [] })

    expect((await history()).graph.branches.filter(each => each.kind === 'remote').map(each => each.name))
      .toEqual(['origin/dev', 'origin/fresh', 'origin/gone'])
    expect(git('tag')).toBe('mine')
    expect(localState()).toEqual(before)
  })

  it.each([
    '+refs/heads/*:refs/heads/*',
    '+refs/*:refs/*',
  ])('遠端的 fetch refspec 是 `%s` 時，仍不改動本地分支', async (refspec) => {
    const other = addRemote('origin')
    git('switch', '-q', '-c', 'work')
    commit('only-local')
    git('switch', '-q', '-c', 'elsewhere', 'dev')
    pushBranch(other, 'work')
    git('config', '--replace-all', 'remote.origin.fetch', refspec)
    const before = localState()

    await fetchGitRemotes(runner())

    expect(localState()).toEqual(before)
  })

  it('簽出的分支也被 refspec 指到時，仍拿得到遠端的新內容', async () => {
    const other = addRemote('origin')
    pushBranch(other, 'fresh')
    git('config', '--add', 'remote.origin.fetch', '+refs/heads/*:refs/heads/*')

    expect(await fetchGitRemotes(runner())).toEqual({ failures: [] })
    expect(git('for-each-ref', '--format=%(refname)', 'refs/remotes/origin/fresh')).toBe('refs/remotes/origin/fresh')
  })

  it('`fetch.recurseSubmodules` 開著時不連子模組一起拿', async () => {
    writeFileSync(env.GIT_CONFIG_GLOBAL!, '[protocol "file"]\n\tallow = always\n')
    const library = join(root, 'library')
    execFileSync('git', ['init', '-q', '-b', 'dev', library], { env })
    commit('one', undefined, library)
    git('submodule', '--quiet', 'add', library, 'lib')
    git('commit', '-q', '-m', 'submodule')
    addRemote('origin')
    commit('two', undefined, library)
    git('config', 'fetch.recurseSubmodules', 'true')
    git('config', 'submodule.recurse', 'true')
    const tracked = () => gitIn(join(repo, 'lib'), 'rev-parse', 'origin/dev')
    const before = tracked()

    expect(await fetchGitRemotes(runner())).toEqual({ failures: [] })
    expect(tracked()).toBe(before)
  })

  it('一個遠端失敗不影響另一個', async () => {
    git('remote', 'add', 'gitlab', join(root, 'nowhere.git'))
    pushBranch(addRemote('origin'), 'fresh')

    const { failures } = await fetchGitRemotes(runner())

    expect(failures).toEqual([{ remote: 'gitlab', output: expect.stringContaining('nowhere.git') }])
    expect(git('rev-parse', '--verify', 'origin/fresh')).toBeTruthy()
  })

  it('失敗讓 `FETCH_HEAD` 變成空的，時間視為不知道', async () => {
    addRemote('origin')
    await fetchGitRemotes(runner())
    git('remote', 'set-url', 'origin', join(root, 'nowhere.git'))

    await fetchGitRemotes(runner())

    expect(statSync(join(repo, '.git/FETCH_HEAD')).size).toBe(0)
    expect((await history()).fetchedAt).toBeNull()
  })

  it('逾時算失敗，每個遠端各有 60 秒，一個逾時不影響下一個', async () => {
    git('remote', 'add', 'gitlab', join(root, 'a.git'))
    pushBranch(addRemote('origin'), 'fresh')
    git('remote', 'add', 'upstream', join(root, 'b.git'))
    const spy = runner(args => args[0] === 'fetch' && !args.includes('origin') ? { kind: 'timed-out', stdout: '', stderr: '' } : undefined)

    const output = 'git did not finish within 60 seconds.'
    expect(await fetchGitRemotes(spy)).toEqual({ failures: [{ remote: 'gitlab', output }, { remote: 'upstream', output }] })
    expect(spy.calls.filter(call => call.args[0] === 'fetch').map(call => call.timeoutMs)).toEqual([60_000, 60_000, 60_000])
    expect(git('rev-parse', '--verify', 'origin/fresh')).toBeTruthy()
  })

  it('網址裡的帳號密碼遮住', async () => {
    git('remote', 'add', 'origin', 'http://jay:s3cret@127.0.0.1:1/x.git')

    const { failures } = await fetchGitRemotes(runner())

    expect(failures).toHaveLength(1)
    expect(JSON.stringify(failures)).not.toContain('s3cret')
  })

  it('git 原樣印出網址時，密碼也遮住', async () => {
    git('remote', 'add', 'origin', 'http://jay:s3/cret@127.0.0.1:1/x.git')

    const { failures } = await fetchGitRemotes(runner())

    expect(failures[0]!.output).toContain('***')
    expect(failures[0]!.output).not.toContain('cret')
  })

  it('沒有遠端時什麼都不做', async () => {
    expect(await fetchGitRemotes(runner())).toEqual({ failures: [] })
  })
})
