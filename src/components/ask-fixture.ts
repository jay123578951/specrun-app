import type { AskRecord, Step, Turn } from '../api/ask/types'
import type { ProjectEntry } from '../api/types'

export const NOW = Date.parse('2026-12-29T10:00:00Z')

type Kind = Turn['status']

const ENDINGS = {
  running: { status: 'running' },
  done: { status: 'done', seconds: 19, answer: { projects: [{ path: '/ds', name: 'ds' }], conclusion: '分兩步。', body: '', sources: [] } },
  failed: { status: 'failed', seconds: 3, reason: 'You\'ve hit your limit.' },
  stopped: { status: 'stopped', seconds: 12 },
} as const satisfies { [K in Kind]: Omit<Extract<Turn, { status: K }>, 'question' | 'scope' | 'tool' | 'askedAt' | 'steps'> }

export function askRecord(id: string, status: Kind, overrides: Partial<Record<string, unknown>> = {}): AskRecord {
  return {
    version: 1,
    id,
    turns: [{ question: `問題 ${id}`, scope: 'auto', tool: 'claude', askedAt: NOW, steps: [], ...ENDINGS[status], ...overrides } as Turn],
  }
}

export function askSteps(count: number): Step[] {
  return Array.from({ length: count }, (_, index) => ({ kind: 'read', project: 'ds', label: `file-${index + 1}`, at: index }))
}

export function askProject(name: string, current = false): ProjectEntry {
  return { path: `/${name}`, name, current, temporary: false, badge: null }
}
