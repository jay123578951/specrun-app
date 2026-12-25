import type { ChangeSummary, ParkedSummary } from '../api'

export function isParked(change: ChangeSummary | ParkedSummary): change is ParkedSummary {
  return 'parkedAt' in change
}

export function changeStatusLabel({ completedTasks, totalTasks }: { completedTasks: number, totalTasks: number }): string {
  if (totalTasks === 0)
    return 'Planning'
  if (completedTasks === 0)
    return 'Not started'
  return completedTasks < totalTasks ? 'In progress' : 'All tasks done'
}
