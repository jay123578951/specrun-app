import type { AiToolId } from '../ai-tools'

export interface AskProject {
  path: string
  name: string
}

export interface Step {
  kind: 'read' | 'search' | 'other'
  project: string | null
  label: string
  at: number
}

export interface SourceNote {
  text: string
  line?: number
  endLine?: number
  mark?: string
}

export interface Source {
  project: AskProject
  path: string
  name: string
  notes: SourceNote[]
}

export interface Answer {
  projects: AskProject[]
  conclusion: string
  body: string
  sources: Source[]
}

export type AskScope = 'auto' | AskProject[]

interface TurnBase {
  question: string
  scope: AskScope
  tool: AiToolId
  askedAt: number
  steps: Step[]
}

export type Turn = TurnBase & (
  | { status: 'running' }
  | { status: 'done', seconds: number, answer: Answer }
  | { status: 'failed', seconds: number, reason: string }
  | { status: 'stopped', seconds: number | null }
)

export interface AskRecord {
  version: 1
  id: string
  turns: [Turn, ...Turn[]]
}

export interface AskRequest {
  id: string
  tool: AiToolId
  question: string
  scope: 'auto' | string[]
  earlier: EarlierTurn[]
}

export interface EarlierTurn {
  question: string
  scope: 'auto' | string[]
  projects: string[]
  answer: string | null
}

export type AskResult
  = { kind: 'answered', answer: Answer }
    | { kind: 'failed', reason: string, toolFailed: boolean }
    | { kind: 'cancelled' }

export type AskRecordsResult
  = { ok: true, records: AskRecord[] }
    | { ok: false, message: string }

export type AskSourceResult
  = { ok: true, path: string, fullPath: string, text: string, modifiedAt: number }
    | { ok: false, reason: string }

export interface ProjectIntro {
  path: string
  text: string
  by: 'ai' | 'user'
}

export type ProjectIntrosResult
  = { ok: true, intros: ProjectIntro[] }
    | { ok: false, message: string }

export interface ProjectIntroRequest {
  path: string
  tool: AiToolId
  sample: string | null
  replace: boolean
}

export type ProjectIntroResult
  = { kind: 'written', intro: ProjectIntro }
    | { kind: 'failed', reason: string, toolFailed: boolean }
    | { kind: 'cancelled' }

export type AskRecordActionResult
  = { ok: true }
    | { ok: false, message: string }
