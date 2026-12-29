import type { AiToolAnswer, AiToolId, ReadRequest } from '../ai-tools'
import type { FoundStep } from './events'
import type { AskFileHost } from './places'
import type { AskRequest, AskResult } from './types'
import { isAiToolId } from '../ai-tools'
import { parseAnswer } from './answer'
import { createStepReader } from './events'
import { askProjects, readOverviews } from './overview'
import { buildAskPrompt } from './prompt'
import { isRecordId } from './records'

export interface AskHost extends AskFileHost {
  listed: () => Promise<string[]>
  read: (tool: AiToolId, request: ReadRequest, onLine: (line: string) => void, signal: AbortSignal) => Promise<AiToolAnswer>
}

export type AskLine = { step: FoundStep } | { result: AskResult }

export const INVALID_ASK: AskResult = notAsked('The request is not valid.')

export function askRequestOf(value: unknown): AskRequest | null {
  const { id, tool, question, scope } = (value ?? {}) as Record<string, unknown>
  if (!isRecordId(id) || !isAiToolId(tool) || typeof question !== 'string' || !question.trim())
    return null
  if (scope === 'auto')
    return { id, tool, question, scope }
  const isPaths = Array.isArray(scope) && scope.length > 0 && scope.every(path => typeof path === 'string')
  return isPaths ? { id, tool, question, scope } : null
}

export async function answerQuestion(host: AskHost, { tool, question, scope }: AskRequest, onStep: (step: FoundStep) => void, signal: AbortSignal): Promise<AskResult> {
  try {
    const listed = askProjects(await host.listed())
    if (scope !== 'auto' && !scope.every(path => listed.some(project => project.path === path)))
      return notAsked('This project is not in the project list.')
    const asked = scope === 'auto' ? listed : listed.filter(project => scope.includes(project.path))
    if (asked.length === 0)
      return notAsked('There are no projects in the project list.')

    const projects = await readOverviews(host, asked)
    if (signal.aborted)
      return { kind: 'cancelled' }
    if (projects.length === 0)
      return notAsked(`Could not find or open the ${asked.length === 1 ? 'folder' : 'folders'} of ${asked.map(project => project.name).join(', ')}.`)

    const stepsIn = createStepReader(tool, projects)
    const reading = { folders: projects.map(project => project.realPath), input: buildAskPrompt({ projects, chosen: scope !== 'auto', question }) }
    const read = await host.read(tool, reading, (line) => {
      try {
        for (const step of stepsIn(line))
          onStep(step)
      }
      catch {}
    }, signal)
    if (read.kind === 'failed')
      return { ...read, toolFailed: true }
    if (read.kind === 'cancelled')
      return read

    const answer = await parseAnswer(host, projects, read.text)
    return signal.aborted ? { kind: 'cancelled' } : { kind: 'answered', answer }
  }
  catch (error) {
    return signal.aborted ? { kind: 'cancelled' } : notAsked(error instanceof Error ? error.message : String(error))
  }
}

function notAsked(reason: string): AskResult {
  return { kind: 'failed', reason, toolFailed: false }
}
