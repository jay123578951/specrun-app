import type { GitAction, GitBranch, GitFailedAction, GitOperation, GitPushDestination, GitRepoState, GitStateResult, GitUpstream } from './types'

const OPERATION_LABELS: Record<GitOperation, string> = {
  'merge': 'Merge',
  'rebase': 'Rebase',
  'cherry-pick': 'Cherry-pick',
  'revert': 'Revert',
}

export type GitPrimaryAction
  = { kind: 'merge' }
    | { kind: 'push', destination: GitPushDestination }
    | { kind: 'copy', about: 'blocked' | 'diverged' | 'failure' }

export interface GitMenuItem {
  action: GitAction
  again: boolean
}

export interface GitPanelView {
  title: string | null
  statusLine: string
  primary: GitPrimaryAction | null
  menu: GitMenuItem[]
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

export function describeGitPanel(result: GitStateResult, failed: GitFailedAction | null): GitPanelView {
  switch (result.kind) {
    case 'not-a-repo':
      return inert(null, 'Not a git repository.')
    case 'not-installed':
      return inert(null, 'Git is not installed.')
    case 'read-failed':
      return inert(null, 'Could not read git.')
    case 'ready':
      return describeRepo(result.state, failed)
  }
}

function inert(title: string | null, statusLine: string): GitPanelView {
  return { title, statusLine, primary: null, menu: [] }
}

function describeRepo(state: GitRepoState, failed: GitFailedAction | null): GitPanelView {
  const title = state.branch ?? state.operationBranch ?? state.head?.slice(0, 7) ?? null
  const uncommitted = state.uncommittedCount > 0 ? count(state.uncommittedCount, 'uncommitted file') : null

  if (isBlocked(state)) {
    const statusLine = joinStatus([
      state.operation && `${OPERATION_LABELS[state.operation]} in progress`,
      state.conflicts.length > 0 ? `${count(state.conflicts.length, 'file')} with conflicts` : 'No conflicts left',
    ])
    return { title, statusLine, primary: { kind: 'copy', about: 'blocked' }, menu: [] }
  }
  if (!state.head)
    return inert(title, 'No commits yet')
  if (!state.branch)
    return inert(title, joinStatus(['Not on a branch', uncommitted]))

  const view = describeBranch(state, state.branch, uncommitted)
  const retry = failed === 'merge' || failed === 'push' ? failed : null
  const primary: GitPrimaryAction | null = retry ? { kind: 'copy', about: 'failure' } : view.primary
  const available: Record<GitAction, boolean> = {
    merge: hasOtherBranch(state),
    push: view.primary?.kind === 'push' || (!pushedUpstream(state, state.branch) && state.remotes.length > 0),
  }
  const others = (['merge', 'push'] as const).filter(action => available[action] && action !== retry && action !== primary?.kind)
  return {
    ...view,
    primary,
    menu: [...retry ? [{ action: retry, again: true }] : [], ...others.map(action => ({ action, again: false }))],
  }
}

function describeBranch(state: GitRepoState, branch: string, uncommitted: string | null) {
  const view = (segments: (string | null)[], primary: GitPrimaryAction | null, fallback: string) => ({
    title: branch,
    statusLine: joinStatus([uncommitted, ...segments]) || fallback,
    primary,
  })
  const destination = pushDestination(state)
  const push: GitPrimaryAction | null = destination && { kind: 'push', destination }
  const upstream = pushedUpstream(state, branch)

  if (upstream) {
    const { ahead, behind, remote } = upstream
    const elsewhere = upstream.branch === branch ? '' : ` to ${remote}/${upstream.branch}`
    const primary: GitPrimaryAction | null = ahead === 0
      ? null
      : behind === 0 ? push : { kind: 'copy', about: 'diverged' }
    return view([
      behind > 0 ? `${count(behind, 'new commit')} on ${remote}/${upstream.branch}` : null,
      ahead > 0 ? `${count(ahead, 'commit')} to push${elsewhere}` : null,
    ], primary, 'Everything is committed and pushed')
  }

  const clean = state.remotes.length > 0 ? 'Nothing to commit' : 'Everything is committed'
  const target = state.mergeTarget
  if (target === branch || !hasOtherBranch(state))
    return view([], push, clean)
  if (!target)
    return view([], { kind: 'merge' }, clean)

  const { onlyHead } = comparisonOf(state.branches, target)
  if (onlyHead === 0)
    return view([uncommitted ? null : 'No new commits yet'], null, clean)
  return view([`${count(onlyHead, 'commit')} not in ${target}`], { kind: 'merge' }, clean)
}

function comparisonOf(branches: GitBranch[], name: string) {
  const comparison = branches.find(branch => branch.name === name)?.comparison
  if (!comparison)
    throw new Error(`Branch ${name} was not compared with HEAD.`)
  return comparison
}

function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`
}

function joinStatus(segments: (string | null)[]): string {
  return segments.filter(Boolean).join('  ·  ')
}
