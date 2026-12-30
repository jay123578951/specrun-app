import type { AskHost } from './ask'
import type { AskRecordFiles } from './records'
import type { AskRecordActionResult, ProjectIntro, ProjectIntroRequest, ProjectIntroResult, ProjectIntrosResult } from './types'
import { AI_TOOLS, isAiToolId } from '../ai-tools'
import { buildIntroPrompt, parseIntroAnswer } from './intro-prompt'
import { askProjects, readOverviews } from './overview'
import { replaceFile } from './records'

const FILE_NAME = 'intros.json'

let lastSave: Promise<unknown> = Promise.resolve()

export const INVALID_INTRO: ProjectIntroResult = notWritten('The request is not valid.')

export async function listIntros(files: AskRecordFiles): Promise<ProjectIntrosResult> {
  try {
    return { ok: true, intros: await readIntros(files) }
  }
  catch (error) {
    return { ok: false, message: `Could not read the project intros: ${describe(error)}` }
  }
}

export async function saveIntro(files: AskRecordFiles, listed: () => Promise<string[]>, path: unknown, text: unknown): Promise<AskRecordActionResult> {
  try {
    if (typeof path !== 'string' || typeof text !== 'string')
      throw new TypeError('The request is not valid.')
    await changeIntro(files, listed, path, () => text.trim() ? { path, text, by: 'user' } : undefined)
    return { ok: true }
  }
  catch (error) {
    return { ok: false, message: `Could not save this intro: ${describe(error)}` }
  }
}

export function introRequestOf(value: unknown): ProjectIntroRequest | null {
  const { path, tool, sample, replace } = (value ?? {}) as Record<string, unknown>
  if (typeof path !== 'string' || !isAiToolId(tool) || (sample !== null && typeof sample !== 'string') || typeof replace !== 'boolean')
    return null
  return { path, tool, sample, replace }
}

export async function writeIntro(host: Omit<AskHost, 'intros'>, files: AskRecordFiles, value: unknown, signal: AbortSignal): Promise<ProjectIntroResult> {
  const request = introRequestOf(value)
  if (!request)
    return INVALID_INTRO
  const { path, tool, sample, replace } = request
  try {
    const asked = askProjects(await host.listed()).filter(project => project.path === path)
    if (asked.length === 0)
      return notWritten('This project is not in the project list.')
    const [project] = await readOverviews(host, asked)
    if (signal.aborted)
      return { kind: 'cancelled' }
    if (!project)
      return notWritten(`Could not find or open the folder of ${asked[0]!.name}.`)

    const reading = { folders: [project.realPath], input: buildIntroPrompt(project, sample) }
    const read = await host.read(tool, reading, () => {}, signal)
    if (read.kind === 'failed')
      return { ...read, toolFailed: true }
    if (read.kind === 'cancelled')
      return read
    const text = parseIntroAnswer(read.text)
    if (!text)
      return notWritten(`${AI_TOOLS.find(each => each.id === tool)!.name} did not answer with an intro.`)

    try {
      const intro = await changeIntro(files, host.listed, path, current => !replace && current ? current : { path, text, by: 'ai' })
      return { kind: 'written', intro: intro! }
    }
    catch (error) {
      return notWritten(`Could not save this intro: ${describe(error)}`)
    }
  }
  catch (error) {
    return signal.aborted ? { kind: 'cancelled' } : notWritten(describe(error))
  }
}

function changeIntro(files: AskRecordFiles, listed: () => Promise<string[]>, path: string, change: (current: ProjectIntro | undefined) => ProjectIntro | undefined): Promise<ProjectIntro | undefined> {
  const changed = lastSave.then(async () => {
    if (!(await listed()).includes(path))
      throw new Error('This project is not in the project list.')
    const intros = await readIntros(files)
    const current = intros.find(intro => intro.path === path)
    const next = change(current)
    if (next && next === current)
      return current
    const others = intros.filter(intro => intro !== current)
    await replaceFile(files, FILE_NAME, { version: 1, intros: next ? [...others, next] : others })
    return next
  })
  lastSave = changed.catch(() => {})
  return changed
}

async function readIntros(files: AskRecordFiles): Promise<ProjectIntro[]> {
  if (!(await files.list()).includes(FILE_NAME))
    return []
  const { version, intros } = (JSON.parse(await files.read(FILE_NAME)) ?? {}) as Record<string, unknown>
  if (version !== 1 || !Array.isArray(intros))
    throw invalid()
  const parsed = intros.map(parseIntro)
  if (new Set(parsed.map(intro => intro.path)).size !== parsed.length)
    throw invalid()
  return parsed
}

function parseIntro(value: unknown): ProjectIntro {
  const { path, text, by } = (value ?? {}) as Record<string, unknown>
  if (typeof path !== 'string' || typeof text !== 'string' || !text.trim() || (by !== 'ai' && by !== 'user'))
    throw invalid()
  return { path, text, by }
}

function notWritten(reason: string): ProjectIntroResult {
  return { kind: 'failed', reason, toolFailed: false }
}

function invalid(): Error {
  return new Error('The intros file is not valid.')
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
