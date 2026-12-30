import type { Answer, AskProject, AskRecord, AskRecordActionResult, AskRecordsResult, AskScope, Source, SourceNote, Step, Turn } from './types'
import { isAiToolId } from '../ai-tools'

export interface AskRecordFiles {
  list: () => Promise<string[]>
  read: (name: string) => Promise<string>
  write: (name: string, contents: string) => Promise<void>
  rename: (from: string, to: string) => Promise<void>
  remove: (name: string) => Promise<void>
}

export async function listRecords(files: AskRecordFiles): Promise<AskRecordsResult> {
  try {
    const ids = (await files.list()).filter(name => name.endsWith('.json')).map(name => name.slice(0, -'.json'.length)).filter(isRecordId)
    const records = await Promise.all(ids.map(id => readRecord(files, id)))
    return { ok: true, records: records.filter(record => record !== null).sort(newestFirst) }
  }
  catch (error) {
    return { ok: false, message: `Could not read the saved questions: ${describe(error)}` }
  }
}

export async function saveRecord(files: AskRecordFiles, value: unknown): Promise<AskRecordActionResult> {
  try {
    const record = parseRecord(value)
    await replaceFile(files, fileNameOf(record.id), record)
    return { ok: true }
  }
  catch (error) {
    return { ok: false, message: `Could not save this question: ${describe(error)}` }
  }
}

export async function replaceFile(files: AskRecordFiles, name: string, value: unknown): Promise<void> {
  const temp = `${name}.${Math.random().toString(36).slice(2, 10)}.tmp`
  try {
    await files.write(temp, `${JSON.stringify(value, null, 2)}\n`)
    await files.rename(temp, name)
  }
  catch (error) {
    await files.remove(temp).catch(() => {})
    throw error
  }
}

export async function deleteRecord(files: AskRecordFiles, id: unknown): Promise<AskRecordActionResult> {
  if (!isRecordId(id))
    return { ok: false, message: 'Could not delete this question: The id is not valid.' }
  try {
    await files.remove(fileNameOf(id))
    return { ok: true }
  }
  catch (error) {
    return { ok: false, message: `Could not delete this question: ${describe(error)}` }
  }
}

export function isRecordId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value)
}

function fileNameOf(id: string): string {
  return `${id}.json`
}

async function readRecord(files: AskRecordFiles, id: string): Promise<AskRecord | null> {
  try {
    const record = parseRecord(JSON.parse(await files.read(fileNameOf(id))))
    return record.id === id ? { ...record, turns: mapTurns(record.turns, stopInterrupted) } : null
  }
  catch {
    return null
  }
}

function stopInterrupted(turn: Turn): Turn {
  return turn.status === 'running' ? { ...turn, status: 'stopped', seconds: null } : turn
}

function newestFirst(a: AskRecord, b: AskRecord): number {
  return lastTurn(b).askedAt - lastTurn(a).askedAt || a.id.localeCompare(b.id)
}

export function firstTurn({ turns }: AskRecord): Turn {
  return turns[0]
}

export function lastTurn({ turns }: AskRecord): Turn {
  return turns.at(-1)!
}

function mapTurns<T>([first, ...rest]: [T, ...T[]], convert: (turn: T) => Turn): AskRecord['turns'] {
  return [convert(first), ...rest.map(convert)]
}

function parseRecord(value: unknown): AskRecord {
  const { version, id, turns } = toObject(value)
  if (version !== 1 || !isRecordId(id) || !isNotEmpty(turns))
    throw invalid()
  return { version, id, turns: mapTurns(turns, parseTurn) }
}

function parseTurn(value: unknown): Turn {
  const turn = toObject(value)
  if (!isAiToolId(turn.tool))
    throw invalid()
  const base = {
    question: toText(turn.question),
    scope: parseScope(turn.scope),
    tool: turn.tool,
    askedAt: toTime(turn.askedAt),
    steps: toList(turn.steps, parseStep),
  }
  switch (turn.status) {
    case 'running':
      return { ...base, status: turn.status }
    case 'done':
      return { ...base, status: turn.status, seconds: toCount(turn.seconds), answer: parseAnswer(turn.answer) }
    case 'failed':
      return { ...base, status: turn.status, seconds: toCount(turn.seconds), reason: toText(turn.reason) }
    case 'stopped':
      return { ...base, status: turn.status, seconds: turn.seconds === null ? null : toCount(turn.seconds) }
    default:
      throw invalid()
  }
}

function parseScope(value: unknown): AskScope {
  if (value === 'auto')
    return value
  if (!isNotEmpty(value))
    throw invalid()
  return value.map(parseProject)
}

function parseProject(value: unknown): AskProject {
  const { path, name } = toObject(value)
  return { path: toText(path), name: toText(name) }
}

function parseStep(value: unknown): Step {
  const { kind, project, label, at } = toObject(value)
  if (kind !== 'read' && kind !== 'search' && kind !== 'other')
    throw invalid()
  return { kind, project: project === null ? null : toText(project), label: toText(label), at: toCount(at) }
}

function parseAnswer(value: unknown): Answer {
  const { projects, conclusion, body, sources } = toObject(value)
  return {
    projects: toList(projects, parseProject),
    conclusion: toText(conclusion),
    body: toText(body),
    sources: toList(sources, parseSource),
  }
}

function parseSource(value: unknown): Source {
  const { project, path, name, notes } = toObject(value)
  return { project: parseProject(project), path: toText(path), name: toText(name), notes: toList(notes, parseNote) }
}

function parseNote(value: unknown): SourceNote {
  const { text, line, endLine, mark } = toObject(value)
  return {
    text: toText(text),
    ...(line !== undefined && { line: toCount(line) }),
    ...(endLine !== undefined && { endLine: toCount(endLine) }),
    ...(mark !== undefined && { mark: toText(mark) }),
  }
}

function toObject(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null)
    throw invalid()
  return value as Record<string, unknown>
}

function toList<T>(value: unknown, parse: (item: unknown) => T): T[] {
  if (!Array.isArray(value))
    throw invalid()
  return value.map(parse)
}

function isNotEmpty(value: unknown): value is [unknown, ...unknown[]] {
  return Array.isArray(value) && value.length > 0
}

function toText(value: unknown): string {
  if (typeof value !== 'string')
    throw invalid()
  return value
}

function toCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    throw invalid()
  return value
}

// 超出 `Date` 範圍的數字，`toISOString()` 會丟 RangeError
function toTime(value: unknown): number {
  const time = toCount(value)
  if (Number.isNaN(new Date(time).getTime()))
    throw invalid()
  return time
}

function invalid(): Error {
  return new Error('The record is not valid.')
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
