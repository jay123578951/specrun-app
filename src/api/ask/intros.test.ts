import type { AiToolAnswer } from '../ai-tools'
import type { AskHost } from './ask'
import type { AskRecordFiles } from './records'
import type { TestFiles } from './test-files'
import type { ProjectIntro, ProjectIntroRequest } from './types'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listIntros, saveIntro, writeIntro } from './intros'
import { listRecords } from './records'
import { createTestFiles } from './test-files'

const PATHS = ['/專案/ds', '/專案/ui', '/專案/water']
const listed = async () => PATHS

let disk: Map<string, string>
let files: AskRecordFiles

beforeEach(() => {
  disk = new Map()
  files = {
    list: async () => [...disk.keys()],
    read: async name => disk.get(name)!,
    write: async (name, contents) => void disk.set(name, contents),
    rename: async (from, to) => {
      disk.set(to, disk.get(from)!)
      disk.delete(from)
    },
    remove: async name => void disk.delete(name),
  }
})

const save = (path: unknown, text: unknown) => saveIntro(files, listed, path, text)
const mine = (path: string, text: string): ProjectIntro => ({ path, text, by: 'user' })

async function saved(): Promise<ProjectIntro[]> {
  const result = await listIntros(files)
  if (!result.ok)
    throw new Error(result.message)
  return result.intros
}

describe('介紹的讀寫', () => {
  it('檔案不存在：沒有任何介紹', async () => {
    expect(await saved()).toEqual([])
    expect(disk.size).toBe(0)
  })

  it('存了再讀相同，只留下一個檔案', async () => {
    const text = ' -會員「申請」\n$HOME @a "b"？'
    expect(await save(PATHS[0], text)).toEqual({ ok: true })
    expect(await saved()).toEqual([mine(PATHS[0]!, text)])
    expect([...disk.keys()]).toEqual(['intros.json'])
  })

  it('改一個不影響其他；AI 寫的被改過就算使用者的', async () => {
    const other: ProjectIntro = { path: PATHS[1]!, text: '另一個', by: 'ai' }
    disk.set('intros.json', JSON.stringify({ version: 1, intros: [{ path: PATHS[0], text: '舊的', by: 'ai' }, other] }))

    await save(PATHS[0], '新的')

    expect(await saved()).toEqual([other, mine(PATHS[0]!, '新的')])
  })

  it.each(['', '  \n\t '])('存空白 %j：刪掉那一筆，其他留著', async (blank) => {
    await save(PATHS[0], '甲')
    await save(PATHS[1], '乙')
    expect(await save(PATHS[0], blank)).toEqual({ ok: true })
    expect(await saved()).toEqual([mine(PATHS[1]!, '乙')])
  })

  it('每次存之前重讀檔案：別處寫好的、已移出清單的介紹都留著', async () => {
    await save(PATHS[0], '甲')
    const elsewhere: ProjectIntro[] = [
      { path: '/移出清單/a', text: '丙', by: 'ai' },
      { path: '/移出清單/b', text: '丁', by: 'user' },
    ]
    disk.set('intros.json', JSON.stringify({ version: 1, intros: [mine(PATHS[0]!, '甲'), ...elsewhere] }))

    await save(PATHS[1], '乙')

    expect(await saved()).toEqual([mine(PATHS[0]!, '甲'), ...elsewhere, mine(PATHS[1]!, '乙')])
  })

  it('3 個同時存都留著', async () => {
    await Promise.all(PATHS.map(path => save(path, path)))
    expect(await saved()).toEqual(PATHS.map(path => mine(path, path)))
  })

  it.each([
    ['壞掉的 JSON', '{"version":1,"intros":['],
    ['空檔案', ''],
    ['不是物件', 'null'],
    ['version 不認得', '{"version":2,"intros":[]}'],
    ['沒有 intros', '{"version":1}'],
    ['其中一筆格式不對', JSON.stringify({ version: 1, intros: [mine('/a', '甲'), { path: '/b', text: '乙', by: 'other' }] })],
    ['其中一筆是空的介紹', JSON.stringify({ version: 1, intros: [mine('/a', ' ')] })],
    ['同一個專案有兩筆', JSON.stringify({ version: 1, intros: [mine('/a', '甲'), mine('/a', '乙')] })],
  ])('%s：回報錯誤，不寫入', async (_, contents) => {
    disk.set('intros.json', contents)

    expect(await listIntros(files)).toEqual({ ok: false, message: expect.stringMatching(/^Could not read the project intros: /) })
    for (const text of ['新的', ''])
      expect(await save(PATHS[0], text)).toEqual({ ok: false, message: expect.stringMatching(/^Could not save this intro: /) })
    expect([...disk]).toEqual([['intros.json', contents]])
  })

  it('讀不到時回報原因，不寫入', async () => {
    await save(PATHS[0], '甲')
    const before = disk.get('intros.json')
    const { read } = files
    files.read = async () => Promise.reject(new Error('EACCES'))

    expect(await listIntros(files)).toEqual({ ok: false, message: 'Could not read the project intros: EACCES' })
    expect(await save(PATHS[1], '乙')).toEqual({ ok: false, message: 'Could not save this intro: EACCES' })
    files.read = read
    expect(disk.get('intros.json')).toBe(before)
  })

  it.each(['write', 'rename'] as const)('%s 失敗：舊內容還在、沒有暫存檔，下一次照常存', async (step) => {
    await save(PATHS[0], '甲')
    const original = files[step]
    const { write } = files
    files[step] = async (name: string, contents: string) => {
      if (step === 'write')
        await write(name, contents.slice(0, 10))
      throw new Error('ENOSPC')
    }

    expect(await save(PATHS[0], '新的')).toEqual({ ok: false, message: 'Could not save this intro: ENOSPC' })
    expect([...disk.keys()]).toEqual(['intros.json'])
    expect(await saved()).toEqual([mine(PATHS[0]!, '甲')])

    files[step] = original
    expect(await save(PATHS[1], '乙')).toEqual({ ok: true })
  })

  it.each([
    ['不在清單的專案', '/別的', '甲', 'This project is not in the project list.'],
    ['路徑不是文字', undefined, '甲', 'The request is not valid.'],
    ['內容不是文字', PATHS[0], null, 'The request is not valid.'],
  ])('%s：拒絕，不寫入', async (_, path, text, reason) => {
    expect(await save(path, text)).toEqual({ ok: false, message: `Could not save this intro: ${reason}` })
    expect(disk.size).toBe(0)
  })

  it('問過的問題清單不受 intros.json 影響', async () => {
    await save(PATHS[0], '甲')
    expect(await listRecords(files)).toEqual({ ok: true, records: [] })
  })
})

describe('請 AI 寫介紹', () => {
  let t: TestFiles
  let paths: string[]
  const read = vi.fn<AskHost['read']>()

  beforeEach(() => {
    t = createTestFiles()
    t.write({ 'ds/README.md': '會員系統', 'ui/README.md': '畫面元件' })
    paths = [join(t.root, 'ds'), join(t.root, 'ui'), join(t.root, 'gone')]
    read.mockReset().mockResolvedValue({ kind: 'answered', text: '@intro\n會員管理系統' })
  })

  afterEach(() => t.destroy())

  const write = (over: Partial<ProjectIntroRequest> = {}, signal = new AbortController().signal) =>
    writeIntro({ ...t.host, listed: async () => paths, read }, files, { path: paths[0]!, tool: 'claude', sample: null, replace: false, ...over }, signal)
  const saveHere = (path: string, text: string) => saveIntro(files, async () => paths, path, text)
  const written = (text: string) => ({ kind: 'written', intro: { path: paths[0], text, by: 'ai' } })
  const failed = (reason: string, toolFailed = false) => ({ kind: 'failed', reason, toolFailed })

  it('只傳那一個專案的資料夾，寫好後存成 AI 寫的', async () => {
    expect(await write()).toEqual(written('會員管理系統'))
    const [tool, reading] = read.mock.calls[0]!
    expect(tool).toBe('claude')
    expect(reading.folders).toEqual([paths[0]])
    expect(reading.input).toContain('會員系統')
    expect(reading.input).not.toContain(paths[1])
    expect(await saved()).toEqual([{ path: paths[0], text: '會員管理系統', by: 'ai' }])
  })

  it('重寫時給 AI 的是檔案的開頭，不是存起來的介紹', async () => {
    await saveHere(paths[0]!, '寫錯的舊介紹')
    await write({ replace: true })
    const { input } = read.mock.calls[0]![1]
    expect(input).toContain('The beginning of README.md:\n會員系統')
    expect(input).not.toContain('寫錯的舊介紹')
  })

  it('資料夾打不開、專案不在清單、要求不合法：不執行 AI', async () => {
    expect(await write({ path: paths[2]! })).toEqual(failed('Could not find or open the folder of gone.'))
    expect(await write({ path: t.root })).toEqual(failed('This project is not in the project list.'))
    for (const over of [{ tool: 'other' as 'claude' }, { sample: 1 as unknown as string }, { replace: 'no' as unknown as boolean }])
      expect(await write(over)).toEqual(failed('The request is not valid.'))
    expect(read).not.toHaveBeenCalled()
    expect(disk.size).toBe(0)
  })

  it.each([
    [false, '使用者寫的', 'user'],
    [true, '會員管理系統', 'ai'],
  ] as const)('replace 是 %s 而寫完時已經有介紹', async (replace, text, by) => {
    read.mockImplementation(async () => {
      await saveHere(paths[0]!, '使用者寫的')
      return { kind: 'answered', text: '@intro\n會員管理系統' }
    })
    expect(await write({ replace })).toEqual({ kind: 'written', intro: { path: paths[0], text, by } })
    expect(await saved()).toEqual([{ path: paths[0], text, by }])
  })

  it.each<[string, AiToolAnswer, object]>([
    ['AI 失敗', { kind: 'failed', reason: 'limit' }, failed('limit', true)],
    ['中途停止', { kind: 'cancelled' }, { kind: 'cancelled' }],
    ['認不出介紹', { kind: 'answered', text: 'I cannot read it.' }, failed('Claude did not answer with an intro.')],
  ])('%s：原本的介紹不變', async (_, answer, result) => {
    await saveHere(paths[0]!, '原本的')
    read.mockResolvedValue(answer)
    expect(await write({ replace: true })).toEqual(result)
    expect(await saved()).toEqual([mine(paths[0]!, '原本的')])
  })

  it('認不出 Codex 寫的介紹：原因寫 OpenAI', async () => {
    read.mockResolvedValue({ kind: 'answered', text: 'I cannot read it.' })
    expect(await write({ tool: 'codex' })).toEqual(failed('OpenAI did not answer with an intro.'))
  })

  it('寫好但存不進去', async () => {
    files.rename = async () => Promise.reject(new Error('ENOSPC'))
    expect(await write()).toEqual(failed('Could not save this intro: ENOSPC'))
    expect(disk.size).toBe(0)
  })

  it('寫的期間專案移出清單：不存', async () => {
    read.mockImplementation(async () => {
      paths = paths.slice(1)
      return { kind: 'answered', text: '@intro\n系統' }
    })
    expect(await write()).toEqual(failed('Could not save this intro: This project is not in the project list.'))
    expect(disk.size).toBe(0)
  })

  it('3 個同時寫好都留著', async () => {
    t.write({ 'water/README.md': '水情系統' })
    paths = [join(t.root, 'ds'), join(t.root, 'ui'), join(t.root, 'water')]
    let answerAll!: () => void
    const allReading = new Promise<void>(resolve => answerAll = resolve)
    read.mockImplementation(async () => {
      if (read.mock.calls.length === paths.length)
        answerAll()
      await allReading
      return { kind: 'answered', text: '@intro\n系統' }
    })

    await Promise.all(paths.map(path => write({ path })))

    expect((await saved()).sort((a, b) => a.path.localeCompare(b.path))).toEqual(paths.map(path => ({ path, text: '系統', by: 'ai' })))
  })

  it('寫好與清空同時發生：清掉的不回來，剛寫好的留著', async () => {
    await saveHere(paths[1]!, '要清掉的')
    let clearing!: Promise<unknown>
    read.mockImplementation(async () => {
      clearing = saveHere(paths[1]!, '')
      return { kind: 'answered', text: '@intro\n系統' }
    })

    await write()
    await clearing

    expect(await saved()).toEqual([{ path: paths[0], text: '系統', by: 'ai' }])
  })

  it('用指定的那一家，sample 傳給 AI', async () => {
    await write({ tool: 'codex', sample: '會員怎麼申請？' })
    const [tool, reading] = read.mock.calls[0]!
    expect(tool).toBe('codex')
    expect(reading.input).toContain('name="sample">\n會員怎麼申請？\n</block-')
  })

  it('清單上的路徑是捷徑：讓 AI 讀實際的資料夾，介紹記在清單上的路徑', async () => {
    t.link('shortcut', 'ds')
    paths = [join(t.root, 'shortcut')]
    expect(await write()).toEqual(written('會員管理系統'))
    expect(read.mock.calls[0]![1].folders).toEqual([join(t.root, 'ds')])
    expect((await saved()).map(intro => intro.path)).toEqual([paths[0]])
  })

  it('回答完的瞬間才停止：花過額度的結果照樣存', async () => {
    const controller = new AbortController()
    read.mockImplementation(async () => {
      controller.abort()
      return { kind: 'answered', text: '@intro\n會員管理系統' }
    })
    expect(await write({}, controller.signal)).toEqual(written('會員管理系統'))
    expect((await saved()).map(intro => intro.text)).toEqual(['會員管理系統'])
  })

  it('存介紹的檔案壞掉：不覆蓋它', async () => {
    disk.set('intros.json', '{')
    expect(await write({ replace: true })).toEqual(failed(expect.stringMatching(/^Could not save this intro: /)))
    expect([...disk]).toEqual([['intros.json', '{']])
  })

  it('已經停止時不執行 AI', async () => {
    expect(await write({}, AbortSignal.abort())).toEqual({ kind: 'cancelled' })
    expect(read).not.toHaveBeenCalled()
  })
})
