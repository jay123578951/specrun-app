import type { AskRecordFiles } from '../../src/api/ask/records'
import type { AskRecordActionResult, AskRecordsResult } from '../../src/api/ask/types'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { deleteRecord, listRecords, saveRecord } from '../../src/api/ask/records'
import { configFilePath } from './app-config'
import { isJson } from './git'

export const files: AskRecordFiles = {
  async list() {
    try {
      return await readdir(askFolder())
    }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT')
        return []
      throw error
    }
  },
  read: name => readFile(fileOf(name), 'utf8'),
  async write(name, contents) {
    await mkdir(askFolder(), { recursive: true })
    await writeFile(fileOf(name), contents, 'utf8')
  },
  rename: (from, to) => rename(fileOf(from), fileOf(to)),
  remove: name => rm(fileOf(name), { force: true }),
}

export function listAskRecords(): Promise<AskRecordsResult> {
  return listRecords(files)
}

export async function saveAskRecord(contentType: string | undefined, body: unknown): Promise<AskRecordActionResult> {
  return isJson(contentType) ? saveRecord(files, body) : { ok: false, message: 'The request is not valid.' }
}

export function deleteAskRecord(id: unknown): Promise<AskRecordActionResult> {
  return deleteRecord(files, id)
}

function askFolder(): string {
  return path.join(path.dirname(configFilePath()), 'ask')
}

function fileOf(name: string): string {
  return path.join(askFolder(), name)
}
