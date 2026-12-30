// @vitest-environment jsdom
import type { AiToolId, AiToolStatuses } from '../api/ai-tools'
import type { FoundStep } from '../api/ask/events'
import type { AskRecordFiles } from '../api/ask/records'
import type { AskRecord, AskRequest, AskResult, AskSourceResult, Source } from '../api/ask/types'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listRecords, saveRecord } from '../api/ask/records'
import { useAiToolsStore } from './ai-tools'
import { useAskStore } from './ask'
import { useChangesStore } from './changes'
import { useProjectsStore } from './projects'

const gateway = vi.hoisted(() => ({
  askQuestion: vi.fn(),
  listAskRecords: vi.fn(),
  saveAskRecord: vi.fn(),
  deleteAskRecord: vi.fn(),
  readAskSource: vi.fn(),
  checkAiTools: vi.fn(),
  getSelectedAiTool: vi.fn(),
  selectAiTool: vi.fn(),
  loginAiTool: vi.fn(),
  listProjectIntros: vi.fn(),
  writeProjectIntro: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

const DONE: AskResult = { kind: 'answered', answer: { projects: [], conclusion: '分兩步。', body: '', sources: [] } }
const QUOTA: AskResult = { kind: 'failed', reason: 'You\'ve hit your limit.', toolFailed: true }
const STEP: FoundStep = { kind: 'read', project: 'ds', label: 'badge spec' }
const NOW = Date.parse('2026-12-29T10:00:00Z')

interface Run {
  request: AskRequest
  step: (step: FoundStep) => void
  signal: AbortSignal
  finish: (result: AskResult) => Promise<void>
}

let runs: Run[]
let saved: { id: string, status: string }[]

const store = () => useAskStore()
const turns = (id: string) => store().records.find(record => record.id === id)!.turns
const turn = (id: string) => turns(id).at(-1)!
const toasts = () => useChangesStore().toasts.map(toast => toast.message)

function serveTools(claude: boolean, codex: boolean, selected: AiToolId | null) {
  const status = (loggedIn: boolean) => ({ state: loggedIn ? 'logged-in' as const : 'logged-out' as const })
  const statuses: AiToolStatuses = { claude: status(claude), codex: status(codex) }
  gateway.getSelectedAiTool.mockResolvedValue(selected)
  gateway.checkAiTools.mockResolvedValue({ ok: true, statuses, selected })
}

function listProjects(...names: string[]) {
  useProjectsStore().projects = names.map((name, index) => ({ path: `/${name}`, name, current: index === 0, temporary: false, badge: null }))
}

function hold<T>(mock: ReturnType<typeof vi.fn>) {
  let finish!: (value: T) => void
  mock.mockReturnValueOnce(new Promise<T>(resolve => finish = resolve))
  return async (value: T) => {
    finish(value)
    await flushPromises()
  }
}

async function followUp(question: string) {
  store().draft = question
  await store().submit()
  await flushPromises()
}

async function submit(question = '標章怎麼申請？'): Promise<string> {
  const before = store().records.length
  store().draft = question
  await store().submit()
  await flushPromises()
  expect(store().records).toHaveLength(before + 1)
  return store().records[0]!.id
}

function wait(seconds: number) {
  vi.setSystemTime(Date.now() + seconds * 1000)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  setActivePinia(createPinia())
  vi.resetAllMocks()
  runs = []
  saved = []
  gateway.askQuestion.mockImplementation((request: AskRequest, step: Run['step'], signal: AbortSignal) => new Promise<AskResult>(resolve => runs.push({
    request,
    step,
    signal,
    async finish(result) {
      resolve(result)
      await flushPromises()
    },
  })))
  gateway.saveAskRecord.mockImplementation(async (record: AskRecord) => {
    saved.push({ id: record.id, status: record.turns.at(-1)!.status })
    return { ok: true }
  })
  gateway.deleteAskRecord.mockResolvedValue({ ok: true })
  gateway.listAskRecords.mockResolvedValue({ ok: true, records: [] })
  gateway.selectAiTool.mockResolvedValue({ ok: true })
  gateway.listProjectIntros.mockResolvedValue({ ok: true, intros: [] })
  gateway.writeProjectIntro.mockReturnValue(new Promise(() => {}))
  serveTools(true, true, 'claude')
  listProjects('ds', 'ui', 'hydrant-desk')
  store().enter()
})

afterEach(() => vi.useRealTimers())

describe('送出與回答', () => {
  it('送出後馬上換成這一題並排在最上面，輸入框清空；問題原樣交出，不先檢查登入', async () => {
    const first = await submit()
    store().newQuestion()
    const question = ' -x @a $b "c"\n第二行 '
    const id = await submit(question)
    expect(store().openId).toBe(id)
    expect(store().records.map(record => record.id)).toEqual([id, first])
    expect(store().draft).toBe('')
    expect(runs[1]!.request).toEqual({ id, tool: 'claude', question, scope: 'auto', earlier: [] })
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
  })

  it('動作加上送出後幾秒；答完時寫出花的秒數，送出與結束各存一次', async () => {
    const id = await submit()
    wait(2.9)
    runs[0]!.step(STEP)
    wait(17)
    await runs[0]!.finish(DONE)
    expect(turn(id)).toEqual({ question: '標章怎麼申請？', scope: 'auto', tool: 'claude', askedAt: NOW, steps: [{ ...STEP, at: 2 }], status: 'done', seconds: 19, answer: (DONE as { answer: unknown }).answer })
    expect(saved).toEqual([{ id, status: 'running' }, { id, status: 'done' }])
  })

  it('系統時間往回調時，秒數不會是負的', async () => {
    const id = await submit()
    wait(-60)
    runs[0]!.step(STEP)
    await runs[0]!.finish(DONE)
    expect(turn(id)).toMatchObject({ seconds: 0, steps: [{ at: 0 }] })
  })

  it('只有空白時不送出；連按兩次只送出一題', async () => {
    store().draft = ' \n '
    await store().submit()
    expect(store().records).toEqual([])
    store().draft = '一'
    await Promise.all([store().submit(), store().submit()])
    expect(store().records).toHaveLength(1)
  })
})

describe('查哪些專案', () => {
  it('指定的專案照清單的順序，送出後回到 Auto；按 New question 也回到 Auto', async () => {
    store().chooseProjects(['/ui', '/ds'])
    expect(store().scope).toEqual([{ path: '/ds', name: 'ds' }, { path: '/ui', name: 'ui' }])
    const id = await submit()
    expect(runs[0]!.request.scope).toEqual(['/ds', '/ui'])
    expect(turn(id).scope).toEqual([{ path: '/ds', name: 'ds' }, { path: '/ui', name: 'ui' }])
    expect(store().scope).toBe('auto')
    store().chooseProjects(['/ds'])
    store().newQuestion()
    expect(store().scope).toBe('auto')
  })

  it('指定的專案移出清單後，按鈕上只剩還在的', () => {
    store().chooseProjects(['/ui', '/ds'])
    listProjects('ds')
    expect(store().scope).toEqual([{ path: '/ds', name: 'ds' }])
    listProjects('hydrant-desk')
    expect(store().scope).toBe('auto')
  })

  it('資料夾都不在了：寫出原因，不檢查登入', async () => {
    const id = await submit()
    await runs[0]!.finish({ kind: 'failed', reason: 'Could not find or open the folder of ds.', toolFailed: false })
    expect(turn(id)).toMatchObject({ status: 'failed', reason: 'Could not find or open the folder of ds.' })
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
  })
})

describe('還不能用 AI 的時候', () => {
  it('兩家都沒登入：列出工具，文字與指定的專案留著，沒有多一題；登入後收起，再送一次才問', async () => {
    serveTools(false, false, null)
    store().draft = '標章？'
    store().chooseProjects(['/ds'])
    const checked = hold(gateway.checkAiTools)
    const sending = store().submit()
    await flushPromises()
    expect(store().sending).toBe(true)
    await checked(await gateway.checkAiTools())
    await sending
    expect(store()).toMatchObject({ sending: false, listsTools: true, draft: '標章？', scope: [{ path: '/ds', name: 'ds' }], records: [] })

    serveTools(true, false, 'claude')
    gateway.loginAiTool.mockResolvedValue({ kind: 'logged-in', statuses: { claude: { state: 'logged-in' }, codex: { state: 'logged-out' } } })
    await useAiToolsStore().logIn('claude')
    await flushPromises()
    expect(store()).toMatchObject({ listsTools: false, draft: '標章？', records: [] })
    expect(gateway.askQuestion).not.toHaveBeenCalled()

    await store().submit()
    expect(runs[0]!.request).toMatchObject({ tool: 'claude', question: '標章？', scope: ['/ds'] })
  })

  it('沒選過、兩家都登入時要先選；改選送不出去時清單再出現', async () => {
    serveTools(true, true, null)
    store().draft = '標章？'
    await store().submit()
    expect(store()).toMatchObject({ listsTools: true, records: [] })
    gateway.selectAiTool.mockResolvedValueOnce({ ok: false, message: 'offline' })
    await useAiToolsStore().select('codex')
    expect(store().listsTools).toBe(true)
    await useAiToolsStore().select('codex')
    expect(store().listsTools).toBe(false)
  })

  it('沒選過、只有一家登入時直接用那一家', async () => {
    serveTools(true, false, null)
    const id = await submit()
    expect(turn(id).tool).toBe('claude')
    expect(store().listsTools).toBe(false)
  })

  it('等檢查時改了文字：送出的是按下時的內容，後來打的留著；打開了別題就不換過去', async () => {
    const other = await submit('別題')
    store().newQuestion()
    serveTools(true, false, null)
    useAiToolsStore().selected = null
    store().draft = '原本'
    const checked = hold(gateway.checkAiTools)
    const sending = store().submit()
    store().draft = '原本再加字'
    store().open(other)
    await flushPromises()
    await checked(await gateway.checkAiTools())
    await sending
    expect(runs[1]!.request.question).toBe('原本')
    expect(store()).toMatchObject({ draft: '', openId: other })
    store().newQuestion()
    expect(store().draft).toBe('原本再加字')
  })
})

describe('停止查詢', () => {
  it('停止後寫出花了幾秒，動作留著；晚到的動作與回答被丟掉', async () => {
    const id = await submit()
    runs[0]!.step(STEP)
    wait(12)
    store().stop(id)
    expect(runs[0]!.signal.aborted).toBe(true)
    runs[0]!.step(STEP)
    await runs[0]!.finish(DONE)
    expect(turn(id)).toMatchObject({ status: 'stopped', seconds: 12, steps: [{ ...STEP, at: 0 }] })
    expect(saved.at(-1)).toEqual({ id, status: 'stopped' })
    expect(store().sidebarStatus).toBeNull()
  })

  it('停止後馬上再問，前一次晚到的結果不會蓋掉這一次', async () => {
    const id = await submit()
    store().stop(id)
    await followUp('再問')
    runs[0]!.step(STEP)
    await runs[0]!.finish(QUOTA)
    expect(turn(id)).toMatchObject({ status: 'running', steps: [] })
    await runs[1]!.finish(DONE)
    expect(turn(id).status).toBe('done')
  })
})

describe('同時問好幾題', () => {
  it('停止第二題，第一題繼續到回答完成', async () => {
    const first = await submit('一')
    store().newQuestion()
    const second = await submit('二')
    store().stop(second)
    expect(runs.map(run => run.signal.aborted)).toEqual([false, true])
    runs[0]!.step(STEP)
    await runs[0]!.finish(DONE)
    expect([turn(first).status, turn(second).status]).toEqual(['done', 'stopped'])
    expect(turn(second).steps).toEqual([])
  })

  it('一題查完還沒看、另一題還在查：進行中；都查完是圓點；都打開過就沒有', async () => {
    const first = await submit('一')
    store().newQuestion()
    const second = await submit('二')
    await runs[0]!.finish(DONE)
    expect(store().sidebarStatus).toBe('running')
    await runs[1]!.finish(QUOTA)
    expect(store().sidebarStatus).toBe('unseen')
    expect([...store().unseen]).toEqual([first])
    store().open(first)
    expect(store().sidebarStatus).toBeNull()
    expect(turn(second).status).toBe('failed')
  })
})

describe('離開時繼續查', () => {
  it('切到別的頁、移除專案後查完：回答在那一題裡，回到 Ask 才算看過', async () => {
    const id = await submit()
    store().leave()
    listProjects()
    await runs[0]!.finish(DONE)
    expect(turn(id).status).toBe('done')
    expect(store().sidebarStatus).toBe('unseen')
    store().enter()
    expect(store().sidebarStatus).toBeNull()
  })

  it('查到一半關掉 App：重開後那一次是已停止，可以接著問', async () => {
    const record: AskRecord = { version: 1, id: 'a', turns: [{ question: '舊', scope: 'auto', tool: 'codex', askedAt: 1, steps: [STEP].map(step => ({ ...step, at: 1 })), status: 'stopped', seconds: null }] }
    gateway.listAskRecords.mockResolvedValue({ ok: true, records: [record] })
    await store().load()
    expect(store()).toMatchObject({ openId: null, history: { kind: 'ready' } })
    store().open('a')
    await followUp('再問')
    expect(turns('a')).toMatchObject([{ question: '舊', status: 'stopped' }, { question: '再問', tool: 'claude', askedAt: NOW, steps: [], status: 'running' }])
  })
})

describe('沒有回答成功', () => {
  it('額度用完：寫出原因，檢查一次，還登入著就不列工具', async () => {
    const id = await submit()
    await runs[0]!.finish(QUOTA)
    expect(turn(id)).toMatchObject({ status: 'failed', reason: 'You\'ve hit your limit.' })
    expect(gateway.checkAiTools).toHaveBeenCalledTimes(1)
    expect(store().listsTools).toBe(false)
  })

  it('登入過期：那一題列出工具，別題與輸入框沒有；登入後收起', async () => {
    const id = await submit()
    serveTools(false, true, 'claude')
    await runs[0]!.finish(QUOTA)
    expect(store().listsTools).toBe(true)
    store().newQuestion()
    expect(store().listsTools).toBe(false)
    store().open(id)
    serveTools(true, true, 'claude')
    await useAiToolsStore().check()
    expect(store().listsTools).toBe(false)
  })

  it('換一家再問：改選 Codex 再送出，失敗的那一次留在上面', async () => {
    const id = await submit()
    await runs[0]!.finish(QUOTA)
    await useAiToolsStore().select('codex')
    gateway.getSelectedAiTool.mockResolvedValue('codex')
    await followUp('標章怎麼申請？')
    expect(runs[1]!.request).toMatchObject({ id, tool: 'codex', question: '標章怎麼申請？' })
    expect(turns(id)).toMatchObject([{ tool: 'claude', status: 'failed', reason: 'You\'ve hit your limit.' }, { tool: 'codex', status: 'running' }])
    expect(store().records).toHaveLength(1)
  })

  it('印出太多內容：寫出原因，可以再送出', async () => {
    const id = await submit()
    await runs[0]!.finish({ kind: 'failed', reason: 'Claude Code printed too much.', toolFailed: true })
    expect(turn(id)).toMatchObject({ status: 'failed', reason: 'Claude Code printed too much.' })
    await followUp('再問')
    expect(runs).toHaveLength(2)
  })

  it('問到一半改選另一家時，正在查的繼續用原本的', async () => {
    const id = await submit()
    await useAiToolsStore().select('codex')
    await runs[0]!.finish(DONE)
    expect(turn(id)).toMatchObject({ tool: 'claude', status: 'done' })
  })

  it('gateway 丟出例外時也寫成沒有回答成功', async () => {
    gateway.askQuestion.mockRejectedValueOnce(new Error('broken'))
    const id = await submit()
    expect(turn(id)).toMatchObject({ status: 'failed', reason: 'broken' })
  })
})

describe('追問', () => {
  it('接著問：接在同一題下面，清單不多一題，前面的問答照原文交出', async () => {
    store().chooseProjects(['/ds'])
    const id = await submit('案件簽核是怎麼設計的？')
    runs[0]!.step(STEP)
    await runs[0]!.finish({ kind: 'answered', answer: { projects: [{ path: '/ds', name: 'ds' }], conclusion: '分兩關。', body: '## 退回', sources: [] } })
    wait(60)
    await followUp('退回之後在哪裡看到原因？')
    expect(store().records.map(record => record.id)).toEqual([id])
    expect(store().openId).toBe(id)
    expect(store().draft).toBe('')
    expect(turns(id)).toMatchObject([{ status: 'done' }, { question: '退回之後在哪裡看到原因？', askedAt: NOW + 60_000, steps: [], status: 'running' }])
    expect(runs[1]!.request).toEqual({ id, tool: 'claude', question: '退回之後在哪裡看到原因？', scope: 'auto', earlier: [{ question: '案件簽核是怎麼設計的？', scope: ['ds'], projects: ['ds'], answer: '分兩關。\n\n## 退回' }] })
  })

  it('中途換一家：由 Codex 回答並拿到前面的問答，兩次各自記著工具', async () => {
    const id = await submit()
    await runs[0]!.finish(DONE)
    await useAiToolsStore().select('codex')
    gateway.getSelectedAiTool.mockResolvedValue('codex')
    await followUp('二')
    await runs[1]!.finish(DONE)
    expect(runs[1]!.request).toMatchObject({ tool: 'codex', earlier: [{ question: '標章怎麼申請？', answer: '分兩步。' }] })
    expect(turns(id).map(each => each.tool)).toEqual(['claude', 'codex'])
  })

  it('失敗與停止之後追問：沒有回答的那幾次只有問題，沒查過就不寫查了哪個專案', async () => {
    store().chooseProjects(['/ds'])
    const id = await submit('一')
    await runs[0]!.finish(QUOTA)
    await followUp('二')
    runs[1]!.step(STEP)
    store().stop(id)
    await followUp('三')
    expect(runs[2]!.request.earlier).toEqual([
      { question: '一', scope: ['ds'], projects: [], answer: null },
      { question: '二', scope: 'auto', projects: ['ds'], answer: null },
    ])
    expect(turns(id)[0]).toMatchObject({ status: 'failed', reason: 'You\'ve hit your limit.' })
  })

  it('查詢中按 Enter：沒有送出，文字還在；查完不自動送出，再送才問', async () => {
    const id = await submit()
    await followUp('下一個')
    expect(runs).toHaveLength(1)
    expect(turns(id)).toHaveLength(1)
    expect(store().draft).toBe('下一個')
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
    await runs[0]!.finish(DONE)
    expect(runs).toHaveLength(1)
    expect(store().draft).toBe('下一個')
    await store().submit()
    expect(runs[1]!.request.question).toBe('下一個')
  })

  it('指定之後追問查全部；追問時指定只查那一個，送出後回到 Auto', async () => {
    store().chooseProjects(['/ui'])
    await submit()
    await runs[0]!.finish(DONE)
    expect(store().scope).toBe('auto')
    await followUp('二')
    expect(runs[1]!.request.scope).toBe('auto')
    await runs[1]!.finish(DONE)
    store().chooseProjects(['/ds'])
    await followUp('三')
    expect(runs[2]!.request.scope).toEqual(['/ds'])
    expect(store().scope).toBe('auto')
  })

  it('沒有可以用的工具：那一題列出工具，打的字留著，沒有多一次提問', async () => {
    const id = await submit()
    await runs[0]!.finish(DONE)
    serveTools(false, false, null)
    useAiToolsStore().selected = null
    await followUp('二')
    expect(store()).toMatchObject({ listsTools: true, draft: '二' })
    expect(turns(id)).toHaveLength(1)
    expect(runs).toHaveLength(1)
  })

  it('連按兩次只送出一次', async () => {
    const id = await submit()
    await runs[0]!.finish(DONE)
    store().draft = '二'
    await Promise.all([store().submit(), store().submit()])
    expect(turns(id)).toHaveLength(2)
    expect(runs).toHaveLength(2)
  })

  it('每一題各自留著打的字與專案，新問題也是', async () => {
    const first = await submit('一')
    store().newQuestion()
    const second = await submit('二')
    store().open(first)
    store().draft = '第一題的字'
    store().chooseProjects(['/ds'])
    store().open(second)
    expect(store()).toMatchObject({ draft: '', scope: 'auto' })
    store().draft = '第二題的字'
    store().chooseProjects(['/ui'])
    store().newQuestion()
    expect(store()).toMatchObject({ draft: '', scope: 'auto' })
    store().draft = '新的'
    store().open(first)
    expect(store()).toMatchObject({ draft: '第一題的字', scope: [{ name: 'ds' }] })
    store().open(second)
    expect(store()).toMatchObject({ draft: '第二題的字', scope: [{ name: 'ui' }] })
    store().newQuestion()
    expect(store().draft).toBe('新的')
  })

  it('確認工具期間換到別題：仍送到原本那一題，不換走畫面，也不動另一題打的字', async () => {
    const first = await submit('一')
    await runs[0]!.finish(DONE)
    store().newQuestion()
    const second = await submit('二')
    serveTools(true, false, null)
    useAiToolsStore().selected = null
    store().open(first)
    store().draft = '追問一'
    const checked = hold(gateway.checkAiTools)
    const sending = store().submit()
    await flushPromises()
    expect(store().sending).toBe(true)
    store().open(second)
    expect(store().sending).toBe(false)
    store().draft = '二的字'
    await checked(await gateway.checkAiTools())
    await sending
    expect(store()).toMatchObject({ openId: second, draft: '二的字' })
    expect(turns(first).map(each => each.question)).toEqual(['一', '追問一'])
    expect(turns(second)).toHaveLength(1)
  })

  it('停止後追問：晚到的結果不改到前面的問答', async () => {
    const id = await submit()
    await runs[0]!.finish(DONE)
    await followUp('二')
    store().stop(id)
    await followUp('三')
    runs[1]!.step(STEP)
    await runs[1]!.finish(QUOTA)
    expect(turns(id).map(each => each.status)).toEqual(['done', 'stopped', 'running'])
    expect(turn(id).steps).toEqual([])
    runs[2]!.step(STEP)
    await runs[2]!.finish(DONE)
    expect(turns(id).map(each => each.steps.length)).toEqual([0, 0, 1])
    expect(turns(id).map(each => each.status)).toEqual(['done', 'stopped', 'done'])
  })

  it('追問舊的題目：移到清單最上面', async () => {
    const old = (id: string, askedAt: number): AskRecord => ({ version: 1, id, turns: [{ question: id, scope: 'auto', tool: 'claude', askedAt, steps: [], status: 'stopped', seconds: 1 }] })
    gateway.listAskRecords.mockResolvedValue({ ok: true, records: [old('a', 3), old('b', 2), old('c', 1)] })
    await store().load()
    store().open('c')
    await followUp('追問')
    expect(store().records.map(record => record.id)).toEqual(['c', 'a', 'b'])
    expect(turns('c').map(each => each.askedAt)).toEqual([1, NOW])
  })

  it('移除專案後，問過的題目還看得到', async () => {
    store().chooseProjects(['/ds'])
    const id = await submit()
    await runs[0]!.finish(DONE)
    listProjects('ui')
    expect(store().records.map(record => record.id)).toEqual([id])
    expect(store().opened?.id).toBe(id)
  })
})

describe('刪除問過的問題', () => {
  it('刪除正在看而且還在查的題目：停止、消失、回到輸入框', async () => {
    const id = await submit()
    await store().remove(id)
    expect(runs[0]!.signal.aborted).toBe(true)
    await runs[0]!.finish(DONE)
    expect(store()).toMatchObject({ records: [], openId: null, sidebarStatus: null })
    expect(saved.map(each => each.status)).not.toContain('done')
  })

  it('刪除失敗：那一題留著，跳出紅色提示', async () => {
    const id = await submit()
    await runs[0]!.finish(DONE)
    gateway.deleteAskRecord.mockResolvedValueOnce({ ok: false, message: 'Could not delete this question: EACCES' })
    await store().remove(id)
    expect(turn(id).status).toBe('done')
    expect(toasts()).toEqual(['Could not delete this question: EACCES'])
    await store().remove(id)
    expect(store().records).toEqual([])
  })

  it('還沒存完時等它存完才刪除，刪除期間不能再問', async () => {
    const finishSaving = hold(gateway.saveAskRecord)
    const id = await submit()
    const removing = store().remove(id)
    await followUp('刪除中')
    await flushPromises()
    expect(gateway.deleteAskRecord).not.toHaveBeenCalled()
    await finishSaving({ ok: true })
    await removing
    expect(gateway.deleteAskRecord).toHaveBeenCalledTimes(1)
    expect(gateway.saveAskRecord.mock.invocationCallOrder.at(-1)).toBeLessThan(gateway.deleteAskRecord.mock.invocationCallOrder[0]!)
    expect(runs).toHaveLength(1)
  })
})

describe('保留問過的問題', () => {
  it('送出時的存檔還沒寫完就答完：等它寫完才存回答', async () => {
    const finishSaving = hold(gateway.saveAskRecord)
    await submit()
    await runs[0]!.finish(DONE)
    expect(gateway.saveAskRecord).toHaveBeenCalledTimes(1)
    await finishSaving({ ok: true })
    expect(saved.at(-1)?.status).toBe('done')
  })

  it('存不進去時照常回答，只留一則紅色提示；之後存成功就收掉', async () => {
    gateway.saveAskRecord.mockResolvedValue({ ok: false, message: 'EACCES' })
    const id = await submit()
    await runs[0]!.finish(QUOTA)
    expect(turn(id).status).toBe('failed')
    expect(toasts()).toEqual(['This question will not be kept after you reopen Specrun.'])
    gateway.saveAskRecord.mockResolvedValue({ ok: true })
    await followUp('再問')
    expect(toasts()).toEqual([])
  })

  it('讀不到時給出原因，可以再讀一次；期間問的題目留在最上面，不重複', async () => {
    gateway.listAskRecords.mockResolvedValueOnce({ ok: false, message: 'EACCES' })
    await store().load()
    expect(store().history).toEqual({ kind: 'failed', reason: 'EACCES' })
    const id = await submit()
    const old = { ...store().records[0]!, id: 'old' }
    gateway.listAskRecords.mockResolvedValueOnce({ ok: true, records: [{ ...old, id }, old] })
    await store().load()
    expect(store().records.map(record => record.id)).toEqual([id, 'old'])
    expect(turn(id).status).toBe('running')
    await store().load()
    expect(gateway.listAskRecords).toHaveBeenCalledTimes(2)
  })
})

const answered = (...names: string[]): AskResult => ({ kind: 'answered', answer: { projects: names.map(name => ({ path: `/${name}`, name })), conclusion: `查了 ${names.join('、')}`, body: '', sources: [] } })

describe('查哪些專案：規格情境', () => {
  it.each([
    ['沒有指定', [], 'auto', ['hydrant-desk']],
    ['問題跨專案', [], 'auto', ['ds', 'hydrant-desk']],
    ['指定一個', ['/ds'], ['/ds'], ['ds']],
  ])('%s', async (_, chosen, scope, found) => {
    store().chooseProjects(chosen)
    const id = await submit()
    expect(runs[0]!.request.scope).toEqual(scope)
    await runs[0]!.finish(answered(...found))
    expect(turn(id)).toMatchObject({ status: 'done', answer: { projects: found.map(name => ({ name })) } })
  })

  it('指定之後的下一題查全部', async () => {
    store().chooseProjects(['/ds'])
    await submit()
    store().newQuestion()
    expect(store().scope).toBe('auto')
    await submit('下一題')
    expect(runs[1]!.request.scope).toBe('auto')
  })
})

describe('圓點', () => {
  it.each([
    ['在別的頁', () => store().leave()],
    ['在 Ask 頁看著別題或輸入框', () => store().newQuestion()],
  ])('%s時沒回答成功，也算還沒看過的結果', async (_, lookAway) => {
    const id = await submit()
    lookAway()
    await runs[0]!.finish({ kind: 'failed', reason: 'Claude Code did not finish within 5 minutes.', toolFailed: true })
    expect([...store().unseen]).toEqual([id])
    expect(store().sidebarStatus).toBe('unseen')
  })

  it('正在看的那一題沒回答成功，沒有圓點', async () => {
    await submit()
    await runs[0]!.finish(QUOTA)
    expect(store().sidebarStatus).toBeNull()
  })
})

describe('兩題一起查', () => {
  it('兩題都是進行中，各自完成後各自有自己的回答', async () => {
    const first = await submit('一')
    store().newQuestion()
    const second = await submit('二')
    expect([turn(first).status, turn(second).status]).toEqual(['running', 'running'])
    await runs[1]!.finish(answered('ui'))
    await runs[0]!.finish(answered('ds'))
    expect(turn(first)).toMatchObject({ answer: { conclusion: '查了 ds' } })
    expect(turn(second)).toMatchObject({ answer: { conclusion: '查了 ui' } })
  })
})

describe('追問與刪除交錯', () => {
  it('追問還在等檢查時刪掉這一題：不執行 AI，也不會再出現或再存一次', async () => {
    const id = await submit()
    store().stop(id)
    await flushPromises()
    serveTools(true, false, null)
    useAiToolsStore().selected = null
    const checked = hold(gateway.checkAiTools)
    store().draft = '二'
    const asking = store().submit()
    await flushPromises()
    await store().remove(id)
    const savedBefore = saved.length
    await checked(await gateway.checkAiTools())
    await asking
    await flushPromises()
    expect(runs).toHaveLength(1)
    expect(store().records).toEqual([])
    expect(saved).toHaveLength(savedBefore)
  })

  it('前一次失敗後的登入檢查晚到時，已經追問的那一題不列工具', async () => {
    const id = await submit()
    const checked = hold(gateway.checkAiTools)
    await runs[0]!.finish(QUOTA)
    await followUp('二')
    serveTools(false, false, 'claude')
    await checked(await gateway.checkAiTools())
    expect(turn(id).status).toBe('running')
    expect(store().listsTools).toBe(false)
  })

  it('確認刪除後，刪掉整題的紀錄，再讀一次清單也不會回來', async () => {
    const id = await submit()
    await runs[0]!.finish(DONE)
    await followUp('二')
    await runs[1]!.finish(DONE)
    const record = JSON.parse(JSON.stringify(store().records[0])) as AskRecord
    await store().remove(id)
    expect(gateway.deleteAskRecord).toHaveBeenCalledExactlyOnceWith(id)
    gateway.listAskRecords.mockResolvedValueOnce({ ok: true, records: [record] })
    await store().load()
    expect(store().records).toEqual([])
  })

  it('刪除還在查的題目失敗：那一題留著、停止了，之後仍可追問', async () => {
    const id = await submit()
    gateway.deleteAskRecord.mockResolvedValueOnce({ ok: false, message: 'EACCES' })
    await store().remove(id)
    expect(runs[0]!.signal.aborted).toBe(true)
    expect(turn(id).status).toBe('stopped')
    expect(toasts()).toEqual(['EACCES'])
    await followUp('二')
    await runs[1]!.finish(DONE)
    expect(turn(id).status).toBe('done')
  })
})

describe('追問時交給 AI 的內容：規格情境', () => {
  const reply = (conclusion: string, body: string, ...names: string[]): AskResult => ({ kind: 'answered', answer: { projects: names.map(name => ({ path: `/${name}`, name })), conclusion, body, sources: [] } })

  it('追問很多次：每一次的問題、回答、專案與指定都由舊到新交出', async () => {
    store().chooseProjects(['/ds', '/ui'])
    const id = await submit('問 0')
    await runs[0]!.finish(reply('答 0', '補充 0', 'ds', 'ui'))
    await followUp('問 1')
    runs[1]!.step(STEP)
    await runs[1]!.finish(reply('', '沒照格式的整段'))
    for (let index = 2; index < 12; index++) {
      await followUp(`問 ${index}`)
      await runs[index]!.finish(reply(`答 ${index}`, '', 'hydrant-desk'))
    }
    expect(turns(id)).toHaveLength(12)
    expect(store().records).toHaveLength(1)
    expect(runs[11]!.request.earlier).toEqual([
      { question: '問 0', scope: ['ds', 'ui'], projects: ['ds', 'ui'], answer: '答 0\n\n補充 0' },
      { question: '問 1', scope: 'auto', projects: ['ds'], answer: '沒照格式的整段' },
      ...Array.from({ length: 9 }, (_, offset) => ({ question: `問 ${offset + 2}`, scope: 'auto', projects: ['hydrant-desk'], answer: `答 ${offset + 2}` })),
    ])
  })

  it('第二次被停止：第三次收到前兩次的問題，只有第二次沒有回答', async () => {
    const id = await submit('一')
    await runs[0]!.finish(DONE)
    await followUp('二')
    store().stop(id)
    await followUp('三')
    expect(runs[2]!.request.earlier.map(({ question, answer }) => [question, answer])).toEqual([['一', '分兩步。'], ['二', null]])
  })
})

describe('追問的那一次各自計時與檢查', () => {
  it('停止追問：秒數從這一次送出起算，前一次的回答與秒數不變', async () => {
    const id = await submit('一')
    wait(5)
    await runs[0]!.finish(DONE)
    wait(60)
    await followUp('二')
    wait(3)
    runs[1]!.step(STEP)
    wait(9)
    store().stop(id)
    expect(turns(id)).toMatchObject([
      { question: '一', status: 'done', seconds: 5, steps: [] },
      { question: '二', status: 'stopped', seconds: 12, steps: [{ ...STEP, at: 3 }] },
    ])
  })

  it('追問時登入過期：那一題列出工具，之前的回答不變', async () => {
    const id = await submit('一')
    await runs[0]!.finish(DONE)
    await followUp('二')
    serveTools(false, true, 'claude')
    await runs[1]!.finish(QUOTA)
    expect(store().listsTools).toBe(true)
    expect(turns(id).map(each => each.status)).toEqual(['done', 'failed'])
  })

  it('確認用哪一家的期間指定的專案被移出清單：不執行 AI，寫出原因', async () => {
    const id = await submit('一')
    await runs[0]!.finish(DONE)
    store().chooseProjects(['/ds'])
    store().draft = '二'
    const sending = store().submit()
    listProjects('ui')
    await sending
    await flushPromises()
    expect(runs).toHaveLength(1)
    expect(turn(id)).toMatchObject({ status: 'failed', reason: 'ds is no longer in the project list.' })
  })
})

describe('查詢中先打下一個問題：三種結束方式', () => {
  it.each([
    ['回答完成', async () => runs[0]!.finish(DONE)],
    ['停止', async (id: string) => store().stop(id)],
    ['沒有回答成功', async () => runs[0]!.finish(QUOTA)],
  ])('查詢中打字與選專案，%s後都還在、不自動送出，再送才問', async (_, endIt) => {
    const id = await submit()
    store().draft = '下一個'
    store().chooseProjects(['/ui'])
    await store().submit()
    await endIt(id)
    await flushPromises()
    expect(runs).toHaveLength(1)
    expect(store()).toMatchObject({ draft: '下一個', scope: [{ name: 'ui' }] })
    await store().submit()
    expect(runs[1]!.request).toMatchObject({ question: '下一個', scope: ['/ui'] })
  })
})

describe('重開 App', () => {
  function onDisk() {
    const disk = new Map<string, string>()
    const files: AskRecordFiles = {
      list: async () => [...disk.keys()],
      read: async name => disk.get(name)!,
      write: async (name, contents) => void disk.set(name, contents),
      rename: async (from, to) => {
        disk.set(to, disk.get(from)!)
        disk.delete(from)
      },
      remove: async name => void disk.delete(name),
    }
    gateway.saveAskRecord.mockImplementation((record: AskRecord) => saveRecord(files, record))
    gateway.listAskRecords.mockImplementation(() => listRecords(files))
  }

  async function reopen() {
    await flushPromises()
    setActivePinia(createPinia())
    listProjects('ds', 'ui', 'hydrant-desk')
    await store().load()
  }

  it('三題由新到舊，每一次問答都讀得回來；追問舊題目後它移到最上面', async () => {
    onDisk()
    const ids: string[] = []
    for (const [index, question] of ['一', '二', '三'].entries()) {
      store().newQuestion()
      ids.push(await submit(question))
      await runs[index]!.finish(DONE)
      wait(60)
    }
    await followUp('三的追問')
    await runs[3]!.finish(DONE)
    const before = JSON.parse(JSON.stringify(store().records)) as AskRecord[]

    await reopen()
    expect(store().records).toEqual(before)
    expect(store().records.map(record => record.id)).toEqual([ids[2], ids[1], ids[0]])

    store().open(ids[0]!)
    wait(60)
    await followUp('一的追問')
    await runs[4]!.finish(DONE)
    await reopen()
    expect(store().records.map(record => record.id)).toEqual([ids[0], ids[2], ids[1]])
    expect(turns(ids[0]!).map(each => each.question)).toEqual(['一', '一的追問'])
  })

  it('查到一半關掉 App：那一次是已停止，之前的問答不變，可以接著問', async () => {
    onDisk()
    const id = await submit('一')
    await runs[0]!.finish(DONE)
    const first = JSON.parse(JSON.stringify(turn(id))) as unknown
    await followUp('二')

    await reopen()
    expect(turns(id)[0]).toEqual(first)
    expect(turn(id)).toMatchObject({ question: '二', status: 'stopped', seconds: null })
    expect(store().sidebarStatus).toBeNull()
    store().open(id)
    await followUp('三')
    expect(runs[2]!.request.earlier.map(({ question, answer }) => [question, answer])).toEqual([['一', '分兩步。'], ['二', null]])
  })
})

describe('看來源的原文', () => {
  const badge: Source = { project: { path: '/ds', name: 'ds' }, path: 'openspec/specs/badge/spec.md', name: 'badge-application', notes: [{ text: '審核規則', line: 3 }, { text: '退回', line: 9 }] }
  const code: Source = { project: { path: '/ds', name: 'ds' }, path: 'src/submit.ts', name: 'submit.ts', notes: [] }
  const file = (path: string) => ({ path, fullPath: `/ds/${path}`, text: `# ${path}`, modifiedAt: NOW })
  const read = (path: string): AskSourceResult => ({ ok: true, ...file(path) })
  const openBadge = () => store().openSource(badge, badge.notes[0], NOW)

  async function answered(): Promise<string> {
    const id = await submit()
    await runs.at(-1)!.finish(DONE)
    return id
  }

  beforeEach(async () => {
    gateway.readAskSource.mockImplementation(async (_project: string, path: string) => read(path))
    await answered()
  })

  it('打開來源：先是讀取中，讀到後顯示檔案，停在來源的分頁', async () => {
    const finish = hold<AskSourceResult>(gateway.readAskSource)
    void openBadge()
    expect(store().source).toEqual({ source: badge, note: badge.notes[0], answeredAt: NOW, tab: 'source', content: { kind: 'loading' } })
    await finish(read(badge.path))
    expect(store().source!.content).toEqual({ kind: 'shown', ...file(badge.path) })
    expect(gateway.readAskSource).toHaveBeenCalledWith('/ds', badge.path)
  })

  it('讀不到時寫出原因', async () => {
    gateway.readAskSource.mockResolvedValueOnce({ ok: false, reason: 'Could not find this file.' })
    await openBadge()
    expect(store().source!.content).toEqual({ kind: 'failed', reason: 'Could not find this file.' })
  })

  it('同一個檔案的另一個引用、重按同一個來源：換成那一個引用並重讀', async () => {
    await openBadge()
    await store().openSource(badge, badge.notes[1], NOW)
    expect(store().source!.note).toEqual(badge.notes[1])
    const finish = hold<AskSourceResult>(gateway.readAskSource)
    void store().openSource(badge, badge.notes[1], NOW)
    expect(store().source!.content).toEqual({ kind: 'loading' })
    await finish({ ok: true, ...file(badge.path), text: '改過的內容' })
    expect(store().source!.content).toMatchObject({ kind: 'shown', text: '改過的內容' })
    expect(gateway.readAskSource).toHaveBeenCalledTimes(3)
  })

  it('換一個來源：取代原本的', async () => {
    await openBadge()
    store().showTab('answer')
    await store().openSource(code, undefined, NOW)
    expect(store().source).toMatchObject({ source: code, note: undefined, tab: 'source', content: file(code.path) })
  })

  it('很快按了兩個來源：第一個晚到的內容不蓋掉第二個', async () => {
    const first = hold<AskSourceResult>(gateway.readAskSource)
    void openBadge()
    store().showTab('answer')
    await store().openSource(code, undefined, NOW)
    await first(read(badge.path))
    expect(store().source).toMatchObject({ source: code, content: file(code.path) })
  })

  it('來回切換：分頁與讀到的內容都留著，不重讀', async () => {
    await openBadge()
    store().showTab('answer')
    expect(store().source!.tab).toBe('answer')
    store().showTab('source')
    expect(store().source).toMatchObject({ tab: 'source', content: { kind: 'shown' } })
    expect(gateway.readAskSource).toHaveBeenCalledTimes(1)
  })

  it('收掉之後才讀完：丟掉', async () => {
    const finish = hold<AskSourceResult>(gateway.readAskSource)
    void openBadge()
    store().closeSource()
    await finish(read(badge.path))
    expect(store().source).toBeNull()
  })

  it('看原文時追問與回答完成：畫面仍是原文，沒有送出的字留著', async () => {
    await followUp('退回之後呢？')
    await openBadge()
    store().draft = '還沒送出'
    await runs.at(-1)!.finish(DONE)
    expect(store().source).toMatchObject({ tab: 'source', content: { kind: 'shown' } })
    expect(store().draft).toBe('還沒送出')
  })

  it('換到別題、New question、離開 Ask 頁、刪除這一題時收掉；點目前這一題不收', async () => {
    const first = store().openId!
    store().newQuestion()
    const second = await answered()

    await openBadge()
    store().open(second)
    expect(store().source).not.toBeNull()
    store().open(first)
    expect(store().source).toBeNull()

    await openBadge()
    store().newQuestion()
    expect(store().source).toBeNull()

    store().open(first)
    await openBadge()
    store().leave()
    expect(store().source).toBeNull()

    await openBadge()
    await store().remove(first)
    expect(store().source).toBeNull()
  })

  it('刪除別題時原文不受影響', async () => {
    const first = store().openId!
    store().newQuestion()
    await answered()
    await openBadge()
    await store().remove(first)
    expect(store().source).toMatchObject({ source: badge, content: { kind: 'shown' } })
  })

  it('讀取時丟出錯誤：寫出錯誤訊息，不停在讀取中', async () => {
    gateway.readAskSource.mockRejectedValueOnce(new Error('連不到伺服器'))
    await openBadge()
    expect(store().source!.content).toEqual({ kind: 'failed', reason: '連不到伺服器' })
  })

  it('第一個先讀完、第二個還在讀：仍是第二個的讀取中', async () => {
    const first = hold<AskSourceResult>(gateway.readAskSource)
    const second = hold<AskSourceResult>(gateway.readAskSource)
    void openBadge()
    void store().openSource(code, undefined, NOW)
    await first(read(badge.path))
    expect(store().source).toMatchObject({ source: code, content: { kind: 'loading' } })
    await second(read(code.path))
    expect(store().source!.content).toEqual({ kind: 'shown', ...file(code.path) })
  })

  it('讀取中切回 Answer：讀完後不跳回來源的分頁', async () => {
    const finish = hold<AskSourceResult>(gateway.readAskSource)
    void openBadge()
    store().showTab('answer')
    await finish(read(badge.path))
    expect(store().source).toMatchObject({ tab: 'answer', content: { kind: 'shown' } })
  })

  it('讀取中換到別題或離開 Ask 頁：晚到的內容與失敗都丟掉', async () => {
    const first = store().openId!
    store().newQuestion()
    await answered()

    const success = hold<AskSourceResult>(gateway.readAskSource)
    void openBadge()
    store().open(first)
    await success(read(badge.path))
    expect(store().source).toBeNull()

    const failure = hold<AskSourceResult>(gateway.readAskSource)
    void openBadge()
    store().leave()
    await failure({ ok: false, reason: 'Could not find this file.' })
    expect(store().source).toBeNull()

    store().enter()
    expect(store().source).toBeNull()
  })

  it('沒有打開來源時切分頁：不會長出來源的分頁', () => {
    store().showTab('source')
    expect(store().source).toBeNull()
  })

  it('打開、切換、收掉原文：還沒送出的字留著，紀錄不重存', async () => {
    store().draft = '打到一半'
    const writes = saved.length
    await openBadge()
    store().showTab('answer')
    store().showTab('source')
    store().closeSource()
    await flushPromises()
    expect(store().draft).toBe('打到一半')
    expect(saved).toHaveLength(writes)
  })

  it('來源分頁留著時送出追問、答完：分頁不變，回答照樣寫進這一題', async () => {
    const id = store().openId!
    await openBadge()
    store().showTab('answer')
    await followUp('退回之後呢？')
    expect(store().source).toMatchObject({ source: badge, tab: 'answer' })
    store().showTab('source')
    await runs.at(-1)!.finish(DONE)
    expect(store().source).toMatchObject({ source: badge, tab: 'source', content: { kind: 'shown' } })
    expect(store().openId).toBe(id)
    expect(turns(id)).toHaveLength(2)
    expect(turn(id).status).toBe('done')
  })
})

describe('送出問題時補介紹', () => {
  const written = () => gateway.writeProjectIntro.mock.calls.map(call => call[0].path)
  const stored = (...names: string[]) => ({ ok: true, intros: names.map(name => ({ path: `/${name}`, text: name, by: 'ai' })) })

  it('沒有指定專案：全部都補，用那一題的工具與文字', async () => {
    await submit()
    expect(written()).toEqual(['/ds', '/ui', '/hydrant-desk'])
    expect(gateway.writeProjectIntro.mock.calls[0]![0]).toEqual({ path: '/ds', tool: 'claude', sample: '標章怎麼申請？', replace: false })
  })

  it('都有介紹：只執行回答問題的 AI', async () => {
    gateway.listProjectIntros.mockResolvedValue(stored('ds', 'ui', 'hydrant-desk'))
    await submit()
    expect(gateway.writeProjectIntro).not.toHaveBeenCalled()
  })

  it('指定專案：只補指定的；追問也會補', async () => {
    store().chooseProjects(['/ds'])
    await submit()
    expect(written()).toEqual(['/ds'])
    await runs[0]!.finish(DONE)
    store().chooseProjects(['/ui'])
    await followUp('再問')
    expect(written()).toEqual(['/ds', '/ui'])
  })

  it('之後才加入的專案：加入時不執行，送出後補', async () => {
    gateway.listProjectIntros.mockResolvedValue(stored('ds', 'ui', 'hydrant-desk'))
    await submit()
    listProjects('ds', 'ui', 'hydrant-desk', 'new')
    await flushPromises()
    expect(gateway.writeProjectIntro).not.toHaveBeenCalled()
    store().newQuestion()
    await submit()
    expect(written()).toEqual(['/new'])
  })

  it('還沒登入：問題沒有送出，不補', async () => {
    serveTools(false, false, null)
    store().draft = '標章？'
    await store().submit()
    await flushPromises()
    expect(gateway.listProjectIntros).not.toHaveBeenCalled()
    expect(gateway.writeProjectIntro).not.toHaveBeenCalled()
  })

  it('打開 Ask 頁不觸發', async () => {
    await store().load()
    await flushPromises()
    expect(gateway.listProjectIntros).not.toHaveBeenCalled()
  })
})

describe('補介紹不影響正在問的問題', () => {
  it('不等介紹，問題馬上開始查', async () => {
    gateway.listProjectIntros.mockReturnValue(new Promise(() => {}))
    const id = await submit()
    expect(runs).toHaveLength(1)
    expect(turn(id).status).toBe('running')
  })

  it.each([
    ['停止', (id: string) => store().stop(id)],
    ['刪除', (id: string) => store().remove(id)],
    ['沒有回答成功', () => runs[0]!.finish(QUOTA)],
  ])('那一題%s，介紹繼續寫', async (_, end) => {
    const id = await submit()
    await end(id)
    await flushPromises()
    expect(gateway.writeProjectIntro.mock.calls.map(call => call[1].aborted)).toEqual([false, false, false])
  })

  it('沒寫成：沒有提示，問題照常，側欄不因此顯示進行中', async () => {
    gateway.writeProjectIntro.mockResolvedValue({ kind: 'failed', reason: 'network', toolFailed: true })
    const id = await submit()
    await runs[0]!.finish(DONE)
    expect(toasts()).toEqual([])
    expect(turn(id).status).toBe('done')
    expect(store().sidebarStatus).toBeNull()
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
  })

  it('寫到一半又問一題：那一題馬上開始查，介紹仍最多寫 3 個、不重複寫', async () => {
    listProjects('p1', 'p2', 'p3', 'p4', 'p5')
    await submit()
    store().newQuestion()
    const id = await submit('第二題')
    expect(runs).toHaveLength(2)
    expect(turn(id).status).toBe('running')
    expect(gateway.writeProjectIntro.mock.calls.map(call => call[0].path)).toEqual(['/p1', '/p2', '/p3'])
  })

  it('還在寫時，側欄不顯示進行中', async () => {
    await submit()
    await runs[0]!.finish(DONE)
    expect(store().sidebarStatus).toBeNull()
  })

  it('補介紹出錯時問題照常', async () => {
    gateway.listProjectIntros.mockRejectedValue(new Error('broken'))
    const id = await submit()
    await runs[0]!.finish(DONE)
    expect(turn(id).status).toBe('done')
    expect(toasts()).toEqual([])
  })
})
