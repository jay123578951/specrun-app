// @vitest-environment jsdom
import type { AiToolStatuses } from '../api/ai-tools'
import type { ProjectIntro, ProjectIntroRequest, ProjectIntroResult } from '../api/ask/types'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAiToolsStore } from './ai-tools'
import { useAskStore } from './ask'
import { useProjectIntrosStore } from './project-intros'
import { useProjectsStore } from './projects'

const gateway = vi.hoisted(() => ({
  listProjectIntros: vi.fn(),
  saveProjectIntro: vi.fn(),
  writeProjectIntro: vi.fn(),
  checkAiTools: vi.fn(),
  getSelectedAiTool: vi.fn(),
  loginAiTool: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

interface Run {
  request: ProjectIntroRequest
  signal: AbortSignal
  finish: (result?: ProjectIntroResult) => Promise<void>
}

const NAMES = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']
let runs: Run[]
let stored: ProjectIntro[]

const store = () => useProjectIntrosStore()
const written = () => runs.map(run => run.request.path)
const statuses = (...names: string[]) => names.map(name => store().statusOf(`/${name}`))
const failed = (reason: string, toolFailed = true): ProjectIntroResult => ({ kind: 'failed', reason, toolFailed })
const intro = (name: string, text: string, by: ProjectIntro['by'] = 'ai'): ProjectIntro => ({ path: `/${name}`, text, by })

function listProjects(...names: string[]) {
  useProjectsStore().projects = names.map((name, index) => ({ path: `/${name}`, name, current: index === 0, temporary: false, badge: null }))
}

function serveTools(claude: boolean, codex: boolean, selected: 'claude' | null) {
  const status = (loggedIn: boolean) => ({ state: loggedIn ? 'logged-in' as const : 'logged-out' as const })
  const tools: AiToolStatuses = { claude: status(claude), codex: status(codex) }
  gateway.getSelectedAiTool.mockResolvedValue(selected)
  gateway.checkAiTools.mockResolvedValue({ ok: true, statuses: tools, selected })
}

async function fill(names = NAMES, question = '標章怎麼申請？') {
  await store().fill(names.map(name => `/${name}`), 'claude', question)
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  runs = []
  stored = []
  gateway.listProjectIntros.mockImplementation(async () => ({ ok: true, intros: [...stored] }))
  gateway.saveProjectIntro.mockResolvedValue({ ok: true })
  gateway.writeProjectIntro.mockImplementation((request: ProjectIntroRequest, signal: AbortSignal) => new Promise<ProjectIntroResult>(resolve => runs.push({
    request,
    signal,
    async finish(result = { kind: 'written', intro: { path: request.path, text: `寫好 ${request.path}`, by: 'ai' } }) {
      resolve(result)
      await flushPromises()
    },
  })))
  serveTools(true, true, 'claude')
  listProjects(...NAMES)
})

describe('同時寫幾個', () => {
  it('同時寫 3 個，一個寫好馬上開始下一個', async () => {
    await fill()
    expect(written()).toEqual(['/p1', '/p2', '/p3'])
    expect(statuses('p3', 'p4')).toEqual(['writing', 'waiting'])
    await runs[1]!.finish()
    expect(written()).toEqual(['/p1', '/p2', '/p3', '/p4'])
    expect(store().introOf('/p2')?.text).toBe('寫好 /p2')
    expect(statuses('p2')).toEqual([null])
  })

  it('寫到一半又問一題：每個專案只寫一次，排隊中的沿用原本那一題的語言', async () => {
    await fill()
    await fill(NAMES, 'How?')
    expect(runs).toHaveLength(3)
    for (let i = 0; i < 8; i++)
      await runs[i]!.finish()
    expect(written()).toEqual(NAMES.map(name => `/${name}`))
    expect(new Set(runs.map(run => run.request.sample))).toEqual(new Set(['標章怎麼申請？']))
  })

  it('其中一個沒寫成：開始下一個', async () => {
    await fill()
    await runs[0]!.finish(failed('quota'))
    expect(written()).toHaveLength(4)
    expect(runs[1]!.signal.aborted).toBe(false)
    expect(store().failureOf('/p1')).toBe('quota')
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
  })

  it('依專案清單的順序，不是排進去的順序', async () => {
    await fill(['p5', 'p6', 'p7', 'p8'])
    await fill(['p2'])
    await runs[0]!.finish()
    expect(written().at(-1)).toBe('/p2')
  })
})

describe('沒寫成的再補一次', () => {
  it('不自己重試；下一題再補，開始寫時原因消失', async () => {
    await fill(['p1'])
    await runs[0]!.finish(failed('network'))
    expect(runs).toHaveLength(1)
    await fill(['p1'])
    expect(runs).toHaveLength(2)
    expect(store().failureOf('/p1')).toBeNull()
  })
})

describe('重寫介紹', () => {
  it('原本的介紹的語言優先；沒有時用最近一次提問', async () => {
    stored = [intro('p1', '中文介紹')]
    await store().load()
    useAskStore().records = [{ version: 1, id: 'a', turns: [{ question: 'old', scope: 'auto', tool: 'claude', askedAt: 1, steps: [], status: 'running' }, { question: 'latest', scope: 'auto', tool: 'claude', askedAt: 3, steps: [], status: 'running' }] }]
    await store().rewrite('/p1')
    await store().rewrite('/p2')
    expect(runs.map(run => run.request)).toEqual([
      { path: '/p1', tool: 'claude', sample: '中文介紹', replace: true },
      { path: '/p2', tool: 'claude', sample: 'latest', replace: true },
    ])
  })

  it('已經有 3 個在寫：排在最前面；沒寫成時原本的介紹不變', async () => {
    stored = [intro('p8', '原本的')]
    await fill()
    await store().rewrite('/p8')
    expect(statuses('p8')).toEqual(['waiting'])
    await runs[0]!.finish()
    expect(written().at(-1)).toBe('/p8')
    await runs[3]!.finish(failed('quota', false))
    expect(store().introOf('/p8')?.text).toBe('原本的')
    expect(store().failureOf('/p8')).toBe('quota')
  })

  it('沒有可以用的工具：不寫，列出工具；登入後收起，不自動開始', async () => {
    serveTools(false, false, null)
    await store().rewrite('/p1')
    expect(store().listsTools).toBe(true)
    gateway.loginAiTool.mockResolvedValue({ kind: 'logged-in', statuses: { claude: { state: 'logged-out' }, codex: { state: 'logged-in' } } })
    await useAiToolsStore().logIn('codex')
    expect(store().listsTools).toBe(false)
    expect(runs).toHaveLength(0)
  })

  it('沒寫成而且登入過期：檢查後列出工具', async () => {
    await store().rewrite('/p1')
    serveTools(false, true, 'claude')
    await runs[0]!.finish(failed('expired'))
    expect(store().listsTools).toBe(true)
  })
})

describe('使用者自己寫', () => {
  it('排隊中的存好後不再請 AI 寫，原因也清掉', async () => {
    await fill(['p1'])
    await runs[0]!.finish(failed('quota'))
    await fill(['p1', 'p2', 'p3', 'p4'])
    await store().save('/p4', '自己寫的')
    expect(statuses('p4')).toEqual([null])
    expect(store().introOf('/p4')).toEqual(intro('p4', '自己寫的', 'user'))
    for (let i = 1; i < runs.length; i++)
      await runs[i]!.finish()
    expect(written()).not.toContain('/p4')
  })

  it('內容沒有變時不存；清空等於沒有介紹；存不進去時回原因', async () => {
    stored = [intro('p1', 'A')]
    await store().load()
    expect(await store().save('/p1', 'A')).toBeNull()
    expect(await store().save('/p2', '  ')).toBeNull()
    expect(gateway.saveProjectIntro).not.toHaveBeenCalled()
    gateway.saveProjectIntro.mockResolvedValueOnce({ ok: false, message: 'EACCES' })
    expect(await store().save('/p1', 'B')).toEqual({ ok: false, message: 'EACCES' })
    expect(store().introOf('/p1')?.text).toBe('A')
    await store().save('/p1', ' ')
    expect(gateway.saveProjectIntro).toHaveBeenLastCalledWith('/p1', '')
    expect(store().introOf('/p1')).toBeNull()
  })

  it('還在存的時候改回原本的字，照樣存', async () => {
    stored = [intro('p1', 'A')]
    await store().load()
    await Promise.all([store().save('/p1', 'B'), store().save('/p1', 'A')])
    expect(gateway.saveProjectIntro.mock.calls.map(call => call[1])).toEqual(['B', 'A'])
  })

  it('讀取途中剛存好的內容不會被舊的讀取結果蓋掉', async () => {
    let finish!: (value: unknown) => void
    gateway.listProjectIntros.mockReturnValueOnce(new Promise(resolve => finish = resolve))
    const loading = store().load()
    await store().save('/p1', '新的')
    stored = [intro('p1', '新的', 'user')]
    finish({ ok: true, intros: [] })
    await loading
    expect(store().introOf('/p1')?.text).toBe('新的')
  })
})

describe('移除專案後保留介紹', () => {
  it('正在寫的停止、排隊中的取消，空出來的給下一個', async () => {
    await fill(['p1', 'p2', 'p3', 'p4', 'p5'])
    listProjects('p2', 'p3', 'p5')
    expect(runs[0]!.signal.aborted).toBe(true)
    expect(written()).toEqual(['/p1', '/p2', '/p3', '/p5'])
    expect(statuses('p1', 'p4')).toEqual([null, null])
    await runs[0]!.finish({ kind: 'cancelled' })
    expect(store().failureOf('/p1')).toBeNull()
  })

  it('移出清單再加回來：使用存起來的介紹，檔案沒有被動到', async () => {
    stored = [intro('p1', 'A')]
    await store().load()
    listProjects('p2')
    expect(store().introOf('/p1')?.text).toBe('A')
    listProjects('p1', 'p2')
    await fill(['p1'])
    expect(runs).toHaveLength(0)
    expect(gateway.saveProjectIntro).not.toHaveBeenCalled()
  })

  it('移除又馬上加回來：停掉的那一次晚回來不影響新的，也不多佔或少佔名額', async () => {
    await fill(['p1', 'p2', 'p3', 'p4', 'p5'])
    listProjects('p2', 'p3', 'p4', 'p5')
    listProjects('p1', 'p2', 'p3', 'p4', 'p5')
    await fill(['p1'])
    await runs[1]!.finish()
    expect(written().at(-1)).toBe('/p1')
    const again = runs.length - 1
    await runs[0]!.finish({ kind: 'written', intro: intro('p1', '舊的那一次') })
    expect(statuses('p1')).toEqual(['writing'])
    expect(store().introOf('/p1')).toBeNull()
    expect(statuses('p1', 'p2', 'p3', 'p4', 'p5').filter(status => status === 'writing')).toHaveLength(3)
    await runs[again]!.finish()
    expect(store().introOf('/p1')?.text).toBe('寫好 /p1')
  })
})

describe('讀取還沒回來的時候', () => {
  function holdRead() {
    let finish!: (value: unknown) => void
    gateway.listProjectIntros.mockReturnValueOnce(new Promise(resolve => finish = resolve))
    return async () => {
      finish({ ok: true, intros: [...stored] })
      await flushPromises()
    }
  }

  it('又送出一題：每個專案仍只寫一次，同時最多 3 個', async () => {
    const first = holdRead()
    const second = holdRead()
    const filling = [fill(), fill()]
    await second()
    await first()
    await Promise.all(filling)
    expect(written()).toEqual(['/p1', '/p2', '/p3'])
    for (let i = 0; i < 8; i++)
      await runs[i]!.finish()
    expect(written()).toEqual(NAMES.map(name => `/${name}`))
  })

  it('移除了專案：不寫它', async () => {
    const read = holdRead()
    const filling = fill(['p1', 'p2'])
    listProjects('p2')
    await read()
    await filling
    expect(written()).toEqual(['/p2'])
  })

  it('又存了介紹：不寫它', async () => {
    const read = holdRead()
    const filling = fill(['p1', 'p2'])
    await store().save('/p1', '自己寫的')
    stored = [intro('p1', '自己寫的', 'user')]
    await read()
    await filling
    expect(written()).toEqual(['/p2'])
  })

  it('還在存的時候送出問題：存好後停掉那一個，晚回來的 AI 內容不蓋掉使用者的', async () => {
    let saved!: (value: unknown) => void
    gateway.saveProjectIntro.mockReturnValueOnce(new Promise(resolve => saved = resolve))
    const saving = store().save('/p1', '自己寫的')
    await fill(['p1'])
    saved({ ok: true })
    await saving
    expect(runs[0]!.signal.aborted).toBe(true)
    await runs[0]!.finish({ kind: 'written', intro: intro('p1', 'AI 的') })
    expect(store().introOf('/p1')).toEqual(intro('p1', '自己寫的', 'user'))
  })
})

describe('名額不會被佔住', () => {
  it.each([
    ['gateway 丟出錯誤', () => gateway.writeProjectIntro.mockRejectedValueOnce(new Error('boom')), 'boom'],
    ['AI 被別人停掉', () => gateway.writeProjectIntro.mockResolvedValueOnce({ kind: 'cancelled' }), null],
  ])('%s：換下一個開始寫', async (_, arrange, reason) => {
    arrange()
    await fill(['p1', 'p2', 'p3', 'p4'])
    await flushPromises()
    expect(written()).toEqual(['/p2', '/p3', '/p4'])
    expect(statuses('p1', 'p4')).toEqual([null, 'writing'])
    expect(store().failureOf('/p1')).toBe(reason)
  })

  it('關掉 App 再開：沒寫完的重新寫', async () => {
    await fill(['p1'])
    setActivePinia(createPinia())
    listProjects(...NAMES)
    await fill(['p1'])
    expect(written()).toEqual(['/p1', '/p1'])
  })
})

describe('重寫的其他情況', () => {
  it('寫好後換成新的，其他專案不變；沒確認前不重讀也不檢查工具', async () => {
    stored = [intro('p1', '舊的'), intro('p2', '別人的')]
    await store().load()
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
    await store().rewrite('/p1')
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
    expect(store().introOf('/p1')?.text).toBe('舊的')
    await runs[0]!.finish()
    expect(store().introOf('/p1')?.text).toBe('寫好 /p1')
    expect(store().introOf('/p2')?.text).toBe('別人的')
  })

  it('沒有原本的介紹也沒問過：sample 是 null', async () => {
    await store().rewrite('/p1')
    expect(runs[0]!.request.sample).toBeNull()
  })

  it('連按兩次，或已經在寫、在排隊：只寫一次', async () => {
    await Promise.all([store().rewrite('/p1'), store().rewrite('/p1')])
    await store().rewrite('/p1')
    await fill(['p2', 'p3', 'p4'])
    await store().rewrite('/p4')
    expect(written()).toEqual(['/p1', '/p2', '/p3'])
    for (let i = 0; i < 4; i++)
      await runs[i]!.finish()
    expect(written()).toEqual(['/p1', '/p2', '/p3', '/p4'])
  })

  it('兩家都登入但還沒選過：不寫，列出工具；選好後收起', async () => {
    serveTools(true, true, null)
    gateway.checkAiTools.mockResolvedValue({ ok: true, statuses: { claude: { state: 'logged-in' }, codex: { state: 'logged-in' } }, selected: null })
    await store().rewrite('/p1')
    expect(store().listsTools).toBe(true)
    expect(runs).toHaveLength(0)
    useAiToolsStore().selected = 'codex'
    expect(store().listsTools).toBe(false)
    expect(runs).toHaveLength(0)
  })

  it.each([
    ['跟登入無關', false, 0],
    ['可能是登入過期但其實還登入著', true, 1],
  ])('沒寫成（%s）：不列出工具', async (_, toolFailed, checks) => {
    await store().rewrite('/p1')
    serveTools(toolFailed, true, 'claude')
    await runs[0]!.finish(failed('x', toolFailed))
    expect(gateway.checkAiTools).toHaveBeenCalledTimes(checks)
    expect(store().listsTools).toBe(false)
  })
})

describe('工具清單列著時再按 Rewrite', () => {
  const loggedIn = { state: 'logged-in' as const }

  async function expired(claude: 'logged-out' | 'not-installed') {
    await store().rewrite('/p1')
    gateway.checkAiTools.mockResolvedValue({ ok: true, statuses: { claude: { state: claude }, codex: loggedIn }, selected: 'claude' })
    await runs[0]!.finish(failed('expired'))
    expect(store().listsTools).toBe(true)
  }

  it.each(['logged-out', 'not-installed'] as const)('選定的那一家是 %s：不執行 AI、不重新檢查，清單留著，每按一次記一次', async (state) => {
    await expired(state)
    const asked = gateway.getSelectedAiTool.mock.calls.length
    const checked = gateway.checkAiTools.mock.calls.length
    const before = store().refusals

    await store().rewrite('/p1')
    await store().rewrite('/p2')

    expect(runs).toHaveLength(1)
    expect(statuses('p1', 'p2')).toEqual([null, null])
    expect(store().listsTools).toBe(true)
    expect(store().refusals).toBe(before + 2)
    expect(gateway.getSelectedAiTool).toHaveBeenCalledTimes(asked)
    expect(gateway.checkAiTools).toHaveBeenCalledTimes(checked)
  })

  it('在清單上登入完成：收起清單但不自動寫，再按一次才開始', async () => {
    await expired('logged-out')
    gateway.loginAiTool.mockResolvedValue({ kind: 'logged-in', statuses: { claude: loggedIn, codex: loggedIn } })
    await useAiToolsStore().logIn('claude')
    expect(store().listsTools).toBe(false)
    expect(runs).toHaveLength(1)

    await store().rewrite('/p1')

    expect(runs).toHaveLength(2)
    expect(runs[1]!.request).toMatchObject({ path: '/p1', tool: 'claude' })
  })

  it('兩家都沒登入又沒選過：再按一次仍不寫，也記一次', async () => {
    serveTools(false, false, null)
    await store().rewrite('/p1')
    await store().rewrite('/p1')
    expect(runs).toHaveLength(0)
    expect(store().listsTools).toBe(true)
    expect(store().refusals).toBe(2)
  })

  it('清單沒有列出來：知道選定的那一家沒登入也不先檢查，直接用它', async () => {
    serveTools(false, true, 'claude')
    await useAiToolsStore().check()
    gateway.checkAiTools.mockClear()

    await store().rewrite('/p1')

    expect(runs.map(run => run.request.tool)).toEqual(['claude'])
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
    expect(store().refusals).toBe(0)
  })
})

describe('讀不到存起來的介紹', () => {
  it('不補介紹，給出原因；再讀一次成功就恢復', async () => {
    gateway.listProjectIntros.mockResolvedValueOnce({ ok: false, message: 'broken' })
    await fill()
    expect(store().read).toEqual({ kind: 'failed', reason: 'broken' })
    expect(runs).toHaveLength(0)
    await store().load()
    expect(store().read).toEqual({ kind: 'ready' })
  })

  it('寫到一半變成讀不到：排隊中的不再寫', async () => {
    await fill()
    gateway.listProjectIntros.mockResolvedValueOnce({ ok: false, message: 'broken' })
    await fill()
    await runs[0]!.finish()
    expect(runs).toHaveLength(3)
  })
})
