import { describe, expect, it } from 'vitest'
import { parseProjectBadge } from './project-badge'

const output = (changes: unknown, source?: string) => JSON.stringify({ changes, root: { source } })

describe('parseProjectBadge', () => {
  it('照 CLI 的順序只取兩個數字', () => {
    expect(parseProjectBadge(output([
      { name: 'b', completedTasks: 3, totalTasks: 8 },
      { name: 'a', completedTasks: 8, totalTasks: 8 },
    ]))).toEqual([{ completedTasks: 3, totalTasks: 8 }, { completedTasks: 8, totalTasks: 8 }])
  })

  it('超過三筆時全部傳回，截取是畫面的事', () => {
    const changes = [1, 2, 3, 4, 5].map(completedTasks => ({ completedTasks, totalTasks: 8 }))

    expect(parseProjectBadge(output(changes))).toEqual(changes)
  })

  it('沒有 change 是空陣列', () => {
    expect(parseProjectBadge(output([]))).toEqual([])
  })

  it.each([
    ['implicit root', output([], 'implicit')],
    ['缺數字', output([{ completedTasks: 1, totalTasks: 2 }, { completedTasks: 1 }])],
    ['不是 JSON', 'oops'],
    ['缺完成數', output([{ totalTasks: 2 }])],
    ['數字是字串', output([{ completedTasks: '1', totalTasks: 2 }])],
    ['沒有 changes', JSON.stringify({ root: {} })],
  ])('%s 回 null', (_, stdout) => {
    expect(parseProjectBadge(stdout)).toBeNull()
  })
})
