import type { AskRecordFiles } from '../ask/records'
import type { AskRecord, AskRecordActionResult, AskRecordsResult } from '../ask/types'
import { deleteRecord, listRecords, saveRecord } from '../ask/records'
import { configDirPath } from './config-store'
import { joinPath, makeDir, pathExists, readDir, readTextFile, removePath, renamePath, writeTextFile } from './shell'

export const files: AskRecordFiles = {
  async list() {
    const folder = await askFolder()
    return await pathExists(folder) ? (await readDir(folder)).map(entry => entry.name) : []
  },
  read: async name => readTextFile(await fileOf(name)),
  async write(name, contents) {
    await makeDir(await askFolder())
    await writeTextFile(await fileOf(name), contents)
  },
  rename: async (from, to) => renamePath(await fileOf(from), await fileOf(to)),
  async remove(name) {
    try {
      await removePath(await fileOf(name))
    }
    catch (error) {
      if ((await files.list()).includes(name))
        throw error
    }
  },
}

export function listAskRecords(): Promise<AskRecordsResult> {
  return listRecords(files)
}

export function saveAskRecord(record: AskRecord): Promise<AskRecordActionResult> {
  return saveRecord(files, record)
}

export function deleteAskRecord(id: string): Promise<AskRecordActionResult> {
  return deleteRecord(files, id)
}

async function askFolder(): Promise<string> {
  return joinPath(await configDirPath(), 'ask')
}

async function fileOf(name: string): Promise<string> {
  return joinPath(await askFolder(), name)
}
