export type GitRunOutcome
  = { kind: 'exited', status: number, stdout: string, stderr: string }
    | { kind: 'timed-out', stdout: string, stderr: string }
    | { kind: 'not-installed' }
    | { kind: 'failed', message: string, tooLong?: true }

export interface GitRunOptions {
  timeoutMs: number
  input?: string
  env?: Record<string, string | null>
  stopOnReload?: boolean
}

export interface GitRunner {
  run: (args: string[], options: GitRunOptions) => Promise<GitRunOutcome>
  exists: (path: string) => Promise<boolean>
  readText: (path: string) => Promise<string>
  stat: (path: string) => Promise<GitFileStat | null>
}

export interface GitIndexRunner extends GitRunner {
  remove: (path: string) => Promise<void>
  list: (path: string) => Promise<string[]>
}

export interface GitFileStat {
  mtimeMs: number
  size: number
}

export interface GitUpstream {
  remote: string
  branch: string
  ahead: number
  behind: number
  gone: boolean
}

export interface GitComparison {
  onlyBranch: number
  onlyHead: number
}

export interface GitBranch {
  name: string
  sha: string
  upstream: GitUpstream | null
  worktreePath: string | null
  sameNameRemote?: GitUpstream
  unpushedCount?: number
  comparison?: GitComparison
}

export type GitOperation = 'merge' | 'rebase' | 'cherry-pick' | 'revert'

export interface GitOpenArchive {
  dir: string
  stage: 'uncommitted' | 'unpushed'
}

export interface GitUncommittedFile {
  path: string
  status: GitFileStatus
  from?: string
}

export interface GitRepoState {
  branch: string | null
  head: string | null
  branches: GitBranch[]
  remotes: string[]
  remoteDefaultBranches: string[]
  mergeTarget: string | null
  uncommittedCount: number
  uncommittedFiles: GitUncommittedFile[]
  conflicts: string[]
  operation: GitOperation | null
  operationBranch: string | null
  openArchives: GitOpenArchive[] | null
  archiveDirs: string[] | null
}

export type GitStateResult
  = { kind: 'ready', state: GitRepoState }
    | { kind: 'not-a-repo' }
    | { kind: 'not-installed' }
    | { kind: 'read-failed', output: string }

export interface GitStateOptions {
  compareAll?: boolean
  countAll?: boolean
  rememberedTarget?: string | null
}

export type GitAction = 'commit' | 'merge' | 'push'

export type GitFailedAction = GitAction | 'delete-branch' | 'update-files' | 'refresh-index'

export interface GitPushDestination {
  remote: string
  branch: string
  setUpstream: boolean
}

export interface GitMergeRequest {
  branch: string
  head: string
  target: string
  targetSha: string
  deleteBranch: boolean
}

export interface GitMergeCommits {
  head: string
  targetSha: string
}

export type GitMergePreview
  = { kind: 'clean', tree: string }
    | { kind: 'conflicts', files: string[] }
    | { kind: 'unknown' }

export interface GitPushRequest {
  branch: string
  sha: string
  destination: GitPushDestination
}

export interface GitUncommittedChange extends GitUncommittedFile {
  id: string
  otherRepo: boolean
}

export type GitChangesResult
  = { kind: 'ready', files: GitUncommittedChange[] }
    | { kind: 'read-failed', output: string }

export interface GitCommitRequest {
  branch: string
  message: string
  paths: string[]
}

export interface GitFailure {
  action: GitFailedAction
  reason: string
  output: string
  cause?: 'remote-ahead'
  destination?: GitPushDestination
}

export type GitActionResult = { ok: true } | { ok: false, failure: GitFailure }

export interface GitGraphCommit {
  sha: string
  parents: string[]
  committedAt: number
  author: string
  subject: string
}

export interface GitGraphBranch {
  name: string
  sha: string
  kind: 'local' | 'remote'
  upstream: string | null
}

export interface GitGraphTag {
  name: string
  sha: string
}

export interface GitGraph {
  commits: GitGraphCommit[]
  truncated: boolean
  branches: GitGraphBranch[]
  tags: GitGraphTag[]
  head: string | null
  branch: string | null
  userName: string | null
  remotes: string[]
}

export type GitHistoryResult
  = { kind: 'ready', graph: GitGraph, fetchedAt: number | null }
    | { kind: 'read-failed', output: string }

export type GitFileStatus = 'A' | 'M' | 'D' | 'T' | 'R'

export interface GitCommitFile {
  path: string
  status: GitFileStatus
  added: number | null
  deleted: number | null
}

export interface GitCommitDetail extends GitGraphCommit {
  email: string
  body: string
  files: GitCommitFile[]
}

export type GitCommitResult
  = { kind: 'ready', commit: GitCommitDetail }
    | { kind: 'read-failed', output: string }

export interface GitFetchFailure {
  remote: string | null
  output: string
}

export interface GitFetchResult {
  failures: GitFetchFailure[]
}
