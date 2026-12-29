// @vitest-environment jsdom
import type { AiToolStatuses } from '../api/ai-tools'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAiToolsStore } from '../stores/ai-tools'
import { useAskStore } from '../stores/ask'
import { useProjectsStore } from '../stores/projects'
import { askProject } from './ask-fixture'
import AskPage from './AskPage.vue'

const gateway = vi.hoisted(() => ({
  askQuestion: vi.fn(),
  saveAskRecord: vi.fn(),
  checkAiTools: vi.fn(),
  getSelectedAiTool: vi.fn(),
  selectAiTool: vi.fn(),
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
    await input().setValue('標章怎麼申請？')
    await input().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(requests()).toMatchObject([{ question: '標章怎麼申請？', scope: 'auto', tool: 'claude' }])
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.get('[data-test="asked"]').text()).toBe('標章怎麼申請？')
    expect(useAskStore().draft).toBe('')
  })

  it.each([
    ['Shift+Enter', { key: 'Enter', shiftKey: true }],
    ['選字中', { key: 'Enter', isComposing: true }],
    ['選字剛結束，keyCode 仍是 229', { key: 'Enter', keyCode: 229 }],
  ])('%s 不送出，也不擋瀏覽器原本的動作', async (_, init) => {
    const { input } = page()
    await input().setValue('標章')
    const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true })
    input().element.dispatchEvent(event)
    await flushPromises()
    expect(requests()).toEqual([])
    expect(event.defaultPrevented).toBe(false)
  })

  it('桌面版的順序：先結束選字、再送出一般的 Enter，不送出；過一下再按才送出', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1000 })
    const { input } = page()
    await input().setValue('標章')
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
    await input().setValue('標章')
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
    await input().setValue('標章怎麼申請？')
    await input().trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(wrapper.get('[data-test="tools"]').text()).toContain('Log in')
    expect(input().element.value).toBe('標章怎麼申請？')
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
    expect(focused()).toContain('hydrant-desk')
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
