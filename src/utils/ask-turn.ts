import type { Turn } from '../api/ask/types'

export function projectNamesOf(turn: Turn): string[] {
  const answered = turn.status === 'done' ? turn.answer.projects : []
  if (answered.length > 0)
    return answered.map(project => project.name)
  const lookedIn = turn.steps.flatMap(step => step.project ?? [])
  if (lookedIn.length > 0)
    return [...new Set(lookedIn)]
  return turn.scope === 'auto' ? [] : turn.scope.map(project => project.name)
}

export function secondsSince(time: number): number {
  return Math.max(0, Math.floor((Date.now() - time) / 1000))
}
