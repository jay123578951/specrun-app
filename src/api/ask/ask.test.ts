import type { AskRequest, EarlierTurn } from './types'
import { describe, expect, it } from 'vitest'
import { askRequestOf } from './ask'

const request: AskRequest = { id: '11111111-1111-4111-8111-111111111111', tool: 'codex', question: '其他專案也是嗎？', scope: 'auto', earlier: [] }
const answered: EarlierTurn = { question: '期限？', scope: ['ds', 'ui'], projects: ['ds'], answer: '30 天' }
const unanswered: EarlierTurn = { question: '然後呢？', scope: 'auto', projects: [], answer: null }

describe('追問的要求', () => {
  it('第一次提問的 earlier 是空的', () => {
    expect(askRequestOf(request)).toEqual(request)
  })

  it('每一次都依原本的順序留著，包含沒有回答的那一次', () => {
    const earlier = [answered, unanswered, { ...answered, question: '第三次' }]
    expect(askRequestOf({ ...request, earlier })).toEqual({ ...request, earlier })
  })

  it('查詢過程與其他欄位不帶過去', () => {
    const extra = { steps: [{ kind: 'read', label: 'x' }], tool: 'claude', sources: [] }
    const earlier = [{ ...answered, ...extra }, { ...unanswered, ...extra }]
    expect(askRequestOf({ ...request, earlier })!.earlier).toStrictEqual([answered, unanswered])
  })

  it.each<[string, unknown]>([
    ['沒有 earlier', undefined],
    ['earlier 是 null', null],
    ['earlier 是文字', 'x'],
    ['某一次是文字', ['x']],
    ['問題不是文字', [{ ...answered, question: 1 }]],
    ['指定的專案是單一文字', [{ ...answered, scope: 'ds' }]],
    ['指定的專案不是文字', [{ ...answered, scope: [1] }]],
    ['查過的專案不是陣列', [{ ...answered, projects: 'ds' }]],
    ['回答是數字', [{ ...answered, answer: 30 }]],
    ['好的後面接一個壞的', [answered, unanswered, { ...answered, answer: undefined }]],
  ])('%s時拒絕', (_, earlier) => {
    expect(askRequestOf({ ...request, earlier })).toBeNull()
  })
})
