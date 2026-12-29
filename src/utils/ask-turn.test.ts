import type { Answer, Turn } from '../api/ask/types'
import { describe, expect, it } from 'vitest'
import { projectNamesOf } from './ask-turn'

const project = (name: string) => ({ path: `/${name}`, name })
const answer = (...names: string[]): Answer => ({ projects: names.map(project), conclusion: '', body: '', sources: [] })
const step = (name: string | null) => ({ kind: 'read' as const, project: name, label: 'a', at: 0 })
const base = { question: 'q', tool: 'claude' as const, askedAt: 0, seconds: 1 }

describe('清單上寫出查了哪個專案', () => {
  it.each<[string, Turn, string[]]>([
    ['回答寫了哪些就是哪些', { ...base, scope: 'auto', status: 'done', steps: [step('ds')], answer: answer('ui', 'ds') }, ['ui', 'ds']],
    ['回答沒寫時看查過的動作，不重複', { ...base, scope: 'auto', status: 'done', steps: [step('ds'), step(null), step('ds'), step('ui')], answer: answer() }, ['ds', 'ui']],
    ['沒有動作時看指定的專案', { ...base, scope: [project('ds'), project('ui')], status: 'failed', steps: [], reason: 'x' }, ['ds', 'ui']],
    ['都沒有就不寫', { ...base, scope: 'auto', status: 'stopped', steps: [] }, []],
  ])('%s', (_, turn, names) => {
    expect(projectNamesOf(turn)).toEqual(names)
  })
})
