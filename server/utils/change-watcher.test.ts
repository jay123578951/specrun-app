import type { FSWatcher } from 'node:fs'
import type { TestRepo } from '../../src/api/commit/test-repo'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readUncommittedChanges } from '../../src/api/commit/changes'
import { createTestRepo } from '../../src/api/commit/test-repo'
import { previewMerge } from '../../src/api/git/actions'
import { readGitCommit, readGitHistory } from '../../src/api/git/history'
import { readGitState } from '../../src/api/git/read'
import { readRoadmapGit } from './roadmap-git'

const SETTLE_MS = 1200

let root: string
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const unsubscribers: Array<() => void> = []

async function start() {
  vi.doMock('./project-state', () => ({ currentProjectPath: async () => root }))
  const mod = await import('./change-watcher')
  const listener = vi.fn()
  unsubscribers.push(mod.subscribeToChanges(listener))
  await vi.waitFor(() => expect(mod.isWatching()).toBe(true))
  await wait(700)
  listener.mockClear()
  return listener
}

describe('change-watcher', () => {
  beforeEach(async () => {
    vi.resetModules()
    root = await mkdtemp(path.join(tmpdir(), 'change-watcher-'))
    await mkdir(path.join(root, 'openspec', 'changes'), { recursive: true })
  })

  afterEach(async () => {
    while (unsubscribers.length)
      unsubscribers.pop()!()
    const mod = await import('./change-watcher')
    await mod.remountWatcher()
    await rm(root, { recursive: true, force: true })
  })

  it('規劃檔修改會通知', async () => {
    await mkdir(path.join(root, 'openspec', 'roadmap'))
    await writeFile(path.join(root, 'openspec', 'roadmap', 'a.md'), 'x')
    const listener = await start()
    await writeFile(path.join(root, 'openspec', 'roadmap', 'a.md'), 'y')
    await wait(SETTLE_MS)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('roadmap.off 建立與刪除都會通知', async () => {
    const listener = await start()
    const off = path.join(root, 'openspec', 'roadmap.off')
    await writeFile(off, '')
    await wait(SETTLE_MS)
    expect(listener).toHaveBeenCalledTimes(1)
    await rm(off)
    await wait(SETTLE_MS)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('specs 與 config.yaml 的變動不通知', async () => {
    const listener = await start()
    await mkdir(path.join(root, 'openspec', 'specs', 'foo'), { recursive: true })
    await writeFile(path.join(root, 'openspec', 'specs', 'foo', 'spec.md'), 'x')
    await writeFile(path.join(root, 'openspec', 'config.yaml'), 'x')
    await wait(SETTLE_MS)
    expect(listener).not.toHaveBeenCalled()
  })

  it('規劃檔新增與刪除都會通知', async () => {
    await mkdir(path.join(root, 'openspec', 'roadmap'))
    const listener = await start()
    const file = path.join(root, 'openspec', 'roadmap', 'b.md')
    await writeFile(file, 'x')
    await wait(SETTLE_MS)
    expect(listener).toHaveBeenCalledTimes(1)
    await rm(file)
    await wait(SETTLE_MS)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('名稱只是長得像範圍的路徑不通知', async () => {
    const listener = await start()
    await writeFile(path.join(root, 'openspec', 'roadmap.offx'), '')
    await mkdir(path.join(root, 'openspec', 'roadmap-old'))
    await writeFile(path.join(root, 'openspec', 'roadmap-old', 'a.md'), 'x')
    await writeFile(path.join(root, 'openspec', 'roadmapx.md'), 'x')
    await mkdir(path.join(root, 'openspec', 'changes-old'))
    await writeFile(path.join(root, 'openspec', 'changes-old', 'a.md'), 'x')
    await wait(SETTLE_MS)
    expect(listener).not.toHaveBeenCalled()
  })

  it('roadmap 目錄原本不存在，之後出現第一個檔案會通知', async () => {
    const listener = await start()
    await mkdir(path.join(root, 'openspec', 'roadmap'))
    await writeFile(path.join(root, 'openspec', 'roadmap', 'first.md'), 'x')
    await wait(SETTLE_MS)
    expect(listener).toHaveBeenCalled()
  })

  it('連續寫入只得一則通知', async () => {
    const listener = await start()
    for (let index = 0; index < 5; index++)
      await writeFile(path.join(root, 'openspec', 'changes', `f${index}.md`), 'x')
    await wait(SETTLE_MS)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe('change-watcher: .git', () => {
  let repo: TestRepo

  beforeEach(async () => {
    vi.resetModules()
    repo = createTestRepo()
    root = repo.repo
    repo.write('openspec/changes/a/tasks.md', 'x')
    repo.write('src/a.ts', 'a')
    repo.commitAll()
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', `${repo.root}/remote.git`], { env: repo.env })
    repo.git('remote', 'add', 'origin', `${repo.root}/remote.git`)
    repo.git('push', '-q', '-u', 'origin', 'main')
  })

  afterEach(async () => {
    while (unsubscribers.length)
      unsubscribers.pop()!()
    const mod = await import('./change-watcher')
    await mod.remountWatcher()
    repo.destroy()
  })

  async function startGit() {
    const change = await start()
    const mod = await import('./change-watcher')
    const git = vi.fn()
    unsubscribers.push(mod.subscribeToGitChanges(git))
    await wait(700)
    change.mockClear()
    git.mockClear()
    return { change, git, mod }
  }

  async function expectOnce(git: ReturnType<typeof vi.fn>, action: () => void) {
    git.mockClear()
    action()
    await wait(SETTLE_MS)
    expect(git).toHaveBeenCalledTimes(1)
  }

  it('commit、push、fetch、切換分支、快轉合併、刪分支各通知一則', async () => {
    const { change, git } = await startGit()

    await expectOnce(git, () => repo.git('commit', '-q', '--allow-empty', '-m', 'one'))
    expect(change).not.toHaveBeenCalled()
    await expectOnce(git, () => repo.git('push', '-q'))

    const other = `${repo.root}/other`
    const inOther = (...args: string[]) => execFileSync('git', args, { cwd: other, env: repo.env, stdio: 'ignore' })
    execFileSync('git', ['clone', '-q', `${repo.root}/remote.git`, other], { env: repo.env, stdio: 'ignore' })
    inOther('-c', 'user.name=o', '-c', 'user.email=o@example.com', 'commit', '-q', '--allow-empty', '-m', 'remote')
    inOther('push', '-q')
    await expectOnce(git, () => repo.git('fetch', '-q'))

    await expectOnce(git, () => repo.git('switch', '-q', '-c', 'feat'))
    repo.git('commit', '-q', '--allow-empty', '-m', 'feat')
    await wait(SETTLE_MS)
    await expectOnce(git, () => repo.git('switch', '-q', 'main'))
    await expectOnce(git, () => repo.git('merge', '-q', '--ff-only', 'feat'))
    await expectOnce(git, () => repo.git('branch', '-q', '-d', 'feat'))
  })

  it('連續好幾個動作只得一則', async () => {
    const { git } = await startGit()
    await expectOnce(git, () => {
      repo.git('switch', '-q', '-c', 'feat')
      repo.git('commit', '-q', '--allow-empty', '-m', 'feat')
      repo.git('switch', '-q', 'main')
      repo.git('merge', '-q', '--ff-only', 'feat')
      repo.git('branch', '-q', '-d', 'feat')
    })
  })

  it('只改 src/ 的檔案與 App 的讀取指令不通知', async () => {
    repo.git('switch', '-q', '-c', 'feat')
    repo.write('src/a.ts', 'feat')
    repo.commitAll('feat')
    repo.git('switch', '-q', 'main')
    repo.write('src/b.ts', 'b')
    repo.commitAll('main')
    const { git } = await startGit()

    repo.write('src/a.ts', 'changed')
    repo.write('src/new.ts', 'new')
    await wait(SETTLE_MS)
    expect(git).not.toHaveBeenCalled()

    const runner = repo.runner()
    const head = repo.git('rev-parse', 'HEAD')
    expect((await readGitState(runner)).kind).toBe('ready')
    expect((await readGitHistory(runner)).kind).toBe('ready')
    expect((await readGitCommit(runner, head)).kind).toBe('ready')
    expect((await previewMerge(runner, { head, targetSha: repo.git('--no-optional-locks', 'rev-parse', 'feat') })).kind).toBe('clean')
    expect((await readUncommittedChanges(runner)).kind).toBe('ready')
    expect(await readRoadmapGit(`${repo.repo}/openspec`)).toBeDefined()
    await wait(SETTLE_MS)
    expect(git).not.toHaveBeenCalled()
  })

  it('specrun-commit- 開頭的檔案不通知，同批有別的變動時通知一則', async () => {
    const { git } = await startGit()

    repo.write('.git/specrun-commit-read-abc', 'x')
    repo.write('.git/specrun-commit-read-abc.lock', 'x')
    repo.remove('.git/specrun-commit-read-abc')
    repo.remove('.git/specrun-commit-read-abc.lock')
    await wait(SETTLE_MS)
    expect(git).not.toHaveBeenCalled()

    await expectOnce(git, () => {
      repo.write('.git/specrun-commit-read-abc', 'x')
      repo.write('.git/refs/heads/main', repo.read('.git/refs/heads/main'))
    })
  })

  it('持續有事件超過 2 秒時先送一則，停下後再送一則', async () => {
    const { git } = await startGit()

    for (let index = 0; index < 13; index++) {
      repo.write('.git/busy', `${index}`)
      await wait(200)
    }
    expect(git).toHaveBeenCalledTimes(1)
    await wait(SETTLE_MS)
    expect(git).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['不存在', () => repo.remove('.git')],
    ['是檔案', () => {
      repo.remove('.git')
      repo.write('.git', 'gitdir: elsewhere')
    }],
  ])('.git %s時檔案變動通知照常', async (_name, arrange) => {
    arrange()
    const { change, git, mod } = await startGit()

    repo.write('openspec/changes/a/tasks.md', 'y')
    await wait(SETTLE_MS)
    expect(change).toHaveBeenCalledTimes(1)
    expect(git).not.toHaveBeenCalled()
    expect(mod.isWatching()).toBe(true)
  })

  it.each([
    ['.git', true],
    ['openspec', false],
  ])('%s 的監看中途出錯，另一個照常通知', async (broken, watching) => {
    const created = new Map<string, FSWatcher>()
    vi.doMock('node:fs', async (importOriginal) => {
      const fs = await importOriginal<typeof import('node:fs')>()
      return {
        ...fs,
        watch: (...args: Parameters<typeof fs.watch>) => {
          const watcher = fs.watch(...args)
          created.set(path.basename(String(args[0])), watcher)
          return watcher
        },
      }
    })
    try {
      const { change, git, mod } = await startGit()

      created.get(broken)!.emit('error', new Error('boom'))
      expect(mod.isWatching()).toBe(watching)

      repo.write('openspec/changes/a/tasks.md', 'y')
      repo.git('commit', '-q', '--allow-empty', '-m', 'after error')
      await wait(SETTLE_MS)
      expect(change).toHaveBeenCalledTimes(broken === 'openspec' ? 0 : 1)
      expect(git).toHaveBeenCalledTimes(broken === '.git' ? 0 : 1)
    }
    finally {
      vi.doUnmock('node:fs')
    }
  })

  it('只有 git 的訂閱者時 commit 也會通知', async () => {
    vi.doMock('./project-state', () => ({ currentProjectPath: async () => root }))
    const mod = await import('./change-watcher')
    const git = vi.fn()
    unsubscribers.push(mod.subscribeToGitChanges(git))
    await vi.waitFor(() => expect(mod.isWatching()).toBe(true))
    await wait(700)

    await expectOnce(git, () => repo.git('commit', '-q', '--allow-empty', '-m', 'only git'))
  })

  it('切換專案後舊專案不再通知', async () => {
    const { git, mod } = await startGit()
    const old = repo
    const next = createTestRepo()
    next.write('openspec/changes/a/tasks.md', 'x')
    next.commitAll()
    root = next.repo
    await mod.remountWatcher()
    await wait(700)
    git.mockClear()

    old.git('commit', '-q', '--allow-empty', '-m', 'old')
    await wait(SETTLE_MS)
    expect(git).not.toHaveBeenCalled()
    await expectOnce(git, () => next.git('commit', '-q', '--allow-empty', '-m', 'new'))
    next.destroy()
  })
})
