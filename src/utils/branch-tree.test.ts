import type { GitGraph, GitGraphBranch, GitGraphCommit } from '../api/git/types'
import type { BranchRow, BranchScope, CommitRow, GapRow } from './branch-tree'
import { describe, expect, it } from 'vitest'
import { authorFits, branchRows, lanesThatFit, layoutRows, othersWithNewCommits, shortAuthor } from './branch-tree'

const NOW = Date.UTC(2026, 11, 27)
const DAY = 24 * 60 * 60_000

function commits(...list: [sha: string, ...parents: string[]][]): GitGraphCommit[] {
  return list.map(([sha, ...parents], index) => ({ sha, parents, committedAt: NOW - index * 1000, author: 'amy', subject: sha }))
}

function line(length: number): GitGraphCommit[] {
  return commits(...Array.from({ length }, (_, index): [string, ...string[]] => {
    const n = length - index
    return n > 1 ? [`m${n}`, `m${n - 1}`] : [`m${n}`]
  }))
}

function local(name: string, sha: string, upstream: string | null = null): GitGraphBranch {
  return { name, sha, kind: 'local', upstream }
}

function remote(name: string, sha: string): GitGraphBranch {
  return { name, sha, kind: 'remote', upstream: null }
}

function graph(parts: Partial<GitGraph>): GitGraph {
  const branches = parts.branches ?? []
  const current = branches.find(branch => branch.kind === 'local')
  return { commits: [], truncated: false, tags: [], head: current?.sha ?? null, branch: current?.name ?? null, userName: 'jay', remotes: [], ...parts, branches }
}

const rowsOf = (source: GitGraph, scope: BranchScope = 'all', revealed: string[] = []) => branchRows(source, { scope, revealed: new Set(revealed) })
const describeRow = (row: BranchRow) => row.kind === 'commit' ? row.commit.sha : `${row.count}${row.end ? ' earlier' : ''}`
const shape = (rows: BranchRow[]) => rows.map(describeRow)
const commitRow = (rows: BranchRow[], sha: string) => rows.find(row => row.key === sha) as CommitRow
const gaps = (rows: BranchRow[]) => rows.filter((row): row is GapRow => row.kind === 'gap')
const names = (rows: BranchRow[], sha: string) => commitRow(rows, sha).branches.map(branch => branch.name)

describe('branchRows', () => {
  it('三條在同一條線上：由新到舊三格，目前分支標記在最上面', () => {
    const rows = rowsOf(graph({ commits: line(3), branches: [local('jay', 'm3'), local('develop', 'm2'), local('main', 'm1')] }))
    expect(shape(rows)).toEqual(['m3', 'm2', 'm1'])
    expect(commitRow(rows, 'm3')).toMatchObject({ tip: true, head: true, branches: [{ name: 'jay', current: true }] })
    expect(new Set(layoutRows(rows).rows.map(row => row.x))).toEqual(new Set([9]))
  })

  it('分出去再合回來：分出去的那一筆畫出來，沒展開不畫別的', () => {
    const source = graph({
      commits: commits(['merge', 'mid', 'side'], ['side', 'base'], ['mid', 'base'], ['base', 'root'], ['root']),
      branches: [local('jay', 'merge'), remote('origin/topic', 'side')],
    })
    const rows = rowsOf(source)
    expect(shape(rows)).toEqual(['merge', '1', 'side', 'base', '1 earlier'])
    const [merge, , side, base] = layoutRows(rows).rows
    expect([merge!.x, side!.x, base!.x]).toEqual([9, 22, 9])
    expect(base!.segments.some(segment => segment.d.startsWith('M22 0C'))).toBe(true)
  })

  it('同一筆 commit 的多個名稱放在同一格', () => {
    const rows = rowsOf(graph({ commits: line(2), branches: [local('jay', 'm2'), local('develop', 'm1'), remote('origin/yachu', 'm1')] }))
    expect(names(rows, 'm1')).toEqual(['develop', 'origin/yachu'])
  })

  it('沒有共同來源的兩段歷史各自結束', () => {
    const rows = rowsOf(graph({ commits: commits(['b2', 'b1'], ['a2', 'a1'], ['b1'], ['a1']), branches: [local('a', 'a2'), local('b', 'b2')] }))
    expect(shape(rows)).toEqual(['b2', '1 earlier', 'a2', '1 earlier'])
    expect(gaps(rows).map(gap => gap.parent)).toEqual([null, null])
    const laid = layoutRows(rows).rows
    expect(laid[3]!.segments).toHaveLength(1)
  })

  it('目前分支在最左邊，即使別的分支比較新', () => {
    const rows = rowsOf(graph({ commits: line(3), branches: [local('jay', 'm2'), local('develop', 'm3')] }))
    const [develop, jay] = layoutRows(rows).rows
    expect(develop).toMatchObject({ x: 22, color: 1 })
    expect(jay).toMatchObject({ x: 9, color: 0 })
  })

  it('中間的數量、展開 20 筆與剩下的數量', () => {
    const source = graph({ commits: line(83), branches: [local('jay', 'm83'), local('main', 'm1')] })
    const [gap] = gaps(rowsOf(source))
    expect(gap).toMatchObject({ count: 81, end: false })
    expect(gap!.reveals).toEqual(Array.from({ length: 20 }, (_, index) => `m${82 - index}`))

    const rows = rowsOf(source, 'all', gap!.reveals)
    expect(rows).toHaveLength(23)
    expect(gaps(rows)).toMatchObject([{ count: 61, parent: 'm1' }])
    expect(commitRow(rows, 'm82')).toMatchObject({ tip: false, branches: [] })
  })

  it('合併進來的 commit 可以指定展開', () => {
    const source = graph({ commits: commits(['merge', 'base', 'side'], ['side', 'base'], ['base']), branches: [local('jay', 'merge'), local('main', 'base')] })
    expect(shape(rowsOf(source))).toEqual(['merge', '1', 'base'])
    expect(shape(rowsOf(source, 'all', ['side']))).toEqual(['merge', 'side', 'base'])
  })

  it('帶進來的分支有自己一格，它底下收著的 commit 算在它那一行', () => {
    const source = graph({
      commits: commits(['merge', 'mid', 'side'], ['side', 's1'], ['s1', 'base'], ['mid', 'base'], ['base']),
      branches: [local('jay', 'merge'), local('main', 'base'), remote('origin/topic', 'side')],
    })
    const rows = rowsOf(source)
    expect(shape(rows)).toEqual(['merge', '1', 'side', '1', 'base'])
    expect(gaps(rows).map(gap => gap.reveals)).toEqual([['mid'], ['s1']])
  })

  it('兩條線各 30 筆：展開後各收成一行，剩下的加起來是 40', () => {
    const chain = (prefix: string, index: number) => index > 1 ? `${prefix}${index - 1}` : 'base'
    const pairs = Array.from({ length: 30 }, (_, index) => 30 - index).flatMap((n): [string, string][] => [[`a${n}`, chain('a', n)], [`b${n}`, chain('b', n)]])
    const source = graph({ commits: commits(['merge', 'a30', 'b30'], ...pairs, ['base']), branches: [local('jay', 'merge'), local('main', 'base')] })

    const [gap, ...others] = gaps(rowsOf(source))
    expect(others).toEqual([])
    expect(gap!.count).toBe(60)
    const newest = pairs.slice(0, 20).map(([sha]) => sha)
    expect(gap!.reveals).toEqual(newest)

    const rows = rowsOf(source, 'all', newest)
    expect(gaps(rows).map(one => [one.count, one.reveals[0]])).toEqual([[20, 'a20'], [20, 'b20']])
  })

  it('本地 `dev` 是合併的 commit，比 `origin/dev` 多 2 個：中間為 1 commit', () => {
    const source = graph({
      commits: commits(['merge', 'od', 'side'], ['side', 'od'], ['od']),
      branches: [local('dev', 'merge', 'origin/dev'), remote('origin/dev', 'od')],
    })
    expect(shape(rowsOf(source, 'mine'))).toEqual(['merge', '1', 'od'])
  })

  it('截斷的歷史：整行的上一筆都在同一行或不在資料裡，才標成更早的 commit', () => {
    const source = graph({
      commits: commits(['tip', 'm'], ['m', 'gone', 's'], ['s', 'lost']),
      branches: [local('jay', 'tip')],
      truncated: true,
    })
    expect(shape(rowsOf(source))).toEqual(['tip', '2 earlier'])
  })

  it('截斷的歷史：收著的 commit 還接得到畫出來的那一格時，不標成更早的', () => {
    const source = graph({
      commits: commits(['tip', 'm'], ['m', 'gone', 's'], ['s', 'old'], ['old']),
      branches: [local('jay', 'tip'), local('main', 'old')],
      truncated: true,
    })
    expect(shape(rowsOf(source))).toEqual(['tip', '2', 'old'])
  })

  it('截斷的歷史：收著的 commit 接到另一行收著的時，上面那一行不標成更早的', () => {
    const source = graph({
      commits: commits(['tip', 'm'], ['m', 'gone', 's'], ['other', 'shared'], ['s', 'shared'], ['shared', 'lost']),
      branches: [local('jay', 'tip'), remote('origin/other', 'other')],
      truncated: true,
    })
    expect(shape(rowsOf(source))).toEqual(['tip', '2', 'other', '1 earlier'])
  })

  it('超過 26 條線疊在最右邊', () => {
    const branches = Array.from({ length: 30 }, (_, index) => local(`b${index}`, `t${index}`))
    const source = graph({ commits: commits(...branches.map((_, index): [string, string] => [`t${index}`, 'root']), ['root']), branches })
    const { rows, width } = layoutRows(rowsOf(source))
    const rightmost = 9 + 25 * 13
    expect(width).toBe(rightmost + 14)
    expect(Math.max(...rows.map(row => row.x))).toBe(rightmost)
  })

  it('簽出單一 commit：它自己一格、在最左邊', () => {
    const rows = rowsOf(graph({ commits: line(5), branches: [local('main', 'm5')], head: 'm3', branch: null }), 'mine')
    expect(shape(rows)).toEqual(['m5', '1', 'm3', '2 earlier'])
    expect(commitRow(rows, 'm3')).toMatchObject({ tip: true, head: true, branches: [] })
    expect(layoutRows(rows).rows[2]!.x).toBe(9)
  })

  it('`My branches` 只有本地與它們的 upstream；同一筆只寫本地，不同筆各自顯示', () => {
    const source = graph({
      commits: commits(['o1', 'd1'], ['x1', 'd1'], ['d3', 'd2'], ['d2', 'd1'], ['d1']),
      branches: [local('dev', 'd3', 'origin/dev'), remote('origin/dev', 'd1'), local('same', 'x1', 'origin/same'), remote('origin/same', 'x1'), remote('origin/other', 'o1')],
    })
    const mine = rowsOf(source, 'mine')
    expect(shape(mine)).toEqual(['x1', 'd3', '1', 'd1'])
    expect(names(mine, 'x1')).toEqual(['same'])
    expect(names(mine, 'd1')).toEqual(['origin/dev'])
    expect(names(rowsOf(source), 'o1')).toEqual(['origin/other'])
    expect(shape(rowsOf(source, 'mine', ['o1']))).toEqual(shape(mine))
  })

  it('作者是自己時省略，標籤在它所在的那一列', () => {
    const source = graph({ commits: line(1), branches: [local('jay', 'm1')], tags: [{ name: 'v1', sha: 'm1' }], userName: 'amy' })
    expect(commitRow(rowsOf(source), 'm1')).toMatchObject({ author: null, tags: ['v1'] })
  })

  it('上一筆或分支的 commit 不在資料裡', () => {
    const source = graph({ commits: commits(['b', 'a'], ['a', 'gone']), branches: [local('jay', 'b'), local('old', 'missing')], truncated: true })
    const rows = rowsOf(source)
    expect(shape(rows)).toEqual(['b', '1 earlier'])
    expect(layoutRows(rows).rows).toHaveLength(2)
  })

  it('最下面那一段的數量含合併進來的 commit', () => {
    const source = graph({ commits: commits(['tip', 'm'], ['m', 'p', 's'], ['s', 'p'], ['p']), branches: [local('jay', 'tip')] })
    expect(shape(rowsOf(source))).toEqual(['tip', '3 earlier'])
  })

  it('數量裡的 commit 不超過 20 筆時，展開後全部出現', () => {
    const source = graph({
      commits: commits(['tip', 'm'], ['m', 'p', 's'], ['s', 'p'], ['p', 'base'], ['base']),
      branches: [local('jay', 'tip'), local('main', 'base')],
    })
    const [gap] = gaps(rowsOf(source))
    expect(gap!.count).toBe(3)
    expect(shape(rowsOf(source, 'all', gap!.reveals))).toEqual(['tip', 'm', 's', 'p', 'base'])
  })

  it('同一格裡目前分支排最前，其次本地，最後遠端', () => {
    const rows = rowsOf(graph({
      commits: line(1),
      branches: [remote('origin/a', 'm1'), local('develop', 'm1'), local('jay', 'm1')],
      head: 'm1',
      branch: 'jay',
    }))
    expect(commitRow(rows, 'm1').branches.map(branch => [branch.name, branch.kind, branch.current]))
      .toEqual([['jay', 'local', true], ['develop', 'local', false], ['origin/a', 'remote', false]])
  })

  it('沒展開的 commit 上的標籤不會讓它畫出來', () => {
    const source = graph({ commits: line(3), branches: [local('jay', 'm3'), local('main', 'm1')], tags: [{ name: 'v1', sha: 'm2' }] })
    expect(shape(rowsOf(source))).toEqual(['m3', '1', 'm1'])
    expect(commitRow(rowsOf(source, 'all', ['m2']), 'm2').tags).toEqual(['v1'])
  })

  it('一路展開到沒有剩下；不傳展開的編號就收回原狀', () => {
    const source = graph({ commits: line(45), branches: [local('jay', 'm45'), local('main', 'm1')] })
    const folded = shape(rowsOf(source))
    const revealed: string[] = []
    const remaining: number[] = []
    for (let gap = gaps(rowsOf(source))[0]; gap; gap = gaps(rowsOf(source, 'all', revealed))[0]) {
      remaining.push(gap.count)
      revealed.push(...gap.reveals)
    }
    expect(remaining).toEqual([43, 23, 3])
    expect(rowsOf(source, 'all', revealed)).toHaveLength(45)
    expect(shape(rowsOf(source))).toEqual(folded)
  })

  it('在 `My branches` 展開的 commit 換到 `All` 仍在', () => {
    const source = graph({ commits: commits(['o', 'm1'], ['m3', 'm2'], ['m2', 'm1'], ['m1']), branches: [local('jay', 'm3'), local('main', 'm1'), remote('origin/other', 'o')] })
    for (const scope of ['mine', 'all'] as const)
      expect(shape(rowsOf(source, scope, ['m2']))).toContain('m2')
  })

  it('50 條分支在 `All` 每一條都有名稱', () => {
    const branches = Array.from({ length: 50 }, (_, index) => remote(`origin/b${index}`, `t${index}`))
    const source = graph({ commits: commits(...branches.map((_, index): [string, string] => [`t${index}`, 'root']), ['root']), branches })
    const drawn = rowsOf(source).flatMap(row => row.kind === 'commit' ? row.branches.map(branch => branch.name) : [])
    expect(drawn).toEqual(branches.map(branch => branch.name))
  })

  it('沒有 commit', () => {
    expect(layoutRows(rowsOf(graph({})))).toEqual({ rows: [], width: 23 })
  })
})

describe('畫出來的筆數加上所有數字等於總數', () => {
  function generator(seed: number) {
    let state = seed
    return (below: number) => {
      state = (state * 48271) % 2147483647
      return state % below
    }
  }

  function randomGraph(seed: number): GitGraph {
    const pick = generator(seed)
    const total = 30 + pick(90)
    const list = Array.from({ length: total }, (_, index): [string, ...string[]] => {
      const older = total - index - 1
      if (older === 0)
        return [`c${index}`]
      const near = () => `c${index + 1 + pick(Math.min(older, 6))}`
      const first = near()
      const second = pick(3) === 0 ? near() : first
      return second === first ? [`c${index}`, first] : [`c${index}`, first, second]
    })
    const parents = new Set(list.flatMap(([, ...rest]) => rest))
    const heads = list.map(([sha]) => sha).filter(sha => !parents.has(sha))
    const named = [...heads, ...list.map(([sha]) => sha).filter(sha => parents.has(sha) && pick(12) === 0)]
    return graph({ commits: commits(...list), branches: named.map((sha, index) => local(`b${index}`, sha)) })
  }

  const nested = graph({
    commits: commits(['top', 'l1', 'r1'], ['r1', 'r2', 'x1'], ['x1', 'x2', 'y1'], ['y1', 'base'], ['x2', 'base'], ['r2', 'base'], ['l1', 'base'], ['base', 'root'], ['root']),
    branches: [local('jay', 'top')],
  })
  const crissCross = graph({
    commits: commits(['a3', 'a2', 'b1'], ['b3', 'b2', 'a1'], ['a2', 'a1', 'b1'], ['b2', 'b1', 'a1'], ['a1', 'root'], ['b1', 'root'], ['root']),
    branches: [local('a', 'a3'), local('b', 'b3')],
  })

  it.each([
    ['多層合併', nested],
    ['互相合併', crissCross],
    ...Array.from({ length: 200 }, (_, index): [string, GitGraph] => [`隨機 ${index + 1}`, randomGraph(index + 1)]),
  ])('%s', (_, source) => {
    const pick = generator(source.commits.length)
    const revealed: string[] = []
    while (true) {
      const rows = rowsOf(source, 'all', revealed)
      const drawn = rows.filter(row => row.kind === 'commit')
      const folded = gaps(rows)
      expect(drawn.length + folded.reduce((sum, gap) => sum + gap.count, 0)).toBe(source.commits.length)
      expect(folded.every(gap => gap.reveals.length === Math.min(gap.count, 20))).toBe(true)
      const shown = [...drawn.map(row => row.key), ...folded.flatMap(gap => gap.reveals)]
      expect(new Set(shown).size).toBe(shown.length)
      const keys = rows.map(row => row.key)
      rows.forEach((row, index) => {
        if (row.parent !== null)
          expect(keys.indexOf(row.parent)).toBeGreaterThan(index)
      })
      if (folded.length === 0)
        break
      revealed.push(...folded[pick(folded.length)]!.reveals)
    }
    expect(rowsOf(source, 'all', revealed).map(row => row.key)).toEqual(source.commits.map(commit => commit.sha))
  })
})

describe('layoutRows', () => {
  it('有分支名稱的那一格比較高', () => {
    const source = graph({ commits: line(3), branches: [local('jay', 'm3'), local('main', 'm1')] })
    expect(layoutRows(rowsOf(source, 'all', ['m2'])).rows.map(row => row.height)).toEqual([66, 32, 66])
  })

  it('收起來的那一段用虛線，接回分支那一格', () => {
    const source = graph({ commits: line(3), branches: [local('jay', 'm3'), local('main', 'm1')] })
    const [jay, gap, main] = layoutRows(rowsOf(source)).rows
    expect(jay!.segments).toEqual([{ d: 'M9 33V66', color: 0, dashed: false }])
    expect(gap!.segments).toEqual([{ d: 'M9 0V16', color: 0, dashed: true }, { d: 'M9 16V32', color: 0, dashed: true }])
    expect(main!.segments).toEqual([{ d: 'M9 0V33', color: 0, dashed: false }])
  })

  it('目前分支上面沒有線；比較新的分支從旁邊接進來', () => {
    const source = graph({ commits: line(3), branches: [local('jay', 'm2'), local('develop', 'm3')] })
    const [develop, jay] = layoutRows(rowsOf(source)).rows
    expect(develop!.segments.map(segment => segment.d)).toEqual(['M22 33V66'])
    expect(jay!.segments.map(segment => segment.d)).toEqual(['M22 0C22 16.5 9 16.5 9 33', 'M9 33V66'])
  })

  it('兩條分支從同一筆分出去，兩條線都接回那一筆', () => {
    const source = graph({
      commits: commits(['a', 'base'], ['b', 'base'], ['j', 'base'], ['base']),
      branches: [local('jay', 'j'), remote('origin/a', 'a'), remote('origin/b', 'b')],
    })
    const rows = layoutRows(rowsOf(source)).rows
    expect(rows.map(row => row.x)).toEqual([22, 35, 9, 9])
    expect(rows[3]!.segments.map(segment => segment.d.split('C')[0])).toEqual(['M9 0V16', 'M22 0', 'M35 0'])
  })

  it('目前分支固定用第 0 色，其他線輪流用剩下 7 色', () => {
    const branches = Array.from({ length: 10 }, (_, index) => local(`b${index}`, `t${index}`))
    const source = graph({ commits: commits(...branches.map((_, index): [string, string] => [`t${index}`, 'root']), ['root']), branches })
    const colors = layoutRows(rowsOf(source)).rows.map(row => row.color)
    expect(colors).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 1, 2, 0])
  })
})

describe('othersWithNewCommits', () => {
  it('只算兩週內、有自己沒有的 commit 的別人分支', () => {
    const source = graph({
      commits: [
        ...commits(['n2', 'n1'], ['n1', 'm1'], ['up', 'm1'], ['m1']),
        { sha: 'old', parents: ['m1'], committedAt: NOW - 15 * DAY, author: 'amy', subject: 'old' },
      ],
      branches: [local('jay', 'm1', 'origin/jay'), remote('origin/jay', 'up'), remote('origin/new', 'n2'), remote('origin/old', 'old'), remote('origin/merged', 'm1')],
    })
    expect(othersWithNewCommits(source, NOW)).toEqual([{ name: 'origin/new', count: 2 }])
  })

  it('三條別人的分支各自數自己沒有的 commit', () => {
    const source = graph({
      commits: commits(['a1', 'm1'], ['b2', 'b1'], ['b1', 'm1'], ['c3', 'c2'], ['c2', 'c1'], ['c1', 'm1'], ['m1']),
      branches: [local('jay', 'm1'), remote('origin/a', 'a1'), remote('origin/b', 'b2'), remote('origin/c', 'c3')],
    })
    expect(othersWithNewCommits(source, NOW)).toEqual([
      { name: 'origin/a', count: 1 },
      { name: 'origin/b', count: 2 },
      { name: 'origin/c', count: 3 },
    ])
  })
})

describe('lanesThatFit', () => {
  it('清單夠寬時畫到 26 條，窄的時候讓出文字的位置', () => {
    expect(lanesThatFit(860)).toBe(26)
    expect(lanesThatFit(522)).toBeGreaterThanOrEqual(11)
    expect(lanesThatFit(304)).toBe(4)
  })
})

describe('authorFits', () => {
  it('扣掉線之後，名稱、訊息與作者不到 200px 才省略', () => {
    expect(authorFits(318 + 23, 23)).toBe(true)
    expect(authorFits(317 + 23, 23)).toBe(false)
    expect(authorFits(640, 153)).toBe(true)
    expect(authorFits(304, 62)).toBe(false)
  })
})

describe('shortAuthor', () => {
  it('去掉網域前綴', () => {
    expect(['CORP\\amy', 'A\\B\\amy', 'amy', ''].map(shortAuthor)).toEqual(['amy', 'amy', 'amy', ''])
  })
})
