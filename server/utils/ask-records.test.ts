import type { AskRecord } from '../../src/api/ask/types'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as desktop from '../../src/api/desktop/ask-records'
import { configFilePath } from './app-config'
import { deleteAskRecord, listAskRecords, saveAskRecord } from './ask-records'

const desktopRoot = vi.hoisted(() => ({ path: '' }))

vi.mock('../../src/api/desktop/shell', async () => {
  const { existsSync } = await import('node:fs')
  const fs = await import('node:fs/promises')
  const { join } = await import('node:path')
  return {
    configRoot: async () => desktopRoot.path,
    joinPath: async (...parts: string[]) => join(...parts),
    makeDir: (path: string) => fs.mkdir(path, { recursive: true }),
    pathExists: async (path: string) => existsSync(path),
    readDir: (path: string) => fs.readdir(path, { withFileTypes: true }),
    readTextFile: (path: string) => fs.readFile(path, 'utf8'),
    writeTextFile: (path: string, contents: string) => fs.writeFile(path, contents),
    renamePath: (from: string, to: string) => fs.rename(from, to),
    removePath: (path: string) => fs.rm(path),
  }
})

const ID = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const JSON_TYPE = 'application/json; charset=utf-8'

let home: string
let folder: string

function recordOf(id: string, askedAt = 1): AskRecord {
  return { version: 1, id, turns: [{ question: '會員？', scope: 'auto', tool: 'claude', askedAt, steps: [], status: 'stopped', seconds: 3 }] }
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'ask-records-'))
  vi.stubEnv('HOME', home)
  vi.stubEnv('XDG_CONFIG_HOME', join(home, '.config'))
  expect(homedir()).toBe(home)
  folder = join(dirname(configFilePath()), 'ask')
})

afterEach(() => {
  if (existsSync(folder))
    chmodSync(folder, 0o755)
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true, force: true })
})

describe('網頁版的紀錄', () => {
  it('還沒問過：清單是空的，刪除不出錯，也不建立資料夾', async () => {
    expect(await listAskRecords()).toEqual({ ok: true, records: [] })
    expect(await deleteAskRecord(ID)).toEqual({ ok: true })
    expect(existsSync(folder)).toBe(false)
  })

  it('存、列出、刪除，跟工作資料夾與壞掉的一題放在一起', async () => {
    mkdirSync(join(folder, 'empty'), { recursive: true })
    writeFileSync(join(folder, '33333333-3333-4333-8333-333333333333.json'), '{"version":1,')
    expect(await saveAskRecord(JSON_TYPE, recordOf(ID))).toEqual({ ok: true })
    expect(await saveAskRecord(JSON_TYPE, recordOf(OTHER, 2))).toEqual({ ok: true })
    expect(await listAskRecords()).toEqual({ ok: true, records: [recordOf(OTHER, 2), recordOf(ID)] })

    expect(await deleteAskRecord(ID)).toEqual({ ok: true })
    expect(await deleteAskRecord(ID)).toEqual({ ok: true })
    expect(readdirSync(folder).sort()).toEqual([`${OTHER}.json`, '33333333-3333-4333-8333-333333333333.json', 'empty'])
  })

  it('網頁版與桌面版讀寫同一批紀錄', async () => {
    desktopRoot.path = dirname(dirname(configFilePath()))

    expect(await saveAskRecord(JSON_TYPE, recordOf(ID))).toEqual({ ok: true })
    expect(await desktop.saveAskRecord(recordOf(OTHER, 2))).toEqual({ ok: true })
    const both = { ok: true, records: [recordOf(OTHER, 2), recordOf(ID)] }
    expect(await listAskRecords()).toEqual(both)
    expect(await desktop.listAskRecords()).toEqual(both)

    expect(await desktop.deleteAskRecord(ID)).toEqual({ ok: true })
    expect(await listAskRecords()).toEqual({ ok: true, records: [recordOf(OTHER, 2)] })
  })

  it('指定的專案已經不在清單上，那一題仍然列得出來', async () => {
    const record = recordOf(ID)
    record.turns[0].scope = [{ path: '/已經移除/ds', name: 'ds' }]
    await saveAskRecord(JSON_TYPE, record)
    writeFileSync(configFilePath(), JSON.stringify({ projects: [] }))

    expect(await listAskRecords()).toEqual({ ok: true, records: [record] })
  })

  it('資料夾不能寫：存與刪除都回失敗，原本的紀錄還在', async () => {
    await saveAskRecord(JSON_TYPE, recordOf(ID))
    chmodSync(folder, 0o555)
    expect(await saveAskRecord(JSON_TYPE, recordOf(ID, 9))).toMatchObject({ ok: false })
    expect(await deleteAskRecord(ID)).toMatchObject({ ok: false })
    expect(await listAskRecords()).toEqual({ ok: true, records: [recordOf(ID)] })
  })

  it('資料夾沒有讀取權限：回失敗並寫出原因，不是沒有問過', async () => {
    await saveAskRecord(JSON_TYPE, recordOf(ID))
    chmodSync(folder, 0o000)
    expect(await listAskRecords()).toEqual({ ok: false, message: expect.stringMatching(/^Could not read the saved questions: .*EACCES/) })
  })

  it('代號是路徑時拒絕，設定檔不受影響', async () => {
    mkdirSync(folder, { recursive: true })
    writeFileSync(configFilePath(), '{}')
    expect(await deleteAskRecord('../config')).toMatchObject({ ok: false })
    expect(await saveAskRecord(JSON_TYPE, { ...recordOf(ID), id: '../config' })).toMatchObject({ ok: false })
    expect(existsSync(configFilePath())).toBe(true)
    expect(readdirSync(folder)).toEqual([])
  })

  it.each([undefined, 'text/plain', 'application/x-www-form-urlencoded'])('內容型別是 %s：不存', async (type) => {
    expect(await saveAskRecord(type, recordOf(ID))).toMatchObject({ ok: false })
    expect(existsSync(folder)).toBe(false)
  })
})
