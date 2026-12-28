import type { GitCommitDetail, GitGraph, GitGraphCommit } from '../api/git/types'

export const sha = (n: number) => String(n).padStart(40, '0')

export function graph(parts: Partial<GitGraph> = {}, length = 3): GitGraph {
  const commits: GitGraphCommit[] = Array.from({ length }, (_, index) => {
    const n = length - index
    return { sha: sha(n), parents: n > 1 ? [sha(n - 1)] : [], committedAt: Date.now() - index * 60_000, author: 'amy', subject: `feat: commit ${n}` }
  })
  return {
    commits,
    truncated: false,
    branches: [{ name: 'jay', sha: sha(length), kind: 'local', upstream: null }],
    tags: [],
    head: sha(length),
    branch: 'jay',
    userName: 'jay',
    remotes: ['origin'],
    ...parts,
  }
}

export function detail(n: number, parts: Partial<GitCommitDetail> = {}): GitCommitDetail {
  return {
    sha: sha(n),
    parents: n > 1 ? [sha(n - 1)] : [],
    committedAt: Date.now(),
    author: 'CORP\\amy',
    email: 'amy@example.com',
    subject: `feat: commit ${n}`,
    body: '',
    files: [{ path: 'src/a.ts', status: 'M', added: 12, deleted: 3 }],
    ...parts,
  }
}
