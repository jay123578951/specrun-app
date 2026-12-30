import type { SourceFileHost } from './source-file'
import type { TestFiles } from './test-files'
import { chmodSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { readFile, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_SOURCE_BYTES, readSourceFile } from './source-file'
import { createTestFiles } from './test-files'

const MISSING = { ok: false, reason: 'Could not find this file. It may have been moved or removed.' }
const OUTSIDE = { ok: false, reason: 'This file is outside the project, so Specrun does not open it.' }
const SECRET = { ok: false, reason: 'This file may contain passwords or keys, so Specrun does not open it.' }
const NOT_TEXT = { ok: false, reason: 'This is not a text file, so it cannot be shown here.' }

let t: TestFiles
let ds: string
let listed: string[]
let host: SourceFileHost

beforeEach(() => {
  t = createTestFiles()
  t.write({ 'ds/src/submit.ts': 'const days = 30\n', 'other/notes.md': '別的專案' })
  ds = join(t.root, 'ds')
  listed = [ds]
  host = {
    openProject: t.host.openProject,
    listFolder: t.host.listFolder,
    listed: async () => listed,
    resolve: path => realpath(path),
    stat: t.host.stat,
    readBytes: vi.fn(path => readFile(path)),
  }
})

afterEach(() => t.destroy())

const read = (path: string, project = ds) => readSourceFile(host, project, path)

describe('讀來源的檔案', () => {
  it('交出現在的內容、位置與修改時間；檔名可以有中文、空白與連續的點', async () => {
    expect(await read('src/submit.ts')).toEqual({
      ok: true,
      path: 'src/submit.ts',
      fullPath: join(ds, 'src/submit.ts'),
      text: 'const days = 30\n',
      modifiedAt: statSync(join(ds, 'src/submit.ts')).mtimeMs,
    })
    t.write({ 'ds/文件/審核 規則..md': '三十天', 'ds/empty.md': '' })
    expect(await read('文件/審核 規則..md')).toMatchObject({ ok: true, path: '文件/審核 規則..md', text: '三十天' })
    expect(await read('empty.md')).toMatchObject({ ok: true, text: '' })
  })

  it('專案不在清單時寫出名稱，沒有讀任何檔案', async () => {
    listed = []
    expect(await read('src/submit.ts')).toEqual({ ok: false, reason: 'ds is no longer in the project list. Add it back to open this file.' })
    expect(host.readBytes).not.toHaveBeenCalled()
  })

  it('專案的資料夾已經不在', async () => {
    listed = [join(t.root, 'moved')]
    expect(await read('a.md', listed[0])).toEqual({ ok: false, reason: 'Could not find or open the folder of moved.' })
  })

  it.each(['../other/notes.md', 'src/../../other/notes.md', 'src/../src/submit.ts', '..', '/etc/hosts', ''])('不收 %j', async (path) => {
    expect(await read(path)).toEqual(OUTSIDE)
    expect(host.readBytes).not.toHaveBeenCalled()
  })

  it.each(['.env', 'config/.ENV.local', 'secrets/token.txt'])('不打開像密碼的檔案 %s', async (path) => {
    t.write({ [`ds/${path}`]: 'TOKEN=1' })
    expect(await read(path)).toEqual(SECRET)
    expect(host.readBytes).not.toHaveBeenCalled()
  })

  it('連結檔照實際的位置檢查：專案外與 `.env` 都不打開，專案裡的照常', async () => {
    t.write({ 'ds/.env': 'TOKEN=1' })
    t.link('ds/out.md', 'other/notes.md')
    t.link('ds/outside', 'other')
    t.link('ds/env.md', 'ds/.env')
    t.link('ds/inside.ts', 'ds/src/submit.ts')
    expect(await read('out.md')).toEqual(OUTSIDE)
    expect(await read('outside/notes.md')).toEqual(OUTSIDE)
    expect(await read('env.md')).toEqual(SECRET)
    expect(host.readBytes).not.toHaveBeenCalled()
    expect(await read('inside.ts')).toMatchObject({ ok: true, path: 'src/submit.ts' })
  })

  it.each([
    '.git/config',
    '.GIT/config',
    'lib/x/.git/config',
    '.git/specrun-app/metadata.json',
    '.git/specrun-app/parked/loose.md',
    '.git/specrun-app/parked/add-ask-page/.git/config',
    'lib/x/.git/specrun-app/parked/add-ask-page/proposal.md',
  ])('不打開 `.git` 裡的檔案 %s', async (path) => {
    t.write({ [`ds/${path}`]: 'url = https://me:token@example.com' })
    expect(await read(path)).toEqual(SECRET)
    expect(host.readBytes).not.toHaveBeenCalled()
  })

  it('連結檔指到 `.git` 裡的檔案時不打開，放在 parked 裡的也一樣', async () => {
    t.write({
      'ds/.git/config': 'url = https://me:token@example.com',
      'ds/lib/x/.git/config': 'url = https://me:token@example.com',
      'ds/.git/specrun-app/parked/add-ask-page/proposal.md': 'Park',
    })
    t.link('ds/config.md', 'ds/.git/config')
    t.link('ds/module.md', 'ds/lib/x/.git/config')
    t.link('ds/.git/specrun-app/parked/add-ask-page/design.md', 'ds/.git/config')
    for (const path of ['config.md', 'module.md', '.git/specrun-app/parked/add-ask-page/design.md', 'openspec/changes/add-ask-page/design.md'])
      expect(await read(path), path).toEqual(SECRET)
    expect(host.readBytes).not.toHaveBeenCalled()
  })

  it.each([
    '.git/specrun-app/parked/add-ask-page/proposal.md',
    '.git/specrun-app/parked/add-ask-page/specs/ask/spec.md',
    '.github/workflows/ci.yml',
    '.gitignore',
    'docs/git/config',
  ])('照樣打開 %s', async (path) => {
    t.write({ [`ds/${path}`]: '內容' })
    expect(await read(path)).toMatchObject({ ok: true, path, text: '內容' })
  })

  it('名稱開頭跟專案一樣的隔壁資料夾算專案外', async () => {
    t.write({ 'ds-old/a.md': '舊' })
    t.link('ds/a.md', 'ds-old/a.md')
    expect(await read('a.md')).toEqual(OUTSIDE)
  })

  it('剛好 2 MB 可以打開，多一個位元組就不讀', async () => {
    t.write({ 'ds/full.md': 'a'.repeat(MAX_SOURCE_BYTES), 'ds/over.md': 'a'.repeat(MAX_SOURCE_BYTES + 1) })
    expect(await read('full.md')).toMatchObject({ ok: true })
    vi.mocked(host.readBytes).mockClear()
    expect(await read('over.md')).toEqual({ ok: false, reason: 'This file is larger than 2 MB, so it cannot be shown here.' })
    expect(host.readBytes).not.toHaveBeenCalled()
  })

  it('含 `\\0` 與不是 UTF-8 的不是文字檔；資料夾不是檔案', async () => {
    t.write({ 'ds/nul.txt': 'a\0b' })
    writeFileSync(join(ds, 'logo.png'), Uint8Array.of(0x89, 0x50, 0x4E, 0x47))
    expect(await read('nul.txt')).toEqual(NOT_TEXT)
    expect(await read('logo.png')).toEqual(NOT_TEXT)
    expect(await read('src')).toEqual({ ok: false, reason: 'This is not a file.' })
  })

  it('檔案或上層資料夾沒有讀取權限', async () => {
    const denied = { ok: false, reason: 'Specrun does not have permission to read this file.' }
    t.write({ 'ds/locked.md': '鎖', 'ds/closed/a.md': '鎖' })
    chmodSync(join(ds, 'locked.md'), 0)
    chmodSync(join(ds, 'closed'), 0)
    expect(await read('locked.md')).toEqual(denied)
    expect(await read('closed/a.md')).toEqual(denied)
    chmodSync(join(ds, 'closed'), 0o755)
  })

  it('其他讀取錯誤寫出原本的訊息；查完大小才被刪掉的算找不到', async () => {
    vi.mocked(host.readBytes).mockRejectedValueOnce(new Error('EIO: i/o error, read'))
    expect(await read('src/submit.ts')).toEqual({ ok: false, reason: 'Could not read this file: EIO: i/o error, read' })
    vi.mocked(host.readBytes).mockRejectedValueOnce(new Error('ENOENT: no such file or directory, open'))
    expect(await read('src/submit.ts')).toEqual(MISSING)
  })
})

describe('找搬走後的檔案', () => {
  const PROPOSAL = 'openspec/changes/add-ask-page/proposal.md'

  it('原本的位置有檔案就用它', async () => {
    t.write({ [`ds/${PROPOSAL}`]: '進行中', 'ds/openspec/changes/archive/2026-01-01-add-ask-page/proposal.md': '封存' })
    expect(await read(PROPOSAL)).toMatchObject({ path: PROPOSAL, text: '進行中' })
  })

  it('封存過兩次用日期新的；新的那次沒有這個檔案就用舊的', async () => {
    t.write({
      'ds/openspec/changes/archive/2026-01-09-add-ask-page/proposal.md': '舊',
      'ds/openspec/changes/archive/2026-01-09-add-ask-page/specs/ask/spec.md': '舊規格',
      'ds/openspec/changes/archive/2026-12-01-add-ask-page/proposal.md': '新',
      'ds/openspec/changes/archive/2026-12-31-add-ask-page-again/proposal.md': '別的 change',
    })
    const archived = 'openspec/changes/archive/2026-12-01-add-ask-page/proposal.md'
    expect(await read(PROPOSAL)).toMatchObject({ path: archived, fullPath: join(ds, archived), text: '新' })
    expect(await read('openspec/changes/add-ask-page/specs/ask/spec.md')).toMatchObject({ text: '舊規格' })
  })

  it.each(['2026-01-01-kickoff', '2026-12-29-2026-01-01-kickoff'])('名稱像日期的 change 封存成 %s', async (dir) => {
    t.write({ [`ds/openspec/changes/archive/${dir}/design.md`]: '設計' })
    expect(await read('openspec/changes/2026-01-01-kickoff/design.md')).toMatchObject({ ok: true, path: `openspec/changes/archive/${dir}/design.md` })
  })

  it('被 Park 之後，專案沒有封存過任何 change 也找得到；封存的優先', async () => {
    t.write({ 'ds/.git/specrun-app/parked/add-ask-page/proposal.md': 'Park' })
    expect(await read(PROPOSAL)).toMatchObject({ path: '.git/specrun-app/parked/add-ask-page/proposal.md', text: 'Park' })
    t.write({ 'ds/openspec/changes/archive/2026-01-01-add-ask-page/proposal.md': '封存' })
    expect(await read(PROPOSAL)).toMatchObject({ text: '封存' })
  })

  it('搬走後的位置是指到專案外的連結檔時不打開', async () => {
    t.write({ 'ds/openspec/changes/archive/2026-01-01-add-ask-page/design.md': '設計' })
    t.link('ds/openspec/changes/archive/2026-01-01-add-ask-page/proposal.md', 'other/notes.md')
    expect(await read(PROPOSAL)).toEqual(OUTSIDE)
  })

  it('搬走後的檔案照樣檢查大小與是不是文字檔', async () => {
    const folder = 'ds/openspec/changes/archive/2026-01-01-add-ask-page'
    t.write({ [`${folder}/proposal.md`]: 'a'.repeat(MAX_SOURCE_BYTES + 1), [`${folder}/design.md`]: 'a\0b' })
    expect(await read(PROPOSAL)).toEqual({ ok: false, reason: 'This file is larger than 2 MB, so it cannot be shown here.' })
    expect(await read('openspec/changes/add-ask-page/design.md')).toEqual(NOT_TEXT)
  })

  it('都沒有、`.git` 是檔案、不是 change 的文件、change 名稱是 archive 時找不到', async () => {
    t.write({ 'ds/.git': 'gitdir: ../x', 'ds/openspec/changes/archive/2026-01-01-archive/a.md': '' })
    for (const path of [PROPOSAL, 'openspec/roadmap/ask.md', 'openspec/changes/archive/a.md'])
      expect(await read(path)).toEqual(MISSING)
  })

  it('專案路徑是連結時，用實際的位置', async () => {
    t.link('alias', 'ds')
    listed = [join(t.root, 'alias')]
    rmSync(join(ds, 'openspec'), { recursive: true, force: true })
    t.write({ 'ds/openspec/changes/archive/2026-01-01-add-ask-page/proposal.md': '封存' })
    expect(await read(PROPOSAL, listed[0])).toMatchObject({ ok: true, fullPath: join(realpathSync(ds), 'openspec/changes/archive/2026-01-01-add-ask-page/proposal.md') })
  })
})
