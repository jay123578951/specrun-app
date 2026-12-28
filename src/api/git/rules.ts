import type { GitAction, GitOperation, GitPushDestination, GitRepoState, GitStateResult, GitUpstream } from './types'

const OPERATION_LABELS: Record<GitOperation, string> = {
  'merge': 'Merge',
  'rebase': 'Rebase',
  'cherry-pick': 'Cherry-pick',
  'revert': 'Revert',
}

export const GIT_ACTIONS: readonly GitAction[] = ['merge', 'push']

export interface GitPanelView {
  title: string | null
  statusLines: string[]
  actions: GitAction[]
  blocked: boolean
}

function localRemoteDefaults({ branches, remoteDefaultBranches }: Pick<GitRepoState, 'branches' | 'remoteDefaultBranches'>): string[] {
  return remoteDefaultBranches.filter(name => branches.some(branch => branch.name === name))
}

export function mergeTargetOf(repo: Pick<GitRepoState, 'branches' | 'remoteDefaultBranches'>, remembered: string | null): string | null {
  return repo.branches.find(branch => branch.name === remembered)?.name ?? localRemoteDefaults(repo)[0] ?? null
}

export function dialogTarget(state: GitRepoState): string | null {
  if (state.mergeTarget !== state.branch)
    return state.mergeTarget
  return localRemoteDefaults(state).find(name => name !== state.branch) ?? null
}

export function preferredRemotes(state: GitRepoState): string[] {
  return state.remotes.includes('origin') ? ['origin', ...state.remotes.filter(remote => remote !== 'origin')] : state.remotes
}

function trackedUpstream(state: GitRepoState, name: string): GitUpstream | null {
  const upstream = state.branches.find(branch => branch.name === name)?.upstream
  if (!upstream || upstream.gone)
    return null
  if (upstream.branch === name)
    return upstream
  const owner = state.branches.find(branch => branch.name === upstream.branch)
  const belongsToOwner = owner && (!owner.upstream || (owner.upstream.remote === upstream.remote && owner.upstream.branch === upstream.branch))
  return belongsToOwner ? null : upstream
}

export function pushedUpstream(state: GitRepoState, name: string): GitUpstream | null {
  return trackedUpstream(state, name) ?? state.branches.find(branch => branch.name === name)?.sameNameRemote ?? null
}

export function pushDestination(state: GitRepoState): GitPushDestination | null {
  if (!state.branch)
    return null
  const upstream = pushedUpstream(state, state.branch)
  if (upstream)
    return { remote: upstream.remote, branch: upstream.branch, setUpstream: !trackedUpstream(state, state.branch) }
  const remote = preferredRemotes(state)[0]
  return remote ? { remote, branch: state.branch, setUpstream: true } : null
}

export function isBlocked(state: GitRepoState): boolean {
  return state.operation !== null || state.conflicts.length > 0
}

export function canMerge(state: GitRepoState): boolean {
  return state.branch !== null && !isBlocked(state) && hasOtherBranch(state)
}

function hasOtherBranch(state: GitRepoState): boolean {
  return state.branches.some(branch => branch.name !== state.branch)
}

export function describeGitPanel(result: GitStateResult): GitPanelView {
  switch (result.kind) {
    case 'not-a-repo':
      return inert(null, ['Not a git repository.'])
    case 'not-installed':
      return inert(null, ['Git is not installed.'])
    case 'read-failed':
      return inert(null, ['Could not read git.'])
    case 'ready':
      return describeRepo(result.state)
  }
}

function inert(title: string | null, statusLines: string[]): GitPanelView {
  return { title, statusLines, actions: [], blocked: false }
}

function describeRepo(state: GitRepoState): GitPanelView {
  const title = state.branch ?? state.operationBranch ?? state.head?.slice(0, 7) ?? null

  if (isBlocked(state)) {
    const statusLines = compact([
      state.operation && `${OPERATION_LABELS[state.operation]} in progress`,
      state.conflicts.length > 0 ? `${count(state.conflicts.length, 'file')} with conflicts` : 'No conflicts left',
    ])
    return { title, statusLines, actions: [], blocked: true }
  }
  if (!state.head)
    return inert(title, ['No commits yet'])
  const uncommitted = state.uncommittedCount > 0 && `${state.uncommittedCount} uncommitted`
  if (!state.branch)
    return inert(title, compact(['Not on a branch', uncommitted]))

  const upstream = pushedUpstream(state, state.branch)
  const unpushed = upstream ? upstream.ahead : state.unpushedCount ?? 0
  const statusLines = compact([
    uncommitted,
    unpushed > 0 && `${unpushed} committed`,
    upstream && upstream.behind > 0 && `${count(upstream.behind, 'new commit')} on ${upstream.remote}/${upstream.branch}`,
    upstream && upstream.ahead > 0 && upstream.branch !== state.branch && `Pushes to ${upstream.remote}/${upstream.branch}`,
  ])
  const clean = upstream
    ? 'Everything is committed and pushed'
    : state.remotes.length > 0 ? 'Nothing to commit' : 'Everything is committed'
  const canPush = pushDestination(state) !== null && (!upstream || upstream.ahead > 0)

  const available: Record<GitAction, boolean> = { merge: canMerge(state), push: canPush }

  return {
    title,
    statusLines: statusLines.length > 0 ? statusLines : [clean],
    actions: GIT_ACTIONS.filter(action => available[action]),
    blocked: false,
  }
}

function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`
}

function compact<T extends string>(items: (T | false | null)[]): T[] {
  return items.filter((item): item is T => Boolean(item))
}
