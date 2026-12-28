import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  ARCHIVE_TREE_ARGS,
  BRANCHES_ARGS,
  compareArgs,
  CURRENT_BRANCH_ARGS,
  GIT_DIR_ARGS,
  GIT_ENV,
  HEAD_ARGS,
  OPERATION_MARKERS,
  REBASE_HEAD_NAME_FILES,
  REMOTE_HEADS_ARGS,
  remoteArchiveArgs,
  REMOTES_ARGS,
  SHOW_PATHS_ARGS,
  STATUS_ARGS,
  UNPUSHED_ARCHIVE_ARGS,
} from './args'
import { branchNameOf, parseBranches, parseComparison, parseRemoteDefaultBranches, parseRemotes, parseStatus } from './parse'

let root: string
let repo: string
let env: Record<string, string>

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'specrun-git-'))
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
    GIT_EDITOR: 'true',
  }
  git('init', '-q', '-b', 'main')
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: repo, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

function tryGit(...args: string[]) {
  return spawnSync('git', args, { cwd: repo, env, encoding: 'utf8' })
}

function read(args: string[]): string {
  return execFileSync('git', args, { cwd: repo, env: { ...env, ...GIT_ENV }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

function commit(file: string, content = file) {
  writeFileSync(join(repo, file), `${content}\n`)
  git('add', '-A')
  git('commit', '-q', '-m', file)
}

function addRemote(name: string) {
  const path = join(root, `${name}.git`)
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', path], { env })
  git('remote', 'add', name, path)
}

function operationMarker() {
  const gitDir = read(GIT_DIR_ARGS).trim()
  return OPERATION_MARKERS.find(([file]) => existsSync(join(gitDir, file)))?.[1] ?? null
}

describe('read commands against real git', () => {
  it('turns off locks, localised messages and prompts', () => {
    expect(GIT_ENV).toMatchObject({ LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0' })
    const commands = [GIT_DIR_ARGS, CURRENT_BRANCH_ARGS, HEAD_ARGS, REMOTES_ARGS, REMOTE_HEADS_ARGS, STATUS_ARGS, BRANCHES_ARGS, compareArgs('main'), SHOW_PATHS_ARGS, ARCHIVE_TREE_ARGS, UNPUSHED_ARCHIVE_ARGS, remoteArchiveArgs('a')]
    for (const args of commands)
      expect(args[0]).toBe('--no-optional-locks')
  })

  it('lists unpushed archive paths from the repository root despite log settings', () => {
    git('config', 'diff.relative', 'true')
    git('config', 'log.showSignature', 'true')
    const folder = join(repo, 'sub/openspec/changes/archive/[a] 中')
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'f'), 'f')
    git('add', '-A')
    git('commit', '-q', '-m', 'archive')
    const inSub = (args: string[]) => execFileSync('git', args, { cwd: join(repo, 'sub'), env: { ...env, ...GIT_ENV }, encoding: 'utf8' })

    expect(inSub(SHOW_PATHS_ARGS).split('\n')[1]).toBe('sub/')
    expect(inSub(ARCHIVE_TREE_ARGS)).toBe('openspec/changes/archive/[a] 中\0')
    expect(inSub(UNPUSHED_ARCHIVE_ARGS)).toBe('sub/openspec/changes/archive/[a] 中/f\0')
    expect(inSub(remoteArchiveArgs('[a] 中'))).toBe('')
  })

  it('does not rewrite the index while reading the status', () => {
    commit('a')
    utimesSync(join(repo, 'a'), new Date(0), new Date(0))
    const before = readFileSync(join(repo, '.git/index'))

    read(STATUS_ARGS)

    expect(readFileSync(join(repo, '.git/index')).equals(before)).toBe(true)
  })

  it('names the branch in full even when a tag has the same name', () => {
    commit('a')
    git('switch', '-q', '-c', 'feat/中文')
    git('tag', 'feat/中文')

    expect(branchNameOf(read(CURRENT_BRANCH_ARGS))).toBe('feat/中文')
    expect(parseBranches(read(BRANCHES_ARGS)).map(branch => branch.name)).toEqual(['feat/中文', 'main'])
  })

  it('reads upstreams of two remotes, a gone branch, remote HEAD and another worktree', () => {
    commit('a')
    addRemote('origin')
    addRemote('team')
    git('push', '-q', '-u', 'origin', 'main')
    git('push', '-q', 'team', 'main:trunk')
    git('remote', 'set-head', 'team', 'trunk')
    git('branch', '-q', 'mine', 'team/trunk')
    git('switch', '-q', '-c', 'old')
    git('push', '-q', '-u', 'origin', 'old')
    git('push', '-q', 'origin', '--delete', 'old')
    git('switch', '-q', 'main')
    commit('b')
    git('worktree', 'add', '-q', join(root, 'wt 中文'), 'mine')

    const branches = Object.fromEntries(parseBranches(read(BRANCHES_ARGS)).map(branch => [branch.name, branch]))

    expect(parseRemotes(read(REMOTES_ARGS))).toEqual(['origin', 'team'])
    expect(parseRemoteDefaultBranches(read(REMOTE_HEADS_ARGS))).toEqual(['trunk'])
    expect(branches.main!.upstream).toEqual({ remote: 'origin', branch: 'main', ahead: 1, behind: 0, gone: false })
    expect(branches.mine!.upstream).toEqual({ remote: 'team', branch: 'trunk', ahead: 0, behind: 0, gone: false })
    expect(branches.mine!.worktreePath).toMatch(/wt 中文$/)
    expect(branches.old!.upstream).toMatchObject({ gone: true })
  })

  it('counts both sides of a comparison', () => {
    commit('a')
    git('branch', 'dev')
    git('switch', '-q', '-c', 'feat/x')
    commit('b')
    commit('c')
    git('switch', '-q', 'dev')
    commit('d')
    git('switch', '-q', 'feat/x')

    expect(parseComparison(read(compareArgs('dev')))).toEqual({ onlyBranch: 1, onlyHead: 2 })
  })

  it('counts untracked files one by one and staged renames once', () => {
    commit('old name')
    git('mv', 'old name', '新 名字')
    mkdirSync(join(repo, 'dir'))
    writeFileSync(join(repo, 'dir/一'), '1')
    writeFileSync(join(repo, 'dir/two words'), '2')

    expect(parseStatus(read(STATUS_ARGS))).toMatchObject({ uncommittedCount: 3, conflicts: [] })
  })

  it.each([
    ['merge', ['merge', 'other']],
    ['rebase', ['rebase', 'other']],
    ['cherry-pick', ['cherry-pick', 'other']],
  ])('finds a conflicted %s', (operation, args) => {
    commit('檔 案', 'base')
    git('switch', '-q', '-c', 'other')
    commit('檔 案', 'theirs')
    git('switch', '-q', 'main')
    commit('檔 案', 'ours')

    expect(tryGit(...args).status).not.toBe(0)

    expect(operationMarker()).toBe(operation)
    expect(parseStatus(read(STATUS_ARGS)).conflicts).toEqual(['檔 案'])
    if (operation === 'rebase') {
      const gitDir = read(GIT_DIR_ARGS).trim()
      const file = REBASE_HEAD_NAME_FILES.find(name => existsSync(join(gitDir, name)))!
      expect(branchNameOf(readFileSync(join(gitDir, file), 'utf8'))).toBe('main')
    }
  })

  it('finds a conflicted revert', () => {
    commit('f', '1')
    commit('f', '2')
    commit('f', '3')

    expect(tryGit('revert', '--no-edit', 'HEAD~1').status).not.toBe(0)

    expect(operationMarker()).toBe('revert')
  })
})
