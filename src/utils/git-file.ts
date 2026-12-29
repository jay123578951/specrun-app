import type { GitFileStatus } from '../api/git/types'

export const STATUS_COLORS: Record<GitFileStatus, string> = { A: 'text-diff-add', M: 'text-diff-mod', D: 'text-diff-del', T: 'text-diff-mod', R: 'text-diff-mod' }
export const STATUS_LABELS: Record<GitFileStatus, string> = { A: 'Added', M: 'Modified', D: 'Deleted', T: 'Type changed', R: 'Renamed' }

export function describeFile({ path, from }: { path: string, from?: string }): { title: string, name: string, folder: string } {
  const slash = path.lastIndexOf('/', path.length - 2)
  return {
    title: from ? `${from} → ${path}` : path,
    name: path.slice(slash + 1),
    folder: path.slice(0, Math.max(slash, 0)),
  }
}
