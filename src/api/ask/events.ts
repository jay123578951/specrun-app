import type { AiToolId } from '../ai-tools'
import type { Lookup } from './codex-command'
import type { AskFolder } from './places'
import type { Step } from './types'
import { jsonLines, ZERO_WIDTH_SPACE } from '../ai-tools'
import { cutText } from '../cut-text'
import { lookupsIn, scriptIn } from './codex-command'
import { describeFile, placeOf } from './places'

export const MAX_LABEL_LENGTH = 300

export type FoundStep = Omit<Step, 'at'>

type Action = Lookup | { kind: 'other', label: string }

interface ToolCall {
  id: string | undefined
  actions: Action[]
}

const CALLS_IN: Record<AiToolId, (event: Record<string, unknown>) => ToolCall[]> = {
  claude: claudeCalls,
  codex: codexCalls,
}

export function createStepReader(tool: AiToolId, projects: AskFolder[]): (line: string) => FoundStep[] {
  const seen = new Set<string>()
  return line => jsonLines(line).map(recordOf).flatMap(CALLS_IN[tool]).flatMap(({ id, actions }) => {
    if (id !== undefined) {
      if (seen.has(id))
        return []
      seen.add(id)
    }
    const steps = actions.map(action => stepOf(action, projects))
    return steps.filter((step, index) => steps.findIndex(each => each.kind === step.kind && each.project === step.project && each.label === step.label) === index)
  })
}

function claudeCalls({ type, message }: Record<string, unknown>): ToolCall[] {
  const { content } = recordOf(message)
  if (type !== 'assistant' || !Array.isArray(content))
    return []
  return content.map(recordOf).filter(block => block.type === 'tool_use').map(({ id, name, input }) => ({
    id: textOf(id),
    actions: [claudeAction(textOf(name) ?? 'tool_use', recordOf(input))],
  }))
}

function claudeAction(name: string, input: Record<string, unknown>): Action {
  const file = textOf(input.file_path)
  const pattern = textOf(input.pattern)
  if (name === 'Read' && file)
    return { kind: 'read', path: file }
  if (name === 'Glob' && pattern?.startsWith('/'))
    return { kind: 'search', pattern: null, path: pattern }
  if ((name === 'Grep' || name === 'Glob') && pattern)
    return { kind: 'search', pattern, path: textOf(input.path) ?? null }
  return { kind: 'other', label: name }
}

const CODEX_NOT_ACTIONS = ['agent_message', 'reasoning', 'todo_list', 'error']

function codexCalls({ type, item: value }: Record<string, unknown>): ToolCall[] {
  const item = recordOf(value)
  const itemType = textOf(item.type)
  // Codex 把每一輪的指令包在一個 `tool` 為 `exec` 的 `tool_call` 裡，指令本身另外各有一個項目
  const isWrapper = itemType === 'tool_call' && item.tool === 'exec'
  if ((type !== 'item.started' && type !== 'item.completed') || !itemType || isWrapper || CODEX_NOT_ACTIONS.includes(itemType))
    return []
  const command = textOf(item.command)?.replaceAll(ZERO_WIDTH_SPACE, '')
  return [{
    id: textOf(item.id),
    actions: command ? commandActions(scriptIn(command)) : [{ kind: 'other', label: textOf(item.tool) ?? itemType }],
  }]
}

function commandActions(script: string): Action[] {
  return lookupsIn(script) ?? [{ kind: 'other', label: script }]
}

function stepOf(action: Action, projects: AskFolder[]): FoundStep {
  if (action.kind === 'other')
    return { kind: 'other', project: null, label: shortLabel(action.label) }
  const place = action.path === null ? null : placeOf(projects, action.path)
  const where = place ? labelOf(place.path) : action.path
  const label = action.kind === 'search' && action.pattern !== null ? action.pattern : where
  return { kind: action.kind, project: place?.project.name ?? null, label: shortLabel(label ?? 'all files') }
}

function labelOf(path: string): string {
  const { kind, name } = describeFile(path)
  switch (kind) {
    case 'spec':
    case 'roadmap':
      return `${name} ${kind}`
    case 'change':
      return name
    case 'file':
      return path || 'all files'
  }
}

function shortLabel(text: string): string {
  return cutText(text.replace(/\s+/g, ' ').trim(), MAX_LABEL_LENGTH)
}

function recordOf(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined
}
