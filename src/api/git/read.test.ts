import type { GitOpenArchive, GitRepoState, GitRunner, GitRunOutcome } from './types'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { GIT_ENV } from './args'
import { readGitState } from './read'

const ARCHIVE = 'openspec/changes/archive'
const REPORT = '2026-01-02-add-report'

let root: string
let repo: string
let project: string
let env: Record<string, string>

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'specrun-git-read-')))
  repo = join(root, 'repo')
  project = repo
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

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: repo, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function write(path: string, content = path) {
  mkdirSync(dirname(join(project, path)), { recursive: true })
  writeFileSync(join(project, path), `${content}\n`)
}

function commit(message = 'c') {
  git('add', '-A')
  git('commit', '-q', '--allow-empty', '-m', message)
}

function archive(name: string, dir: string) {
  mkdirSync(join(project, ARCHIVE), { recursive: true })
  renameSync(join(project, 'openspec/changes', name), join(project, ARCHIVE, dir))
}

function start({ remote = true } = {}) {
  write('openspec/changes/add-report/proposal.md')
  write('openspec/changes/add-report/tasks.md')
  commit('base')
  if (!remote)
    return
  const origin = join(root, 'origin.git')
  execFileSync('git', ['init', '-q', '--bare', '-b', 'dev', origin], { env })
  git('remote', 'add', 'origin', origin)
  git('push', '-q', '-u', 'origin', 'dev')
}

type Override = (args: string[]) => GitRunOutcome | void

function runner(override: Override = () => {}): GitRunner {
  return {
    stat: async () => null,
    async run(args) {
      const replaced = override(args)
      if (replaced)
        return replaced
      const { status, stdout, stderr } = spawnSync('git', args, { cwd: project, env: { ...env, ...GIT_ENV }, encoding: 'utf8' })
      return { kind: 'exited', status: status!, stdout, stderr }
    },
    exists: async path => existsSync(path),
    readText: path => readFile(path, 'utf8'),
  }
}

async function state(git: GitRunner = runner()): Promise<GitRepoState> {
  const result = await readGitState(git)
  if (result.kind !== 'ready')
    throw new Error(result.kind)
  return result.state
}

const open = async () => (await state()).openArchives
const uncommitted = (dir: string): GitOpenArchive => ({ dir, stage: 'uncommitted' })
const unpushed = (dir: string): GitOpenArchive => ({ dir, stage: 'unpushed' })

describe('archives that are not committed or pushed', () => {
  it('follows one archive from the folder move to the push', async () => {
    start()
    expect(await state()).toMatchObject({ openArchives: [], archiveDirs: [] })

    archive('add-report', REPORT)
    expect(await state()).toMatchObject({ openArchives: [uncommitted(REPORT)], archiveDirs: [REPORT] })

    git('add', '-A')
    expect(git('status', '--porcelain')).toMatch(/^R /)
    expect(await open()).toEqual([uncommitted(REPORT)])

    commit()
    expect(await state()).toMatchObject({ openArchives: [unpushed(REPORT)], archiveDirs: [REPORT] })

    git('push', '-q')
    expect(await state()).toMatchObject({ openArchives: [], archiveDirs: [REPORT] })
  })

  it('counts a pushed development branch as pushed', async () => {
    start()
    git('switch', '-q', '-c', 'feat/add-report')
    archive('add-report', REPORT)
    commit()
    git('push', '-q', 'origin', 'feat/add-report')

    expect(await open()).toEqual([])
  })

  it.each(['', 'apps/web'])('lists an archive again after it was pushed, moved back and archived under the same name, until any remote branch has it (project at "%s")', async (subfolder) => {
    project = join(repo, subfolder)
    start()
    archive('add-report', REPORT)
    commit('archive')
    git('push', '-q')
    renameSync(join(project, ARCHIVE, REPORT), join(project, 'openspec/changes/add-report'))
    commit('move back')
    git('push', '-q')
    expect(await open()).toEqual([])

    archive('add-report', REPORT)
    commit('archive again')
    expect(await state()).toMatchObject({ openArchives: [unpushed(REPORT)], archiveDirs: [REPORT] })

    git('push', '-q', 'origin', 'HEAD:refs/heads/feat/add-report')
    expect(await state()).toMatchObject({ openArchives: [], archiveDirs: [REPORT] })
  })

  it('judges each archive by what the remote branches have now', async () => {
    start()
    const other = '2026-01-03-add-search'
    for (const dir of [REPORT, other]) {
      write(`${ARCHIVE}/${dir}/proposal.md`)
    }
    commit('archive both')
    git('push', '-q')
    rmSync(join(repo, ARCHIVE), { recursive: true })
    commit('remove both')
    git('push', '-q')
    write(`${ARCHIVE}/${REPORT}/proposal.md`, 'again')
    write(`${ARCHIVE}/${other}/proposal.md`, 'again')
    commit('archive both again')
    expect(await open()).toHaveLength(2)

    git('switch', '-q', '-c', 'only-report', 'origin/dev')
    write(`${ARCHIVE}/${REPORT}/proposal.md`, 'elsewhere')
    commit('report only')
    git('push', '-q', 'origin', 'only-report')
    git('switch', '-q', 'dev')

    expect(await open()).toEqual([unpushed(other)])
  })

  it('keeps it after merging and deleting the branch', async () => {
    start()
    git('switch', '-q', '-c', 'feat/add-report')
    archive('add-report', REPORT)
    commit()
    git('switch', '-q', 'dev')
    git('merge', '-q', '--no-ff', '-m', 'merge', 'feat/add-report')
    git('branch', '-q', '-D', 'feat/add-report')

    expect(await open()).toEqual([unpushed(REPORT)])
  })

  it('lists several, and all of them go with one push', async () => {
    start()
    for (const name of ['a', 'b', 'c']) {
      write(`${ARCHIVE}/${name}/proposal.md`)
      commit(name)
    }

    expect(await open()).toEqual(expect.arrayContaining(['a', 'b', 'c'].map(unpushed)))
    expect(await open()).toHaveLength(3)
    git('push', '-q')
    expect(await open()).toEqual([])
  })

  it('asks no remote after the commit when there is none', async () => {
    start({ remote: false })
    archive('add-report', REPORT)
    expect(await open()).toEqual([uncommitted(REPORT)])

    commit()

    expect(await state()).toMatchObject({ openArchives: [], archiveDirs: [REPORT] })
  })

  it('treats everything as unpushed when the remote has no branch here yet', async () => {
    start({ remote: false })
    git('remote', 'add', 'origin', join(root, 'nowhere.git'))
    archive('add-report', REPORT)
    commit()

    expect(await open()).toEqual([unpushed(REPORT)])
  })

  it('works before the first commit', async () => {
    write(`${ARCHIVE}/${REPORT}/proposal.md`)

    expect(await state()).toMatchObject({ head: null, openArchives: [uncommitted(REPORT)], archiveDirs: [REPORT] })
  })

  it('leaves old archives alone when files in them are edited or added', async () => {
    start()
    archive('add-report', REPORT)
    commit()
    git('push', '-q')

    write(`${ARCHIVE}/${REPORT}/proposal.md`, 'edited')
    write(`${ARCHIVE}/${REPORT}/design.md`)
    expect(await open()).toEqual([])

    commit()
    expect(await open()).toEqual([])
  })

  it('does not list archives pulled from someone else', async () => {
    start()
    const other = join(root, 'other')
    execFileSync('git', ['clone', '-q', join(root, 'origin.git'), other], { env })
    project = other
    archive('add-report', REPORT)
    execFileSync('git', ['add', '-A'], { cwd: other, env })
    execFileSync('git', ['commit', '-q', '-m', 'theirs'], { cwd: other, env })
    execFileSync('git', ['push', '-q'], { cwd: other, env })
    project = repo
    git('pull', '-q')

    expect(await state()).toMatchObject({ openArchives: [], archiveDirs: [REPORT] })
  })

  it('reads a project in a subfolder of the repository, with Chinese and spaces in names', async () => {
    project = join(repo, 'apps/網頁 版')
    start()
    write(`${ARCHIVE}/2026-01-01-舊 的/proposal.md`)
    commit()
    git('push', '-q')
    const name = '2026-01-02-新增 報表'

    archive('add-report', name)
    expect((await state()).openArchives).toEqual([uncommitted(name)])

    commit()
    expect(await state()).toMatchObject({ openArchives: [unpushed(name)], archiveDirs: ['2026-01-01-舊 的', name] })
  })

  it('still lists an archive that was committed as part of a merge commit', async () => {
    start()
    git('switch', '-q', '-c', 'side')
    write('side.txt')
    commit('side')
    git('switch', '-q', 'dev')
    git('merge', '-q', '--no-ff', '--no-commit', 'side')
    archive('add-report', REPORT)
    commit('merge')

    expect(await open()).toEqual([unpushed(REPORT)])
  })

  it('counts a folder the remote already has under another commit as pushed', async () => {
    start()
    git('switch', '-q', '-c', 'feat/add-report')
    archive('add-report', REPORT)
    commit()
    git('push', '-q', 'origin', 'feat/add-report')
    git('switch', '-q', 'dev')
    git('merge', '-q', '--squash', 'feat/add-report')
    git('commit', '-q', '-m', 'squashed')

    expect(await open()).toEqual([])
  })

  it('does not list archives that arrive with a pull that makes a merge commit', async () => {
    start()
    const other = join(root, 'other')
    execFileSync('git', ['clone', '-q', join(root, 'origin.git'), other], { env })
    project = other
    archive('add-report', REPORT)
    execFileSync('git', ['add', '-A'], { cwd: other, env })
    execFileSync('git', ['commit', '-q', '-m', 'theirs'], { cwd: other, env })
    execFileSync('git', ['push', '-q'], { cwd: other, env })
    project = repo
    write('mine.txt')
    commit('mine')
    git('pull', '-q', '--no-rebase', '--no-edit')

    expect(await state()).toMatchObject({ openArchives: [], archiveDirs: [REPORT] })
  })

  it('lists nothing when git does not track openspec/', async () => {
    write('.gitignore', 'openspec/')
    start()
    archive('add-report', REPORT)

    expect(await state()).toMatchObject({ openArchives: [], archiveDirs: [] })
  })

  it('no longer has the folder after switching to a branch without it', async () => {
    start()
    git('switch', '-q', '-c', 'feat/add-report')
    archive('add-report', REPORT)
    commit()

    git('switch', '-q', 'dev')

    expect(await state()).toMatchObject({ openArchives: [], archiveDirs: [] })
  })

  it('ignores files directly in archive/', async () => {
    start()
    write(`${ARCHIVE}/notes.md`)
    expect(await state()).toMatchObject({ openArchives: [], archiveDirs: [] })

    commit()

    expect(await state()).toMatchObject({ openArchives: [], archiveDirs: [] })
  })

  it.each([false, true])('drops a committed archive moved back without a commit (staged: %s)', async (staged) => {
    start()
    archive('add-report', REPORT)
    commit()

    renameSync(join(repo, ARCHIVE, REPORT), join(repo, 'openspec/changes/add-report'))
    if (staged)
      git('add', '-A')

    expect(await state()).toMatchObject({ openArchives: [], archiveDirs: [] })
  })

  it('keeps an archive that only lost one file', async () => {
    start()
    archive('add-report', REPORT)
    commit()

    rmSync(join(repo, ARCHIVE, REPORT, 'tasks.md'))

    expect(await state()).toMatchObject({ openArchives: [unpushed(REPORT)], archiveDirs: [REPORT] })
  })

  it('drops a staged archive whose folder is gone again', async () => {
    start()
    archive('add-report', REPORT)
    git('add', '-A')

    rmSync(join(repo, ARCHIVE, REPORT), { recursive: true })

    expect(await state()).toMatchObject({ openArchives: [], archiveDirs: [] })
  })
})

describe('commits of a never pushed branch', () => {
  const unpushedCount = async () => {
    const { branch, branches } = await state()
    return branches.find(each => each.name === branch)?.unpushedCount
  }

  it('counts only the commits that are on no remote branch', async () => {
    start()
    git('switch', '-q', '-c', 'feat/x')
    expect(await unpushedCount()).toBe(0)

    commit('one')
    commit('two')

    expect(await unpushedCount()).toBe(2)
  })

  it('does not count commits spread over two remote branches twice', async () => {
    start()
    for (const name of ['a', 'b']) {
      git('switch', '-q', '-c', name, 'dev')
      write(`${name}.txt`)
      commit(name)
      git('push', '-q', 'origin', name)
    }
    git('switch', '-q', '-c', 'feat/x', 'a')
    git('merge', '-q', '--no-ff', '-m', 'merge', 'b')

    expect(await unpushedCount()).toBe(1)
  })

  it('counts every commit when no remote branch is known', async () => {
    start({ remote: false })
    git('remote', 'add', 'origin', join(root, 'nowhere.git'))
    commit('one')

    expect(await unpushedCount()).toBe(2)
  })

  it('is not counted without a remote', async () => {
    start({ remote: false })

    expect(await unpushedCount()).toBeUndefined()
  })

  it('is not counted on a pushed branch', async () => {
    start()
    commit('one')

    expect(await unpushedCount()).toBeUndefined()
  })

  it('is not counted off a branch and before the first commit', async () => {
    git('remote', 'add', 'origin', join(root, 'nowhere.git'))
    expect(await unpushedCount()).toBeUndefined()

    commit('one')
    git('checkout', '-q', '--detach')

    expect(await unpushedCount()).toBeUndefined()
  })
})

describe('counting every branch', () => {
  const all = async () => {
    const result = await readGitState(runner(), { countAll: true })
    if (result.kind !== 'ready')
      throw new Error(result.kind)
    return Object.fromEntries(result.state.branches.map(each => [each.name, each]))
  }
  const branchWithCommit = (name: string, from = 'dev') => {
    git('switch', '-q', '-c', name, from)
    commit(name)
  }

  it('counts never pushed branches and leaves pushed ones to their upstream', async () => {
    start()
    branchWithCommit('other')
    branchWithCommit('mapped')
    git('push', '-q', '-u', 'origin', 'mapped:elsewhere')
    commit('more')
    branchWithCommit('same-name')
    git('push', '-q', 'origin', 'same-name')
    commit('more')
    git('switch', '-q', 'dev')

    const branches = await all()

    expect(branches.other!.unpushedCount).toBe(1)
    expect(branches.mapped!.upstream).toMatchObject({ branch: 'elsewhere', ahead: 1 })
    expect(branches.mapped!.unpushedCount).toBeUndefined()
    expect(branches['same-name']!.sameNameRemote).toMatchObject({ remote: 'origin', ahead: 1, behind: 0 })
    expect(branches['same-name']!.unpushedCount).toBeUndefined()
    expect(branches.dev!.unpushedCount).toBeUndefined()
  })

  it('counts each of more than eight branches, including one with no new commit', async () => {
    start()
    const names = Array.from({ length: 10 }, (_, index) => `b${index}`)
    for (const name of names)
      branchWithCommit(name)
    git('branch', 'empty', 'dev')
    git('switch', '-q', 'dev')

    const branches = await all()

    expect(names.map(name => branches[name]!.unpushedCount)).toEqual(names.map(() => 1))
    expect(branches.empty!.unpushedCount).toBe(0)
  })

  it('counts another branch that is mapped to the remote of a different local branch', async () => {
    start()
    git('switch', '-q', '-c', 'feat/x', 'origin/dev')
    commit('mine')
    git('switch', '-q', 'dev')

    const branches = await all()

    expect(branches['feat/x']!.upstream).toMatchObject({ remote: 'origin', branch: 'dev' })
    expect(branches['feat/x']!.unpushedCount).toBe(1)
  })

  it('counts the branch, not a tag of the same name', async () => {
    start()
    branchWithCommit('v1')
    git('tag', 'v1', 'dev')
    git('switch', '-q', 'dev')

    expect((await all()).v1!.unpushedCount).toBe(1)
  })

  it('counts nothing without a remote', async () => {
    start({ remote: false })
    branchWithCommit('other')

    expect(Object.values(await all()).map(each => each.unpushedCount)).toEqual([undefined, undefined])
  })

  it('counts only the current branch on an ordinary read', async () => {
    start()
    branchWithCommit('other')
    branchWithCommit('same-name')
    git('push', '-q', 'origin', 'same-name')
    git('switch', '-q', '-c', 'current', 'dev')

    const { branches } = await state()

    expect(branches.filter(each => each.unpushedCount !== undefined).map(each => each.name)).toEqual(['current'])
    expect(branches.find(each => each.name === 'same-name')!.sameNameRemote).toBeUndefined()
  })
})

describe('uncommitted files', () => {
  const files = async () => {
    const { uncommittedCount, uncommittedFiles } = await state()
    expect(uncommittedCount).toBe(uncommittedFiles.length)
    return uncommittedFiles
  }

  function base(...paths: string[]) {
    for (const path of paths)
      write(path)
    commit('base')
  }

  it('lists every kind of change by path', async () => {
    base('a.ts', 'b.ts', 'd.ts', 'link', 'src/中 文.md')
    write('a.ts', 'changed')
    rmSync(join(repo, 'b.ts'))
    write('c.ts')
    git('mv', 'd.ts', 'e.ts')
    rmSync(join(repo, 'link'))
    symlinkSync('a.ts', join(repo, 'link'))
    write('src/中 文.md', 'changed')
    write('src/new folder/檔 案.ts')

    expect(await files()).toEqual([
      { path: 'a.ts', status: 'M' },
      { path: 'b.ts', status: 'D' },
      { path: 'c.ts', status: 'A' },
      { path: 'e.ts', status: 'R', from: 'd.ts' },
      { path: 'link', status: 'T' },
      { path: 'src/new folder/檔 案.ts', status: 'A' },
      { path: 'src/中 文.md', status: 'M' },
    ])
  })

  it('shows staged files that are gone from the folder as deleted', async () => {
    base('old.ts')
    write('added.ts')
    git('add', 'added.ts')
    rmSync(join(repo, 'added.ts'))
    git('mv', 'old.ts', 'renamed.ts')
    rmSync(join(repo, 'renamed.ts'))
    expect(git('status', '--porcelain')).toBe('AD added.ts\nRD old.ts -> renamed.ts')

    expect(await files()).toEqual([
      { path: 'added.ts', status: 'D' },
      { path: 'renamed.ts', status: 'D' },
    ])
  })

  it('lists a file taken out of git but kept in the folder twice', async () => {
    base('a.ts')
    git('rm', '-q', '--cached', 'a.ts')

    expect(await files()).toEqual([{ path: 'a.ts', status: 'D' }, { path: 'a.ts', status: 'A' }])
  })

  it('cuts the list at 300 and still counts everything', async () => {
    base('a.ts')
    for (let n = 0; n < 312; n++)
      write(`many/${String(n).padStart(3, '0')}`)
    const { uncommittedCount, uncommittedFiles } = await state()

    expect(uncommittedCount).toBe(312)
    expect(uncommittedFiles).toHaveLength(300)
    expect(uncommittedFiles.at(-1)).toEqual({ path: 'many/299', status: 'A' })
  })
})

describe('when the archives cannot be read', () => {
  const failed: GitRunOutcome = { kind: 'exited', status: 128, stdout: '', stderr: 'fatal: nope' }
  const timedOut: GitRunOutcome = { kind: 'timed-out', stdout: '', stderr: '' }

  it.each([
    ['--show-prefix', failed],
    ['ls-tree', timedOut],
    ['log', failed],
    ['-1', timedOut],
  ])('leaves both fields null when %s fails, and reads the rest', async (marker, outcome) => {
    start()
    archive('add-report', REPORT)
    commit()

    const read = await state(runner(args => args.includes(marker) ? outcome : undefined))

    expect(read).toMatchObject({ branch: 'dev', openArchives: null, archiveDirs: null })
    expect(read.branches).toHaveLength(1)
  })

  it.each([
    ['reading the remote branches', (args: string[]) => args.includes('--format=%(objectname)')],
    ['reading what a remote branch has', (args: string[]) => args.includes('ls-tree') && !args.includes('HEAD')],
  ])('leaves both fields null when %s fails', async (_, fails) => {
    start()
    archive('add-report', REPORT)
    commit()
    git('push', '-q')
    renameSync(join(repo, ARCHIVE, REPORT), join(repo, 'openspec/changes/add-report'))
    commit('move back')
    git('push', '-q')
    archive('add-report', REPORT)
    commit('archive again')
    let asked = 0

    const read = await state(runner((args) => {
      if (!fails(args))
        return
      asked++
      return failed
    }))

    expect(asked).toBeGreaterThan(0)
    expect(read).toMatchObject({ branch: 'dev', openArchives: null, archiveDirs: null })
  })

  it('leaves both fields null when looking for the folder on disk throws', async () => {
    start()
    archive('add-report', REPORT)
    commit()
    renameSync(join(repo, ARCHIVE, REPORT), join(repo, 'openspec/changes/add-report'))

    const read = await state({ ...runner(), exists: async (path) => {
      if (path.includes(ARCHIVE))
        throw new Error('forbidden')
      return existsSync(path)
    } })

    expect(read).toMatchObject({ branch: 'dev', openArchives: null, archiveDirs: null })
  })
})
