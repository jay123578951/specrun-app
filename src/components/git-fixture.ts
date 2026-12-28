import type { GitBranch, GitFileStatus, GitRepoState, GitStateResult } from '../api/git/types'

export function branch(name: string, extra: Partial<GitBranch> = {}): GitBranch {
  return { name, sha: `${name}-sha`, upstream: null, worktreePath: null, ...extra }
}

export function upstream(name: string, ahead = 0, behind = 0) {
  return { remote: 'origin', branch: name, ahead, behind, gone: false }
}

export function uncommitted(...paths: string[]) {
  return { uncommittedCount: paths.length, uncommittedFiles: paths.map(path => ({ path, status: 'M' as GitFileStatus })) }
}

export function ready(state: Partial<GitRepoState> = {}): GitStateResult {
  return {
    kind: 'ready',
    state: {
      branch: 'feat/x',
      head: 'abcdef1234',
      branches: [
        branch('dev', { upstream: upstream('dev'), comparison: { onlyBranch: 0, onlyHead: 2 } }),
        branch('feat/x', { unpushedCount: 1 }),
      ],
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
      ...state,
    },
  }
}

export function onDev(ahead = 2, behind = 0, state: Partial<GitRepoState> = {}): GitStateResult {
  return ready({ branch: 'dev', branches: [branch('dev', { upstream: upstream('dev', ahead, behind) })], ...state })
}
