import type { AskRecordFiles } from './records'
import type { AskRecord, Turn } from './types'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteRecord, listRecords, saveRecord } from './records'

const IDS = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'] as const
const ds = { path: '/專案/ds', name: 'ds' }
const water = { path: '/專案/hydrant-desk', name: 'hydrant-desk' }

const base = { question: '-會員「申請」\n$HOME @a "b"？', scope: 'auto' as const, tool: 'claude' as const, askedAt: 1_000, steps: [] }
const done: Turn = {
  ...base,
  scope: [ds, water],
  status: 'done',
  seconds: 19,
  steps: [
    { kind: 'read', project: 'ds', label: 'badge-application', at: 1.5 },
    { kind: 'other', project: null, label: 'ls', at: 3 },
  ],
  answer: {
    projects: [ds, water],
    conclusion: '結論',
    body: '| a | b |\n|---|---|',
    sources: [
      { project: ds, path: 'src/a.ts', name: 'a.ts', notes: [{ text: '說明', line: 3, endLine: 9, mark: '2gosa7pa2gv' }, { text: '另一段', line: 12 }] },
      { project: water, path: 'openspec/specs/x/spec.md', name: 'x', notes: [] },
    ],
  },
}

function recordOf(id: string, turn: Turn = done): AskRecord {
  return { version: 1, id, turns: [turn] }
}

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

async function saved(): Promise<AskRecord[]> {
  const result = await listRecords(files)
  if (!result.ok)
    throw new Error(result.message)
  return result.records
}

describe('紀錄的讀寫', () => {
  it('重開後由新到舊，每一種結果的內容都相同', async () => {
    const records = [
      recordOf(IDS[0], done),
      recordOf(IDS[1], { ...base, askedAt: 3_000, tool: 'codex', status: 'failed', seconds: 2, reason: '額度用完' }),
      recordOf(IDS[2], { ...base, askedAt: 2_000, status: 'stopped', seconds: 12 }),
    ]
    for (const record of records)
      expect(await saveRecord(files, record)).toEqual({ ok: true })

    expect(await saved()).toEqual([records[1], records[2], records[0]])
    expect([...disk.keys()].sort()).toEqual(IDS.map(id => `${id}.json`))
  })

  it('同一時間問的題目，不管檔案列出的順序，排列都相同', async () => {
    for (const id of [...IDS].reverse())
      await saveRecord(files, recordOf(id))
    expect((await saved()).map(record => record.id)).toEqual([...IDS])
  })

  it('好幾次問答存了再讀內容相同，排序看最後一次的時間', async () => {
    const records: AskRecord[] = [
      { version: 1, id: IDS[0], turns: [done, { ...base, askedAt: 9_000, status: 'stopped', seconds: 2 }] },
      recordOf(IDS[1], { ...base, askedAt: 5_000, status: 'stopped', seconds: 1 }),
    ]
    for (const record of [...records].reverse())
      await saveRecord(files, record)

    expect(await saved()).toEqual(records)
  })

  it('三次問答中間那一次壞掉：略過整題，檔案留著', async () => {
    await saveRecord(files, recordOf(IDS[0]))
    disk.set(`${IDS[1]}.json`, JSON.stringify({ version: 1, id: IDS[1], turns: [done, { ...done, answer: undefined }, done] }))

    expect((await saved()).map(record => record.id)).toEqual([IDS[0]])
    expect(disk.has(`${IDS[1]}.json`)).toBe(true)
  })

  it('最後一次是 running 時只有它讀成已停止', async () => {
    await saveRecord(files, { version: 1, id: IDS[0], turns: [done, { ...base, askedAt: 2_000, status: 'running' }] })
    expect((await saved())[0]!.turns).toEqual([done, { ...base, askedAt: 2_000, status: 'stopped', seconds: null }])
  })

  it('running 讀成已停止，不改寫檔案；存的時候仍是 running', async () => {
    await saveRecord(files, recordOf(IDS[0], { ...base, status: 'running' }))
    const before = disk.get(`${IDS[0]}.json`)
    expect(JSON.parse(before!).turns[0].status).toBe('running')

    expect((await saved())[0]!.turns).toEqual([{ ...base, status: 'stopped', seconds: null }])
    expect(disk.get(`${IDS[0]}.json`)).toBe(before)
  })

  it('每一題 running 都讀成已停止，已經列出的動作留著', async () => {
    for (const id of IDS.slice(0, 2))
      await saveRecord(files, recordOf(id, { ...base, steps: done.steps, status: 'running' }))

    const records = await saved()
    expect(records).toHaveLength(2)
    for (const record of records)
      expect(record.turns).toEqual([{ ...base, steps: done.steps, status: 'stopped', seconds: null }])
  })

  it('同一個代號再存一次：取代原本的內容，不多出一題', async () => {
    await saveRecord(files, recordOf(IDS[0], { ...base, status: 'running' }))
    await saveRecord(files, recordOf(IDS[0], done))

    expect(await saved()).toEqual([recordOf(IDS[0], done)])
    expect([...disk.keys()]).toEqual([`${IDS[0]}.json`])
  })

  it('三題之中一題的檔案打不開：列出另外兩題', async () => {
    for (const id of IDS)
      await saveRecord(files, recordOf(id))
    const { read } = files
    files.read = async name => name === `${IDS[1]}.json` ? Promise.reject(new Error('EACCES')) : read(name)

    expect((await saved()).map(record => record.id)).toEqual([IDS[0], IDS[2]])
  })

  it('讀成已停止的紀錄可以再存一次', async () => {
    await saveRecord(files, recordOf(IDS[0], { ...base, status: 'running' }))
    const records = await saved()
    expect(await saveRecord(files, records[0])).toEqual({ ok: true })
    expect(await saved()).toEqual(records)
  })

  it.each<[string, (record: any) => unknown]>([
    ['寫到一半', record => JSON.stringify(record).slice(0, -20)],
    ['空的', () => ''],
    ['不是物件', () => 'null'],
    ['不認得的版本', record => ({ ...record, version: 2 })],
    ['代號跟檔名不同', record => ({ ...record, id: IDS[0] })],
    ['沒有 turns', record => ({ ...record, turns: [] })],
    ['不認得的狀態', record => ({ ...record, turns: [{ ...record.turns[0], status: 'paused' }] })],
    ['不認得的工具', record => ({ ...record, turns: [{ ...record.turns[0], tool: 'other' }] })],
    ['查完卻沒有回答', record => ({ ...record, turns: [{ ...record.turns[0], answer: undefined }] })],
    ['問的時間超出日期範圍', record => ({ ...record, turns: [{ ...record.turns[0], askedAt: 1e300 }] })],
    ['沒有指定任何專案', record => ({ ...record, turns: [{ ...record.turns[0], scope: [] }] })],
    ['第二個動作壞掉', record => ({ ...record, turns: [{ ...record.turns[0], steps: [record.turns[0].steps[0], { kind: 'read' }] }] })],
    ['來源的說明壞掉', record => ({ ...record, turns: [{ ...record.turns[0], answer: { ...record.turns[0].answer, sources: [{ project: ds, path: 'a', name: 'a', notes: ['x'] }] } }] })],
    ['引用內容的代碼不是文字', record => ({ ...record, turns: [{ ...record.turns[0], answer: { ...record.turns[0].answer, sources: [{ project: ds, path: 'a', name: 'a', notes: [{ text: '', line: 1, mark: 1 }] }] } }] })],
  ])('三題之中一題%s：列出另外兩題，檔案留著', async (_, damage) => {
    for (const id of IDS)
      await saveRecord(files, recordOf(id))
    const broken = damage(recordOf(IDS[1]))
    disk.set(`${IDS[1]}.json`, typeof broken === 'string' ? broken : JSON.stringify(broken))

    expect((await saved()).map(record => record.id)).toEqual([IDS[0], IDS[2]])
    expect(disk.size).toBe(3)
  })

  it('只讀紀錄檔：工作資料夾、暫存檔、複製出來的檔案都略過', async () => {
    await saveRecord(files, recordOf(IDS[0]))
    for (const name of ['empty', '.DS_Store', `${IDS[1]}.json.ab12.tmp`, `${IDS[1]}`, `${IDS[1]} copy.json`])
      disk.set(name, disk.get(`${IDS[0]}.json`)!)
    const read = vi.spyOn(files, 'read')

    expect(await saved()).toHaveLength(1)
    expect(read.mock.calls).toEqual([[`${IDS[0]}.json`]])
  })

  it('資料夾讀不到時回失敗，不是沒有問過', async () => {
    files.list = async () => Promise.reject(new Error('EACCES'))
    expect(await listRecords(files)).toEqual({ ok: false, message: 'Could not read the saved questions: EACCES' })
  })

  it.each(['write', 'rename'] as const)('%s 失敗：回失敗、舊的內容還在、沒有留下暫存檔', async (step) => {
    await saveRecord(files, recordOf(IDS[0]))
    const { write } = files
    files[step] = async (name: string, contents: string) => {
      if (step === 'write')
        await write(name, contents.slice(0, 10))
      throw new Error('ENOSPC')
    }
    expect(await saveRecord(files, recordOf(IDS[0], { ...base, status: 'running' }))).toEqual({ ok: false, message: 'Could not save this question: ENOSPC' })
    expect([...disk.keys()]).toEqual([`${IDS[0]}.json`])
    expect(await saved()).toEqual([recordOf(IDS[0])])
  })

  it('不認得的欄位不寫進檔案', async () => {
    const step = { kind: 'read', project: 'ds', label: 'a', at: 1, content: '檔案內容' }
    await saveRecord(files, { ...recordOf(IDS[0]), turns: [{ ...done, steps: [step] }] })
    expect([...disk.values()].join()).not.toContain('檔案內容')
  })

  it.each([undefined, null, 1, '', 'a', '../config', '../../x', `../${IDS[0]}`, `${IDS[0]}/..`, `${IDS[0]}\n`, `{${IDS[0]}}`, [IDS[0]], IDS[0].replaceAll('-', '')])('代號 %j 不是 UUID：存與刪除都拒絕，不碰檔案', async (id) => {
    const touched = vi.fn()
    files = { list: touched, read: touched, write: touched, rename: touched, remove: touched }
    expect(await saveRecord(files, { ...recordOf(IDS[0]), id })).toMatchObject({ ok: false })
    expect(await deleteRecord(files, id)).toMatchObject({ ok: false })
    expect(touched).not.toHaveBeenCalled()
  })

  it('刪除只動那一題，再刪一次不出錯', async () => {
    for (const id of IDS)
      await saveRecord(files, recordOf(id))
    expect(await deleteRecord(files, IDS[1])).toEqual({ ok: true })
    expect(await deleteRecord(files, IDS[1])).toEqual({ ok: true })
    expect((await saved()).map(record => record.id)).toEqual([IDS[0], IDS[2]])
  })

  it('刪不掉時回失敗', async () => {
    files.remove = async () => Promise.reject(new Error('EPERM'))
    expect(await deleteRecord(files, IDS[0])).toEqual({ ok: false, message: 'Could not delete this question: EPERM' })
  })
})
