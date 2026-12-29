import type { GitBranch, GitRepoState, GitUpstream } from './types'
import { describe, expect, it } from 'vitest'
import { canMerge, describeGitPanel, dialogTarget, mergeTargetOf, pushableCount, pushDestination } from './rules'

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
    uncommittedFiles: [],
    conflicts: [],
    operation: null,
    operationBranch: null,
    openArchives: [],
    archiveDirs: [],
    ...over,
  }
}

function view(state: GitRepoState) {
  return describeGitPanel({ kind: 'ready', state })
}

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

const fresh = (unpushedCount: number) => branch('feat/x', { unpushedCount })
const pushed = (name: string, over: Partial<GitUpstream> = {}) => branch(name, { upstream: upstream(name, over) })

describe('buttons in one row', () => {
  it('offers Merge and Push on a never pushed branch with a new commit', () => {
    expect(view(repo({ branches: [fresh(1), branch('dev')] })).actions).toEqual(['merge', 'push'])
  })

  it('offers Commit and Merge on a new branch until its first commit', () => {
    const state = (unpushedCount: number) => repo({ branches: [fresh(unpushedCount), pushed('main')], uncommittedCount: 3 })

    expect(view(state(0))).toMatchObject({ statusLines: ['3 uncommitted'], actions: ['commit', 'merge'] })
    expect(view(state(1)).actions).toEqual(['commit', 'merge', 'push'])
    expect(view({ ...state(1), uncommittedCount: 0 }).actions).toEqual(['merge', 'push'])
  })

  it('offers only Commit on a pushed main branch with uncommitted files', () => {
    const state = repo({ branch: 'main', branches: [pushed('main')], uncommittedCount: 2 })

    expect(view(state).actions).toEqual(['commit'])
  })

  it('offers no Commit during an operation, with conflicts, off a branch or before the first commit', () => {
    const files = { uncommittedCount: 2 }

    expect(view(repo({ ...files, operation: 'merge' })).actions).toEqual([])
    expect(view(repo({ ...files, conflicts: ['a'] })).actions).toEqual([])
    expect(view(repo({ ...files, branch: null })).actions).toEqual([])
    expect(view(repo({ ...files, head: null, branches: [] })).actions).toEqual([])
  })

  it('offers no Push when only another branch has commits to push', () => {
    const state = repo({ branch: 'main', branches: [pushed('main'), branch('fix/y', { unpushedCount: 1 })] })

    expect(view(state).actions).toEqual(['merge'])
  })

  it('offers Merge and Push on a pushed branch that is ahead, and only Merge after the push', () => {
    const state = (ahead: number) => repo({ branches: [pushed('feat/x', { ahead }), branch('dev')] })

    expect(view(state(1)).actions).toEqual(['merge', 'push'])
    expect(view(state(0)).actions).toEqual(['merge'])
  })

  it('still offers Push when both sides have new commits', () => {
    const state = repo({ branch: 'dev', branches: [pushed('dev', { ahead: 2, behind: 4 }), branch('feat/x')] })

    expect(view(state).actions).toEqual(['merge', 'push'])
  })

  it('offers only Merge for a mainline called trunk without a remote', () => {
    const state = repo({ branches: [branch('feat/x'), branch('trunk')], remotes: [], mergeTarget: null })

    expect(view(state).actions).toEqual(['merge'])
  })

  it('offers only Push on the only branch', () => {
    expect(view(repo({ branches: [fresh(1)], mergeTarget: null })).actions).toEqual(['push'])
  })

  it('offers nothing on the only branch without a remote', () => {
    const state = repo({ branch: 'main', branches: [branch('main')], remotes: [], mergeTarget: null })

    expect(view(state).actions).toEqual([])
  })
})

describe('one status per line', () => {
  it('lists uncommitted, committed and new remote commits in that order', () => {
    const state = repo({ branch: 'dev', branches: [pushed('dev', { ahead: 2, behind: 4 })], uncommittedCount: 3 })

    expect(view(state).statusLines).toEqual(['3 uncommitted', '2 committed', '4 new commits on origin/dev'])
  })

  it('puts the destination after the other three lines', () => {
    const state = repo({ branches: [branch('feat/x', { upstream: upstream('dev', { ahead: 2, behind: 4 }) })], uncommittedCount: 3 })

    expect(view(state).statusLines).toEqual(['3 uncommitted', '2 committed', '4 new commits on origin/dev', 'Pushes to origin/dev'])
  })

  it('uses the singular for one', () => {
    const state = repo({ branch: 'dev', branches: [pushed('dev', { ahead: 1, behind: 1 })], uncommittedCount: 1 })

    expect(view(state).statusLines).toEqual(['1 uncommitted', '1 committed', '1 new commit on origin/dev'])
  })

  it('counts a never pushed branch by the commits on no remote branch, not against the merge target', () => {
    const state = repo({ branches: [fresh(2), branch('dev', { comparison: { onlyBranch: 0, onlyHead: 9 } })] })

    expect(view(state).statusLines).toEqual(['2 committed'])
  })

  it('counts the commits to push after a merge', () => {
    expect(view(repo({ branch: 'dev', branches: [pushed('dev', { ahead: 2 })] })).statusLines).toEqual(['2 committed'])
  })

  it('says everything is pushed', () => {
    expect(view(repo({ branch: 'dev', branches: [pushed('dev')] })).statusLines).toEqual(['Everything is committed and pushed'])
  })

  it('says nothing to commit on a new branch', () => {
    expect(view(repo({ branches: [fresh(0), branch('dev')] })).statusLines).toEqual(['Nothing to commit'])
  })

  it('never writes committed without a remote', () => {
    expect(view(repo({ remotes: [] })).statusLines).toEqual(['Everything is committed'])
  })

  it('shows only the uncommitted files when there is no new commit', () => {
    expect(view(repo({ branches: [fresh(0), branch('dev')], uncommittedCount: 1 })).statusLines).toEqual(['1 uncommitted'])
  })

  it('only reports new commits on the remote when behind', () => {
    const state = repo({ branch: 'dev', branches: [pushed('dev', { behind: 4 })] })

    expect(view(state)).toMatchObject({ statusLines: ['4 new commits on origin/dev'], actions: [] })
  })

  it('names a destination with a different name only while there are commits to push', () => {
    const state = (ahead: number) => repo({ branches: [branch('feat/x', { upstream: upstream('dev', { remote: 'team', ahead }) })] })

    expect(view(state(2)).statusLines).toEqual(['2 committed', 'Pushes to team/dev'])
    expect(view(state(0)).statusLines).toEqual(['Everything is committed and pushed'])
  })

  it('does not need the merge target to be compared', () => {
    const state = repo({ branches: [branch('feat/x'), branch('dev', { comparison: undefined })] })

    expect(view(state)).toMatchObject({ statusLines: ['Nothing to commit'], actions: ['merge'] })
  })
})

describe('which line counts the uncommitted files', () => {
  it.each([
    ['on a branch', repo({ uncommittedCount: 3, branches: [fresh(2)] }), '3 uncommitted'],
    ['off a branch', repo({ branch: null, uncommittedCount: 1 }), '1 uncommitted'],
    ['with everything committed', repo(), undefined],
    ['off a branch with everything committed', repo({ branch: null }), undefined],
    ['in the middle of a merge', repo({ operation: 'merge', uncommittedCount: 3 }), undefined],
    ['before the first commit', repo({ head: null, branches: [], uncommittedCount: 3 }), undefined],
  ])('%s', (_, state, line) => {
    const { statusLines, uncommittedLine } = view(state)

    expect(uncommittedLine === null ? undefined : statusLines[uncommittedLine]).toBe(line)
  })
})

describe('push destination', () => {
  it('treats a branch mapped to another local branch\'s remote as never pushed', () => {
    const state = repo({
      branches: [
        branch('feat/x', { upstream: upstream('dev', { ahead: 1 }), unpushedCount: 1 }),
        branch('dev', { upstream: upstream('dev') }),
      ],
    })

    expect(view(state)).toMatchObject({ statusLines: ['1 committed'], actions: ['merge', 'push'] })
    expect(pushDestination(state)).toEqual({ remote: 'origin', branch: 'feat/x', setUpstream: true })
  })

  it('keeps a remote branch with a different name', () => {
    const state = repo({ branches: [branch('feat/x', { upstream: upstream('dev', { remote: 'team', ahead: 2 }) })] })

    expect(pushDestination(state)).toEqual({ remote: 'team', branch: 'dev', setUpstream: false })
  })

  it('treats a gone remote branch as never pushed and prefers origin, else the first remote', () => {
    const gone = [branch('main', { upstream: upstream('main', { gone: true }) })]

    expect(pushDestination(repo({ branch: 'main', branches: gone, remotes: ['team', 'origin'] }))?.remote).toBe('origin')
    expect(pushDestination(repo({ branch: 'main', branches: gone, remotes: ['team', 'up'] }))?.remote).toBe('team')
  })
})

describe('a branch other than the current one', () => {
  const state = repo({ branches: [fresh(0), pushed('dev', { ahead: 2 }), branch('fix/y', { unpushedCount: 3 })] })

  it.each([['feat/x', 0], ['dev', 2], ['fix/y', 3], ['gone', 0]])('counts the commits %s can push', (name, expected) => {
    expect(pushableCount(state, name)).toBe(expected)
  })

  it('has its own destination', () => {
    expect(pushDestination(state, 'dev')).toEqual({ remote: 'origin', branch: 'dev', setUpstream: false })
    expect(pushDestination(state, 'fix/y')).toEqual({ remote: 'origin', branch: 'fix/y', setUpstream: true })
  })
})

describe('blocked states and states without a branch', () => {
  it.each([
    ['merge', 'Merge'],
    ['rebase', 'Rebase'],
    ['cherry-pick', 'Cherry-pick'],
    ['revert', 'Revert'],
  ] as const)('shows a %s with conflicts on two lines, with only Copy', (operation, label) => {
    expect(view(repo({ operation, conflicts: ['a', 'b'], uncommittedCount: 2 }))).toEqual({
      title: 'feat/x',
      statusLines: [`${label} in progress`, '2 files with conflicts'],
      uncommittedLine: null,
      actions: [],
      blocked: true,
    })
  })

  it('shows a finished-conflict rebase under its original branch', () => {
    const state = repo({ branch: null, operation: 'rebase', operationBranch: 'feat/x' })

    expect(view(state)).toMatchObject({ title: 'feat/x', statusLines: ['Rebase in progress', 'No conflicts left'], blocked: true })
  })

  it('shows conflicts that belong to no operation', () => {
    expect(view(repo({ conflicts: ['a'] }))).toMatchObject({ statusLines: ['1 file with conflicts'], blocked: true })
  })

  it('shows a detached commit and an empty repo without buttons', () => {
    expect(view(repo({ branch: null, uncommittedCount: 1 }))).toEqual({
      title: '1234567',
      statusLines: ['Not on a branch', '1 uncommitted'],
      uncommittedLine: 1,
      actions: [],
      blocked: false,
    })
    expect(view(repo({ head: null, branches: [], uncommittedCount: 1 }))).toMatchObject({ statusLines: ['No commits yet'], actions: [] })
  })

  it.each([
    ['not-a-repo', 'Not a git repository.'],
    ['not-installed', 'Git is not installed.'],
  ] as const)('explains %s', (kind, line) => {
    expect(describeGitPanel({ kind })).toEqual({ title: null, statusLines: [line], uncommittedLine: null, actions: [], blocked: false })
  })

  it('explains a failed read', () => {
    expect(describeGitPanel({ kind: 'read-failed', output: 'x' }).statusLines).toEqual(['Could not read git.'])
  })
})
