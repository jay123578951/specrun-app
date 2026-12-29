import type { GitActionResult, GitRunOutcome } from '../git/types'
import type { Override, TestRepo } from './test-repo'
import { execFile } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GIT_ENV } from '../git/args'
import { commitFiles } from './commit'
import { createTestRepo } from './test-repo'

let t: TestRepo

beforeEach(() => {
  t = createTestRepo()
  for (const name of ['a.ts', 'b.ts', 'old.ts'])
    t.write(name, `${name}\n`)
  t.commitAll()
})

afterEach(() => {
  expect(readdirSync(join(t.repo, '.git')).filter(name => name.startsWith('specrun'))).toEqual([])
  t.destroy()
})

function commit(paths: string[], { message = 'feat: x', branch = 'main', ...options }: { message?: string, branch?: string, cwd?: string, override?: Override } = {}): Promise<GitActionResult> {
  return commitFiles(t.runner(options), { branch, message, paths })
}

const head = () => t.git('rev-parse', 'HEAD')
const committed = () => t.git('-c', 'core.quotePath=false', 'show', '--format=', '--name-status', '--no-renames', 'HEAD').split('\n')
const output = (name: string) => readFileSync(join(t.root, name), 'utf8')
const inCommit = (path: string) => t.git('show', `HEAD:${path}`)

function failure(result: GitActionResult) {
  if (result.ok)
    throw new Error('expected a failure')
  return result.failure
}

async function expectNoCommit(run: () => Promise<GitActionResult>) {
  const before = [head(), t.status(), t.git('ls-files', '-s')]
  const result = failure(await run())
  expect([head(), t.status(), t.git('ls-files', '-s')]).toEqual(before)
  return result
}

describe('commitFiles: 只 commit 勾選的檔案', () => {
  it('只 commit 一部分：沒勾選的檔案內容與暫存都不變', async () => {
    t.write('a.ts', 'a2\n')
    t.write('b.ts', 'b2\n')
    t.git('add', 'b.ts')
    t.write('b.ts', 'b3\n')
    t.write('new.ts', 'new\n')

    expect(await commit(['a.ts'])).toEqual({ ok: true })

    expect(committed()).toEqual(['M\ta.ts'])
    expect(t.status()).toBe('MM b.ts\n?? new.ts')
    expect(t.git('show', ':b.ts')).toBe('b2')
    expect(t.read('b.ts')).toBe('b3\n')
  })

  it('還沒加入 git 的檔案、刪除的檔案', async () => {
    t.write('c.ts', 'c\n')
    t.remove('b.ts')

    expect(await commit(['c.ts', 'b.ts'])).toEqual({ ok: true })

    expect(committed()).toEqual(['D\tb.ts', 'A\tc.ts'])
    expect(t.status()).toBe('')
  })

  it('改名的檔案：同時有舊名稱的刪除與新名稱的新增', async () => {
    t.git('mv', 'old.ts', 'new.ts')

    expect(await commit(['new.ts'])).toEqual({ ok: true })

    expect(committed()).toEqual(['A\tnew.ts', 'D\told.ts'])
    expect(t.status()).toBe('')
  })

  it('只改檔名的大小寫也 commit 得到', async () => {
    t.git('mv', 'old.ts', 'Old.ts')

    expect(await commit(['Old.ts'])).toEqual({ ok: true })

    expect(committed()).toEqual(['A\tOld.ts', 'D\told.ts'])
    expect(t.status()).toBe('')
  })

  it('改名後舊的路徑又有新檔案，只勾選改名的那一筆', async () => {
    t.git('mv', 'old.ts', 'new.ts')
    t.write('old.ts', 'fresh\n')

    expect(await commit(['new.ts'])).toEqual({ ok: true })

    expect(committed()).toEqual(['A\tnew.ts', 'D\told.ts'])
    expect(t.status()).toBe('?? old.ts')
  })

  it('只暫存了一部分：commit 整個檔案', async () => {
    t.write('a.ts', 'staged\n')
    t.git('add', 'a.ts')
    t.write('a.ts', 'staged\nlater\n')

    expect(await commit(['a.ts'])).toEqual({ ok: true })

    expect(inCommit('a.ts')).toBe('staged\nlater')
    expect(t.status()).toBe('')
  })

  it('檔案換成同名的資料夾：只勾選刪除的那一筆，資料夾裡的檔案不會跟著 commit', async () => {
    t.remove('old.ts')
    t.write('old.ts/inner.ts', 'inner\n')
    t.write('b.ts', 'b2\n')
    t.git('add', 'b.ts')

    expect(await commit(['old.ts'])).toEqual({ ok: true })

    expect(committed()).toEqual(['D\told.ts'])
    expect(t.status()).toBe('M  b.ts\n?? old.ts/inner.ts')
  })

  it('檔名有中文、[、*：只 commit 那一個檔案', async () => {
    for (const name of ['[ab].ts', '*.ts', '新 檔.ts', 'c.ts'])
      t.write(name, 'x\n')
    t.write('a.ts', 'changed\n')

    expect(await commit(['[ab].ts', '*.ts', '新 檔.ts'])).toEqual({ ok: true })

    expect(committed().sort()).toEqual(['A\t*.ts', 'A\t[ab].ts', 'A\t新 檔.ts'])
    expect(t.status()).toBe(' M a.ts\n?? c.ts')
  })

  it('專案是 repo 的子資料夾：只有勾選的檔案', async () => {
    t.write('apps/web/a.ts', 'web\n')
    t.write('a.ts', 'changed\n')

    expect(await commit(['apps/web/a.ts'], { cwd: join(t.repo, 'apps/web') })).toEqual({ ok: true })

    expect(committed()).toEqual(['A\tapps/web/a.ts'])
    expect(t.status()).toBe(' M a.ts')
  })

  it('在 worktree 裡 commit', async () => {
    const side = join(t.root, 'side')
    t.git('worktree', 'add', '-q', '-b', 'side', side)
    writeFileSync(join(side, 'a.ts'), 'side\n')

    expect(await commit(['a.ts'], { cwd: side, branch: 'side' })).toEqual({ ok: true })

    expect(t.git('show', 'side:a.ts')).toBe('side')
    expect(t.git('-C', side, 'status', '--porcelain')).toBe('')
    expect(inCommit('a.ts')).toBe('a.ts')
  })

  it('強制加入的忽略檔案', async () => {
    t.write('.git/info/exclude', '*.log\n')
    t.write('kept.log', 'x\n')
    t.git('add', '-f', 'kept.log')

    expect(await commit(['kept.log'])).toEqual({ ok: true })

    expect(committed()).toEqual(['A\tkept.log'])
    expect(t.status()).toBe('')
  })

  it('勾選另一個 repo：記下它目前的 commit', async () => {
    t.git('init', '-q', 'nested')
    t.git('-C', 'nested', '-c', 'user.name=t', '-c', 'user.email=t@e', 'commit', '-q', '--allow-empty', '-m', 'n')

    expect(await commit(['nested/'])).toEqual({ ok: true })

    expect(t.git('ls-tree', 'HEAD', 'nested')).toBe(`160000 commit ${t.git('-C', 'nested', 'rev-parse', 'HEAD')}\tnested`)
  })

  it('451 個檔案', async () => {
    const names = Array.from({ length: 451 }, (_, n) => `many/${n}.ts`)
    for (const name of names)
      t.write(name, name)
    t.write('a.ts', 'left\n')

    expect(await commit(names)).toEqual({ ok: true })

    expect(committed()).toHaveLength(451)
    expect(t.status()).toBe(' M a.ts')
  })
})

describe('commitFiles: 沒有東西可以 commit', () => {
  const nothing = { action: 'commit', reason: 'The selected files have no changes to commit.' }

  it.each<[string, string[]]>([
    ['勾選的檔案已經沒有修改', ['a.ts']],
    ['不存在的檔案', ['nope.ts', '../outside.ts', '--all']],
    ['沒有勾選', []],
  ])('%s', async (_name, paths) => {
    t.write('b.ts', 'b2\n')
    t.hook('pre-commit', `touch '${join(t.root, 'ran')}'`)

    expect(await expectNoCommit(() => commit(paths))).toMatchObject(nothing)
    expect(existsSync(join(t.root, 'ran'))).toBe(false)
  })

  it('從 git 移除但檔案還在：跟其他檔案一起勾選時，移除的暫存留著', async () => {
    t.git('rm', '-q', '--cached', 'old.ts')
    expect(await expectNoCommit(() => commit(['old.ts']))).toMatchObject(nothing)
    t.write('a.ts', 'a2\n')

    expect(await commit(['old.ts', 'a.ts'])).toEqual({ ok: true })

    expect(committed()).toEqual(['M\ta.ts'])
    expect(t.status()).toBe('D  old.ts\n?? old.ts')
  })

  it('訊息是空白', async () => {
    t.write('a.ts', 'a2\n')

    expect(await expectNoCommit(() => commit(['a.ts'], { message: ' \n\t' }))).toMatchObject({ action: 'commit', reason: 'The message is empty.' })
  })
})

describe('commitFiles: 訊息', () => {
  it('中文、# 開頭的行都保留，不受 commit 的設定影響', async () => {
    t.git('config', 'commit.cleanup', 'strip')
    t.git('config', 'commit.verbose', 'true')
    t.write('a.ts', 'a2\n')
    const message = 'feat: 新增「天氣」\n\n# 標題\n- 細項 $HOME `x`\n#123'

    expect(await commit(['a.ts'], { message })).toEqual({ ok: true })

    expect(t.git('log', '-1', '--format=%B')).toBe(message)
  })
})

describe('commitFiles: 專案的檢查程式', () => {
  it('看到的已暫存檔案只有勾選的', async () => {
    t.hook('pre-commit', `git diff --cached --name-only > '${join(t.root, 'seen')}'`)
    t.write('a.ts', 'a2\n')
    t.write('b.ts', 'b2\n')
    t.git('add', 'b.ts')

    expect(await commit(['a.ts'])).toEqual({ ok: true })

    expect(output('seen')).toBe('a.ts\n')
  })

  it('修了格式並重新加入：commit 修正後的內容，之後是乾淨的', async () => {
    t.hook('pre-commit', 'echo formatted >> a.ts\necho generated > made.ts\ngit add a.ts made.ts')
    t.write('a.ts', 'a2\n')

    expect(await commit(['a.ts'])).toEqual({ ok: true })

    expect(inCommit('a.ts')).toBe('a2\nformatted')
    expect(committed()).toEqual(['M\ta.ts', 'A\tmade.ts'])
    expect(t.status()).toBe('')
    expect(t.git('diff-files')).toBe('')
  })

  it('檢查沒過：沒有多出 commit，暫存不變，附上完整的輸出', async () => {
    t.hook('pre-commit', 'echo "a.ts:1 no-unused-vars"\necho "2 problems" >&2\nexit 1')
    t.write('new.ts', 'new\n')
    t.write('b.ts', 'b2\n')
    t.git('add', 'b.ts')

    const result = await expectNoCommit(() => commit(['new.ts']))

    expect(result).toMatchObject({ action: 'commit', reason: 'The commit was stopped by git or by one of the project\'s checks.' })
    expect(result.output).toContain('a.ts:1 no-unused-vars')
    expect(result.output).toContain('2 problems')
    expect(t.status()).toBe('M  b.ts\n?? new.ts')
  })

  it('commit-msg 可以改訊息，也可以擋下', async () => {
    t.hook('commit-msg', 'echo "Checked: yes" >> "$1"')
    t.write('a.ts', 'a2\n')
    expect(await commit(['a.ts'])).toEqual({ ok: true })
    expect(t.git('log', '-1', '--format=%B')).toBe('feat: x\nChecked: yes')

    t.hook('commit-msg', 'echo "error: bad subject" >&2; exit 1')
    t.write('a.ts', 'a3\n')
    expect(await expectNoCommit(() => commit(['a.ts']))).toMatchObject({ reason: 'bad subject' })
  })

  it('用的是使用者的編碼，git 自己的訊息仍是英文', async () => {
    t.env.LANG = 'zh_TW.UTF-8'
    t.env.LC_ALL = 'zh_TW.UTF-8'
    t.hook('pre-commit', `echo "\${LC_ALL-removed} $LANG" > '${join(t.root, 'locale')}'`)
    t.write('a.ts', 'a2\n')
    expect(await commit(['a.ts'])).toEqual({ ok: true })
    expect(output('locale')).toBe('removed zh_TW.UTF-8\n')

    t.git('config', '--unset', 'user.email')
    t.write('a.ts', 'a3\n')
    expect(await expectNoCommit(() => commit(['a.ts']))).toMatchObject({ reason: 'Git doesn\'t know your name and email yet.' })
  })

  it('照專案的簽章設定，簽章失敗就不 commit', async () => {
    t.git('config', 'commit.gpgSign', 'true')
    t.git('config', 'gpg.program', 'false')
    t.write('a.ts', 'a2\n')

    expect(await expectNoCommit(() => commit(['a.ts']))).toMatchObject({ action: 'commit', reason: expect.stringContaining('gpg') })
  })
})

describe('commitFiles: 沒有名字與 email', () => {
  it.each(['user.name', 'user.email'])('沒有 %s：不用電腦的帳號湊一個', async (key) => {
    t.git('config', '--unset', key)
    t.write('a.ts', 'a2\n')

    expect(await expectNoCommit(() => commit(['a.ts']))).toMatchObject({ action: 'commit', reason: 'Git doesn\'t know your name and email yet.' })
  })
})

describe('commitFiles: 確認前狀態變了', () => {
  const changed = { action: 'commit', reason: 'The branches changed. Check the latest status, then try again.' }

  it('目前分支不是彈窗上寫的那一條、不在分支上', async () => {
    t.write('a.ts', 'a2\n')
    t.git('switch', '-q', '-c', 'feat/x')
    expect(await expectNoCommit(() => commit(['a.ts']))).toMatchObject(changed)

    t.git('switch', '-q', '--detach')
    expect(await expectNoCommit(() => commit(['a.ts']))).toMatchObject(changed)
  })

  it.each<[string, () => void]>([
    ['多了一筆 commit', () => t.git('commit', '-q', '--allow-empty', '-m', 'other')],
    ['換了分支', () => t.git('switch', '-q', '-c', 'feat/x')],
  ])('準備好之後才%s：不 commit', async (_name, change) => {
    t.write('a.ts', 'a2\n')
    let after = ''
    const override: Override = (args) => {
      if (args.includes('--quiet')) {
        change()
        after = head()
      }
    }

    expect(failure(await commit(['a.ts'], { override }))).toMatchObject(changed)

    expect(head()).toBe(after)
    expect(t.status()).toBe(' M a.ts')
  })

  it('git commit 開始的那一刻剛好多了一筆：回報失敗並寫明原因', async () => {
    t.write('a.ts', 'a2\n')
    const override: Override = (args) => {
      if (args.includes('commit')) {
        t.write('b.ts', 'b2\n')
        t.git('commit', '-q', '-m', 'other', 'b.ts')
      }
    }

    expect(failure(await commit(['a.ts'], { override }))).toMatchObject({ action: 'commit', reason: expect.stringContaining('another commit was added at the same moment') })

    expect(t.git('log', '--format=%s')).toBe('feat: x\nother\nbase')
    expect(t.status()).toBe('M  b.ts')
    expect(t.read('b.ts')).toBe('b2\n')
  })

  it('合併做到一半、還沒有 commit', async () => {
    t.write('a.ts', 'a2\n')
    t.write('.git/MERGE_HEAD', head())
    expect(await expectNoCommit(() => commit(['a.ts']))).toMatchObject({ action: 'commit', reason: expect.stringContaining('Merge in progress') })
    t.remove('.git/MERGE_HEAD')

    t.git('checkout', '-q', '--orphan', 'fresh')
    expect(failure(await commit(['a.ts'], { branch: 'fresh' }))).toMatchObject({ action: 'commit', reason: 'No commits yet' })
  })
})

describe('commitFiles: 逾時', () => {
  const cutOff = { kind: 'timed-out', stdout: '', stderr: 'waiting' } as const

  it('commit 已經建立才逾時：視為成功，之後是乾淨的', async () => {
    t.write('a.ts', 'a2\n')
    const override: Override = async (args, options) => {
      if (!args.includes('commit'))
        return
      await t.runner().run(args, options)
      return cutOff
    }

    expect(await commit(['a.ts'], { override })).toEqual({ ok: true })

    expect(committed()).toEqual(['M\ta.ts'])
    expect(t.status()).toBe('')
  })

  it('還沒建立就逾時：失敗，最多 5 分鐘', async () => {
    t.write('a.ts', 'a2\n')
    const limits: number[] = []
    const override: Override = (args, { timeoutMs }) => {
      if (args.includes('commit')) {
        limits.push(timeoutMs)
        return cutOff
      }
    }

    expect(await expectNoCommit(() => commit(['a.ts'], { override }))).toEqual({ action: 'commit', reason: 'It did not finish within 5 minutes.', output: 'waiting' })

    expect(limits).toHaveLength(1)
    expect(limits[0]).toBeLessThanOrEqual(300_000)
    expect(limits[0]).toBeGreaterThan(280_000)
  })
})

describe('commitFiles: commit 之後更新暫存的紀錄', () => {
  function lockAfterCommit(release: () => void): Override {
    return async (args, options) => {
      if (!args.includes('commit'))
        return
      const outcome = await t.runner().run(args, options)
      t.write('.git/index.lock', '')
      release()
      return outcome
    }
  }

  it('一時被鎖住：再試就成功', async () => {
    t.write('a.ts', 'a2\n')
    const override = lockAfterCommit(() => setTimeout(() => t.remove('.git/index.lock'), 100))

    expect(await commit(['a.ts'], { override })).toEqual({ ok: true })

    expect(t.status()).toBe('')
  })

  it('一直鎖住：說明 commit 已經完成與解法', async () => {
    t.write('a.ts', 'a2\n')

    const result = failure(await commit(['a.ts'], { override: lockAfterCommit(() => {}) }))

    expect(result).toMatchObject({ action: 'refresh-index', output: expect.stringContaining('index.lock') })
    expect(result.reason).toContain('The commit was made')
    expect(result.reason).toContain('git reset')
    expect(committed()).toEqual(['M\ta.ts'])

    t.remove('.git/index.lock')
    t.git('reset', '-q')
    expect(t.status()).toBe('')
  })
})

describe('commitFiles: 另建的索引', () => {
  it('上次留下的檔案不影響', async () => {
    t.write('.git/specrun-commit-write', 'broken')
    t.write('.git/specrun-commit-write.lock', '')
    const before = new Date(Date.now() - 25 * 60 * 60_000)
    for (const name of ['specrun-commit-write', 'specrun-commit-write.lock'])
      utimesSync(join(t.repo, '.git', name), before, before)
    t.write('a.ts', 'a2\n')

    expect(await commit(['a.ts'])).toEqual({ ok: true })
  })

  it('連按兩下只 commit 一次', async () => {
    t.write('a.ts', 'a2\n')

    const results = await Promise.all([commit(['a.ts']), commit(['a.ts'])])

    expect(results.filter(result => result.ok)).toHaveLength(1)
    expect(t.git('log', '--format=%s')).toBe('feat: x\nbase')
    expect(t.status()).toBe('')
  })
})

// `spawnSync` 會擋住事件迴圈，兩個指令要重疊得改用 `execFile`
const overlapping: Override = (args, options) => {
  if (!args.includes('commit'))
    return
  const env = Object.fromEntries(Object.entries({ ...t.env, ...GIT_ENV, ...options.env }).filter((entry): entry is [string, string] => entry[1] !== null))
  return new Promise((resolve) => {
    const child = execFile('git', args, { cwd: t.repo, env: { ...env, PATH: process.env.PATH! } }, (error, stdout, stderr) => resolve({ kind: 'exited', status: error ? Number(error.code) : 0, stdout, stderr }))
    child.stdin!.end(options.input)
  })
}

describe('commitFiles: 兩次 commit 重疊', () => {
  const waitFor = (name: string) => vi.waitFor(() => expect(existsSync(join(t.root, name))).toBe(true), { timeout: 5000, interval: 20 })
  const release = (name: string) => writeFileSync(join(t.root, name), '')

  function pausingHook(afterB: string) {
    t.hook('pre-commit', `case "$(git diff --cached --name-only)" in
a.ts) touch "${t.root}/a-in"; while [ ! -e "${t.root}/a-go" ]; do sleep 0.05; done ;;
b.ts) ${afterB} ;;
esac`)
    t.write('a.ts', 'a2\n')
    t.write('b.ts', 'b2\n')
  }

  it('後開始的那一筆被檢查程式擋下：先開始的照樣只 commit 自己勾選的', async () => {
    pausingHook('exit 1')

    const a = commit(['a.ts'], { override: overlapping })
    await waitFor('a-in')
    expect((await commit(['b.ts'], { override: overlapping })).ok).toBe(false)
    release('a-go')

    expect(await a).toEqual({ ok: true })
    expect(committed()).toEqual(['M\ta.ts'])
    expect(t.status()).toBe(' M b.ts')
  })

  it('後開始的那一筆還在跑檢查程式：它較晚完成，失敗且不留下改動', async () => {
    pausingHook(`touch "${t.root}/b-in"; while [ ! -e "${t.root}/b-go" ]; do sleep 0.05; done`)

    const a = commit(['a.ts'], { override: overlapping })
    await waitFor('a-in')
    const b = commit(['b.ts'], { override: overlapping })
    await waitFor('b-in')
    release('a-go')
    expect(await a).toEqual({ ok: true })
    release('b-go')

    expect(failure(await b).output).toContain('cannot lock ref')
    expect(t.git('log', '--format=%s')).toBe('feat: x\nbase')
    expect(committed()).toEqual(['M\ta.ts'])
    expect(t.status()).toBe(' M b.ts')
  })
})

describe('commitFiles: 上次中斷留下的另建索引', () => {
  it('超過 1 天的清掉，較新的可能正在使用，留著', async () => {
    const left = (name: string, hours: number) => {
      t.write(`.git/${name}`, '')
      const at = new Date(Date.now() - hours * 60 * 60_000)
      utimesSync(join(t.repo, '.git', name), at, at)
    }
    left('specrun-commit-write-old', 25)
    left('specrun-commit-read-old.lock', 25)
    left('specrun-commit-write-running', 23)
    t.write('a.ts', 'a2\n')

    expect(await commit(['a.ts'])).toEqual({ ok: true })

    expect(readdirSync(join(t.repo, '.git')).filter(name => name.startsWith('specrun'))).toEqual(['specrun-commit-write-running'])
    t.remove('.git/specrun-commit-write-running')
  })
})

describe('commitFiles: post-commit 自己動 commit', () => {
  const bump = 'echo 2 > version; git add version; git commit -q --no-verify -m bump'
  const once = (script: string) => `[ -n "$AGAIN" ] && exit 0\nexport AGAIN=1\n${script}`

  it.each([
    ['再建立一筆', bump],
    ['amend', 'echo 2 > version; git add version; git commit -q --amend --no-edit --no-verify'],
  ])('%s：算成功，之後是乾淨的', async (_, script) => {
    t.hook('post-commit', once(script))
    t.write('a.ts', 'a2\n')

    expect(await commit(['a.ts'])).toEqual({ ok: true })

    expect(t.status()).toBe('')
    expect(inCommit('version')).toBe('2')
  })

  it('再建立一筆之後才逾時：算成功', async () => {
    t.hook('post-commit', once(bump))
    t.write('a.ts', 'a2\n')
    const override: Override = async (args, options) => {
      if (!args.includes('commit'))
        return
      await t.runner().run(args, options)
      return { kind: 'timed-out', stdout: '', stderr: '' }
    }

    expect(await commit(['a.ts'], { override })).toEqual({ ok: true })
    expect(t.status()).toBe('')
  })

  it('開始 commit 的同時別人先建立了一筆：提醒可能被蓋掉', async () => {
    t.write('a.ts', 'a2\n')
    const override: Override = (args) => {
      if (args.includes('commit'))
        t.git('commit', '-q', '--allow-empty', '-m', 'other')
    }

    expect(failure(await commit(['a.ts'], { override })).reason).toContain('may have been undone')
  })
})

describe('commitFiles: git commit 沒有正常結束時認出自己建立的那一筆', () => {
  const cut: GitRunOutcome = { kind: 'timed-out', stdout: '', stderr: 'waiting' }
  const tooLong: GitRunOutcome = { kind: 'failed', message: 'too long', tooLong: true }

  function commitElsewhere() {
    t.write('b.ts', 'b2\n')
    t.git('commit', '-q', '-m', 'other', 'b.ts')
  }

  it.each([['逾時', cut], ['輸出超過上限', tooLong]])('%s而且沒有建立，期間別的工具 commit 了：失敗', async (_, outcome) => {
    t.write('a.ts', 'a2\n')
    const override: Override = (args) => {
      if (!args.includes('commit'))
        return
      commitElsewhere()
      return outcome
    }

    expect(failure(await commit(['a.ts'], { override })).action).toBe('commit')

    expect(t.git('log', '--format=%s')).toBe('other\nbase')
    expect(t.status()).toBe(' M a.ts')
  })

  it('逾時但已經建立，之後別的工具又 commit 了：算成功', async () => {
    t.write('a.ts', 'a2\n')
    const override: Override = async (args, options) => {
      if (!args.includes('commit'))
        return
      await t.runner().run(args, options)
      commitElsewhere()
      return cut
    }

    expect(await commit(['a.ts'], { override })).toEqual({ ok: true })

    expect(t.git('log', '--format=%s')).toBe('other\nfeat: x\nbase')
    expect(t.status()).toBe('')
  })

  it.each([
    ['逾時', 'amend', cut],
    ['逾時', '再建立一筆', cut],
    ['輸出超過上限', 'amend', tooLong],
    ['輸出超過上限', '再建立一筆', tooLong],
  ] as const)('%s但已經建立，post-commit %s過：算成功', async (_, kind, outcome) => {
    const flags = kind === 'amend' ? '--amend --no-edit' : '-m bump'
    t.hook('post-commit', `[ -n "$AGAIN" ] && exit 0\nexport AGAIN=1\necho 2 > version; git add version; git commit -q --no-verify ${flags}`)
    t.write('a.ts', 'a2\n')
    const override: Override = async (args, options) => {
      if (!args.includes('commit'))
        return
      await t.runner().run(args, options)
      return outcome
    }

    expect(await commit(['a.ts'], { override })).toEqual({ ok: true })

    expect(t.status()).toBe('')
    expect(inCommit('version')).toBe('2')
  })
})
