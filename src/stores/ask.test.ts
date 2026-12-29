// @vitest-environment jsdom
import type { AiToolId, AiToolStatuses } from '../api/ai-tools'
import type { FoundStep } from '../api/ask/events'
import type { AskRecord, AskRequest, AskResult } from '../api/ask/types'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAiToolsStore } from './ai-tools'
import { useAskStore } from './ask'
import { useChangesStore } from './changes'
import { useProjectsStore } from './projects'

const gateway = vi.hoisted(() => ({
  askQuestion: vi.fn(),
  listAskRecords: vi.fn(),
  saveAskRecord: vi.fn(),
  deleteAskRecord: vi.fn(),
  checkAiTools: vi.fn(),
  getSelectedAiTool: vi.fn(),
  selectAiTool: vi.fn(),
  loginAiTool: vi.fn(),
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
const turn = (id: string) => store().records.find(record => record.id === id)!.turns[0]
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
    saved.push({ id: record.id, status: record.turns[0].status })
    return { ok: true }
  })
  gateway.deleteAskRecord.mockResolvedValue({ ok: true })
  gateway.listAskRecords.mockResolvedValue({ ok: true, records: [] })
  gateway.selectAiTool.mockResolvedValue({ ok: true })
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
    expect(runs[1]!.request).toEqual({ id, tool: 'claude', question, scope: 'auto' })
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
    expect(store()).toMatchObject({ draft: '原本再加字', openId: other })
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
    await store().askAgain(id)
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

  it('重開後讀到的中斷題目可以再問一次', async () => {
    const record: AskRecord = { version: 1, id: 'a', turns: [{ question: '舊', scope: 'auto', tool: 'codex', askedAt: 1, steps: [STEP].map(step => ({ ...step, at: 1 })), status: 'stopped', seconds: null }] }
    gateway.listAskRecords.mockResolvedValue({ ok: true, records: [record] })
    await store().load()
    expect(store()).toMatchObject({ openId: null, history: { kind: 'ready' } })
    await store().askAgain('a')
    expect(turn('a')).toMatchObject({ question: '舊', tool: 'claude', askedAt: NOW, steps: [], status: 'running' })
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

  it('換一家再問：由目前選定的那一家重新查同一題', async () => {
    const id = await submit()
    await runs[0]!.finish(QUOTA)
    await useAiToolsStore().select('codex')
    gateway.getSelectedAiTool.mockResolvedValue('codex')
    await store().askAgain(id)
    expect(runs[1]!.request).toEqual({ id, tool: 'codex', question: '標章怎麼申請？', scope: 'auto' })
    expect(store().records).toHaveLength(1)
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

describe('再問一次', () => {
  it('用原本指定的專案；有些移出清單時只查剩下的，都不在時不執行 AI', async () => {
    store().chooseProjects(['/ds', '/ui'])
    const id = await submit()
    store().stop(id)
    listProjects('ds')
    await store().askAgain(id)
    expect(runs[1]!.request.scope).toEqual(['/ds'])
    store().stop(id)
    listProjects('hydrant-desk')
    await store().askAgain(id)
    await flushPromises()
    expect(turn(id)).toMatchObject({ status: 'failed', reason: 'ds, ui are no longer in the project list.', scope: [{ name: 'ds' }, { name: 'ui' }] })
    expect(runs).toHaveLength(2)
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
  })

  it('已經回答成功或還在查的題目不能再問；沒有可以用的工具時列出工具，那一題不變', async () => {
    const id = await submit()
    await store().askAgain(id)
    await runs[0]!.finish(DONE)
    await store().askAgain(id)
    expect(runs).toHaveLength(1)

    store().newQuestion()
    const stopped = await submit('二')
    store().stop(stopped)
    serveTools(false, false, null)
    useAiToolsStore().selected = null
    await store().askAgain(stopped)
    expect(store().listsTools).toBe(true)
    expect(turn(stopped).status).toBe('stopped')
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
    await store().askAgain(id)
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
    await store().askAgain(id)
    await flushPromises()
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

describe('重問與刪除交錯', () => {
  async function stoppedQuestion() {
    const id = await submit()
    store().stop(id)
    await flushPromises()
    return id
  }

  it('指定過專案：停止後再問仍只查那一個，左邊仍是同一題', async () => {
    store().chooseProjects(['/ds'])
    const id = await stoppedQuestion()
    await store().askAgain(id)
    expect(runs[1]!.request).toMatchObject({ id, scope: ['/ds'] })
    expect(store().records.map(record => record.id)).toEqual([id])
  })

  it('連按兩次 Ask again 只執行一次', async () => {
    const id = await stoppedQuestion()
    await Promise.all([store().askAgain(id), store().askAgain(id)])
    expect(runs).toHaveLength(2)
  })

  it('重問還在等檢查時刪掉這一題：不執行 AI，也不會再出現或再存一次', async () => {
    const id = await stoppedQuestion()
    serveTools(true, false, null)
    useAiToolsStore().selected = null
    const checked = hold(gateway.checkAiTools)
    const asking = store().askAgain(id)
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

  it('前一次失敗後的登入檢查晚到時，已經重問的那一題不列工具', async () => {
    const id = await submit()
    const checked = hold(gateway.checkAiTools)
    await runs[0]!.finish(QUOTA)
    await store().askAgain(id)
    serveTools(false, false, 'claude')
    await checked(await gateway.checkAiTools())
    expect(turn(id).status).toBe('running')
    expect(store().listsTools).toBe(false)
  })

  it('確認刪除後，以那一題的代號刪掉紀錄，再讀一次清單也不會回來', async () => {
    const id = await submit()
    await runs[0]!.finish(DONE)
    const record = JSON.parse(JSON.stringify(store().records[0])) as AskRecord
    await store().remove(id)
    expect(gateway.deleteAskRecord).toHaveBeenCalledExactlyOnceWith(id)
    gateway.listAskRecords.mockResolvedValueOnce({ ok: true, records: [record] })
    await store().load()
    expect(store().records).toEqual([])
  })

  it('刪除還在查的題目失敗：那一題留著、停止了，之後仍可再問', async () => {
    const id = await submit()
    gateway.deleteAskRecord.mockResolvedValueOnce({ ok: false, message: 'EACCES' })
    await store().remove(id)
    expect(runs[0]!.signal.aborted).toBe(true)
    expect(turn(id).status).toBe('stopped')
    expect(toasts()).toEqual(['EACCES'])
    await store().askAgain(id)
    await runs[1]!.finish(DONE)
    expect(turn(id).status).toBe('done')
  })
})
