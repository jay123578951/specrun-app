import { describe, expect, it } from 'vitest'
import { parseArchiveLog, parseArchiveStatus, parseArchiveTree, parseBranches, parseComparison, parseMergeTree, parseRemoteDefaultBranches, parseRemotes, parseStatus } from './parse'

const line = (...fields: string[]) => fields.join('\0')

describe('parseBranches', () => {
  it('reads upstreams on two remotes, a different remote branch name, gone and worktrees', () => {
    const stdout = [
      line('refs/heads/main', 'a1', 'refs/remotes/origin/main', 'origin', 'refs/heads/main', '', '/repo'),
      line('refs/heads/feat/x', 'b2', 'refs/remotes/team/x/devel', 'team/x', 'refs/heads/devel', 'ahead 2, behind 3', ''),
      line('refs/heads/old', 'c3', 'refs/remotes/origin/old', 'origin', 'refs/heads/old', 'gone', ''),
      line('refs/heads/loc', 'd4', 'refs/heads/main', '.', 'refs/heads/main', 'ahead 1', '/wt 中文'),
      line('refs/heads/新功能', 'e5', '', '', '', '', ''),
    ].join('\n')

    expect(parseBranches(`${stdout}\n`)).toEqual([
      { name: 'main', sha: 'a1', upstream: { remote: 'origin', branch: 'main', ahead: 0, behind: 0, gone: false }, worktreePath: '/repo' },
      { name: 'feat/x', sha: 'b2', upstream: { remote: 'team/x', branch: 'devel', ahead: 2, behind: 3, gone: false }, worktreePath: null },
      { name: 'old', sha: 'c3', upstream: { remote: 'origin', branch: 'old', ahead: 0, behind: 0, gone: true }, worktreePath: null },
      { name: 'loc', sha: 'd4', upstream: null, worktreePath: '/wt 中文' },
      { name: '新功能', sha: 'e5', upstream: null, worktreePath: null },
    ])
  })
})

describe('remotes', () => {
  it('lists remote names', () => {
    expect(parseRemotes('origin\nteam\n')).toEqual(['origin', 'team'])
    expect(parseRemotes('')).toEqual([])
  })

  it('takes default branches from each remote HEAD, origin first', () => {
    const stdout = [
      line('refs/remotes/a-team/HEAD', 'refs/remotes/a-team/trunk'),
      line('refs/remotes/origin/HEAD', 'refs/remotes/origin/main'),
      line('refs/remotes/origin/main', ''),
      line('refs/remotes/team/x/HEAD', 'refs/remotes/team/x/release/1'),
    ].join('\n')

    expect(parseRemoteDefaultBranches(stdout)).toEqual(['main', 'trunk', 'release/1'])
  })
})

describe('parseStatus', () => {
  it('counts each file once, including renames and names with spaces and Chinese', () => {
    const stdout = 'R  ré 名 name\0a\0?? 中 文\0MM both.ts\0 R new\0old\0'

    expect(parseStatus(stdout)).toEqual({
      uncommittedCount: 4,
      uncommittedFiles: [
        { path: 'both.ts', status: 'M' },
        { path: 'new', status: 'R', from: 'old' },
        { path: 'ré 名 name', status: 'R', from: 'a' },
        { path: '中 文', status: 'A' },
      ],
      conflicts: [],
    })
  })

  it('lists conflicted files', () => {
    const stdout = 'UU src/a b.ts\0AA 中文.md\0DU gone\0M  ok\0'

    expect(parseStatus(stdout)).toMatchObject({ uncommittedCount: 4, conflicts: ['src/a b.ts', '中文.md', 'gone'] })
  })

  it.each([
    ['??', 'A'],
    ['A ', 'A'],
    ['AM', 'A'],
    [' A', 'A'],
    ['M ', 'M'],
    [' M', 'M'],
    ['MT', 'T'],
    ['T ', 'T'],
    [' D', 'D'],
    ['D ', 'D'],
    ['AD', 'D'],
    ['MD', 'D'],
  ])('reads %j as %s', (code, status) => {
    expect(parseStatus(`${code} f\0`).uncommittedFiles).toEqual([{ path: 'f', status }])
  })

  it.each([
    ['R ', { status: 'R', from: 'old' }],
    ['RM', { status: 'R', from: 'old' }],
    ['RD', { status: 'D' }],
    ['C ', { status: 'A' }],
  ])('reads %j, which also carries the old path', (code, file) => {
    expect(parseStatus(`${code} new\0old\0`).uncommittedFiles).toEqual([{ path: 'new', ...file }])
  })

  it('sorts before it cuts the list at 300, and still counts everything', () => {
    const names = Array.from({ length: 312 }, (_, n) => `f${String(n).padStart(3, '0')}`)
    const { uncommittedCount, uncommittedFiles } = parseStatus([...names].reverse().map(name => `?? ${name}\0`).join(''))

    expect(uncommittedCount).toBe(312)
    expect(uncommittedFiles.map(file => file.path)).toEqual(names.slice(0, 300))
  })

  it('reads a clean tree', () => {
    expect(parseStatus('')).toEqual({ uncommittedCount: 0, uncommittedFiles: [], conflicts: [] })
  })
})

describe('archive folders', () => {
  const root = 'sub/openspec/changes/archive/'

  it('reads folder names from ls-tree', () => {
    expect(parseArchiveTree('openspec/changes/archive/a b\0openspec/changes/archive/中\0')).toEqual(['a b', '中'])
    expect(parseArchiveTree('')).toEqual([])
  })

  it('takes new paths from the status, and keeps the folders that lost files apart', () => {
    const stdout = [
      `?? ${root}new/a`,
      `?? ${root}new/b`,
      `R  ${root}moved in/a`,
      'sub/openspec/changes/moved in/a',
      'R  sub/openspec/changes/back/a',
      `${root}moved out/a`,
      ` D ${root}deleted/a`,
      `AD ${root}added then deleted/a`,
      `?? ${root}loose`,
      '?? openspec/changes/archive/other root/a',
    ].join('\0')

    expect(parseArchiveStatus(`${stdout}\0`, root)).toEqual({
      present: ['new', 'moved in'],
      removed: ['moved out', 'deleted', 'added then deleted'],
    })
  })

  it('names each folder in the log once', () => {
    expect(parseArchiveLog(`${root}中/g\0${root}中/f\0${root}loose\0`, root)).toEqual(['中'])
  })
})

describe('parseComparison', () => {
  it('reads both sides', () => {
    expect(parseComparison('3\t2\n')).toEqual({ onlyBranch: 3, onlyHead: 2 })
  })

  it('rejects anything else', () => {
    expect(() => parseComparison('')).toThrow('Unexpected rev-list output')
  })
})

describe('parseMergeTree', () => {
  const exited = (status: number, stdout: string) => ({ kind: 'exited' as const, status, stdout, stderr: '' })

  it('takes the tree when there is no conflict and the files when there are', () => {
    expect(parseMergeTree(exited(0, 'abc\0'))).toEqual({ kind: 'clean', tree: 'abc' })
    expect(parseMergeTree(exited(1, 'abc\0src/a.ts\0檔 案\0'))).toEqual({ kind: 'conflicts', files: ['src/a.ts', '檔 案'] })
  })

  it.each([
    exited(128, ''),
    exited(129, ''),
    exited(1, ''),
    exited(1, 'abc\0'),
    exited(0, ''),
    { kind: 'timed-out' as const, stdout: 'abc\0', stderr: '' },
  ])('cannot tell from %o', (outcome) => {
    expect(parseMergeTree(outcome)).toEqual({ kind: 'unknown' })
  })
})
