import type { GitBranch, GitRepoState, GitUpstream } from './types'
import { describe, expect, it } from 'vitest'
import { canMerge, describeGitPanel, dialogTarget, mergeTargetOf, pushDestination } from './rules'

function upstream(branch: string, over: Partial<GitUpstream> = {}): GitUpstream {
  return { remote: 'origin', branch, ahead: 0, behind: 0, gone: false, ...over }
}

function branch(name: string, over: Partial<GitBranch> = {}): GitBranch {
  return { name, sha: name, upstream: null, worktreePath: null, comparison: { onlyBranch: 0, onlyHead: 0 }, ...over }
}

function repo(over: Partial<GitRepoState> = {}): GitRepoState {
  return {
    branch: 'feat/x',
    head: '1234567890abcdef',
    branches: [branch('feat/x'), branch('dev', { upstream: upstream('dev'), comparison: { onlyBranch: 0, onlyHead: 2 } })],
    remotes: ['origin'],
    remoteDefaultBranches: [],
    mergeTarget: 'dev',
    uncommittedCount: 0,
    conflicts: [],
    operation: null,
    operationBranch: null,
    openArchives: [],
    archiveDirs: [],
    ...over,
  }
}

function view(state: GitRepoState, failed: Parameters<typeof describeGitPanel>[1] = null) {
  return describeGitPanel({ kind: 'ready', state }, failed)
}

const push = (branch: string) => ({ kind: 'push', destination: { remote: 'origin', branch, setUpstream: true } })
const MERGE = { action: 'merge', again: false }
const PUSH = { action: 'push', again: false }

describe('merge target', () => {
  const branches = [branch('feat/x'), branch('jay'), branch('develop'), branch('main')]

  it('is the remembered branch, whatever it is called and even when it is the current one', () => {
    const state = repo({ branches, remoteDefaultBranches: ['main'] })

    expect(mergeTargetOf(state, 'jay')).toBe('jay')
    expect(mergeTargetOf(state, 'feat/x')).toBe('feat/x')
  })

  it('falls back to the first remote default branch that exists locally', () => {
    const state = repo({ branches, remoteDefaultBranches: ['trunk', 'main', 'develop'] })

    expect(mergeTargetOf(state, null)).toBe('main')
    expect(mergeTargetOf(state, 'deleted')).toBe('main')
  })

  it('is unknown otherwise, without guessing from branch names', () => {
    expect(mergeTargetOf(repo({ branches }), null)).toBe(null)
    expect(mergeTargetOf(repo({ branches, remoteDefaultBranches: ['trunk'] }), 'deleted')).toBe(null)
  })
})

describe('target shown when the dialog opens', () => {
  const branches = [branch('jay'), branch('main'), branch('feat/x')]

  it('is the merge target', () => {
    expect(dialogTarget(repo({ branches, mergeTarget: 'jay' }))).toBe('jay')
  })

  it('is the remote default branch on the merge target itself, or nothing', () => {
    const onJay = { branch: 'jay', branches, mergeTarget: 'jay' }

    expect(dialogTarget(repo({ ...onJay, remoteDefaultBranches: ['main'] }))).toBe('main')
    expect(dialogTarget(repo(onJay))).toBe(null)
    expect(dialogTarget(repo({ ...onJay, remoteDefaultBranches: ['jay'] }))).toBe(null)
  })

  it('is nothing while the merge target is unknown', () => {
    expect(dialogTarget(repo({ branches, mergeTarget: null }))).toBe(null)
  })
})

describe('whether a branch can be merged', () => {
  it('needs another local branch, a current branch and no operation in progress', () => {
    expect(canMerge(repo())).toBe(true)
    expect(canMerge(repo({ branches: [branch('feat/x', { upstream: upstream('feat/x') }), branch('dev')] }))).toBe(true)
    expect(canMerge(repo({ branches: [branch('feat/x')] }))).toBe(false)
    expect(canMerge(repo({ branch: null }))).toBe(false)
    expect(canMerge(repo({ operation: 'rebase' }))).toBe(false)
    expect(canMerge(repo({ conflicts: ['a'] }))).toBe(false)
  })
})

describe('primary button', () => {
  it('offers Merge on an unpushed branch, with Push in the menu', () => {
    expect(view(repo())).toEqual({
      title: 'feat/x',
      statusLine: '2 commits not in dev',
      primary: { kind: 'merge' },
      menu: [PUSH],
    })
  })

  it('offers Push on a pushed branch, and keeps Merge in the menu before and after', () => {
    const pushed = (ahead: number) => repo({
      branches: [branch('feat/x', { upstream: upstream('feat/x', { ahead }) }), branch('dev', { comparison: { onlyBranch: 0, onlyHead: 2 } })],
    })

    expect(view(pushed(1))).toMatchObject({ statusLine: '1 commit to push', primary: { kind: 'push' }, menu: [MERGE] })
    expect(view(pushed(0))).toMatchObject({ statusLine: 'Everything is committed and pushed', primary: null, menu: [MERGE] })
  })

  it('says a new branch has no commits, with Merge and Push in the menu', () => {
    const state = repo({ branches: [branch('feat/x'), branch('dev')] })

    expect(view(state)).toMatchObject({ statusLine: 'No new commits yet', primary: null, menu: [MERGE, PUSH] })
    expect(view({ ...state, uncommittedCount: 1 }).statusLine).toBe('1 uncommitted file')
  })

  it('offers Merge while the target is unknown, such as a mainline called trunk without a remote', () => {
    const state = repo({ branches: [branch('feat/x'), branch('trunk')], remotes: [], mergeTarget: null })

    expect(view(state)).toMatchObject({ statusLine: 'Everything is committed', primary: { kind: 'merge' }, menu: [] })
    expect(view({ ...state, remotes: ['origin'] })).toMatchObject({ statusLine: 'Nothing to commit', primary: { kind: 'merge' }, menu: [PUSH] })
  })

  it('offers Push on the merge target itself, with Merge in the menu', () => {
    const state = repo({ branch: 'jay', branches: [branch('feat/x'), branch('jay')], mergeTarget: 'jay' })

    expect(view(state)).toMatchObject({ statusLine: 'Nothing to commit', primary: push('jay'), menu: [MERGE] })
    expect(view({ ...state, remotes: [] })).toMatchObject({ statusLine: 'Everything is committed', primary: null, menu: [MERGE] })
  })

  it('has neither Push nor a menu without a remote on the only branch', () => {
    const state = repo({ branch: 'main', branches: [branch('main')], remotes: [], mergeTarget: null })

    expect(view(state)).toMatchObject({ statusLine: 'Everything is committed', primary: null, menu: [] })
  })

  it('offers Push on the only branch', () => {
    expect(view(repo({ branches: [branch('feat/x')], mergeTarget: null }))).toMatchObject({ primary: push('feat/x'), menu: [] })
  })

  it('offers Copy when both sides have new commits', () => {
    const state = repo({
      branch: 'dev',
      branches: [branch('dev', { upstream: upstream('dev', { ahead: 1, behind: 4 }) })],
    })

    expect(view(state)).toMatchObject({
      statusLine: '4 new commits on origin/dev  ·  1 commit to push',
      primary: { kind: 'copy', about: 'diverged' },
      menu: [],
    })
    expect(view({ ...state, branches: [...state.branches, branch('feat/x')] }).menu).toEqual([MERGE])
  })

  it('has no button when only the remote has new commits', () => {
    const state = repo({ branch: 'dev', branches: [branch('dev', { upstream: upstream('dev', { behind: 4 }) })] })

    expect(view(state)).toMatchObject({ statusLine: '4 new commits on origin/dev', primary: null })
  })

  it('throws when the target was not compared', () => {
    const state = repo({ branches: [branch('feat/x'), branch('dev', { comparison: undefined })] })

    expect(() => view(state)).toThrow('dev')
  })
})

describe('push destination', () => {
  it('treats a branch mapped to another local branch\'s remote as never pushed', () => {
    const state = repo({
      branches: [
        branch('feat/x', { upstream: upstream('dev', { ahead: 1 }) }),
        branch('dev', { upstream: upstream('dev'), comparison: { onlyBranch: 0, onlyHead: 1 } }),
      ],
    })

    expect(view(state).primary).toEqual({ kind: 'merge' })
    expect(pushDestination(state)).toEqual({ remote: 'origin', branch: 'feat/x', setUpstream: true })
  })

  it('names a remote branch with a different name', () => {
    const state = repo({
      branches: [branch('feat/x', { upstream: upstream('dev', { remote: 'team', ahead: 2 }) })],
    })

    expect(view(state).statusLine).toBe('2 commits to push to team/dev')
    expect(pushDestination(state)).toEqual({ remote: 'team', branch: 'dev', setUpstream: false })
  })

  it('treats a gone remote branch as never pushed and prefers origin, else the first remote', () => {
    const gone = [branch('main', { upstream: upstream('main', { gone: true }) })]

    expect(pushDestination(repo({ branch: 'main', branches: gone, remotes: ['team', 'origin'] }))?.remote).toBe('origin')
    expect(pushDestination(repo({ branch: 'main', branches: gone, remotes: ['team', 'up'] }))?.remote).toBe('team')
  })
})

describe('status line and blocked states', () => {
  it('puts uncommitted files first', () => {
    expect(view(repo({ uncommittedCount: 3 })).statusLine).toBe('3 uncommitted files  ·  2 commits not in dev')
  })

  it('shows a merge with conflicts', () => {
    const state = repo({ operation: 'merge', conflicts: ['a', 'b'], uncommittedCount: 2 })

    expect(view(state, 'push')).toEqual({
      title: 'feat/x',
      statusLine: 'Merge in progress  ·  2 files with conflicts',
      primary: { kind: 'copy', about: 'blocked' },
      menu: [],
    })
  })

  it('shows a finished-conflict rebase under its original branch', () => {
    const state = repo({ branch: null, operation: 'rebase', operationBranch: 'feat/x' })

    expect(view(state)).toMatchObject({ title: 'feat/x', statusLine: 'Rebase in progress  ·  No conflicts left' })
  })

  it('shows conflicts that belong to no operation', () => {
    expect(view(repo({ conflicts: ['a'] })).statusLine).toBe('1 file with conflicts')
  })

  it('shows a detached commit and an empty repo without buttons', () => {
    expect(view(repo({ branch: null, uncommittedCount: 1 }), 'push')).toEqual({
      title: '1234567',
      statusLine: 'Not on a branch  ·  1 uncommitted file',
      primary: null,
      menu: [],
    })
    expect(view(repo({ head: null, branches: [] }))).toMatchObject({ statusLine: 'No commits yet', primary: null })
  })

  it.each([
    ['not-a-repo', 'Not a git repository.'],
    ['not-installed', 'Git is not installed.'],
  ] as const)('explains %s', (kind, statusLine) => {
    expect(describeGitPanel({ kind }, null)).toEqual({ title: null, statusLine, primary: null, menu: [] })
  })

  it('explains a failed read', () => {
    expect(describeGitPanel({ kind: 'read-failed', output: 'x' }, null).statusLine).toBe('Could not read git.')
  })
})

describe('remaining spec scenarios', () => {
  it.each([
    ['cherry-pick', 'Cherry-pick'],
    ['revert', 'Revert'],
  ] as const)('names a %s in progress and drops the menu', (operation, label) => {
    expect(view(repo({ operation }), 'merge')).toMatchObject({
      statusLine: `${label} in progress  ·  No conflicts left`,
      primary: { kind: 'copy', about: 'blocked' },
      menu: [],
    })
  })
})

describe('after a failure', () => {
  const ahead = { upstream: upstream('dev', { ahead: 2 }) }

  it('swaps the button for Copy and lists the failed action once, as again', () => {
    expect(view(repo(), 'merge')).toMatchObject({
      primary: { kind: 'copy', about: 'failure' },
      menu: [{ action: 'merge', again: true }, PUSH],
    })
    expect(view(repo({ branch: 'dev', branches: [branch('dev', ahead)] }), 'push')).toMatchObject({
      primary: { kind: 'copy', about: 'failure' },
      menu: [{ action: 'push', again: true }],
    })
  })

  it('keeps the other action in the menu', () => {
    const state = repo({ branch: 'dev', branches: [branch('dev', ahead), branch('feat/x')] })

    expect(view(state, 'push').menu).toEqual([{ action: 'push', again: true }, MERGE])
    expect(view(state, 'merge').menu).toEqual([{ action: 'merge', again: true }, PUSH])
  })

  it('does not block the next step when only deleting the branch failed', () => {
    const state = repo({ branch: 'dev', branches: [branch('dev', ahead), branch('feat/x')] })

    expect(view(state, 'delete-branch')).toMatchObject({ primary: { kind: 'push' }, menu: [MERGE] })
  })
})
