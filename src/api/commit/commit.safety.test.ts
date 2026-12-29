import type { GitActionResult } from '../git/types'
import type { Override, TestRepo } from './test-repo'
import { execFileSync } from 'node:child_process'
import { chmodSync, lstatSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readChanges } from './changes'
import { commitFiles } from './commit'
import { createTestRepo } from './test-repo'

let t: TestRepo

beforeEach(() => {
  t = createTestRepo()
  for (const name of ['a.ts', 'b.ts', 'c.ts', 'gone.ts', 'old.ts', 'dir/in.ts'])
    t.write(name, `${name}\n`)
  t.commitAll()
})

afterEach(() => {
  expect(readdirSync(join(t.repo, '.git')).filter(name => name.startsWith('specrun'))).toEqual([])
  t.destroy()
})

function commit(paths: string[], options: { cwd?: string, override?: Override } = {}): Promise<GitActionResult> {
  return commitFiles(t.runner(options), { branch: 'main', message: 'feat: x', paths })
}

const committed = () => t.git('show', '--format=', '--name-status', '--no-renames', 'HEAD').split('\n')

function worktree(): [string, string][] {
  return (readdirSync(t.repo, { recursive: true }) as string[])
    .filter(path => path !== '.git' && !path.startsWith('.git/'))
    .sort()
    .flatMap((path): [string, string][] => {
      const full = join(t.repo, path)
      const stat = lstatSync(full)
      if (stat.isDirectory())
        return []
      return [[path, stat.isSymbolicLink() ? `-> ${readlinkSync(full)}` : `${stat.mode & 0o111 ? 'x' : '-'} ${readFileSync(full, 'utf8')}`]]
    })
}

const snapshot = () => ({ head: t.git('rev-parse', 'HEAD'), index: t.git('ls-files', '-s'), status: t.status(), worktree: worktree() })

function messUp() {
  t.write('a.ts', 'selected\n')
  t.write('sel-new.ts', 'selected new\n')
  t.write('b.ts', 'staged\n')
  t.git('add', 'b.ts')
  t.write('b.ts', 'staged\nlater\n')
  t.write('staged-new.ts', 'one\n')
  t.git('add', 'staged-new.ts')
  t.write('staged-new.ts', 'one\ntwo\n')
  t.git('rm', '-q', 'gone.ts')
  t.git('mv', 'old.ts', 'renamed.ts')
  t.write('c.ts', 'unstaged\n')
  t.write('loose.ts', 'loose\n')
}

const SELECTED = ['a.ts', 'sel-new.ts']
const UNSELECTED_STATUS = 'MM b.ts\n M c.ts\nD  gone.ts\nR  old.ts -> renamed.ts\nAM staged-new.ts\n?? loose.ts'

function unselected() {
  return {
    index: t.git('ls-files', '-s', '--', 'b.ts', 'c.ts', 'gone.ts', 'old.ts', 'renamed.ts', 'staged-new.ts', 'loose.ts'),
    worktree: worktree().filter(([path]) => !SELECTED.includes(path)),
  }
}

const HOOKS: [string, string, string, boolean][] = [
  [
    'lint-staged：stash 備份、git add，失敗時 reset --hard 再還原',
    'backup=$(git stash create) && git stash store -q "$backup"\necho formatted >> a.ts\ngit add a.ts',
    'git reset -q --hard HEAD\ngit stash apply -q --index "$backup"\ngit stash drop -q\nexit 1',
    true,
  ],
  [
    'stash push --keep-index 再 pop',
    'git stash push -q --keep-index\ngrep -q selected a.ts || exit 1\ngit stash pop -q',
    'exit 1',
    false,
  ],
  [
    'pre-commit 框架：沒暫存的修改存成 patch，checkout 後再套回',
    'git diff --binary > "$HOME/patch"\ngit checkout -q -- .\necho formatted >> a.ts\ngit add a.ts\ngit apply --allow-empty "$HOME/patch"\necho all checks passed',
    'exit 1',
    true,
  ],
]

describe('commitFiles: 檢查程式自己動 git', () => {
  it.each(HOOKS)('%s：成功時只多出勾選的檔案，沒勾選的內容與暫存不變', async (_name, script, _onFailure, formats) => {
    messUp()
    const before = unselected()
    t.hook('pre-commit', script)

    expect(await commit(SELECTED)).toEqual({ ok: true })

    expect(committed()).toEqual(['M\ta.ts', 'A\tsel-new.ts'])
    expect(t.git('show', 'HEAD:a.ts')).toBe(formats ? 'selected\nformatted' : 'selected')
    expect(unselected()).toEqual(before)
    expect(t.status()).toBe(UNSELECTED_STATUS)
  })

  it('lint-staged 檢查沒過、自己還原：索引與每個檔案跟按下前相同', async () => {
    const [, script, onFailure] = HOOKS[0]!
    messUp()
    const before = snapshot()
    t.hook('pre-commit', `${script}\n${onFailure}`)

    expect((await commit(SELECTED)).ok).toBe(false)

    expect(snapshot()).toEqual(before)
  })
})

describe('commitFiles: 失敗與逾時之後跟按下前相同', () => {
  it.each<[string, () => void]>([
    ['pre-commit 失敗', () => t.hook('pre-commit', 'exit 1')],
    ['commit-msg 失敗', () => t.hook('commit-msg', 'exit 1')],
    ['簽章失敗', () => {
      t.git('config', 'commit.gpgSign', 'true')
      t.git('config', 'gpg.program', 'false')
    }],
    ['沒有 email', () => t.git('config', '--unset', 'user.email')],
  ])('%s', async (_name, break_) => {
    messUp()
    break_()
    const before = snapshot()

    expect((await commit(SELECTED)).ok).toBe(false)

    expect(snapshot()).toEqual(before)
  })

  it('索引從頭到尾被別的工具鎖住：沒有 commit，也不刪別人的鎖', async () => {
    messUp()
    const before = snapshot()
    t.write('.git/index.lock', '')

    const result = await commit(SELECTED)

    expect(result).toMatchObject({ ok: false, failure: { action: 'commit', output: expect.stringContaining('index.lock') } })
    expect(t.exists('.git/index.lock')).toBe(true)
    t.remove('.git/index.lock')
    expect(snapshot()).toEqual(before)
  })

  function cutAfter(ms: number): Override {
    return (args, options) => {
      if (!args.includes('commit'))
        return
      try {
        execFileSync('git', args, {
          cwd: t.repo,
          env: { ...t.env, GIT_INDEX_FILE: options.env!.GIT_INDEX_FILE! },
          input: options.input,
          timeout: ms,
          stdio: ['pipe', 'ignore', 'ignore'],
        })
      }
      catch {
        return { kind: 'timed-out', stdout: '', stderr: '' }
      }
    }
  }

  it('真的把停在 pre-commit 的 git 停掉：跟按下前相同', async () => {
    messUp()
    t.hook('pre-commit', 'exec sleep 3')
    const before = snapshot()

    const result = await commit(SELECTED, { override: cutAfter(500) })

    expect(result).toMatchObject({ ok: false, failure: { action: 'commit', reason: 'It did not finish within 5 minutes.' } })
    expect(snapshot()).toEqual(before)
  }, 15_000)

  it('真的把停在 post-commit 的 git 停掉：commit 已經完成就算成功', async () => {
    messUp()
    t.hook('post-commit', 'exec sleep 3')

    expect(await commit(SELECTED, { override: cutAfter(1500) })).toEqual({ ok: true })

    expect(committed()).toEqual(['M\ta.ts', 'A\tsel-new.ts'])
    expect(t.status()).toBe(UNSELECTED_STATUS)
  }, 15_000)
})

describe('commitFiles: 權限、symlink 與特殊的索引', () => {
  it('只改了執行權限；沒勾選的權限改變留著', async () => {
    chmodSync(join(t.repo, 'a.ts'), 0o755)
    chmodSync(join(t.repo, 'b.ts'), 0o755)

    expect(await commit(['a.ts'])).toEqual({ ok: true })

    expect(t.git('ls-tree', 'HEAD', 'a.ts')).toMatch(/^100755 /)
    expect(t.git('ls-tree', 'HEAD', 'b.ts')).toMatch(/^100644 /)
    expect(t.status()).toBe(' M b.ts')
  })

  it('新的 symlink、檔案換成 symlink、指向資料夾與指向不存在的 symlink', async () => {
    symlinkSync('dir', join(t.repo, 'to-dir'))
    symlinkSync('nowhere', join(t.repo, 'broken'))
    t.remove('b.ts')
    symlinkSync('a.ts', join(t.repo, 'b.ts'))

    expect(await commit(['to-dir', 'broken', 'b.ts'])).toEqual({ ok: true })

    for (const path of ['to-dir', 'broken', 'b.ts'])
      expect(t.git('ls-tree', 'HEAD', path)).toMatch(/^120000 /)
    expect(t.git('show', 'HEAD:to-dir')).toBe('dir')
    expect(t.status()).toBe('')
  })

  it.each<[string, string[], string[], string]>([
    ['只勾選刪除裡面的檔案', ['dir/in.ts'], ['D\tdir/in.ts'], '?? dir\n?? elsewhere/in.ts'],
    ['全部勾選', ['dir', 'dir/in.ts', 'elsewhere/in.ts'], ['A\tdir', 'D\tdir/in.ts', 'A\telsewhere/in.ts'], ''],
  ])('資料夾換成 symlink：%s', async (_name, paths, expected, left) => {
    t.write('elsewhere/in.ts', 'other\n')
    rmSync(join(t.repo, 'dir'), { recursive: true })
    symlinkSync('elsewhere', join(t.repo, 'dir'))

    expect(await commit(paths)).toEqual({ ok: true })

    expect(committed()).toEqual(expected)
    expect(t.status()).toBe(left)
  })

  it.each([true, false])('用 git add -N 登記過的檔案（勾選：%s）', async (selected) => {
    t.write('intent.ts', 'intent\n')
    t.git('add', '-N', 'intent.ts')
    t.write('a.ts', 'a2\n')

    const read = await readChanges(t.runner())
    expect(read).toMatchObject({ kind: 'ready', files: [{ path: 'a.ts' }, { path: 'intent.ts', status: 'A', content: { kind: 'text', diff: expect.stringContaining('\n+intent\n') } }] })
    expect(await commit(selected ? ['a.ts', 'intent.ts'] : ['a.ts'])).toEqual({ ok: true })

    expect(committed()).toEqual(selected ? ['M\ta.ts', 'A\tintent.ts'] : ['M\ta.ts'])
    expect(t.status()).toBe(selected ? '' : ' A intent.ts')
  })

  it.each([
    ['core.splitIndex', 'true'],
    ['index.version', '4'],
    ['core.untrackedCache', 'true'],
  ])('索引的設定 %s=%s', async (key, value) => {
    t.git('config', key, value)
    t.git('update-index', '--force-write-index')
    messUp()

    expect(await commit(SELECTED)).toEqual({ ok: true })

    expect(committed()).toEqual(['M\ta.ts', 'A\tsel-new.ts'])
    expect(t.status()).toBe(UNSELECTED_STATUS)
  })

  it('macOS 分解形式的檔名', async () => {
    const name = 'cafe\u0301.ts'
    t.write(name, 'x\n')
    const read = await readChanges(t.runner())
    const paths = read.kind === 'ready' ? read.files.map(file => file.path) : []

    expect(await commit(paths)).toEqual({ ok: true })

    expect(t.status()).toBe('')
  })

  it('子模組換到別的 commit：之後才打開 diff.ignoreSubmodules，暫存的紀錄照樣更新', async () => {
    const identity = ['-c', 'user.name=t', '-c', 'user.email=t@e']
    t.git('init', '-q', 'sub')
    t.git('-C', 'sub', ...identity, 'commit', '-q', '--allow-empty', '-m', '1')
    t.git('add', 'sub')
    t.git('commit', '-q', '-m', 'sub')
    t.git('-C', 'sub', ...identity, 'commit', '-q', '--allow-empty', '-m', '2')
    t.hook('post-commit', 'git config diff.ignoreSubmodules all')

    expect(await commit(['sub'])).toEqual({ ok: true })

    expect(t.git('rev-parse', 'HEAD:sub')).toBe(t.git('-C', 'sub', 'rev-parse', 'HEAD'))
    expect(t.git('rev-parse', ':sub')).toBe(t.git('rev-parse', 'HEAD:sub'))
  })

  it('worktree 裡讀取與失敗的 commit 都不改動兩邊', async () => {
    const side = join(t.root, 'side')
    t.git('worktree', 'add', '-q', '-b', 'side', side)
    execFileSync('sh', ['-c', 'echo side > a.ts; echo n > n.ts'], { cwd: side })
    t.write('a.ts', 'main side\n')
    t.hook('pre-commit', 'exit 1')
    const state = () => [t.git('-C', side, 'status', '--porcelain'), t.git('-C', side, 'ls-files', '-s'), t.status()]
    const before = state()

    const read = await readChanges(t.runner({ cwd: side }))
    expect(read).toMatchObject({ kind: 'ready', files: [{ path: 'a.ts' }, { path: 'n.ts' }] })
    expect((await commitFiles(t.runner({ cwd: side }), { branch: 'side', message: 'x', paths: ['a.ts', 'n.ts'] })).ok).toBe(false)

    expect(state()).toEqual(before)
    expect((readdirSync(join(t.repo, '.git/worktrees/side')) as string[]).filter(name => name.startsWith('specrun'))).toEqual([])
  })
})
