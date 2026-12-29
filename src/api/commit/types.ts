import type { AiToolId } from '../ai-tools'
import type { GitUncommittedChange } from '../git/types'
import type { LeftOut } from './left-out'

export type CommitDraftChange
  = { kind: 'active', name: string }
    | { kind: 'archived', dir: string }

export interface CommitDraftRequest {
  tool: AiToolId
  change: CommitDraftChange | null
}

export interface CommitDraftFile extends GitUncommittedChange {
  leftOut: LeftOut | null
  partlyRead: boolean
}

export type CommitDraftResult
  = { kind: 'written', tool: AiToolId, branch: string, message: string, files: CommitDraftFile[] }
    | { kind: 'failed', reason: string }
    | { kind: 'cancelled' }
