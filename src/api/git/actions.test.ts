import type { GitActionResult, GitMergeRequest, GitPushRequest, GitRepoState, GitRunner, GitRunOutcome } from './types'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mergeBranch, previewMerge, pushBranch } from './actions'
import { GIT_ENV, GIT_PUSH_TIMEOUT_MS } from './args'
import { readGitState } from './read'
import { describeGitPanel, pushDestination } from './rules'

let root: string
let repo: string
let env: Record<string, string>

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'specrun-git-actions-')))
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
  commit('base')
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: repo, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function commit(file: string, content = file) {
  writeFileSync(join(repo, file), `${content}\n`)
  git('add', '-A')
  git('commit', '-q', '-m', file)
}

function addRemote(name: string): string {
  const path = join(root, `${name}.git`)
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', path], { env })
  git('remote', 'add', name, path)
  return path
}

function hook(name: string, script: string, dir = join(repo, '.git')) {
  const path = join(dir, 'hooks', name)
  mkdirSync(join(dir, 'hooks'), { recursive: true })
  writeFileSync(path, `#!/bin/sh\n${script}\n`)
  chmodSync(path, 0o755)
}

type Override = (args: string[]) => GitRunOutcome | void

function runner(override: Override = () => {}): GitRunner & { calls: { args: string[], timeoutMs: number }[] } {
  const calls: { args: string[], timeoutMs: number }[] = []
  return {
    calls,
    async run(args, { timeoutMs }) {
      calls.push({ args, timeoutMs })
      const replaced = override(args)
      if (replaced)
        return replaced
      const { status, stdout, stderr } = spawnSync('git', args, { cwd: repo, env: { ...env, ...GIT_ENV }, encoding: 'utf8' })
      return { kind: 'exited', status: status!, stdout, stderr }
    },
    exists: async path => existsSync(path),
    readText: path => readFile(path, 'utf8'),
    stat: async () => null,
  }
}

async function state(rememberedTarget: string | null = null): Promise<GitRepoState> {
  const result = await readGitState(runner(), { rememberedTarget })
  if (result.kind !== 'ready')
    throw new Error(result.kind)
  return result.state
}

async function mergeRequest(target = 'dev', deleteBranch = true): Promise<GitMergeRequest> {
  const { branch, head, branches } = await state()
  return { branch: branch!, head: head!, target, targetSha: branches.find(each => each.name === target)!.sha, deleteBranch }
}

async function pushRequest(name: string): Promise<GitPushRequest> {
  const now = await state()
  return { branch: name, sha: now.branches.find(each => each.name === name)!.sha, destination: pushDestination(now, name)! }
}

async function push(git: GitRunner = runner()): Promise<GitActionResult> {
  const now = await state()
  return pushBranch(git, await pushRequest(now.branch!))
}

function failure(result: GitActionResult) {
  if (result.ok)
    throw new Error('expected a failure')
  return result.failure
}

function snapshot() {
  return {
    refs: git('for-each-ref', '--format=%(refname) %(objectname)'),
    head: git('symbolic-ref', 'HEAD'),
    status: git('status', '--porcelain', '-uall'),
    index: git('ls-files', '--stage'),
  }
}

describe('merge', () => {
  beforeEach(() => {
    git('switch', '-q', '-c', 'feat/x')
    commit('one')
    commit('two')
  })

  it('moves the target to the branch, switches to it and deletes the branch', async () => {
    const head = git('rev-parse', 'HEAD')

    expect(await mergeBranch(runner(), await mergeRequest())).toEqual({ ok: true })

    expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/dev')
    expect(git('for-each-ref', '--format=%(refname) %(objectname)')).toBe(`refs/heads/dev ${head}`)
    expect(git('log', '--merges', '--oneline')).toBe('')
    expect(git('log', '-g', '-1', '--format=%gs', 'dev')).toBe('merge feat/x: Fast-forward')
  })

  it('keeps the branch when it should not be deleted', async () => {
    expect(await mergeBranch(runner(), await mergeRequest('dev', false))).toEqual({ ok: true })

    expect(git('branch', '--format=%(refname:short)').split('\n')).toEqual(['dev', 'feat/x'])
  })

  it('keeps uncommitted and staged changes, down to the modification time', async () => {
    writeFileSync(join(repo, 'one'), 'staged\n')
    git('add', 'one')
    writeFileSync(join(repo, 'two'), 'not staged\n')
    writeFileSync(join(repo, 'new'), 'untracked\n')
    const files = () => ['base', 'one', 'two', 'new'].map((file) => {
      const { mtimeMs, ino } = statSync(join(repo, file))
      return { mtimeMs, ino, content: readFileSync(join(repo, file), 'utf8') }
    })
    const before = { files: files(), status: snapshot().status, index: snapshot().index }

    expect(await mergeBranch(runner(), await mergeRequest())).toEqual({ ok: true })

    expect({ files: files(), status: snapshot().status, index: snapshot().index }).toEqual(before)
    expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/dev')
  })

  it('merges into a branch that shares its name with a tag', async () => {
    git('tag', 'dev', 'HEAD~2')
    const head = git('rev-parse', 'HEAD')

    expect(await mergeBranch(runner(), await mergeRequest())).toEqual({ ok: true })

    expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/dev')
    expect(git('rev-parse', 'HEAD')).toBe(head)
  })

  it.each([
    ['the target', () => git('update-ref', 'refs/heads/dev', 'feat/x~1')],
    ['the branch', () => commit('three')],
    ['the checked out branch', () => git('switch', '-q', '-c', 'other')],
  ])('stops when %s changed after the dialog opened', async (_name, change) => {
    const request = await mergeRequest()
    change()
    const before = snapshot()

    expect(failure(await mergeBranch(runner(), request))).toMatchObject({ action: 'merge', reason: expect.stringContaining('changed') })

    expect(snapshot()).toEqual(before)
  })

  it('stops when the target moves between the check and the update', async () => {
    const request = await mergeRequest()
    let before = snapshot()
    const racing = runner((args) => {
      if (args[0] === 'update-ref') {
        git('update-ref', 'refs/heads/dev', 'feat/x~1')
        before = snapshot()
      }
    })

    expect(failure(await mergeBranch(racing, request)).reason).toContain('changed')

    expect(snapshot()).toEqual(before)
  })

  it('stops when the target is open in another worktree', async () => {
    git('worktree', 'add', '-q', join(root, 'other'), 'dev')
    const request = await mergeRequest()
    const before = snapshot()

    expect(failure(await mergeBranch(runner(), request)).reason).toBe(`dev is open in another folder: ${join(root, 'other')}`)

    expect(snapshot()).toEqual(before)
  })

  it('stops while a merge is in progress', async () => {
    const request = await mergeRequest()
    writeFileSync(join(repo, '.git/MERGE_HEAD'), `${request.targetSha}\n`)
    const before = snapshot()

    expect(failure(await mergeBranch(runner(), request)).reason).toContain('Merge in progress')

    expect(snapshot()).toEqual(before)
  })

  it('merges a pushed branch and leaves the remote alone', async () => {
    const origin = addRemote('origin')
    git('push', '-q', '-u', 'origin', 'feat/x')
    const head = git('rev-parse', 'HEAD')
    const remoteRefs = () => execFileSync('git', ['for-each-ref'], { cwd: origin, env, encoding: 'utf8' })
    const before = remoteRefs()

    expect(await mergeBranch(runner(), await mergeRequest())).toEqual({ ok: true })

    expect(git('for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads')).toBe(`refs/heads/dev ${head}`)
    expect(remoteRefs()).toBe(before)
  })

  it('counts as merged when only post-checkout fails', async () => {
    hook('post-checkout', 'exit 1')

    expect(await mergeBranch(runner(), await mergeRequest())).toEqual({ ok: true })

    expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/dev')
    expect(git('branch', '--format=%(refname:short)')).toBe('dev')
  })

  it('moves the target back when switching fails, and merges elsewhere afterwards', async () => {
    const request = await mergeRequest()
    git('branch', 'feat/y', 'dev')
    const before = snapshot()
    writeFileSync(join(repo, '.git/index.lock'), '')

    const result = failure(await mergeBranch(runner(), { ...request, target: 'feat/y' }))

    rmSync(join(repo, '.git/index.lock'))
    expect(result).toMatchObject({ action: 'merge', reason: expect.stringContaining('index.lock') })
    expect(snapshot()).toEqual(before)

    expect(await mergeBranch(runner(), request)).toEqual({ ok: true })
    expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/dev')
  })

  it('leaves the target alone when it cannot tell which branch is checked out', async () => {
    let switched = false
    const blind = runner((args) => {
      if (args[0] === 'switch') {
        switched = true
        return { kind: 'timed-out', stdout: '', stderr: '' }
      }
      if (switched && args.includes('symbolic-ref'))
        return { kind: 'failed', message: 'x' }
    })

    const result = failure(await mergeBranch(blind, await mergeRequest()))

    expect(result.reason).toContain('Could not check')
    expect(git('rev-parse', 'dev')).toBe(git('rev-parse', 'feat/x'))
  })

  it('keeps the merge when only deleting the branch fails', async () => {
    const request = await mergeRequest()
    writeFileSync(join(repo, '.git/refs/heads/feat/x.lock'), '')

    const result = failure(await mergeBranch(runner(), request))

    expect(result).toMatchObject({ action: 'delete-branch', reason: 'feat/x is merged into dev. Only deleting it failed.' })
    expect(result.output).toContain('feat/x')
    expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/dev')
    expect(git('rev-parse', 'dev')).toBe(request.head)
    expect(git('rev-parse', 'feat/x')).toBe(request.head)
  })

  it('does not delete a branch that got another commit during the merge', async () => {
    let switched = false
    let added = false
    const racing = runner((args) => {
      switched ||= args[0] === 'switch'
      if (switched && !added && args.includes('refs/heads/feat/x')) {
        added = true
        git('update-ref', 'refs/heads/feat/x', git('commit-tree', 'feat/x^{tree}', '-p', 'feat/x', '-m', 'three'))
      }
    })

    expect(failure(await mergeBranch(racing, await mergeRequest()))).toMatchObject({ action: 'delete-branch' })

    expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/dev')
    expect(git('log', '-1', '--format=%s', 'feat/x')).toBe('three')
  })

  it('moves the target back when the branch gets a commit before switching, and keeps its files', async () => {
    const request = await mergeRequest()
    let added = false
    const racing = runner((args) => {
      if (args[0] === 'update-ref' && !added) {
        added = true
        commit('three')
      }
    })

    expect(failure(await mergeBranch(racing, request))).toMatchObject({ action: 'merge', reason: expect.stringContaining('changed') })

    expect(git('rev-parse', 'dev')).toBe(request.targetSha)
    expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/feat/x')
    expect(readFileSync(join(repo, 'three'), 'utf8')).toBe('three\n')
  })

  it.each(['symbolic-ref', 'rev-parse'])('moves the target back when %s times out before switching', async (command) => {
    const request = await mergeRequest()
    const before = snapshot()
    let moved = false
    const slow = runner((args) => {
      if (args[0] === 'update-ref')
        moved = true
      else if (moved && args[1] === command)
        return { kind: 'timed-out', stdout: '', stderr: '' }
    })

    expect(failure(await mergeBranch(slow, request))).toMatchObject({ action: 'merge', reason: 'It did not finish within 15 seconds.' })

    expect(snapshot()).toEqual(before)
    expect(slow.calls.some(({ args }) => args[0] === 'switch')).toBe(false)
  })
})

describe('pushed without an upstream', () => {
  const view = async () => describeGitPanel({ kind: 'ready', state: await state() })
  const remoteHead = (path: string, ref: string) => execFileSync('git', ['rev-parse', ref], { cwd: path, env, encoding: 'utf8' }).trim()

  beforeEach(() => {
    git('switch', '-q', '-c', 'feat/x')
    commit('one')
  })

  it('counts as pushed, and Push once ahead remembers the upstream', async () => {
    const origin = addRemote('origin')
    git('push', '-q', 'origin', 'feat/x')

    expect(await view()).toMatchObject({ statusLines: ['Everything is committed and pushed'], actions: ['merge'] })

    commit('two')
    expect(await view()).toMatchObject({ statusLines: ['1 committed'], actions: ['merge', 'push'] })
    expect(pushDestination(await state())).toEqual({ remote: 'origin', branch: 'feat/x', setUpstream: true })

    expect(await push()).toEqual({ ok: true })
    expect(remoteHead(origin, 'feat/x')).toBe(git('rev-parse', 'feat/x'))
    expect(git('rev-parse', '--abbrev-ref', 'feat/x@{upstream}')).toBe('origin/feat/x')
  })

  it('still offers Push when both sides have new commits', async () => {
    addRemote('origin')
    commit('theirs')
    git('push', '-q', 'origin', 'feat/x')
    git('reset', '-q', '--hard', 'HEAD~1')
    commit('ours')

    expect(await view()).toMatchObject({ statusLines: ['1 committed', '1 new commit on origin/feat/x'], actions: ['merge', 'push'] })
  })

  it('counts as pushed when the upstream is gone but another remote has the branch', async () => {
    addRemote('origin')
    addRemote('team')
    git('push', '-q', '-u', 'team', 'feat/x')
    git('push', '-q', 'team', '--delete', 'feat/x')
    git('push', '-q', 'origin', 'feat/x')
    commit('two')

    expect((await state()).branches.find(each => each.name === 'feat/x')!.upstream).toMatchObject({ remote: 'team', gone: true })
    expect(await view()).toMatchObject({ actions: ['merge', 'push'] })
    expect(pushDestination(await state())).toEqual({ remote: 'origin', branch: 'feat/x', setUpstream: true })
  })

  it('takes origin first when several remotes have the branch', async () => {
    const team = addRemote('a-team')
    const origin = addRemote('origin')
    git('push', '-q', 'a-team', 'feat/x')
    git('push', '-q', 'origin', 'feat/x')
    commit('two')
    const before = remoteHead(team, 'feat/x')

    expect(await push()).toEqual({ ok: true })

    expect(remoteHead(origin, 'feat/x')).toBe(git('rev-parse', 'feat/x'))
    expect(remoteHead(team, 'feat/x')).toBe(before)
  })
})

describe('feat/x mapped to origin/dev', () => {
  let origin: string
  const view = async () => describeGitPanel({ kind: 'ready', state: await state() })
  const remoteDev = () => execFileSync('git', ['rev-parse', 'dev'], { cwd: origin, env, encoding: 'utf8' }).trim()

  beforeEach(() => {
    origin = addRemote('origin')
    git('push', '-q', 'origin', 'dev')
    git('switch', '-q', '-c', 'feat/x', '--track', 'origin/dev')
    commit('one')
  })

  it('is not pushed when the local dev has no upstream', async () => {
    const before = remoteDev()

    expect(await view()).toMatchObject({ actions: ['merge', 'push'] })
    const forced = await pushBranch(runner(), { branch: 'feat/x', sha: git('rev-parse', 'feat/x'), destination: { remote: 'origin', branch: 'dev', setUpstream: false } })

    expect(forced.ok).toBe(false)
    expect(remoteDev()).toBe(before)
  })

  it.each([
    ['the local dev follows another remote', () => {
      addRemote('team')
      git('push', '-q', 'team', 'dev')
      git('fetch', '-q', 'team')
      git('branch', '-q', '--set-upstream-to=team/dev', 'dev')
    }],
    ['there is no local dev', () => git('branch', '-q', '-D', 'dev')],
  ])('counts as pushed when %s', async (_name, arrange) => {
    arrange()

    expect(await view()).toMatchObject({
      statusLines: ['1 committed', 'Pushes to origin/dev'],
    })
    expect(pushDestination(await state())).toEqual({ remote: 'origin', branch: 'dev', setUpstream: false })
  })
})

describe('several commits picked, the first conflict ended with git commit', () => {
  it.each([
    ['cherry-pick', 'Cherry-pick'],
    ['revert', 'Revert'],
  ])('still shows %s in progress, with no Merge or Push', async (operation, label) => {
    addRemote('origin')
    commit('f', 'start')
    git('push', '-q', '-u', 'origin', 'dev')
    if (operation === 'cherry-pick') {
      git('switch', '-q', '-c', 'other')
      commit('f', 'theirs')
      commit('g')
      git('switch', '-q', 'dev')
      commit('f', 'ours')
    }
    else {
      commit('f', 'first')
      commit('g')
      commit('f', 'second')
    }
    const picked = operation === 'cherry-pick' ? ['other~1', 'other'] : ['--no-edit', 'HEAD~2', 'HEAD~1']
    expect(spawnSync('git', [operation, ...picked], { cwd: repo, env }).status).not.toBe(0)
    writeFileSync(join(repo, 'f'), 'resolved\n')
    git('add', 'f')
    git('commit', '-q', '-m', 'resolved')
    expect(existsSync(join(repo, '.git/CHERRY_PICK_HEAD')) || existsSync(join(repo, '.git/REVERT_HEAD'))).toBe(false)

    const now = await state()

    expect(describeGitPanel({ kind: 'ready', state: now })).toMatchObject({
      statusLines: [`${label} in progress`, 'No conflicts left'],
      actions: [],
      blocked: true,
    })
    const before = snapshot()
    expect(failure(await push()).reason).toBe(`${label} in progress  ·  No conflicts left`)
    expect(failure(await mergeBranch(runner(), { branch: 'dev', head: now.head!, target: 'other', targetSha: 'x', deleteBranch: false })).reason).toContain(`${label} in progress`)
    expect(snapshot()).toEqual(before)
  })
})

describe('push', () => {
  let origin: string
  const remoteRefs = (path = origin) => execFileSync('git', ['for-each-ref', '--format=%(refname) %(objectname)'], { cwd: path, env, encoding: 'utf8' }).trim()

  beforeEach(() => {
    origin = addRemote('origin')
  })

  it('pushes only the current branch to its own upstream', async () => {
    git('push', '-q', '-u', 'origin', 'dev:team/dev')
    git('branch', 'other')
    git('config', 'push.default', 'matching')
    git('config', 'push.followTags', 'true')
    commit('one')
    git('tag', '-a', '-m', 'v1', 'v1')

    expect(await push()).toEqual({ ok: true })

    expect(remoteRefs()).toBe(`refs/heads/team/dev ${git('rev-parse', 'dev')}`)
    expect((await state()).branches.find(each => each.name === 'dev')!.upstream).toMatchObject({ branch: 'team/dev', ahead: 0 })
  })

  it('pushes a new branch to origin, not the first remote, and remembers it', async () => {
    const team = addRemote('a-team')

    expect(await push()).toEqual({ ok: true })

    expect(remoteRefs()).toBe(`refs/heads/dev ${git('rev-parse', 'dev')}`)
    expect(remoteRefs(team)).toBe('')
    expect((await state()).branches[0]!.upstream).toMatchObject({ remote: 'origin', branch: 'dev' })
  })

  it('pushes a new branch to the first remote when there is no origin', async () => {
    git('remote', 'rename', 'origin', 'team')

    expect(await push()).toEqual({ ok: true })

    expect(remoteRefs()).toBe(`refs/heads/dev ${git('rev-parse', 'dev')}`)
  })

  it('leaves both sides alone when the remote has new commits', async () => {
    git('push', '-q', '-u', 'origin', 'dev')
    execFileSync('git', ['clone', '-q', '-b', 'dev', origin, join(root, 'clone')], { env, stdio: 'ignore' })
    execFileSync('git', ['commit', '-q', '--allow-empty', '-m', 'theirs'], { cwd: join(root, 'clone'), env })
    execFileSync('git', ['push', '-q'], { cwd: join(root, 'clone'), env })
    commit('ours')
    const before = { local: snapshot(), remote: remoteRefs() }

    const result = failure(await push())

    expect(result).toMatchObject({
      action: 'push',
      reason: 'The remote has new commits.',
      cause: 'remote-ahead',
      destination: { remote: 'origin', branch: 'dev', setUpstream: false },
    })
    expect(result.output).toContain('fetch first')
    expect({ local: snapshot(), remote: remoteRefs() }).toEqual(before)
  })

  it('tells the reason when the system language is Chinese', async () => {
    Object.assign(env, { LANG: 'zh_TW.UTF-8', LC_ALL: 'zh_TW.UTF-8', LC_MESSAGES: 'zh_TW.UTF-8', LANGUAGE: 'zh_TW' })
    git('remote', 'set-url', 'origin', 'http://user:secret@127.0.0.1:1/x.git')

    const result = failure(await push())

    expect(result.reason).toBe('Could not reach origin.')
    expect(result.cause).toBeUndefined()
    expect(JSON.stringify(result)).not.toContain('secret')
  })

  it('reports what a hook printed, with credentials hidden from the reason too', async () => {
    hook('pre-push', 'echo "error: check failed for https://user:p@ss@example.com/x.git" >&2; exit 1')

    const result = failure(await push())

    expect(result.reason).toBe('check failed for https://***@example.com/x.git')
    expect(result.output).toContain('check failed')
    expect(remoteRefs()).toBe('')
  })

  it.each([
    'Test timed out in 5000ms.',
    './scripts/check.sh: Permission denied',
    'Error: Permission denied (os error 13)',
  ])('does not blame the remote when pre-push prints %j', async (line) => {
    hook('pre-push', `echo '${line}' >&2; exit 1`)

    const result = failure(await push())

    expect(result.output).toContain(line)
    expect(result.cause).toBeUndefined()
    expect(result.reason).not.toMatch(/Could not (?:reach|sign in)/)
    expect(result.reason).not.toContain('did not finish')
  })

  it.each([
    ['fatal: unable to access \'https://example.com/x.git/\': Could not resolve host: example.com', 'Could not reach origin.'],
    ['fatal: unable to access \'https://example.com/x.git/\': Could not resolve proxy: proxy.local', 'Could not reach origin.'],
    ['fatal: unable to access \'https://example.com/x.git/\': Failed to connect to example.com port 443 after 3 ms: Couldn\'t connect to server', 'Could not reach origin.'],
    ['fatal: unable to access \'https://example.com/x.git/\': Resolving timed out after 3000 milliseconds', 'Could not reach origin.'],
    ['error: RPC failed; curl 28 Operation too slow. Less than 1000 bytes/sec transferred the last 10 seconds', 'Could not reach origin.'],
    ['error: RPC failed; curl 7 Failed to connect', 'Could not reach origin.'],
    ['ssh: connect to host github.com port 22: Connection refused', 'Could not reach origin.'],
    ['Connection timed out during banner exchange', 'Could not reach origin.'],
    ['Connection to 10.0.0.1 port 22 timed out', 'Could not reach origin.'],
    ['fatal: unable to connect to github.com:\ngithub.com[0]: 10.0.0.1: errno=Connection refused', 'Could not reach origin.'],
    ['git@host: Permission denied, please try again.', 'Could not sign in to origin.'],
    ['fatal: could not read Password for \'https://u@github.com\': terminal prompts disabled', 'Could not sign in to origin.'],
  ])('recognizes what git, ssh and curl print: %j', async (stderr, reason) => {
    const failing = runner(args => args[0] === 'push' ? { kind: 'exited', status: 128, stdout: '', stderr } : undefined)

    expect(failure(await push(failing)).reason).toBe(reason)
  })

  it.each([
    ['git@github.com: Permission denied (publickey).\nfatal: Could not read from remote repository.', 'Could not sign in to origin.'],
    ['fatal: could not read Username for \'https://github.com\': terminal prompts disabled', 'Could not sign in to origin.'],
    ['fatal: Authentication failed for \'https://github.com/x/y.git/\'', 'Could not sign in to origin.'],
    ['ssh: Could not resolve hostname github.com: nodename nor servname provided, or not known\nfatal: Could not read from remote repository.', 'Could not reach origin.'],
    ['ssh: connect to host github.com port 22: Operation timed out', 'Could not reach origin.'],
    ['fatal: something else', 'something else'],
    ['no prefix at all', 'git reported an error.'],
  ])('explains %j', async (stderr, reason) => {
    const failing = runner(args => args[0] === 'push' ? { kind: 'exited', status: 128, stdout: '', stderr } : undefined)

    const result = failure(await push(failing))

    expect(result.reason).toBe(reason)
    expect(result.cause).toBeUndefined()
  })

  it('gives up after five minutes', async () => {
    const slow = runner(args => args[0] === 'push' ? { kind: 'timed-out', stdout: '', stderr: '' } : undefined)

    expect(failure(await push(slow)).reason).toBe('It did not finish within 5 minutes.')
    expect(slow.calls.at(-1)!.timeoutMs).toBe(GIT_PUSH_TIMEOUT_MS)
    expect(GIT_PUSH_TIMEOUT_MS).toBe(300_000)
  })

  it('refuses a destination that changed', async () => {
    git('push', '-q', '-u', 'origin', 'dev')

    expect(failure(await pushBranch(runner(), { branch: 'dev', sha: git('rev-parse', 'dev'), destination: { remote: 'origin', branch: 'dev', setUpstream: true } })).reason).toContain('changed')
  })

  it('pushes a branch that has a merge target, under its own name', async () => {
    git('push', '-q', '-u', 'origin', 'dev')
    git('remote', 'set-head', 'origin', 'dev')
    git('switch', '-q', '-c', 'feat/x')
    commit('one')
    expect((await state()).mergeTarget).toBe('dev')

    expect(await push()).toEqual({ ok: true })

    expect(remoteRefs().split('\n')).toEqual([
      `refs/heads/dev ${git('rev-parse', 'dev')}`,
      `refs/heads/feat/x ${git('rev-parse', 'feat/x')}`,
    ])
  })
})

describe('read state', () => {
  it('compares every other branch only on request', async () => {
    git('branch', 'main')
    git('switch', '-q', '-c', 'feat/x')
    commit('one')
    const compared = async (rememberedTarget: string | null, compareAll = false) => {
      const result = await readGitState(runner(), { compareAll, rememberedTarget })
      if (result.kind !== 'ready')
        throw new Error(result.kind)
      return result.state.branches.filter(each => each.comparison).map(each => each.name)
    }

    expect(await compared('main')).toEqual([])
    expect(await compared('feat/x')).toEqual([])
    expect(await compared(null)).toEqual([])
    expect(await compared(null, true)).toEqual(['dev', 'main'])
  })

  it('only hands git the remembered name when it is a local branch', async () => {
    git('switch', '-q', '-c', 'feat/x')
    const reading = runner()

    for (const rememberedTarget of ['--output=x', 'dev...feat/x', 'refs/heads/dev', 'gone'])
      expect(await readGitState(reading, { rememberedTarget })).toMatchObject({ kind: 'ready', state: { mergeTarget: null } })

    expect(reading.calls.filter(({ args }) => /output|gone|\.\.\./.test(args.join(' ')))).toEqual([])
  })

  it('takes the default branch of origin first when nothing is remembered', async () => {
    git('branch', 'main')
    git('branch', 'trunk')
    for (const [name, branch] of [['a-team', 'trunk'], ['origin', 'main']] as const) {
      addRemote(name)
      git('push', '-q', name, branch)
      git('remote', 'set-head', name, branch)
    }

    expect((await state()).mergeTarget).toBe('main')
    expect((await state('dev')).mergeTarget).toBe('dev')
    expect((await state('gone')).mergeTarget).toBe('main')
    git('branch', '-q', '-D', 'main')
    expect((await state()).mergeTarget).toBe('trunk')
  })

  it('names the branch that is being rebased', async () => {
    git('switch', '-q', '-c', 'feat/x')
    commit('base', 'mine')
    git('switch', '-q', 'dev')
    commit('base', 'theirs')
    spawnSync('git', ['rebase', 'dev', 'feat/x'], { cwd: repo, env })

    expect(await state()).toMatchObject({ branch: null, operation: 'rebase', operationBranch: 'feat/x', conflicts: ['base'] })
  })

  it('tells apart no repository, no commits, a detached HEAD, no git and other failures', async () => {
    git('checkout', '-q', '--detach')
    expect(await state()).toMatchObject({ branch: null, head: git('rev-parse', 'HEAD') })

    rmSync(join(repo, '.git'), { recursive: true })
    expect(await readGitState(runner())).toEqual({ kind: 'not-a-repo' })

    git('init', '-q', '-b', 'main')
    expect(await state()).toMatchObject({ branch: 'main', head: null, branches: [] })

    expect(await readGitState(runner(() => ({ kind: 'not-installed' })))).toEqual({ kind: 'not-installed' })
    const dubious = 'fatal: detected dubious ownership in repository at \'/x\''
    expect(await readGitState(runner(() => ({ kind: 'exited', status: 128, stdout: '', stderr: dubious })))).toEqual({ kind: 'read-failed', output: dubious })
  })
})

describe('spec scenarios on a real repository', () => {
  const remoteHead = (path: string, ref: string) => execFileSync('git', ['rev-parse', ref], { cwd: path, env, encoding: 'utf8' }).trim()

  it('offers Push after merging, and pushing leaves nothing to do', async () => {
    const origin = addRemote('origin')
    git('push', '-q', '-u', 'origin', 'dev')
    git('switch', '-q', '-c', 'feat/x')
    commit('one')
    commit('two')

    expect(await mergeBranch(runner(), await mergeRequest())).toEqual({ ok: true })
    expect(describeGitPanel({ kind: 'ready', state: await state() })).toMatchObject({ title: 'dev', statusLines: ['2 committed'], actions: ['push'] })

    expect(await push()).toEqual({ ok: true })
    expect(remoteHead(origin, 'dev')).toBe(git('rev-parse', 'dev'))
    expect(describeGitPanel({ kind: 'ready', state: await state() })).toMatchObject({ statusLines: ['Everything is committed and pushed'], actions: [] })
  })

  it('never pushes feat/x onto origin/dev when git mapped it there', async () => {
    const origin = addRemote('origin')
    git('push', '-q', '-u', 'origin', 'dev')
    git('switch', '-q', '-c', 'feat/x', '--track', 'origin/dev')
    commit('one')
    const before = remoteHead(origin, 'dev')

    expect(describeGitPanel({ kind: 'ready', state: await state() }).actions).toEqual(['merge', 'push'])
    const forced = await pushBranch(runner(), { branch: 'feat/x', sha: git('rev-parse', 'feat/x'), destination: { remote: 'origin', branch: 'dev', setUpstream: false } })

    expect(forced.ok).toBe(false)
    expect(remoteHead(origin, 'dev')).toBe(before)
  })

  it('merges into a mainline called trunk without a remote, then has nothing left to do on it', async () => {
    git('branch', '-m', 'dev', 'trunk')
    git('switch', '-q', '-c', 'feat/x')
    commit('one')
    expect(describeGitPanel({ kind: 'ready', state: await state() })).toMatchObject({ actions: ['merge'] })

    expect(await mergeBranch(runner(), await mergeRequest('trunk'))).toEqual({ ok: true })

    expect(describeGitPanel({ kind: 'ready', state: await state('trunk') })).toMatchObject({ title: 'trunk', statusLines: ['Everything is committed'], actions: [], blocked: false })
  })

  it.each([
    ['merge', 'Merge'],
    ['cherry-pick', 'Cherry-pick'],
    ['revert', 'Revert'],
  ] as const)('reads a conflicted %s, and neither merges nor pushes during it', async (operation, label) => {
    const origin = addRemote('origin')
    commit('檔 案', 'start')
    git('push', '-q', '-u', 'origin', 'dev')
    git('switch', '-q', '-c', 'other')
    commit('檔 案', 'theirs')
    git('switch', '-q', 'dev')
    commit('檔 案', 'ours')
    if (operation === 'revert')
      commit('檔 案', 'newer')
    const args = { 'merge': ['merge', 'other'], 'cherry-pick': ['cherry-pick', 'other'], 'revert': ['revert', '--no-edit', 'HEAD~1'] }[operation]
    expect(spawnSync('git', args, { cwd: repo, env }).status).not.toBe(0)

    const now = await state()
    expect(now).toMatchObject({ operation, conflicts: ['檔 案'] })
    expect(describeGitPanel({ kind: 'ready', state: now })).toMatchObject({
      statusLines: [`${label} in progress`, '1 file with conflicts'],
      actions: [],
      blocked: true,
    })

    const before = { local: snapshot(), remote: remoteHead(origin, 'dev') }
    expect(failure(await push()).reason).toContain(`${label} in progress`)
    expect(failure(await mergeBranch(runner(), await mergeRequest('other'))).reason).toContain(`${label} in progress`)
    expect({ local: snapshot(), remote: remoteHead(origin, 'dev') }).toEqual(before)
  })

  it('reads without rewriting the index, moving refs or contacting a remote', async () => {
    addRemote('origin')
    git('push', '-q', '-u', 'origin', 'dev')
    git('remote', 'set-url', 'origin', join(root, 'does-not-exist.git'))
    git('switch', '-q', '-c', 'feat/x')
    commit('one')
    // 內容不變、修改時間變了：沒有 `--no-optional-locks` 的 `status` 會重寫 index
    utimesSync(join(repo, 'one'), new Date(2000, 0, 1), new Date(2000, 0, 1))
    const index = () => ({ bytes: readFileSync(join(repo, '.git/index')).toString('base64'), mtime: statSync(join(repo, '.git/index')).mtimeMs })
    const refs = () => git('for-each-ref', '--format=%(refname) %(objectname)')
    const before = { index: index(), refs: refs() }
    const reading = runner()

    expect(await readGitState(reading, { compareAll: true })).toMatchObject({ kind: 'ready' })

    expect({ index: index(), refs: refs() }).toEqual(before)
    expect(existsSync(join(repo, '.git/FETCH_HEAD'))).toBe(false)
    const commands = reading.calls.map(({ args }) => args.find(each => !each.startsWith('-')))
    expect(commands.filter(each => ['fetch', 'pull', 'ls-remote', 'push'].includes(each!))).toEqual([])
  })
})

describe('partial clone', () => {
  const lines = (from: number) => Array.from({ length: 40 }, (_, i) => `line ${from + i}`).join('\n')

  beforeEach(() => {
    commit('a', lines(0))
    git('mv', 'a', 'b')
    writeFileSync(join(repo, 'b'), `${lines(0)}\nmore\n`)
    git('add', '-A')
    git('commit', '-q', '-m', 'rename and edit')
    git('config', 'uploadpack.allowFilter', 'true')
    const source = repo
    repo = join(root, 'partial')
    execFileSync('git', ['clone', '-q', '--filter=blob:none', `file://${source}`, repo], { env, stdio: 'ignore' })
  })

  const missing = () => git('rev-list', '--objects', '--all', '--missing=print').split('\n').filter(line => line.startsWith('?')).length

  it('fetches nothing while reading a staged rename of a missing file', async () => {
    git('reset', '-q', '--soft', 'HEAD~1')
    const before = missing()
    expect(before).toBeGreaterThan(0)

    const now = await state()

    expect(missing()).toBe(before)
    expect(now.uncommittedCount).toBe(2)
  })

  it.each(['false', 'copies', 'true'])('counts a plain rename as one file when status.renames is %s', async (setting) => {
    git('config', 'status.renames', setting)
    git('mv', 'b', 'c')
    const before = missing()

    expect((await state()).uncommittedCount).toBe(1)
    expect(missing()).toBe(before)
  })
})

describe('merge when the target has commits of its own', () => {
  const OVERLAP = 'Your uncommitted changes overlap with files from dev. Commit them first, then try again.'
  const log = (format: string, ref: string) => git('log', '-1', `--format=${format}`, ref)
  const content = (file: string) => readFileSync(join(repo, file), 'utf8')
  const everything = () => ({ ...snapshot(), diff: git('diff'), one: content('one'), base: content('base') })

  beforeEach(() => {
    git('switch', '-q', '-c', 'feat/x')
    commit('one')
    commit('two')
    git('switch', '-q', 'dev')
    commit('base', 'changed on dev')
    git('switch', '-q', 'feat/x')
  })

  function conflict() {
    commit('base', 'changed on feat/x')
    commit('檔 案', 'ours')
    git('switch', '-q', 'dev')
    commit('檔 案', 'theirs')
    git('switch', '-q', 'feat/x')
  }

  function unrelated() {
    git('update-ref', 'refs/heads/dev', git('commit-tree', 'dev^{tree}', '-m', 'orphan'))
  }

  it('adds one merge commit on the target and switches to it', async () => {
    const request = await mergeRequest()
    const commits = git('rev-list', 'feat/x', 'dev').split('\n')

    expect(await mergeBranch(runner(), request)).toEqual({ ok: true })

    expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/dev')
    expect(log('%P', 'dev')).toBe(`${request.targetSha} ${request.head}`)
    expect(log('%B', 'dev')).toBe('Merge branch \'feat/x\' into dev')
    expect(git('log', '-g', '-1', '--format=%gs', 'dev')).toBe('merge feat/x: Merge made by the \'ort\' strategy.')
    expect([content('base'), content('one'), content('two')]).toEqual(['changed on dev\n', 'one\n', 'two\n'])
    expect(git('rev-list', 'dev').split('\n').slice(1).sort()).toEqual([...commits].sort())
    expect(git('status', '--porcelain')).toBe('')
    expect(git('branch', '--format=%(refname:short)')).toBe('dev')
  })

  it('keeps the branch when it should not be deleted', async () => {
    expect(await mergeBranch(runner(), await mergeRequest('dev', false))).toEqual({ ok: true })

    expect(git('branch', '--format=%(refname:short)').split('\n')).toEqual(['dev', 'feat/x'])
  })

  it('keeps staged and unstaged changes that do not overlap', async () => {
    writeFileSync(join(repo, 'one'), 'staged\n')
    git('add', 'one')
    writeFileSync(join(repo, 'two'), 'not staged\n')
    const before = { status: snapshot().status, one: content('one'), two: content('two') }

    expect(await mergeBranch(runner(), await mergeRequest())).toEqual({ ok: true })

    expect({ status: snapshot().status, one: content('one'), two: content('two') }).toEqual(before)
    expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/dev')
    expect(content('base')).toBe('changed on dev\n')
  })

  it.each([
    ['an unstaged change', () => writeFileSync(join(repo, 'base'), 'mine\n')],
    ['a staged change', () => {
      writeFileSync(join(repo, 'base'), 'mine\n')
      git('add', 'base')
    }],
  ])('moves the target back when %s overlaps with it', async (_name, arrange) => {
    arrange()
    const request = await mergeRequest()
    const before = everything()

    const result = failure(await mergeBranch(runner(), request))

    expect(result).toMatchObject({ action: 'merge', reason: OVERLAP })
    expect(result.output).toContain('would be overwritten by checkout')
    expect(everything()).toEqual(before)
  })

  it.each([
    ['there are conflicts', conflict, 'dev and feat/x have conflicts.'],
    ['the branches share no commit', unrelated, 'Could not check dev for conflicts.'],
  ])('changes nothing when %s', async (_name, arrange, reason) => {
    arrange()
    const request = await mergeRequest()
    const before = everything()
    const git_ = runner()

    expect(failure(await mergeBranch(git_, request))).toMatchObject({ action: 'merge', reason })

    expect(everything()).toEqual(before)
    expect(git_.calls.some(({ args }) => args.includes('commit-tree') || args[0] === 'update-ref')).toBe(false)
  })

  it('refuses to add an empty merge commit when the target already has the branch', async () => {
    git('update-ref', 'refs/heads/dev', git('commit-tree', 'feat/x^{tree}', '-p', 'feat/x', '-m', 'ahead'))
    const request = await mergeRequest()
    const before = snapshot()

    expect(failure(await mergeBranch(runner(), request)).reason).toBe('dev already has everything on this branch.')

    expect(snapshot()).toEqual(before)
  })

  it('changes nothing when git has no identity to commit with', async () => {
    git('config', 'user.useConfigOnly', 'true')
    for (const name of ['GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL'])
      delete env[name]
    const request = await mergeRequest()
    const before = everything()

    const result = failure(await mergeBranch(runner(), request))

    expect(result.action).toBe('merge')
    expect(result.output).toContain('identity unknown')
    expect(everything()).toEqual(before)
  })

  it.each([
    ['dev', 'update-ref'],
    ['feat/x', 'switch'],
  ])('does not merge when %s gets a commit while merging', async (name) => {
    const request = await mergeRequest()
    let added = ''
    const racing = runner((args) => {
      if (args[0] !== 'update-ref' || added)
        return
      added = git('commit-tree', `${name}^{tree}`, '-p', name, '-m', 'late')
      git('update-ref', `refs/heads/${name}`, added)
    })

    expect(failure(await mergeBranch(racing, request)).reason).toContain('changed')

    expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/feat/x')
    expect(git('rev-parse', 'dev')).toBe(name === 'dev' ? added : request.targetSha)
  })

  it('says where the target ended up when it cannot be moved back', async () => {
    const request = await mergeRequest()
    let updates = 0
    const stuck = runner((args) => {
      if (args[0] === 'switch' || (args[0] === 'update-ref' && ++updates === 2))
        return { kind: 'exited', status: 1, stdout: '', stderr: 'error: nope' }
    })

    const result = failure(await mergeBranch(stuck, request))

    expect(result.reason).toBe(`dev was moved to ${git('rev-parse', 'dev').slice(0, 7)} and could not be moved back.`)
    expect(git('rev-parse', 'dev')).not.toBe(request.head)
  })

  const NOT_IN_GIT = 'dev would overwrite or remove files here that are not in git. Move them first, then try again.'

  function onDev(change: () => void) {
    git('switch', '-q', 'dev')
    change()
    git('add', '-A', '-f')
    git('commit', '-q', '-m', 'more on dev')
    git('switch', '-q', 'feat/x')
  }

  function write(file: string, text: string) {
    mkdirSync(join(repo, file, '..'), { recursive: true })
    writeFileSync(join(repo, file), text)
  }

  function ignore(pattern: string) {
    writeFileSync(join(repo, '.git/info/exclude'), `${pattern}\n`)
  }

  it.each<[string, string, () => void]>([
    ['an untracked file', 'new', () => {
      onDev(() => write('new', 'from dev\n'))
      write('new', 'mine\n')
    }],
    ['an ignored file', '.env', () => {
      ignore('.env')
      onDev(() => write('.env', 'DEV\n'))
      write('.env', 'MINE\n')
    }],
    ['an untracked file in a folder the target replaces with a file', 'out/mine', () => {
      onDev(() => write('out', 'file\n'))
      write('out/mine', 'mine\n')
    }],
    ['an ignored file in a folder the target replaces with a file', 'out/my.log', () => {
      ignore('*.log')
      onDev(() => write('out', 'file\n'))
      write('out/my.log', 'mine\n')
    }],
    ['a file taken out of git but kept, which the target deleted', 'base', () => {
      onDev(() => rmSync(join(repo, 'base')))
      git('rm', '-q', '--cached', 'base')
    }],
  ])('does not touch %s', async (_name, file, arrange) => {
    arrange()
    const mine = content(file)
    const request = await mergeRequest()
    const before = everything()

    const result = failure(await mergeBranch(runner(), request))

    expect(result).toMatchObject({ action: 'merge', reason: NOT_IN_GIT })
    expect(result.output).toContain(file.split('/')[0])
    expect(content(file)).toBe(mine)
    expect(everything()).toEqual(before)
  })

  it('asks to commit first when both kinds of files are in the way', async () => {
    onDev(() => write('new', 'from dev\n'))
    write('new', 'mine\n')
    write('base', 'mine\n')

    expect(failure(await mergeBranch(runner(), await mergeRequest())).reason).toBe(OVERLAP)
  })

  it('lists the conflicting files as the output of the second check', async () => {
    conflict()

    expect(failure(await mergeBranch(runner(), await mergeRequest())).output).toBe('base\n檔 案')
  })

  describe('files that did not follow the switch', () => {
    const readOnly = () => chmodSync(join(repo, 'ro'), 0o555)
    afterEach(() => {
      if (existsSync(join(repo, 'ro')))
        chmodSync(join(repo, 'ro'), 0o755)
    })

    function lockedFolder(change: () => void) {
      git('switch', '-q', 'dev')
      write('ro/keep', 'keep\n')
      write('ro/old', 'old\n')
      git('add', '-A')
      git('commit', '-q', '-m', 'ro')
      git('switch', '-q', 'feat/x')
      git('merge', '-q', '--no-edit', 'dev')
      commit('three')
      onDev(change)
      readOnly()
    }

    it.each<[string, () => void, string, string[]]>([
      ['a new file cannot be written', () => write('ro/new', 'x\n'), '1 file here differs from dev. Check it', ['ro/new']],
      ['a file cannot be removed', () => rmSync(join(repo, 'ro/old')), '1 file here differs from dev. Check it', ['ro/old']],
      ['two files cannot be written', () => {
        write('ro/new', 'x\n')
        write('ro/old', 'newer\n')
      }, '2 files here differ from dev. Check them', ['ro/new', 'ro/old']],
    ])('counts as merged but keeps the branch when %s', async (_name, change, sentence, files) => {
      lockedFolder(change)
      const request = await mergeRequest()

      const result = failure(await mergeBranch(runner(), request))

      expect(result.action).toBe('update-files')
      expect(result.reason).toBe(`feat/x is merged into dev, but ${sentence} before you commit.`)
      for (const file of files)
        expect(result.output).toContain(file)
      expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/dev')
      expect(git('rev-parse', 'feat/x')).toBe(request.head)
      expect(git('log', '-1', '--format=%P', 'dev')).toBe(`${request.targetSha} ${request.head}`)
    })

    it('does not count files the target stopped ignoring, or changes made before the merge', async () => {
      git('switch', '-q', 'dev')
      write('.gitignore', '*.log\n')
      git('add', '-A')
      git('commit', '-q', '-m', 'ignore')
      git('switch', '-q', 'feat/x')
      git('merge', '-q', '--no-edit', 'dev')
      onDev(() => write('.gitignore', '\n'))
      write('junk.log', 'mine\n')
      write('one', 'edited\n')

      expect(await mergeBranch(runner(), await mergeRequest())).toEqual({ ok: true })
    })

    it('reports a submodule that stays at the old commit', async () => {
      const sub = join(root, 'sub')
      const inSub = (...args: string[]) => execFileSync('git', args, { cwd: sub, env, encoding: 'utf8' }).trim()
      execFileSync('git', ['init', '-q', sub], { env })
      inSub('commit', '-q', '--allow-empty', '-m', 'one')
      git('-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', sub, 'lib')
      git('commit', '-q', '-m', 'add lib')
      git('switch', '-q', 'dev')
      git('merge', '-q', '--no-edit', 'feat/x')
      inSub('commit', '-q', '--allow-empty', '-m', 'two')
      execFileSync('git', ['pull', '-q'], { cwd: join(repo, 'lib'), env })
      git('commit', '-q', '-am', 'bump lib')
      git('switch', '-q', 'feat/x')
      git('submodule', '-q', 'update')
      commit('three')

      const result = failure(await mergeBranch(runner(), await mergeRequest()))

      expect(result).toMatchObject({ action: 'update-files', reason: expect.stringContaining('1 file here differs from dev.') })
      expect(result.output).toContain('lib')
    })

    function failingFilter() {
      onDev(() => {
        write('a1', 'from dev\n')
        write('z', 'z\n')
      })
      write('.git/info/attributes', 'z filter=x\n')
      git('config', 'filter.x.clean', 'cat')
      git('config', 'filter.x.smudge', 'false')
      git('config', 'filter.x.required', 'true')
    }

    it('says which files may already be from the target when switching stops halfway', async () => {
      failingFilter()
      const request = await mergeRequest()

      const result = failure(await mergeBranch(runner(), request))

      expect(result.action).toBe('merge')
      expect(result.reason).toMatch(/^external filter 'false' failed 1\. 2 files here may already be from dev\. Check them before you commit\.$/)
      expect(result.output).toContain('Files that may be from dev:\na1\nbase')
      expect(git('rev-parse', 'dev')).toBe(request.targetSha)
      expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/feat/x')
    })

    const unreadable = () => {
      let switched = false
      return runner((args) => {
        switched ||= args[0] === 'switch'
        if (switched && args.includes('status'))
          return { kind: 'failed', message: 'x' }
      })
    }

    it('keeps the branch when status cannot be read after a merge', async () => {
      lockedFolder(() => write('ro/new', 'x\n'))
      const request = await mergeRequest()

      expect(failure(await mergeBranch(unreadable(), { ...request, deleteBranch: true }))).toMatchObject({
        action: 'delete-branch',
        reason: 'feat/x is merged into dev. It was kept because the files here could not be checked.',
      })
      expect(git('rev-parse', 'feat/x')).toBe(request.head)
    })

    it('is a plain success when status cannot be read and the branch stays anyway', async () => {
      onDev(() => write('new', 'x\n'))

      expect(await mergeBranch(unreadable(), { ...await mergeRequest(), deleteBranch: false })).toEqual({ ok: true })
    })

    it('stops when a commit lands while the files are being listed', async () => {
      onDev(() => write('new', 'x\n'))
      const request = await mergeRequest()
      let reads = 0
      const busy = runner((args) => {
        if (args.includes('status') && ++reads === 2)
          commit('late')
      })

      const result = failure(await mergeBranch(busy, request))

      expect(result.reason).toBe('The branches changed. Check the latest status, then try again.')
      expect(git('rev-parse', 'dev')).toBe(request.targetSha)
      expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/feat/x')
      expect(content('late')).toBeTruthy()
    })

    it('keeps the plain reason when status cannot be read after a failed switch', async () => {
      failingFilter()

      expect(failure(await mergeBranch(unreadable(), await mergeRequest())).reason).toBe('external filter \'false\' failed 1')
    })
  })

  describe('previewMerge', () => {
    const preview = async (git_: GitRunner = runner()) => {
      const { head, targetSha } = await mergeRequest()
      return previewMerge(git_, { head, targetSha })
    }

    it('reports a clean merge without touching refs, the index or files', async () => {
      writeFileSync(join(repo, 'base'), 'mine\n')
      const before = everything()

      expect(await preview()).toEqual({ kind: 'clean', tree: expect.stringMatching(/^[\da-f]{40}$/) })

      expect(everything()).toEqual(before)
    })

    it('lists the files with conflicts, names with spaces and Chinese included', async () => {
      conflict()
      const before = everything()

      expect(await preview()).toEqual({ kind: 'conflicts', files: ['base', '檔 案'] })

      expect(everything()).toEqual(before)
    })

    it('cannot tell when the branches share no commit', async () => {
      unrelated()

      expect(await preview()).toEqual({ kind: 'unknown' })
    })

    it.each<[string, GitRunOutcome]>([
      ['git does not know --write-tree', { kind: 'exited', status: 129, stdout: '', stderr: 'usage: git merge-tree' }],
      ['git times out', { kind: 'timed-out', stdout: '', stderr: '' }],
      ['git cannot run', { kind: 'failed', message: 'x' }],
    ])('cannot tell when %s', async (_name, outcome) => {
      const git_ = runner(args => args.includes('merge-tree') ? outcome : undefined)

      expect(await preview(git_)).toEqual({ kind: 'unknown' })
    })

    it('runs nothing for anything that is not a full commit id', async () => {
      const head = git('rev-parse', 'HEAD')
      const git_ = runner()

      for (const bad of ['--all', 'dev', head.slice(0, 7), `${head}0`, '']) {
        expect(await previewMerge(git_, { head, targetSha: bad })).toEqual({ kind: 'unknown' })
        expect(await previewMerge(git_, { head: bad, targetSha: head })).toEqual({ kind: 'unknown' })
      }

      expect(git_.calls).toEqual([])
    })
  })
})

describe('status lines, buttons and push failure on a real repository', () => {
  const view = async () => describeGitPanel({ kind: 'ready', state: await state() })

  function publish(): string {
    const origin = addRemote('origin')
    git('push', '-q', '-u', 'origin', 'dev')
    return origin
  }

  function pushFromElsewhere(origin: string, branch: string, count: number) {
    const clone = join(root, 'elsewhere')
    execFileSync('git', ['clone', '-q', origin, clone, '-b', branch], { env, stdio: 'ignore' })
    for (let i = 0; i < count; i++)
      execFileSync('git', ['commit', '-q', '--allow-empty', '-m', `theirs ${i}`], { cwd: clone, env })
    execFileSync('git', ['push', '-q'], { cwd: clone, env })
  }

  const remoteTip = (origin: string, ref: string) => execFileSync('git', ['rev-parse', ref], { cwd: origin, env, encoding: 'utf8' }).trim()

  it('writes three lines, still offers Push, and reports a fetched rejection as remote-ahead', async () => {
    const origin = publish()
    git('branch', 'feat/x')
    pushFromElsewhere(origin, 'dev', 4)
    git('fetch', '-q')
    commit('one')
    commit('two')
    for (const file of ['u1', 'u2', 'u3'])
      writeFileSync(join(repo, file), 'x')

    expect(await view()).toMatchObject({
      statusLines: ['3 uncommitted', '2 committed', '4 new commits on origin/dev'],
      actions: ['commit', 'merge', 'push'],
    })

    const before = { local: snapshot(), remote: remoteTip(origin, 'dev') }
    const result = failure(await push())

    expect(result.output).toContain('non-fast-forward')
    expect(result.cause).toBe('remote-ahead')
    expect(result.destination).toEqual({ remote: 'origin', branch: 'dev', setUpstream: false })
    expect({ local: snapshot(), remote: remoteTip(origin, 'dev') }).toEqual(before)
  })

  it('counts only the new commits of a never pushed branch cut from a pushed dev', async () => {
    publish()
    git('switch', '-q', '-c', 'feat/x')

    expect(await view()).toMatchObject({ statusLines: ['Nothing to commit'], actions: ['merge'] })

    writeFileSync(join(repo, 'draft'), 'x')
    expect((await view()).statusLines).toEqual(['1 uncommitted'])

    rmSync(join(repo, 'draft'))
    commit('one')
    commit('two')
    expect(await view()).toMatchObject({ statusLines: ['2 committed'], actions: ['merge', 'push'] })
  })

  it('offers only Push on the only branch, and no button once there is no remote either', async () => {
    addRemote('origin')

    expect((await view()).actions).toEqual(['push'])

    git('remote', 'remove', 'origin')
    expect(await view()).toMatchObject({ statusLines: ['Everything is committed'], actions: [] })
  })

  it('counts by remote branches when git mapped the branch to the mainline or the remote branch is gone', async () => {
    publish()
    git('switch', '-q', '-c', 'feat/x', '--track', 'origin/dev')
    git('branch', '--unset-upstream', 'dev')
    commit('one')
    expect((await view()).statusLines).toEqual(['1 committed'])

    git('push', '-q', '-u', 'origin', 'feat/x')
    git('push', '-q', 'origin', ':feat/x')
    commit('two')
    expect((await view()).statusLines).toEqual(['2 committed'])
  })

  it('records a destination with a different name when that push is rejected', async () => {
    const origin = publish()
    git('switch', '-q', '-c', 'feat/x', '--track', 'origin/dev')
    git('branch', '-q', '-D', 'dev')
    commit('one')
    pushFromElsewhere(origin, 'dev', 1)

    const result = failure(await push())

    expect(result.cause).toBe('remote-ahead')
    expect(result.destination).toEqual({ remote: 'origin', branch: 'dev', setUpstream: false })
  })

  it('records the same-named destination when a first push is rejected', async () => {
    const origin = publish()
    git('push', '-q', 'origin', 'dev:feat/x')
    pushFromElsewhere(origin, 'feat/x', 1)
    git('update-ref', '-d', 'refs/remotes/origin/feat/x')
    git('switch', '-q', '-c', 'feat/x')
    commit('one')

    const result = failure(await push())

    expect(result.cause).toBe('remote-ahead')
    expect(result.destination).toEqual({ remote: 'origin', branch: 'feat/x', setUpstream: true })
  })

  it('does not call a rejection by the server\'s own hook remote-ahead', async () => {
    const origin = publish()
    hook('pre-receive', 'echo "protected branch" >&2; exit 1', origin)
    commit('one')

    const result = failure(await push())

    expect(result.output).toContain('pre-receive hook declined')
    expect(result.cause).toBeUndefined()
  })

  it('keeps the buttons during a bisect', async () => {
    git('branch', 'other')
    commit('one')
    git('bisect', 'start')

    expect(await view()).toMatchObject({ title: 'dev', actions: ['merge'], blocked: false })
  })

  it('calls an unfinished git am a rebase', async () => {
    commit('f', 'start')
    git('switch', '-q', '-c', 'patch')
    commit('f', 'theirs')
    const patch = join(root, 'f.patch')
    writeFileSync(patch, `${git('format-patch', '-1', '--stdout')}\n`)
    git('switch', '-q', 'dev')
    commit('f', 'ours')
    expect(() => git('am', patch)).toThrow()

    expect(await view()).toMatchObject({ statusLines: ['Rebase in progress', 'No conflicts left'], actions: [], blocked: true })
  })

  it('counts a staged rename with edits as two uncommitted files', async () => {
    commit('a', Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\n'))
    git('mv', 'a', 'b')
    writeFileSync(join(repo, 'b'), `${readFileSync(join(repo, 'b'), 'utf8')}more\n`)
    git('add', '-A')

    expect((await view()).statusLines).toEqual(['2 uncommitted'])
  })
})

describe('pushing a branch that is not the current one', () => {
  let origin: string
  const remoteRefs = () => execFileSync('git', ['for-each-ref', '--format=%(refname) %(objectname)'], { cwd: origin, env, encoding: 'utf8' }).trim()

  beforeEach(() => {
    origin = addRemote('origin')
    git('push', '-q', '-u', 'origin', 'dev')
    commit('mainline')
    git('switch', '-q', '-c', 'feat/x')
    commit('mine')
    writeFileSync(join(repo, 'staged'), 'staged')
    git('add', 'staged')
    writeFileSync(join(repo, 'untracked'), 'untracked')
  })

  it('pushes only that branch and leaves the current branch and the files alone', async () => {
    const before = snapshot()

    expect(await pushBranch(runner(), await pushRequest('dev'))).toEqual({ ok: true })

    expect(remoteRefs()).toBe(`refs/heads/dev ${git('rev-parse', 'dev')}`)
    expect(snapshot()).toMatchObject({ head: before.head, status: before.status, index: before.index })
  })

  it('remembers the upstream of a never pushed branch', async () => {
    git('switch', '-q', '-c', 'other')

    expect(await pushBranch(runner(), await pushRequest('feat/x'))).toEqual({ ok: true })

    expect(git('rev-parse', '--abbrev-ref', 'feat/x@{upstream}')).toBe('origin/feat/x')
    expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/other')
  })

  it('does not push when the branch has moved', async () => {
    const request = await pushRequest('dev')
    const before = remoteRefs()
    git('update-ref', 'refs/heads/dev', git('commit-tree', 'dev^{tree}', '-p', 'dev', '-m', 'more'))

    expect(failure(await pushBranch(runner(), request)).reason).toContain('changed')
    expect(remoteRefs()).toBe(before)
  })

  it('does not push while an operation is in progress', async () => {
    const request = await pushRequest('dev')
    const before = remoteRefs()
    writeFileSync(join(repo, '.git/MERGE_HEAD'), `${git('rev-parse', 'dev')}\n`)

    expect(failure(await pushBranch(runner(), request)).reason).toContain('Merge in progress')
    expect(remoteRefs()).toBe(before)
  })
})

describe('pushing another branch after reading every branch again', () => {
  let origin: string
  let team: string
  const refsOf = (bare: string) => execFileSync('git', ['for-each-ref', '--format=%(refname) %(objectname)'], { cwd: bare, env, encoding: 'utf8' }).trim()
  const requestFor = async (name: string): Promise<GitPushRequest> => {
    const result = await readGitState(runner(), { countAll: true })
    if (result.kind !== 'ready')
      throw new Error(result.kind)
    return { branch: name, sha: result.state.branches.find(each => each.name === name)!.sha, destination: pushDestination(result.state, name)! }
  }

  beforeEach(() => {
    origin = addRemote('origin')
    team = addRemote('team')
    git('push', '-q', '-u', 'origin', 'dev')
    git('switch', '-q', '-c', 'side')
    commit('side')
    git('switch', '-q', 'dev')
  })

  it('pushes to the remote that has the same name, and remembers it', async () => {
    git('push', '-q', 'team', 'side')
    git('switch', '-q', 'side')
    commit('more')
    git('switch', '-q', 'dev')
    const request = await requestFor('side')

    expect(request.destination).toEqual({ remote: 'team', branch: 'side', setUpstream: true })
    expect(await pushBranch(runner(), request)).toEqual({ ok: true })

    expect(refsOf(team)).toBe(`refs/heads/side ${git('rev-parse', 'side')}`)
    expect(refsOf(origin)).not.toContain('refs/heads/side')
    expect(git('rev-parse', '--abbrev-ref', 'side@{upstream}')).toBe('team/side')
  })

  it('pushes a never pushed branch to origin when there are two remotes', async () => {
    expect(await pushBranch(runner(), await requestFor('side'))).toEqual({ ok: true })

    expect(refsOf(origin)).toContain(`refs/heads/side ${git('rev-parse', 'side')}`)
    expect(refsOf(team)).toBe('')
  })

  it('never pushes a branch mapped to origin/dev onto origin/dev', async () => {
    git('switch', '-q', '-c', 'feat/x', 'origin/dev')
    commit('mine')
    git('switch', '-q', 'dev')
    const dev = git('rev-parse', 'origin/dev')

    expect(await pushBranch(runner(), await requestFor('feat/x'))).toEqual({ ok: true })

    expect(refsOf(origin)).toContain(`refs/heads/dev ${dev}`)
    expect(refsOf(origin)).toContain(`refs/heads/feat/x ${git('rev-parse', 'feat/x')}`)
  })

  it('does not push when the destination has changed', async () => {
    const request = await requestFor('side')
    git('push', '-q', 'team', 'side')
    const before = [refsOf(origin), refsOf(team)]

    expect(failure(await pushBranch(runner(), request)).reason).toContain('changed')
    expect([refsOf(origin), refsOf(team)]).toEqual(before)
  })

  it('does not push a branch that has been deleted', async () => {
    const request = await requestFor('side')
    git('branch', '-q', '-D', 'side')
    const before = refsOf(origin)

    expect(failure(await pushBranch(runner(), request)).reason).toContain('changed')
    expect(refsOf(origin)).toBe(before)
  })

  it('does not push a branch with nothing left to push', async () => {
    git('branch', 'empty', 'dev')
    const before = refsOf(origin)

    expect(failure(await pushBranch(runner(), await requestFor('empty'))).reason).toContain('changed')
    expect(refsOf(origin)).toBe(before)
  })

  it('leaves both sides alone when the remote of that branch has new commits', async () => {
    git('push', '-q', '-u', 'origin', 'side')
    git('push', '-q', 'origin', `${git('commit-tree', 'side^{tree}', '-p', 'side', '-m', 'theirs')}:refs/heads/side`)
    git('update-ref', 'refs/remotes/origin/side', 'side')
    git('update-ref', 'refs/heads/side', git('commit-tree', 'side^{tree}', '-p', 'side', '-m', 'ours'))
    const before = [refsOf(origin), git('rev-parse', 'side'), git('symbolic-ref', 'HEAD')]

    expect(failure(await pushBranch(runner(), await requestFor('side'))).cause).toBe('remote-ahead')
    expect([refsOf(origin), git('rev-parse', 'side'), git('symbolic-ref', 'HEAD')]).toEqual(before)
  })
})
