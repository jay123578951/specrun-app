// @vitest-environment jsdom
import type { AiToolId, AiToolLoginResult, AiToolStatuses } from '../api/ai-tools'
import type { AskRecord, AskRequest, AskResult } from '../api/ask/types'
import type { ProjectEntry } from '../api/types'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App.vue'
import { renderMarkdown } from '../markdown/render'
import { useAiToolsStore } from '../stores/ai-tools'
import { useAskStore } from '../stores/ask'
import { useChangesStore } from '../stores/changes'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { useViewStore } from '../stores/view'
import { generate, resolve } from '../styles/uno-styles'
import { askProject, askRecord } from './ask-fixture'

const gateway = vi.hoisted(() => ({
  getGitState: vi.fn(),
  subscribeToChanges: vi.fn(),
  getDiagnostics: vi.fn(),
  getCliSettings: vi.fn(),
  listWorkflowFiles: vi.fn(),
  listProjects: vi.fn(),
  listChanges: vi.fn(),
  listParked: vi.fn(),
  listRoadmap: vi.fn(),
  listSpecs: vi.fn(),
  listArchived: vi.fn(),
  removeProject: vi.fn(),
  checkAppUpdate: vi.fn(),
  checkAiTools: vi.fn(),
  getSelectedAiTool: vi.fn(),
  selectAiTool: vi.fn(),
  loginAiTool: vi.fn(),
  cancelAiToolLogin: vi.fn(),
  askQuestion: vi.fn(),
  listAskRecords: vi.fn(),
  saveAskRecord: vi.fn(),
  deleteAskRecord: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

const DONE: AskResult = { kind: 'answered', answer: { projects: [], conclusion: '分兩步。', body: '', sources: [] } }

let app: ReturnType<typeof mount> | undefined
let runs: { request: AskRequest, signal: AbortSignal, finish: (result: AskResult) => Promise<void> }[]

function statusesOf(claude: boolean, codex: boolean): AiToolStatuses {
  const status = (loggedIn: boolean) => ({ state: loggedIn ? 'logged-in' as const : 'logged-out' as const })
  return { claude: status(claude), codex: status(codex) }
}

function serveTools(claude: boolean, codex: boolean, selected: AiToolId | null) {
  gateway.getSelectedAiTool.mockResolvedValue(selected)
  gateway.checkAiTools.mockResolvedValue({ ok: true, statuses: statusesOf(claude, codex), selected })
}

function serveProjects(projects: ProjectEntry[]) {
  gateway.listProjects.mockResolvedValue({
    ok: true,
    snapshot: { projects, currentPath: projects.find(each => each.current)?.path ?? null, badgesIncluded: true },
  })
}

beforeAll(async () => {
  await renderMarkdown('warmup')
})

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  Element.prototype.scrollIntoView = vi.fn()
  setActivePinia(createPinia())
  vi.resetAllMocks()
  runs = []
  gateway.subscribeToChanges.mockReturnValue(() => {})
  gateway.getGitState.mockResolvedValue({ kind: 'not-a-repo' })
  gateway.checkAppUpdate.mockResolvedValue({ status: 'current' })
  gateway.getCliSettings.mockResolvedValue({ mode: 'auto', bin: null, version: null })
  gateway.getDiagnostics.mockResolvedValue({ ok: false, message: 'n/a' })
  gateway.listWorkflowFiles.mockResolvedValue({ ok: false, message: 'n/a' })
  gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '', changes: [] })
  gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
  gateway.listRoadmap.mockResolvedValue({ ok: true, targetPath: '', dirExists: false, offExists: false, items: [], refs: { specs: [], changes: [], archived: [], parked: [] } })
  gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '', specs: [] })
  gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '', items: [] })
  gateway.listAskRecords.mockResolvedValue({ ok: true, records: [] })
  gateway.saveAskRecord.mockResolvedValue({ ok: true })
  gateway.deleteAskRecord.mockResolvedValue({ ok: true })
  gateway.selectAiTool.mockResolvedValue({ ok: true })
  gateway.askQuestion.mockImplementation((request: AskRequest, _step: unknown, signal: AbortSignal) => new Promise<AskResult>(done => runs.push({
    request,
    signal,
    async finish(result) {
      done(result)
      await flushPromises()
    },
  })))
  serveTools(true, true, 'claude')
  serveProjects([askProject('ds', true), askProject('ui')])
})

afterEach(() => {
  app?.unmount()
  app = undefined
  document.body.innerHTML = ''
})

async function start(...records: AskRecord[]) {
  gateway.listAskRecords.mockResolvedValue({ ok: true, records })
  const wrapper = mount(App, { attachTo: document.body })
  app = wrapper
  await flushPromises()
  const side = () => wrapper.get('[data-test="ask"]')
  const goAsk = async () => {
    await side().trigger('click')
    await flushPromises()
  }
  const leave = async () => {
    useViewStore().show('changes')
    await flushPromises()
  }
  const input = () => wrapper.get<HTMLTextAreaElement>('textarea')
  const row = (id: string) => wrapper.get(`[data-record="${id}"]`)
  const click = async (target: { trigger: (event: string) => Promise<void> }) => {
    await target.trigger('click')
    await flushPromises()
  }
  const newQuestion = () => click(wrapper.get('[data-test="new-question"]'))
  const send = async (question: string) => {
    await input().setValue(question)
    await input().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    return useAskStore().records[0]?.id
  }
  return { wrapper, side, goAsk, leave, input, row, click, newQuestion, send }
}

const words = (text: string) => text.replace(/\s+/g, ' ').trim()

const toolList = () => document.querySelector<HTMLElement>('main [role="radiogroup"]')
const askRadio = (id: AiToolId) => document.querySelector<HTMLInputElement>(`main [role="radiogroup"] input[value="${id}"]`)!
const settingsRadio = (id: AiToolId) => document.querySelector<HTMLInputElement>(`[role="dialog"] input[value="${id}"]`)!

async function openAiSettings() {
  void useSettingsStore().open('ai-tools')
  await flushPromises()
}

async function closeSettings() {
  useSettingsStore().close()
  await flushPromises()
  await new Promise(done => setTimeout(done, 400))
}

async function loginExpired(page: Awaited<ReturnType<typeof start>>, codexLoggedIn: boolean) {
  await page.goAsk()
  await page.send('標章怎麼申請？')
  serveTools(false, codexLoggedIn, 'claude')
  await runs[0]!.finish({ kind: 'failed', reason: 'OAuth token has expired.', toolFailed: true })
}

describe('打開 Ask 頁', () => {
  it('app 剛啟動時讀到舊問題也是輸入框；不檢查工具，切回 App 也不檢查', async () => {
    const { wrapper, goAsk, input } = await start(askRecord('a', 'done'))
    await goAsk()
    expect(wrapper.find('[data-test="asked"]').exists()).toBe(false)
    expect(document.activeElement).toBe(input().element)
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
    expect(gateway.getSelectedAiTool).not.toHaveBeenCalled()
  })

  it('離開再回來，打開的仍是同一題；已經在 Ask 頁時點 Ask 沒有反應', async () => {
    const { wrapper, goAsk, leave, row, click } = await start(askRecord('a', 'done'), askRecord('b', 'done'))
    await goAsk()
    await click(row('b').get('[data-test="question"]'))
    const region = wrapper.get('[role="region"][aria-label="Question and answer"]').element
    await goAsk()
    expect(wrapper.get('[role="region"][aria-label="Question and answer"]').element).toBe(region)
    await leave()
    await goAsk()
    expect(wrapper.get('[data-test="asked"]').text()).toBe('問題 b')
    expect(wrapper.get('textarea').attributes('placeholder')).toBe('Ask a follow-up')
  })

  it('送出後左邊最上面多了這一題；兩題同時查時清單兩題都是進行中，各自顯示回答', async () => {
    const { wrapper, goAsk, send, newQuestion, row, click } = await start(askRecord('old', 'done'))
    await goAsk()
    const first = (await send('第一題'))!
    await newQuestion()
    const second = (await send('第二題'))!
    expect(wrapper.findAll('[data-record]').map(each => each.attributes('data-record'))).toEqual([second, first, 'old'])
    for (const id of [first, second])
      expect(row(id).find('[data-test="running"]').exists()).toBe(true)
    await runs[0]!.finish(DONE)
    expect(row(first).find('[data-test="running"]').exists()).toBe(false)
    expect(row(second).find('[data-test="running"]').exists()).toBe(true)
    await click(row(first).get('[data-test="question"]'))
    expect(wrapper.get('main').text()).toContain('分兩步。')
  })
})

describe('側欄的查詢狀態', () => {
  it('在別的頁時查完：進行中變圓點，沒有提示；打開那一題後側欄與清單的圓點消失', async () => {
    const { side, goAsk, leave, send, newQuestion, row, click } = await start()
    await goAsk()
    const first = (await send('第一題'))!
    await newQuestion()
    const second = (await send('第二題'))!
    await newQuestion()
    await leave()
    expect(words(side().text())).toBe('AskLooking things up')
    await runs[0]!.finish(DONE)
    expect(words(side().text())).toBe('AskLooking things up')
    await runs[1]!.finish({ kind: 'failed', reason: 'x', toolFailed: false })
    expect(words(side().text())).toBe('AskNew result')
    expect(useChangesStore().toasts).toEqual([])
    await goAsk()
    expect(row(first).find('[data-test="unseen"]').exists()).toBe(true)
    expect(row(second).find('[data-test="unseen"]').exists()).toBe(true)
    await click(row(first).get('[data-test="question"]'))
    expect(row(first).find('[data-test="unseen"]').exists()).toBe(false)
    expect(words(side().text())).toBe('AskNew result')
    await click(row(second).get('[data-test="question"]'))
    expect(words(side().text())).toBe('Ask')
  })

  it('自己按 Stop 的不算沒看過', async () => {
    const { wrapper, side, goAsk, leave, send, click } = await start()
    await goAsk()
    await send('q')
    await click(wrapper.get('[data-test="stop"]'))
    await leave()
    await runs[0]!.finish(DONE)
    expect(words(side().text())).toBe('Ask')
  })
})

describe('移除專案', () => {
  it('在 Ask 頁移除最後一個專案：側欄沒有 Ask，主區離開 Ask 頁，正在查的繼續', async () => {
    serveProjects([askProject('ds', true)])
    const { wrapper, goAsk, send } = await start()
    await goAsk()
    await send('q')
    gateway.removeProject.mockResolvedValue({ ok: true, snapshot: { projects: [], currentPath: null, badgesIncluded: false } })
    await wrapper.get('[aria-label="Remove ds from the list"]').trigger('click')
    await wrapper.findAll('button').find(each => each.text() === 'Remove')!.trigger('click')
    await flushPromises()
    expect(useProjectsStore().projects).toEqual([])
    expect(wrapper.find('[data-test="ask"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Questions"]').exists()).toBe(false)
    expect(runs[0]!.signal.aborted).toBe(false)
  })

  it('問過的專案移出清單後，題目、專案名與回答仍然看得到', async () => {
    const answer = { projects: [{ path: '/gone', name: 'gone' }], conclusion: '舊回答', body: '', sources: [] }
    const { wrapper, goAsk, row, click } = await start(askRecord('a', 'done', { scope: [{ path: '/gone', name: 'gone' }], answer }))
    await goAsk()
    expect(row('a').text()).toContain('gone')
    await click(row('a').get('[data-test="question"]'))
    expect(wrapper.get('main').text()).toContain('舊回答')
  })
})

describe('清單上的刪除', () => {
  it('刪除鈕平常看不到、滑鼠移上去出現，鍵盤到得了', async () => {
    const { goAsk, row } = await start(askRecord('a', 'done'))
    await goAsk()
    const button = row('a').get('[data-test="delete"]')
    const css = await generate([...button.element.classList, 'group'])
    expect(resolve(css, button.element).opacity).toBe('0%')
    expect(resolve(css, button.element, ['hover']).opacity).toBe('100%')
    expect(button.attributes('tabindex')).toBeUndefined()
    expect(button.attributes('disabled')).toBeUndefined()
  })

  it('確認區按 Esc 等於取消', async () => {
    const { goAsk, row, click } = await start(askRecord('a', 'done'))
    await goAsk()
    await click(row('a').get('[data-test="delete"]'))
    await row('a').get('[data-test="cancel"]').trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(row('a').find('[data-test="confirm"]').exists()).toBe(false)
    expect(gateway.deleteAskRecord).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(row('a').get('[data-test="delete"]').element)
  })

  it('確認刪除還在查的題目：停止查詢、題目消失、回到輸入框，晚到的回答不出現', async () => {
    const { wrapper, side, goAsk, send, row, click } = await start()
    await goAsk()
    const id = (await send('q'))!
    await click(row(id).get('[data-test="delete"]'))
    expect(runs[0]!.signal.aborted).toBe(false)
    await click(row(id).get('[data-test="confirm-delete"]'))
    expect(runs[0]!.signal.aborted).toBe(true)
    await runs[0]!.finish(DONE)
    expect(wrapper.findAll('[data-record]')).toHaveLength(0)
    expect(wrapper.find('textarea').exists()).toBe(true)
    expect(words(side().text())).toBe('Ask')
  })
})

describe('回答不會自己連網', () => {
  it('結論與補充內容裡的圖片、HTML 與各種連結都不能載入或點', async () => {
    const hostile = [
      '![一般](https://evil.test/1.png)',
      '![參照][p]',
      '[連結](https://evil.test/2)',
      '<https://evil.test/3>',
      '[參照連結][p]',
      '[腳本](javascript:alert(1))',
      'https://evil.test/4',
      '<img src="https://evil.test/5.png">',
      '<a href="https://evil.test/6">a</a>',
      '<script>alert(1)</script>',
      '<iframe src="https://evil.test/7"></iframe>',
      '| 表 |\n|---|\n| ![表格裡](https://evil.test/8.png) |',
      '[p]: https://evil.test/9.png',
    ].join('\n\n')
    const answer = { projects: [], conclusion: hostile, body: hostile, sources: [] }
    const { wrapper, goAsk, row, click } = await start(askRecord('a', 'done', { answer }))
    await goAsk()
    await click(row('a').get('[data-test="question"]'))
    await vi.waitFor(() => expect(wrapper.find('.ask-body table').exists()).toBe(true))
    const article = wrapper.get('article').element
    expect(article.querySelectorAll('img, a, script, iframe, [src], [href]')).toHaveLength(0)
    expect(article.textContent).toContain('參照連結')
    expect(article.textContent).toContain('<img src=')
  })
})

describe('登入過期與換一家', () => {
  it('那一題寫出原因並列出工具，Claude Code 有 Log in；切回 App 重新檢查，登入後收起', async () => {
    const page = await start()
    await loginExpired(page, false)
    expect(page.wrapper.get('[data-test="failure"]').text()).toContain('OAuth token has expired.')
    expect(toolList()!.querySelector('[data-testid="ai-tool-claude"]')!.textContent).toContain('Log in')
    const checks = gateway.checkAiTools.mock.calls.length
    serveTools(true, false, 'claude')
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(gateway.checkAiTools.mock.calls.length).toBe(checks + 1)
    expect(toolList()).toBeNull()
    expect(runs).toHaveLength(1)
  })

  it('列著清單時離開 Ask 頁，切回 App 不再為 Ask 檢查', async () => {
    const page = await start()
    await loginExpired(page, false)
    await page.leave()
    const checks = gateway.checkAiTools.mock.calls.length
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(gateway.checkAiTools.mock.calls.length).toBe(checks)
  })

  it('在 Ask 頁改選 Codex，Settings 的圓點在 Codex；再送出由 Codex 回答', async () => {
    const page = await start()
    await loginExpired(page, true)
    await page.click({ trigger: async () => askRadio('codex').click() })
    expect(gateway.selectAiTool).toHaveBeenCalledExactlyOnceWith('codex')
    expect(toolList()).toBeNull()
    serveTools(false, true, 'codex')
    await openAiSettings()
    expect(settingsRadio('codex').checked).toBe(true)
    await closeSettings()
    useAskStore().draft = '標章怎麼申請？'
    await useAskStore().submit()
    await flushPromises()
    expect(runs[1]!.request).toMatchObject({ tool: 'codex', question: '標章怎麼申請？' })
  })
})

describe('ask 頁列著工具清單時打開 Settings', () => {
  it('打開期間 Settings 的圓點是目前選定的那一家', async () => {
    const page = await start()
    await loginExpired(page, true)
    expect(askRadio('claude').checked).toBe(true)
    await openAiSettings()
    expect(settingsRadio('claude').checked).toBe(true)
  })

  it('在 Settings 改選 Codex 後，Ask 頁的清單收起', async () => {
    const page = await start()
    await loginExpired(page, true)
    await openAiSettings()
    settingsRadio('codex').click()
    await flushPromises()
    expect(gateway.selectAiTool).toHaveBeenCalledExactlyOnceWith('codex')
    await closeSettings()
    expect(toolList()).toBeNull()
  })

  it('關掉 Settings 後 Ask 頁那一份的圓點還在原本那一家', async () => {
    const page = await start()
    await loginExpired(page, true)
    await openAiSettings()
    await closeSettings()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(useAiToolsStore().active).toBe('claude')
    expect(toolList()).not.toBeNull()
    expect(askRadio('claude').checked).toBe(true)
  })
})

describe('在清單裡登入', () => {
  async function blockedSend() {
    serveTools(false, false, null)
    let finish!: (result: AiToolLoginResult) => void
    gateway.loginAiTool.mockReturnValue(new Promise(done => finish = done))
    const page = await start()
    await page.goAsk()
    await page.send('標章怎麼申請？')
    const logIn = () => [...toolList()!.querySelectorAll<HTMLButtonElement>('button')].filter(each => each.textContent!.trim() === 'Log in')
    return {
      ...page,
      logIn,
      async finishLogin() {
        finish({ kind: 'logged-in', statuses: statusesOf(true, false) })
        await flushPromises()
      },
    }
  }

  it('兩家各有 Log in，列在輸入框上方，左邊沒有多一題；登入完成後清單收起、游標回到輸入框，不自動送出', async () => {
    const { wrapper, input, logIn, finishLogin } = await blockedSend()
    expect(logIn()).toHaveLength(2)
    expect(toolList()!.compareDocumentPosition(input().element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(wrapper.findAll('[data-record]')).toHaveLength(0)
    logIn()[0]!.focus()
    logIn()[0]!.click()
    await flushPromises()
    await finishLogin()
    expect(toolList()).toBeNull()
    expect(input().element.value).toBe('標章怎麼申請？')
    expect(document.activeElement).toBe(input().element)
    expect(runs).toHaveLength(0)
  })

  it('登入中離開 Ask 頁不中斷登入', async () => {
    const { input, leave, goAsk, logIn, finishLogin } = await blockedSend()
    logIn()[0]!.click()
    await flushPromises()
    await leave()
    expect(gateway.cancelAiToolLogin).not.toHaveBeenCalled()
    expect(useAiToolsStore().login).toEqual({ id: 'claude', cancelling: false })
    await finishLogin()
    expect(useAiToolsStore().active).toBe('claude')
    await goAsk()
    expect(toolList()).toBeNull()
    expect(input().element.value).toBe('標章怎麼申請？')
    expect(runs).toHaveLength(0)
  })
})
