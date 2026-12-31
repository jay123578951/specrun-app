// @vitest-environment jsdom
import type { AiToolStatuses } from '../api/ai-tools'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAiToolsStore } from '../stores/ai-tools'
import { useAskStore } from '../stores/ask'
import { useProjectsStore } from '../stores/projects'
import { askProject, askRecord } from './ask-fixture'
import AskPage from './AskPage.vue'

const gateway = vi.hoisted(() => ({
  askQuestion: vi.fn(),
  saveAskRecord: vi.fn(),
  checkAiTools: vi.fn(),
  getSelectedAiTool: vi.fn(),
  selectAiTool: vi.fn(),
  listProjectIntros: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)

function serve(claude: boolean, codex: boolean, selected: 'claude' | 'codex' | null) {
  const status = (loggedIn: boolean) => ({ state: loggedIn ? 'logged-in' as const : 'logged-out' as const })
  const statuses: AiToolStatuses = { claude: status(claude), codex: status(codex) }
  gateway.getSelectedAiTool.mockResolvedValue(selected)
  gateway.checkAiTools.mockResolvedValue({ ok: true, statuses, selected })
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  gateway.askQuestion.mockReturnValue(new Promise(() => {}))
  gateway.saveAskRecord.mockResolvedValue({ ok: true })
  gateway.listProjectIntros.mockResolvedValue({ ok: true, intros: [] })
  gateway.selectAiTool.mockResolvedValue({ ok: true })
  serve(true, false, 'claude')
  useProjectsStore().projects = [askProject('ds', true), askProject('ui'), askProject('hydrant-desk')]
  useAskStore().history = { kind: 'ready' }
})

function page() {
  const wrapper = mount(AskPage, { attachTo: document.body })
  const input = () => wrapper.get<HTMLTextAreaElement>('textarea')
  const scope = () => wrapper.get('[data-test="scope"]')
  const option = (name: string) => wrapper.findAll('[role="menuitemcheckbox"]').find(each => each.text().startsWith(name))!
  return { wrapper, input, scope, option }
}

const requests = () => gateway.askQuestion.mock.calls.map(([request]) => request)

describe('輸入框', () => {
  it('打開時游標在輸入框；Enter 送出後換成那一題，輸入框清空', async () => {
    const { wrapper, input } = page()
    expect(document.activeElement).toBe(input().element)
    await input().setValue('會員怎麼申請？')
    await input().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(requests()).toMatchObject([{ question: '會員怎麼申請？', scope: 'auto', tool: 'claude' }])
    expect(input().attributes('placeholder')).toBe('Ask a follow-up')
    expect(document.activeElement).toBe(input().element)
    expect(wrapper.get('[data-test="asked"]').text()).toBe('會員怎麼申請？')
    expect(useAskStore().draft).toBe('')
  })

  it('高度跟著文字變，最高 200px', async () => {
    const { input } = page()
    Object.defineProperty(input().element, 'scrollHeight', {
      get: () => input().element.value.split('\n').length * 24,
    })
    await input().setValue('一\n二\n三')
    await flushPromises()
    expect(input().element.style.height).toBe('72px')
    await input().setValue('一\n'.repeat(20))
    await flushPromises()
    expect(input().element.style.height).toBe('200px')
  })

  it.each([
    ['Shift+Enter', { key: 'Enter', shiftKey: true }],
    ['選字中', { key: 'Enter', isComposing: true }],
    ['選字剛結束，keyCode 仍是 229', { key: 'Enter', keyCode: 229 }],
  ])('%s 不送出，也不擋瀏覽器原本的動作', async (_, init) => {
    const { input } = page()
    await input().setValue('會員')
    const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true })
    input().element.dispatchEvent(event)
    await flushPromises()
    expect(requests()).toEqual([])
    expect(event.defaultPrevented).toBe(false)
  })

  it('桌面版的順序：先結束選字、再送出一般的 Enter，不送出；過一下再按才送出', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1000 })
    const { input } = page()
    await input().setValue('會員')
    await input().trigger('compositionend')
    await input().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(requests()).toEqual([])
    vi.setSystemTime(1200)
    await input().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(requests()).toHaveLength(1)
    vi.useRealTimers()
  })

  it('只有空白不能送出', async () => {
    const { wrapper, input } = page()
    await input().setValue(' \n ')
    expect(wrapper.get('[data-test="send"]').attributes('disabled')).toBeDefined()
    await input().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(requests()).toEqual([])
  })

  it('確認用哪一家的期間輸入框唯讀，送出鈕顯示進行中', async () => {
    let answer = (_: string) => {}
    gateway.getSelectedAiTool.mockReturnValue(new Promise(resolve => answer = resolve))
    const { wrapper, input } = page()
    await input().setValue('會員')
    await wrapper.get('form').trigger('submit')
    expect(input().attributes('readonly')).toBeDefined()
    expect(wrapper.get('[data-test="send"]').attributes()).toMatchObject({ 'aria-busy': 'true', 'aria-label': 'Checking your AI tools' })
    answer('claude')
    await flushPromises()
    expect(requests()).toHaveLength(1)
  })

  it('兩家都沒登入：列出工具，文字與專案留著；切回 App 重新檢查；選好後收起，不自動送出', async () => {
    serve(false, false, null)
    const { wrapper, input, scope, option } = page()
    await scope().trigger('click')
    await option('ds').trigger('click')
    await input().setValue('會員怎麼申請？')
    await input().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(wrapper.get('[data-test="tools"]').text()).toContain('Log in')
    expect(input().element.value).toBe('會員怎麼申請？')
    expect(scope().text()).toBe('ds')
    expect(useAskStore().records).toEqual([])

    serve(true, false, null)
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(useAiToolsStore().active).toBe('claude')
    expect(wrapper.find('[data-testid="ai-tool-claude"]').exists()).toBe(false)
    expect(requests()).toEqual([])
    await input().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(requests()).toMatchObject([{ scope: ['/ds'] }])
  })
})

describe('追問的輸入框', () => {
  it('查詢中可以打字，按 Enter 不送出；送出鈕換成 Stop，按下後停止、焦點回到輸入框、打的字沒有送出', async () => {
    const { wrapper, input } = page()
    await input().setValue('一')
    await input().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(wrapper.find('[data-test="send"]').exists()).toBe(false)
    const stop = wrapper.get('[data-test="stop"]')
    expect(stop.attributes('aria-label')).toBe('Stop')

    await input().setValue('二')
    await input().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(requests()).toHaveLength(1)
    expect(input().element.value).toBe('二')

    ;(stop.element as HTMLElement).focus()
    await stop.trigger('click')
    await flushPromises()
    expect(document.activeElement).toBe(input().element)
    expect(wrapper.get('[data-test="send"]').attributes('disabled')).toBeUndefined()
    expect(input().element.value).toBe('二')
    expect(requests()).toHaveLength(1)
  })

  it('工具清單列在那一題的輸入框上方', async () => {
    serve(false, false, null)
    useAskStore().records = [askRecord('a', 'failed')]
    useAskStore().open('a')
    const { wrapper, input } = page()
    await input().setValue('二')
    await input().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    const tools = wrapper.get('main [data-test="tools"]')
    expect(tools.text()).toContain('Log in')
    expect(tools.element.compareDocumentPosition(input().element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(wrapper.get('article').element.contains(tools.element)).toBe(false)
    expect(requests()).toEqual([])
  })
})

describe('選擇要查的專案', () => {
  it('預設 Auto；一個寫名稱，多個寫數量；送出與 New question 之後回到 Auto', async () => {
    const { wrapper, input, scope, option } = page()
    expect(scope().text()).toBe('Auto')
    await scope().trigger('click')
    await option('ds').trigger('click')
    expect(scope().text()).toBe('ds')
    await option('ui').trigger('click')
    expect(scope().text()).toBe('2 projects')
    await wrapper.get('[data-test="new-question"]').trigger('pointerdown')
    await wrapper.get('[data-test="new-question"]').trigger('click')
    expect(scope().text()).toBe('Auto')

    await scope().trigger('click')
    await option('ui').trigger('click')
    await input().setValue('q')
    await input().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(requests()).toMatchObject([{ scope: ['/ui'] }])
    await wrapper.get('[data-test="new-question"]').trigger('click')
    await flushPromises()
    expect(scope().text()).toBe('Auto')
    expect(document.activeElement).toBe(input().element)
  })

  it('選 Auto 會清掉選過的', async () => {
    const { scope, option } = page()
    await scope().trigger('click')
    await option('ds').trigger('click')
    await option('Auto').trigger('click')
    expect(scope().text()).toBe('Auto')
    expect(option('Auto').attributes('aria-checked')).toBe('true')
  })

  it('只用鍵盤：打開後在選中的那一項，上下鍵循環，Esc 關閉並回到按鈕', async () => {
    const { wrapper, scope } = page()
    ;(scope().element as HTMLElement).focus()
    await scope().trigger('keydown', { key: 'ArrowDown' })
    await flushPromises()
    const press = async (key: string) => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
      await flushPromises()
    }
    const focused = () => document.activeElement!.textContent
    expect(focused()).toContain('Auto')
    await press('ArrowUp')
    expect(focused()).toContain('Edit project intros')
    await press('ArrowDown')
    await press('ArrowDown')
    expect(focused()).toContain('ds')
    await press('Escape')
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(document.activeElement).toBe(scope().element)
  })

  it('選過的專案被移出清單時，按鈕回到 Auto', async () => {
    const { scope, option } = page()
    await scope().trigger('click')
    await option('ds').trigger('click')
    useProjectsStore().projects = [askProject('ui', true)]
    await flushPromises()
    expect(scope().text()).toBe('Auto')
  })

  it('按選單外面會關閉', async () => {
    const { wrapper, scope } = page()
    await scope().trigger('click')
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await flushPromises()
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
  })
})

describe('追問：從輸入框送出', () => {
  function answering() {
    const finishers: ((result: unknown) => void)[] = []
    gateway.askQuestion.mockImplementation(() => new Promise(done => finishers.push(done)))
    return async (result: unknown) => {
      finishers.shift()!(result)
      await flushPromises()
    }
  }

  const DONE = { kind: 'answered', answer: { projects: [], conclusion: '好。', body: '', sources: [] } }
  const FAILED = { kind: 'failed', reason: 'x', toolFailed: false }

  function openedPage(...records: ReturnType<typeof askRecord>[]) {
    useAskStore().records = records
    useAskStore().open(records[0]!.id)
    return page()
  }

  async function send(input: ReturnType<ReturnType<typeof page>['input']>, text: string) {
    await input.setValue(text)
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
  }

  it.each([
    ['選字中', { key: 'Enter', isComposing: true }],
    ['選字剛結束，keyCode 仍是 229', { key: 'Enter', keyCode: 229 }],
  ])('追問時%s按 Enter：不送出，打的字還在', async (_, init) => {
    const { input } = openedPage(askRecord('a', 'done'))
    await input().setValue('會員')
    const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true })
    input().element.dispatchEvent(event)
    await flushPromises()
    expect(requests()).toEqual([])
    expect(event.defaultPrevented).toBe(false)
    expect(input().element.value).toBe('會員')
  })

  it('追問時桌面版先結束選字、再送出一般的 Enter：不送出；過一下再按才送出', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1000 })
    const { input } = openedPage(askRecord('a', 'done'))
    await input().setValue('會員')
    await input().trigger('compositionend')
    await input().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(requests()).toEqual([])
    vi.setSystemTime(1200)
    await input().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(requests()).toHaveLength(1)
    vi.useRealTimers()
  })

  it.each([
    ['超過 5 分鐘', 'Claude Code did not finish within 5 minutes.'],
    ['印出太多內容', 'Claude Code was stopped because it printed more than 64 MB.'],
  ])('%s：那一次寫出原因，輸入框可以再送出', async (_, reason) => {
    const finish = answering()
    const { wrapper, input } = openedPage(askRecord('a', 'done'))
    await send(input(), '二')
    await finish({ kind: 'failed', reason, toolFailed: true })
    expect(wrapper.get('[data-test="failure"]').text()).toContain(reason)
    expect(wrapper.find('[data-test="stop"]').exists()).toBe(false)
    await send(input(), '三')
    expect(requests().map(each => each.question)).toEqual(['二', '三'])
  })

  it('接在同一題下面，清單不多一題；失敗過的那一次與原因留著', async () => {
    const { wrapper, input } = openedPage(askRecord('a', 'failed'))
    await send(input(), '二')
    expect(wrapper.findAll('[data-record]')).toHaveLength(1)
    expect(wrapper.findAll('[data-test="asked"]').map(each => each.text())).toEqual(['問題 a', '二'])
    expect(wrapper.get('[data-test="failure"]').text()).toContain('hit your limit')
    expect(input().element.value).toBe('')
    expect(document.activeElement).toBe(input().element)
  })

  it('追問時指定專案只查那一個，送出後按鈕回到 Auto', async () => {
    const { input, scope, option } = openedPage(askRecord('a', 'done', { scope: [{ path: '/ui', name: 'ui' }] }))
    expect(scope().text()).toBe('Auto')
    await scope().trigger('click')
    await option('ds').trigger('click')
    await send(input(), '二')
    expect(requests()).toMatchObject([{ scope: ['/ds'] }])
    expect(scope().text()).toBe('Auto')
  })

  it('查詢中仍可選專案；送出鈕的位置是 Stop', async () => {
    const { wrapper, scope, option } = openedPage(askRecord('a', 'running'))
    expect(scope().attributes('disabled')).toBeUndefined()
    await scope().trigger('click')
    await option('ds').trigger('click')
    expect(scope().text()).toBe('ds')
    const buttons = wrapper.get('form').findAll('button')
    expect(buttons.at(-1)!.attributes('aria-label')).toBe('Stop')
    expect(buttons.at(-1)!.attributes('disabled')).toBeUndefined()
    expect(wrapper.find('[data-test="send"]').exists()).toBe(false)
  })

  it('按 Stop 時擋掉按鈕的預設動作，不會在換回送出鈕後又送出表單', async () => {
    const { wrapper } = openedPage(askRecord('a', 'done'))
    useAskStore().draft = '二'
    await useAskStore().submit()
    useAskStore().draft = '三'
    await flushPromises()
    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    wrapper.get('[data-test="stop"]').element.dispatchEvent(event)
    await flushPromises()
    expect(event.defaultPrevented).toBe(true)
    expect(requests()).toHaveLength(1)
  })

  it.each([['完成', DONE], ['失敗', FAILED]])('查詢中打好下一個問題，%s後文字還在、不自動送出，按 Enter 才送出', async (_, result) => {
    const finish = answering()
    const { input } = openedPage(askRecord('a', 'done'))
    await send(input(), '二')
    await send(input(), '三')
    await finish(result)
    expect(input().element.value).toBe('三')
    expect(requests()).toHaveLength(1)
    await input().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(requests().map(each => each.question)).toEqual(['二', '三'])
  })

  it.each([['完成', DONE], ['失敗', FAILED]])('焦點在 Stop 上而查詢%s：焦點移到輸入框', async (_, result) => {
    const finish = answering()
    const { wrapper, input } = openedPage(askRecord('a', 'done'))
    await send(input(), '二')
    ;(wrapper.get('[data-test="stop"]').element as HTMLElement).focus()
    await finish(result)
    expect(document.activeElement).toBe(input().element)
  })

  it('焦點在別處時查詢完成，不把焦點搶走', async () => {
    const finish = answering()
    const { wrapper, input } = openedPage(askRecord('a', 'done'))
    await send(input(), '二')
    const elsewhere = wrapper.get('[data-test="new-question"]').element as HTMLElement
    elsewhere.focus()
    await finish(DONE)
    expect(document.activeElement).toBe(elsewhere)
  })

  it('兩題與新問題各自的輸入框只顯示自己打的字；離開 Ask 頁再回來還在', async () => {
    const first = openedPage(askRecord('a', 'done'), askRecord('b', 'done'))
    await first.input().setValue('給 a 的')
    useAskStore().open('b')
    await flushPromises()
    expect(first.input().element.value).toBe('')
    await first.input().setValue('給 b 的')
    useAskStore().open('a')
    await flushPromises()
    expect(first.input().element.value).toBe('給 a 的')
    await first.wrapper.get('[data-test="new-question"]').trigger('click')
    await flushPromises()
    expect(first.input().element.value).toBe('')
    useAskStore().open('b')
    first.wrapper.unmount()
    expect(page().input().element.value).toBe('給 b 的')
  })

  it('追問時沒有可以用的工具：清單旁說明要再送一次；登入後收起、不自動送出，再送才問', async () => {
    serve(false, false, null)
    const { wrapper, input } = openedPage(askRecord('a', 'done'))
    await send(input(), '二')
    expect(wrapper.get('[data-test="tools"] [role="status"]').text()).toContain('send your question again')

    serve(true, false, null)
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(wrapper.find('[data-testid="ai-tool-claude"]').exists()).toBe(false)
    expect(input().element.value).toBe('二')
    expect(requests()).toEqual([])
    expect(useAskStore().records[0]!.turns).toHaveLength(1)

    await input().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(requests()).toMatchObject([{ question: '二', earlier: [{ question: '問題 a', answer: '分兩步。' }] }])
  })
})
