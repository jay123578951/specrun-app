import type { GitGraph, GitGraphCommit } from '../api/git/types'

export type BranchScope = 'mine' | 'all'

export interface BranchLabel {
  name: string
  kind: 'local' | 'remote'
  current: boolean
}

export interface CommitRow {
  kind: 'commit'
  key: string
  commit: GitGraphCommit
  tip: boolean
  head: boolean
  branches: BranchLabel[]
  tags: string[]
  author: string | null
  parent: string | null
}

export interface GapRow {
  kind: 'gap'
  key: string
  count: number
  end: boolean
  reveals: string[]
  parent: string | null
}

export type BranchRow = CommitRow | GapRow

export interface LineSegment {
  d: string
  color: number
  dashed: boolean
}

export type LaidOutRow = BranchRow & {
  height: number
  x: number
  color: number
  segments: LineSegment[]
}

export interface OtherBranch {
  name: string
  count: number
}

export const LANE_COLOR_COUNT = 8

const REVEAL_STEP = 20
const RECENT_MS = 14 * 24 * 60 * 60_000
const TIP_ROW_HEIGHT = 66
const ROW_HEIGHT = 32
const MAX_LANES = 26
const MIN_LANES = 4
const LANE_GAP = 13
const FIRST_LANE_X = 9
const RIGHT_PADDING = 14
const BESIDE_LINES = 32 + 62 + 24
const MIN_TEXT = 140
const MIN_TEXT_AND_AUTHOR = 200

type CommitIndex = Map<string, GitGraphCommit>

export function branchRows(graph: GitGraph, view: { scope: BranchScope, revealed: ReadonlySet<string> }): BranchRow[] {
  const bySha = indexOf(graph.commits)
  const reachable = view.scope === 'mine' ? reachableFrom(bySha, ownStarts(graph)) : null
  const commits = reachable ? graph.commits.filter(commit => reachable.has(commit.sha)) : graph.commits

  const labels = branchLabels(graph, view.scope)
  const tips = new Set(labels.keys())
  if (graph.branch === null && graph.head !== null)
    tips.add(graph.head)

  const visible = new Set(commits.filter(commit => tips.has(commit.sha)).map(commit => commit.sha))
  addForkPoints(bySha, visible)
  for (const sha of view.revealed)
    visible.add(sha)

  const tags = new Map<string, string[]>()
  for (const tag of graph.tags)
    tags.set(tag.sha, [...tags.get(tag.sha) ?? [], tag.name])

  const drawn = commits.filter(commit => visible.has(commit.sha))
  const claimed = new Set(visible)
  const owner = new Map<string, string>()
  for (const commit of [...drawn].reverse()) {
    for (const sha of reachableFrom(bySha, commit.parents, claimed)) {
      claimed.add(sha)
      owner.set(sha, commit.sha)
    }
  }
  const folded = new Map<string, GitGraphCommit[]>()
  for (const commit of commits) {
    const cell = owner.get(commit.sha)
    if (cell === undefined)
      continue
    const list = folded.get(cell)
    if (list)
      list.push(commit)
    else
      folded.set(cell, [commit])
  }

  const rows: BranchRow[] = []
  for (const commit of drawn) {
    let next = commit.parents[0]
    while (next !== undefined && owner.get(next) === commit.sha)
      next = bySha.get(next)!.parents[0]
    let below: string | null = null
    if (next !== undefined && bySha.has(next)) {
      const cell = owner.get(next)
      below = cell === undefined ? next : `gap-${cell}`
    }
    const hidden = folded.get(commit.sha)
    const gapKey = `gap-${commit.sha}`
    rows.push({
      kind: 'commit',
      key: commit.sha,
      commit,
      tip: tips.has(commit.sha),
      head: commit.sha === graph.head,
      branches: labels.get(commit.sha) ?? [],
      tags: tags.get(commit.sha) ?? [],
      author: commit.author === graph.userName ? null : commit.author,
      parent: hidden ? gapKey : below,
    })
    if (!hidden)
      continue
    rows.push({
      kind: 'gap',
      key: gapKey,
      count: hidden.length,
      end: below === null && hidden.every(one => one.parents.every(sha => !bySha.has(sha) || owner.get(sha) === commit.sha)),
      reveals: hidden.slice(0, REVEAL_STEP).map(one => one.sha),
      parent: below,
    })
  }
  return rows
}

export function layoutRows(rows: BranchRow[], maxLanes = MAX_LANES): { rows: LaidOutRow[], width: number } {
  const laneX = (lane: number) => FIRST_LANE_X + Math.min(lane, maxLanes - 1) * LANE_GAP
  const lanes: ({ to: string, color: number, waiting: boolean } | null)[] = []
  const headRow = rows.find(row => row.kind === 'commit' && row.head)
  if (headRow)
    lanes[0] = { to: headRow.key, color: 0, waiting: true }

  let started = 0
  let widest = 1
  const laidOut = rows.map((row): LaidOutRow => {
    const height = row.kind === 'commit' && row.tip ? TIP_ROW_HEIGHT : ROW_HEIGHT
    const middle = height / 2
    const found = lanes.findIndex(lane => lane?.to === row.key)
    const free = lanes.findIndex(lane => !lane)
    const column = found >= 0 ? found : free >= 0 ? free : lanes.length
    const color = found >= 0 ? lanes[found]!.color : 1 + started++ % (LANE_COLOR_COUNT - 1)
    const dashed = row.kind === 'gap'

    const segments: LineSegment[] = []
    lanes.forEach((lane, index) => {
      if (!lane)
        return
      const arrives = lane.to === row.key
      if (arrives)
        lanes[index] = null
      if (lane.waiting)
        return
      segments.push(arrives
        ? { d: linePath(laneX(index), 0, laneX(column), middle), color: lane.color, dashed }
        : { d: linePath(laneX(index), 0, laneX(index), height), color: lane.color, dashed: false })
    })
    if (row.parent !== null) {
      lanes[column] = { to: row.parent, color, waiting: false }
      segments.push({ d: linePath(laneX(column), middle, laneX(column), height), color, dashed })
    }
    widest = Math.max(widest, lanes.length)
    while (lanes.length > 0 && !lanes.at(-1))
      lanes.pop()

    return { ...row, height, x: laneX(column), color, segments }
  })
  return { rows: laidOut, width: laneX(widest - 1) + RIGHT_PADDING }
}

export function lanesThatFit(listWidth: number): number {
  const room = listWidth - BESIDE_LINES - MIN_TEXT - FIRST_LANE_X - RIGHT_PADDING
  return Math.min(MAX_LANES, Math.max(MIN_LANES, Math.floor(room / LANE_GAP) + 1))
}

export function authorFits(listWidth: number, linesWidth: number): boolean {
  return listWidth - BESIDE_LINES - linesWidth >= MIN_TEXT_AND_AUTHOR
}

export function shortAuthor(author: string): string {
  return author.split('\\').at(-1)!
}

export function othersWithNewCommits(graph: GitGraph, now: number): OtherBranch[] {
  const bySha = indexOf(graph.commits)
  const own = reachableFrom(bySha, ownStarts(graph))
  const upstreams = upstreamNames(graph)
  return graph.branches
    .filter(branch => branch.kind === 'remote' && !upstreams.has(branch.name))
    .flatMap((branch) => {
      const tip = bySha.get(branch.sha)
      if (!tip || now - tip.committedAt > RECENT_MS)
        return []
      const count = reachableFrom(bySha, [tip.sha], own).size
      return count > 0 ? [{ name: branch.name, count, committedAt: tip.committedAt }] : []
    })
    .sort((a, b) => b.committedAt - a.committedAt)
    .map(({ name, count }) => ({ name, count }))
}

function indexOf(commits: GitGraphCommit[]): CommitIndex {
  return new Map(commits.map(commit => [commit.sha, commit]))
}

function reachableFrom(bySha: CommitIndex, starts: string[], stop?: ReadonlySet<string>): Set<string> {
  const reached = new Set<string>()
  const queue = [...starts]
  while (queue.length > 0) {
    const commit = bySha.get(queue.pop()!)
    if (!commit || reached.has(commit.sha) || stop?.has(commit.sha))
      continue
    reached.add(commit.sha)
    queue.push(...commit.parents)
  }
  return reached
}

function upstreamNames(graph: GitGraph): Set<string> {
  return new Set(graph.branches.flatMap(branch => branch.upstream ?? []))
}

function ownStarts(graph: GitGraph): string[] {
  const upstreams = upstreamNames(graph)
  const starts = graph.branches
    .filter(branch => branch.kind === 'local' || upstreams.has(branch.name))
    .map(branch => branch.sha)
  return graph.head === null ? starts : [...starts, graph.head]
}

function branchLabels(graph: GitGraph, scope: BranchScope): Map<string, BranchLabel[]> {
  const upstreams = upstreamNames(graph)
  const labels = new Map<string, BranchLabel[]>()
  for (const branch of graph.branches) {
    if (branch.kind === 'remote') {
      if (scope === 'mine' && !upstreams.has(branch.name))
        continue
      if (graph.branches.some(local => local.upstream === branch.name && local.sha === branch.sha))
        continue
    }
    const label = { name: branch.name, kind: branch.kind, current: branch.kind === 'local' && branch.name === graph.branch }
    labels.set(branch.sha, [...labels.get(branch.sha) ?? [], label])
  }
  for (const names of labels.values())
    names.sort((a, b) => Number(b.current) - Number(a.current) || Number(b.kind === 'local') - Number(a.kind === 'local'))
  return labels
}

function addForkPoints(bySha: CommitIndex, visible: Set<string>): void {
  const walked = new Set<string>()
  for (const tip of [...visible]) {
    for (let commit = bySha.get(tip); commit; commit = bySha.get(commit.parents[0] ?? '')) {
      if (walked.has(commit.sha)) {
        visible.add(commit.sha)
        break
      }
      walked.add(commit.sha)
    }
  }
}

function linePath(x1: number, y1: number, x2: number, y2: number): string {
  if (x1 === x2)
    return `M${x1} ${y1}V${y2}`
  const bend = (y1 + y2) / 2
  return `M${x1} ${y1}C${x1} ${bend} ${x2} ${bend} ${x2} ${y2}`
}
