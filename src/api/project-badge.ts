import type { ProjectEntry } from './types'

export function parseProjectBadge(stdout: string): ProjectEntry['badge'] {
  try {
    const parsed = JSON.parse(stdout) as {
      changes?: unknown
      root?: { source?: unknown } | null
    }
    // openspec CLI 在非 openspec 目錄會以 cwd 造一個 implicit root
    if (parsed.root?.source === 'implicit' || !Array.isArray(parsed.changes))
      return null

    const badge = []
    for (const change of parsed.changes) {
      const { completedTasks, totalTasks } = change as { completedTasks?: unknown, totalTasks?: unknown }
      if (typeof completedTasks !== 'number' || typeof totalTasks !== 'number')
        return null
      badge.push({ completedTasks, totalTasks })
    }
    return badge
  }
  catch {
    return null
  }
}
