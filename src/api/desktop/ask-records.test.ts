import type { AskRecord } from '../ask/types'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteAskRecord, listAskRecords, saveAskRecord } from './ask-records'

const root = vi.hoisted(() => ({ path: '' }))

vi.mock('./shell', () => {
  // tauri 的指令失敗時丟出的是字串
  const failWithText = (error: Error) => Promise.reject(error.message)
  return {
    configRoot: async () => root.path,
    joinPath: async (...parts: string[]) => join(...parts),
    makeDir: (path: string) => mkdir(path, { recursive: true }).catch(failWithText),
    pathExists: async (path: string) => existsSync(path),
    readDir: (path: string) => readdir(path, { withFileTypes: true }).catch(failWithText),
    readTextFile: (path: string) => readFile(path, 'utf8').catch(failWithText),
    writeTextFile: (path: string, contents: string) => writeFile(path, contents).catch(failWithText),
    renamePath: (from: string, to: string) => rename(from, to).catch(failWithText),
    removePath: (path: string) => rm(path).catch(failWithText),
  }
})

const ID = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'

let folder: string

function recordOf(id: string, askedAt = 1): AskRecord {
  return { version: 1, id, turns: [{ question: '標章？', scope: 'auto', tool: 'codex', askedAt, steps: [], status: 'stopped', seconds: 3 }] }
}

beforeEach(() => {
  root.path ||= mkdtempSync(join(tmpdir(), 'ask-records-'))
  folder = join(root.path, 'specrun-app', 'ask')
})

afterEach(() => {
  if (existsSync(folder))
    chmodSync(folder, 0o755)
  rmSync(root.path, { recursive: true, force: true })
})

describe('桌面版的紀錄', () => {
  it('還沒問過：清單是空的，刪除不出錯，也不建立資料夾', async () => {
    expect(await listAskRecords()).toEqual({ ok: true, records: [] })
    expect(await deleteAskRecord(ID)).toEqual({ ok: true })
    expect(existsSync(folder)).toBe(false)
  })

  it('存、列出、刪除，跟工作資料夾與壞掉的一題放在一起', async () => {
    mkdirSync(join(folder, 'empty'), { recursive: true })
    writeFileSync(join(folder, '33333333-3333-4333-8333-333333333333.json'), '{"version":1,')
    expect(await saveAskRecord(recordOf(ID))).toEqual({ ok: true })
    expect(await saveAskRecord(recordOf(OTHER, 2))).toEqual({ ok: true })
    expect(await listAskRecords()).toEqual({ ok: true, records: [recordOf(OTHER, 2), recordOf(ID)] })

    expect(await deleteAskRecord(ID)).toEqual({ ok: true })
    expect(await deleteAskRecord(ID)).toEqual({ ok: true })
    expect(readdirSync(folder).sort()).toEqual([`${OTHER}.json`, '33333333-3333-4333-8333-333333333333.json', 'empty'])
  })

  it('資料夾不能寫：存與刪除都回失敗，原本的紀錄還在', async () => {
    await saveAskRecord(recordOf(ID))
    chmodSync(folder, 0o555)
    expect(await saveAskRecord(recordOf(ID, 9))).toMatchObject({ ok: false, message: expect.stringContaining('EACCES') })
    expect(await deleteAskRecord(ID)).toMatchObject({ ok: false, message: expect.stringContaining('EACCES') })
    expect(await listAskRecords()).toEqual({ ok: true, records: [recordOf(ID)] })
  })

  it('資料夾沒有讀取權限：回失敗並寫出原因，不是沒有問過', async () => {
    await saveAskRecord(recordOf(ID))
    chmodSync(folder, 0o000)
    expect(await listAskRecords()).toEqual({ ok: false, message: expect.stringMatching(/^Could not read the saved questions: .*EACCES/) })
  })

  it('代號是路徑時拒絕，設定檔不受影響', async () => {
    const config = join(root.path, 'specrun-app', 'config.json')
    mkdirSync(folder, { recursive: true })
    writeFileSync(config, '{}')
    expect(await deleteAskRecord('../config')).toMatchObject({ ok: false })
    expect(await saveAskRecord({ ...recordOf(ID), id: '../config' })).toMatchObject({ ok: false })
    expect(existsSync(config)).toBe(true)
    expect(readdirSync(folder)).toEqual([])
  })
})
