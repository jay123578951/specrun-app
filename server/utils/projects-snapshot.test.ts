import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildSnapshot } from './projects-snapshot'

const runCli = vi.hoisted(() => vi.fn())

vi.mock('./openspec-cli', () => ({ runCli }))
vi.mock('./project-state', () => ({
  currentProjectPath: async () => '/a',
  projectEntries: async () => ['/a', '/gone', '/implicit', '/b']
    .map(path => ({ path, current: path === '/a', temporary: false })),
}))

describe('web 版的專案清單徽章', () => {
  const listed = (changes: unknown[], source?: string) => ({ error: null, stdout: JSON.stringify({ changes, root: { source } }) })

  beforeEach(() => {
    vi.resetAllMocks()
    const outputs: Record<string, unknown> = {
      '/a': listed([{ name: 'x', completedTasks: 3, totalTasks: 8 }, { name: 'y', completedTasks: 8, totalTasks: 8 }]),
      '/gone': { error: new Error('ENOENT'), stdout: '' },
      '/implicit': listed([], 'implicit'),
      '/b': listed([]),
    }
    runCli.mockImplementation(async (_args: string[], dir: string) => outputs[dir])
  })

  it('每個專案各自帶各筆進度；失敗與 implicit root 是 null', async () => {
    const snapshot = await buildSnapshot({ badges: true })

    expect(snapshot.projects.map(each => each.badge)).toEqual([
      [{ completedTasks: 3, totalTasks: 8 }, { completedTasks: 8, totalTasks: 8 }],
      null,
      null,
      [],
    ])
  })

  it('不帶徽章時不呼叫 CLI', async () => {
    const snapshot = await buildSnapshot({ badges: false })

    expect(snapshot.badgesIncluded).toBe(false)
    expect(runCli).not.toHaveBeenCalled()
  })
})
