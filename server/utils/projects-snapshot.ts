import type { ProjectEntry, ProjectsSnapshot } from '../../src/api/types'
import { parseProjectBadge } from '../../src/api/project-badge'
import { projectDisplayNames } from '../../src/api/project-display-names'
import { runCli } from './openspec-cli'
import { currentProjectPath, projectEntries } from './project-state'

/**
 * 側欄清單的組裝：清單原料（project-state）＋顯示名消歧＋徽章。
 *
 * 徽章是每項一趟 CLI（~1s），所以是可選的：清單端點帶、切換／加入／移除不帶
 * ——那些操作的關鍵路徑不該被 N 趟 CLI 拖住。
 */

/** 並行取數的上限：清單通常個位數，開太寬只是同時壓 N 個 node process */
const BADGE_CONCURRENCY = 4

export async function buildSnapshot(options: { badges: boolean }): Promise<ProjectsSnapshot> {
  const entries = await projectEntries()
  const paths = entries.map(entry => entry.path)
  const names = projectDisplayNames(paths)
  const badges = options.badges ? await readAll(paths) : null

  const projects: ProjectEntry[] = entries.map((entry, index) => ({
    path: entry.path,
    name: names[index]!,
    current: entry.current,
    temporary: entry.temporary,
    badge: badges?.[index] ?? null,
  }))

  return {
    projects,
    currentPath: await currentProjectPath(),
    badgesIncluded: options.badges,
  }
}

async function readAll(paths: string[]): Promise<Array<ProjectEntry['badge']>> {
  const badges = Array.from<ProjectEntry['badge']>({ length: paths.length }).fill(null)
  let cursor = 0

  const workers = Array.from(
    { length: Math.min(BADGE_CONCURRENCY, paths.length) },
    async () => {
      while (cursor < paths.length) {
        const index = cursor++
        badges[index] = await readBadge(paths[index]!)
      }
    },
  )
  await Promise.all(workers)

  return badges
}

/**
 * 任何一步不確定就回 null——路徑失效、CLI 失敗、
 * 輸出讀不懂都不編狀態（spec「取數失敗不編數字」）。
 */
async function readBadge(dir: string): Promise<ProjectEntry['badge']> {
  const { error, stdout } = await runCli(['list', '--json'], dir)
  if (error)
    return null

  return parseProjectBadge(stdout)
}
