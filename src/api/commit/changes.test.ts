import type { ChangedFile } from './changes'
import type { Override, TestRepo } from './test-repo'
import { chmodSync, readdirSync, readFileSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseDiff, readChanges, readUncommittedChanges } from './changes'
import { commitFiles } from './commit'
import { createTestRepo } from './test-repo'

let t: TestRepo

beforeEach(() => {
  t = createTestRepo()
  for (const name of ['a.ts', 'b.ts', 'gone.ts', 'old.ts'])
    t.write(name, `${name}\n`)
  t.commitAll()
})

afterEach(() => t.destroy())

async function files(runner = t.runner()): Promise<ChangedFile[]> {
  const read = await readChanges(runner)
  if (read.kind !== 'ready')
    throw new Error(read.output)
  return read.files
}

async function fileOf(path: string, runner = t.runner()): Promise<ChangedFile | undefined> {
  return (await files(runner)).find(file => file.path === path)
}

const diffOf = (file: ChangedFile | undefined) => file?.content.kind === 'text' ? file.content.diff : null

describe('readChanges: 每一種檔案', () => {
  it('沒有修改時是空的，不另建索引', async () => {
    const runner = t.runner()

    expect(await readChanges(runner)).toEqual({ kind: 'ready', head: t.git('rev-parse', 'HEAD'), files: [] })
    expect(runner.calls.some(({ args }) => args.includes('read-tree'))).toBe(false)
  })

  it('改、刪、新增、改名：記號、修改內容與內容的代碼', async () => {
    t.write('a.ts', 'a.ts\n改過\n')
    t.remove('gone.ts')
    t.write('new.ts', 'new\n')
    t.git('mv', 'old.ts', 'renamed.ts')

    const read = await files()

    expect(read.map(({ path, status, from }) => [path, status, from])).toEqual([['a.ts', 'M', undefined], ['gone.ts', 'D', undefined], ['new.ts', 'A', undefined], ['renamed.ts', 'R', 'old.ts']])
    expect(diffOf(read[0])).toMatch(/^diff --git a\/a\.ts b\/a\.ts\n[\s\S]*\n a\.ts\n\+改過\n$/)
    expect(diffOf(read[1])).toContain('\n-gone.ts\n')
    expect(diffOf(read[2])).toContain('\n+new\n')
    expect(diffOf(read[3])).toMatch(/--- a\/old\.ts[\s\S]*\n-old\.ts\n[\s\S]*\+\+\+ b\/renamed\.ts[\s\S]*\n\+old\.ts\n/)
    expect(read[0]!.id).toBe(`index ${t.git('rev-parse', 'HEAD:a.ts')}..${t.git('hash-object', 'a.ts')} 100644`)
    expect(new Set(read.map(file => file.id)).size).toBe(4)
  })

  it('已暫存、只暫存一部分：都是跟上一筆 commit 比的完整修改', async () => {
    t.write('a.ts', 'a.ts\nstaged\n')
    t.write('b.ts', 'b.ts\nstaged\n')
    t.write('new.ts', 'staged\n')
    t.git('add', '-A')
    t.write('b.ts', 'b.ts\nstaged\nlater\n')
    t.write('new.ts', 'staged\nlater\n')

    expect(diffOf(await fileOf('a.ts'))).toContain('\n+staged\n')
    expect(diffOf(await fileOf('b.ts'))).toContain('\n+staged\n+later\n')
    expect(diffOf(await fileOf('new.ts'))).toContain('\n+staged\n+later\n')
  })

  it('不是文字的檔案只有代碼；空檔案、只改權限、換成 symlink 都讀得到', async () => {
    writeFileSync(join(t.repo, 'logo.png'), new Uint8Array([137, 80, 0, 1, 2]))
    t.write('empty.txt', '')
    t.write('.gitattributes', '*.min.js -diff\n')
    t.write('x.min.js', 'x\n')
    chmodSync(join(t.repo, 'a.ts'), 0o755)
    t.remove('b.ts')
    symlinkSync('a.ts', join(t.repo, 'b.ts'))

    expect((await fileOf('logo.png'))).toMatchObject({ status: 'A', content: { kind: 'binary' }, id: expect.stringContaining(t.git('hash-object', 'logo.png')) })
    expect((await fileOf('x.min.js'))?.content).toEqual({ kind: 'binary' })
    expect(diffOf(await fileOf('empty.txt'))).toContain('new file mode 100644')
    expect((await fileOf('a.ts'))?.id).toBe('old mode 100644 new mode 100755')
    expect(diffOf(await fileOf('b.ts'))).toMatch(/deleted file mode 100644[\s\S]*new file mode 120000/)
  })

  it('中文、空白、[、*、引號與 Tab 的檔名', async () => {
    const names = ['新 檔.ts', '[a].ts', '*.ts', 'say "hi".ts', 'back\\slash.ts', 'tab\there.ts', 'a b/a b.ts']
    for (const name of names)
      t.write(name, `${name}\n`)

    const read = await files()

    expect(read.map(file => file.path).sort()).toEqual([...names].sort())
    for (const file of read)
      expect(diffOf(file)).toContain(`\n+${file.path}\n`)
  })

  it('另一個 repo：標出來、沒有內容，也不影響其他檔案', async () => {
    for (const path of ['vendor/nested', 'empty-nested'])
      t.git('init', '-q', path)
    t.write('vendor/nested/k.ts', 'k\n')
    t.git('-C', 'vendor/nested', '-c', 'user.name=t', '-c', 'user.email=t@e', 'commit', '-q', '--allow-empty', '-m', 'n')
    t.write('new.ts', 'new\n')

    expect((await files()).map(({ path, content }) => [path, content.kind])).toEqual([['empty-nested/', 'other-repo'], ['new.ts', 'text'], ['vendor/nested/', 'other-repo']])
    expect(await readUncommittedChanges(t.runner())).toMatchObject({ kind: 'ready', files: [{ otherRepo: true }, { path: 'new.ts', otherRepo: false }, { otherRepo: true }] })
  })

  it('專案是子資料夾：列出整個 repo 的檔案，路徑相對於 repo 根目錄', async () => {
    t.write('apps/web/a.ts', 'web\n')
    t.write('a.ts', 'changed\n')

    const read = await files(t.runner({ cwd: join(t.repo, 'apps/web') }))

    expect(read.map(file => file.path)).toEqual(['a.ts', 'apps/web/a.ts'])
    expect(diffOf(read[0])).toContain('\n+changed\n')
    expect(diffOf(read[1])).toContain('\n+web\n')
  })

  it('暫存後又刪掉的新檔案、強制加入的忽略檔案、從 git 移除但還在的檔案', async () => {
    t.write('.git/info/exclude', '*.log\n')
    t.write('temp.ts', 'temp\n')
    t.write('kept.log', 'kept\n')
    t.git('add', '-f', 'temp.ts', 'kept.log')
    t.remove('temp.ts')
    t.git('rm', '-q', '--cached', 'gone.ts')

    const read = await files()

    expect(read.map(({ path, status }) => [path, status])).toEqual([['gone.ts', 'D'], ['kept.log', 'A'], ['temp.ts', 'D']])
    expect(diffOf(read[0])).toBe('')
    expect(diffOf(read[1])).toContain('\n+kept\n')
    expect(diffOf(read[2])).toBe('')
  })

  it('改名後舊的路徑又有新檔案：兩筆各有自己的內容', async () => {
    t.git('mv', 'old.ts', 'renamed.ts')
    t.write('old.ts', 'fresh\n')

    expect(diffOf(await fileOf('renamed.ts'))).not.toContain('fresh')
    expect(diffOf(await fileOf('old.ts'))).toContain('\n+fresh\n')
  })

  it('只改檔名的大小寫', async () => {
    t.git('mv', 'old.ts', 'Old.ts')

    const file = await fileOf('Old.ts')

    expect(file).toMatchObject({ status: 'R', from: 'old.ts' })
    expect(diffOf(file)).toMatch(/--- a\/old\.ts[\s\S]*\+\+\+ b\/Old\.ts/)
  })
})

describe('readChanges: 內容的代碼', () => {
  it('同一個檔案又改過就不同，沒改就相同', async () => {
    t.write('a.ts', 'one\n')
    t.write('new.ts', 'one\n')
    const before = await files()

    expect((await files()).map(file => file.id)).toEqual(before.map(file => file.id))
    t.write('a.ts', 'two\n')
    t.write('new.ts', 'two\n')
    const after = await files()

    for (const [index, file] of after.entries())
      expect(file.id).not.toBe(before[index]!.id)
  })
})

describe('readChanges: 不受使用者設定影響', () => {
  it('改變輸出格式的設定都打開', async () => {
    for (const [key, value] of Object.entries({ 'color.ui': 'always', 'core.quotePath': 'true', 'diff.noprefix': 'true', 'diff.mnemonicPrefix': 'true', 'diff.external': 'false', 'diff.renames': 'copies', 'diff.relative': 'true', 'diff.submodule': 'log', 'status.renames': 'copies' }))
      t.git('config', key, value)
    t.write('新.ts', 'x\n')
    t.write('a.ts', 'y\n')

    const read = await files()

    expect(read.map(file => file.path)).toEqual(['a.ts', '新.ts'])
    expect(diffOf(read[0])).toMatch(/^diff --git a\/a\.ts b\/a\.ts\n/)
    expect(diffOf(read[1])).toContain('\n+x\n')
  })
})

describe('readChanges: 不改動 repo', () => {
  it('讀取前後索引、git status 與 .git 裡的檔案都相同', async () => {
    t.write('a.ts', 'staged\n')
    t.git('add', 'a.ts')
    t.write('a.ts', 'later\n')
    t.write('new.ts', 'new\n')
    t.git('mv', 'old.ts', 'renamed.ts')
    const snapshot = () => ({ index: readFileSync(join(t.repo, '.git/index')).toString('hex'), status: t.status(), files: readdirSync(join(t.repo, '.git'), { recursive: true }).sort() })
    const before = snapshot()

    await files()

    expect(snapshot()).toEqual(before)
  })

  it('上次中斷留下的檔案不影響', async () => {
    t.write('.git/specrun-commit-read', 'broken')
    t.write('.git/specrun-commit-read.lock', '')
    const before = new Date(Date.now() - 25 * 60 * 60_000)
    for (const name of ['specrun-commit-read', 'specrun-commit-read.lock'])
      utimesSync(join(t.repo, '.git', name), before, before)
    t.write('a.ts', 'x\n')

    expect(diffOf(await fileOf('a.ts'))).toContain('\n+x\n')
    expect(readdirSync(join(t.repo, '.git')).filter(name => name.startsWith('specrun'))).toEqual([])
  })

  it('同時讀兩次，結果都完整', async () => {
    t.write('a.ts', 'x\n')
    t.write('new.ts', 'y\n')
    const pause = () => t.runner({ override: () => new Promise(resolve => setTimeout(resolve, 2)) })

    const [first, second] = await Promise.all([files(pause()), files(pause())])

    expect(first.map(file => file.path)).toEqual(['a.ts', 'new.ts'])
    expect(second).toEqual(first)
  })
})

describe('readChanges: 內容超過輸出上限', () => {
  it('一個檔案一個檔案讀，最多同時 8 個；太長的只留代碼', async () => {
    const line = `${'x'.repeat(99)}\n`
    t.write('huge.txt', line.repeat(170_000))
    t.git('mv', 'old.ts', 'renamed.ts')
    for (let n = 0; n < 20; n++)
      t.write(`small/${n}.ts`, `${n}\n`)
    let running = 0
    let most = 0
    const runner = t.runner({ override: async (args) => {
      if (!args.includes('diff'))
        return
      most = Math.max(most, ++running)
      await new Promise(resolve => setTimeout(resolve, 5))
      running--
    } })

    const read = await files(runner)

    expect(read).toHaveLength(22)
    expect(read[0]).toMatchObject({ path: 'huge.txt', content: { kind: 'too-long' }, id: expect.stringContaining(t.git('hash-object', 'huge.txt')) })
    expect(diffOf(read[1])).toMatch(/--- a\/old\.ts[\s\S]*\+\+\+ b\/renamed\.ts/)
    expect(diffOf(read.find(file => file.path === 'small/7.ts'))).toContain('\n+7\n')
    expect(most).toBe(8)
  }, 30_000)
})

describe('readChanges: 讀不到', () => {
  it('不是 repo、沒有 commit、git 逾時', async () => {
    expect(await readChanges(t.runner({ cwd: t.root }))).toMatchObject({ kind: 'read-failed', output: expect.stringContaining('not a git repository') })

    t.write('a.ts', 'x\n')
    expect(await readUncommittedChanges(t.runner({ override: args => args.includes('diff') ? { kind: 'timed-out', stdout: '', stderr: '' } : undefined })))
      .toEqual({ kind: 'read-failed', output: 'git did not finish within 15 seconds.' })

    t.git('checkout', '-q', '--orphan', 'fresh')
    expect(await readChanges(t.runner())).toEqual({ kind: 'read-failed', output: 'No commits yet' })
  })

  it('索引一時被別的工具鎖住：隔一下再試', async () => {
    t.write('a.ts', 'x\n')
    t.write('.git/index.lock', '')
    setTimeout(() => t.remove('.git/index.lock'), 100)

    expect((await files()).map(file => file.path)).toEqual(['a.ts'])
  })
})

describe('parseDiff', () => {
  it('內容裡有像標頭的文字時不切開', () => {
    const text = 'diff --git a/x b/x\nindex 1..2 100644\n--- a/x\n+++ b/x\n@@ -1 +1,2 @@\n-diff --git a/y b/y\n+\rdiff --git a/z b/z\n+Binary files a and b differ\n'

    expect([...parseDiff(text)]).toEqual([['x', { id: 'index 1..2 100644', text, binary: false }]])
  })
})

describe('readChanges: 有檔案讀不到', () => {
  it('讀不到的只列檔名，其他照常讀出並可以 commit，結果沒有 .env 的內容', async () => {
    t.write('.env', 'API_KEY=hunter2\n')
    t.write('a.ts', 'x\n')
    t.write('z.psd', 'z\n')
    chmodSync(join(t.repo, 'z.psd'), 0)

    const read = await readChanges(t.runner())
    if (read.kind !== 'ready')
      throw new Error(read.output)

    expect(read.files.map(({ path, content }) => [path, content.kind])).toEqual([['.env', 'text'], ['a.ts', 'text'], ['z.psd', 'unreadable']])
    expect(JSON.stringify(await readUncommittedChanges(t.runner()))).not.toContain('hunter2')
    expect(await commitFiles(t.runner(), { branch: 'main', message: 'feat: a', paths: ['a.ts'] })).toEqual({ ok: true })
  })

  it('必要的 filter 執行不了：結果相同', async () => {
    t.git('config', 'filter.lfs.clean', 'no-such-program')
    t.git('config', 'filter.lfs.required', 'true')
    t.write('.gitattributes', '*.psd filter=lfs\n')
    t.write('.env', 'API_KEY=hunter2\n')
    t.write('z.psd', 'z\n')

    const read = await readChanges(t.runner())
    if (read.kind !== 'ready')
      throw new Error(read.output)

    expect(read.files.map(({ path, content }) => [path, content.kind])).toEqual([['.env', 'text'], ['.gitattributes', 'text'], ['z.psd', 'unreadable']])
  })

  it('整份讀取失敗時，原因不帶 git 已經印出的內容', async () => {
    t.write('a.ts', 'x\n')
    const override: Override = args => args.includes('diff') ? { kind: 'timed-out', stdout: '+API_KEY=hunter2', stderr: '' } : undefined

    expect(JSON.stringify(await readChanges(t.runner({ override })))).not.toContain('hunter2')
  })

  it('git 以非零結束而讀取失敗時，原因只取 stderr', async () => {
    t.write('a.ts', 'x\n')
    let diffs = 0
    const override: Override = (args) => {
      if (!args.includes('diff'))
        return
      return ++diffs < 3 ? { kind: 'failed', message: 'too long', tooLong: true } : { kind: 'exited', status: 128, stdout: '+API_KEY=hunter2', stderr: 'fatal: bad' }
    }

    expect(await readChanges(t.runner({ override }))).toEqual({ kind: 'read-failed', output: 'fatal: bad' })
  })

  it('取消之後不再讀下一批', async () => {
    for (let index = 0; index < 20; index++)
      t.write(`${index}.ts`, 'x\n')
    const stop = new AbortController()
    let diffs = 0
    const override: Override = (args) => {
      if (!args.includes('diff'))
        return
      diffs++
      if (args.at(-1) === '--')
        return { kind: 'failed', message: 'too long', tooLong: true }
      if (diffs === 9)
        stop.abort()
    }

    expect((await readChanges(t.runner({ override }), stop.signal)).kind).toBe('read-failed')
    expect(diffs).toBe(9)
  })
})
