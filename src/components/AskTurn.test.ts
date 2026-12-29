// @vitest-environment jsdom
import type { Answer, AskRecord } from '../api/ask/types'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { renderMarkdown } from '../markdown/render'
import { useAiToolsStore } from '../stores/ai-tools'
import { useAskStore } from '../stores/ask'
import { askRecord, askSteps, NOW } from './ask-fixture'
import AskPage from './AskPage.vue'

const gateway = vi.hoisted(() => ({
  askQuestion: vi.fn(),
  saveAskRecord: vi.fn(),
  checkAiTools: vi.fn(),
  getSelectedAiTool: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)

beforeAll(async () => {
  await renderMarkdown('warmup')
})

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  gateway.saveAskRecord.mockResolvedValue({ ok: true })
  gateway.askQuestion.mockReturnValue(new Promise(() => {}))
  gateway.getSelectedAiTool.mockResolvedValue('codex')
})
afterEach(() => vi.useRealTimers())

async function opened(record: AskRecord) {
  const ask = useAskStore()
  ask.history = { kind: 'ready' }
  ask.records = [record]
  ask.open(record.id)
  const wrapper = mount(AskPage, { attachTo: document.body })
  await new Promise(resolve => setTimeout(resolve))
  const words = (selector: string) => wrapper.get(selector).text().replace(/\s+/g, ' ')
  const steps = () => wrapper.findAll('[data-test="steps"] li').map(each => each.text().replace(/\s+/g, ' '))
  return { wrapper, words, steps }
}

describe('查詢過程', () => {
  it('進行中：秒數會走，列出最近 5 個動作，新的動作馬上出現', async () => {
    vi.useFakeTimers({ now: NOW + 7000, toFake: ['Date', 'setInterval', 'clearInterval'] })
    const { words, steps } = await opened(askRecord('a', 'running', { steps: askSteps(6) }))
    expect(words('[data-test="seconds"]')).toBe('7s')
    expect(steps()).toEqual([2, 3, 4, 5, 6].map(index => `Readdsfile-${index}`))
    vi.advanceTimersByTime(3000)
    await nextTick()
    expect(words('[data-test="seconds"]')).toBe('10s')
    useAskStore().records[0]!.turns[0].steps.push({ kind: 'search', project: 'ui', label: 'badge', at: 9 })
    await nextTick()
    expect(steps().at(-1)).toBe('Searcheduibadge')
    expect(steps()).toHaveLength(5)
  })

  it('查完收成一行，點了展開全部；一個地方用單數', async () => {
    const { wrapper, words, steps } = await opened(askRecord('a', 'done', { steps: askSteps(8) }))
    expect(words('[data-test="work-toggle"]')).toBe('Looked up 8 places in 19s with Claude Code')
    expect(steps()).toEqual([])
    await wrapper.get('[data-test="work-toggle"]').trigger('click')
    expect(steps()).toHaveLength(8)
    useAskStore().records = [askRecord('a', 'done', { steps: askSteps(1), tool: 'codex' })]
    await nextTick()
    expect(words('[data-test="work-toggle"]')).toBe('Looked up 1 place in 19s with Codex')
  })

  it('認不出的動作與沒有專案的動作照樣列出', async () => {
    const { steps } = await opened(askRecord('a', 'running', { steps: [{ kind: 'other', project: null, label: 'git log', at: 1 }] }))
    expect(steps()).toEqual(['Rangit log'])
  })

  it('按 Stop：寫成已停止與秒數，動作留著，出現 Ask again，焦點留在這一塊', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    useAskStore().draft = 'q'
    await useAskStore().submit()
    const [record] = useAskStore().records
    record!.turns[0].steps.push(...askSteps(2))
    const wrapper = mount(AskPage, { attachTo: document.body })
    vi.setSystemTime(NOW + 12_000)
    const stop = wrapper.get('[data-test="stop"]')
    ;(stop.element as HTMLElement).focus()
    await stop.trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-test="work-toggle"]').text()).toContain('Stopped after 12s')
    expect(wrapper.findAll('[data-test="steps"] li')).toHaveLength(2)
    expect(wrapper.find('[data-test="ask-again"]').exists()).toBe(true)
    expect(document.activeElement).toBe(wrapper.get('main').element)
  })

  it('不知道花了幾秒的中斷不寫秒數', async () => {
    const { words } = await opened(askRecord('a', 'stopped', { seconds: null }))
    expect(words('[data-test="work"]')).toBe('Stopped before Claude Code answered')
  })
})

describe('回答', () => {
  const answer: Answer = {
    projects: [{ path: '/ds', name: 'ds' }],
    conclusion: '分兩步。',
    body: '![圖](https://example.com/a.png) [連結](https://example.com)',
    sources: [
      { project: { path: '/ds', name: 'ds' }, path: 'openspec/specs/badge/spec.md', name: 'badge', notes: [{ text: '審核', line: 4 }, { text: '退回', line: 9 }] },
      { project: { path: '/ds', name: 'ds' }, path: 'src/submit.ts', name: 'submit.ts', notes: [{ text: '', line: 2, endLine: 5 }] },
    ],
  }

  it('依序為專案、結論、補充內容、來源；圖片不載入，連結與來源不能點，沒有 Ask again', async () => {
    const { wrapper, words } = await opened(askRecord('a', 'done', { answer }))
    expect(words('[data-test="answer-projects"]')).toBe('ds')
    expect(words('article').split('Claude Code').at(-1)).toMatch(/^ ?ds ?分兩步。 ?圖 連結 ?Sources/)
    expect(wrapper.find('article img').exists()).toBe(false)
    expect(wrapper.find('article a').exists()).toBe(false)
    expect(wrapper.findAll('[data-test="sources"] li').map(each => each.text().replace(/\s+/g, ' '))).toEqual(['badge審核退回ds', 'submit.tsLines 2–5ds'])
    expect(wrapper.find('[data-test="sources"] button').exists()).toBe(false)
    expect(wrapper.find('[data-test="ask-again"]').exists()).toBe(false)
  })

  it('沒照格式：整段文字照樣顯示，沒有專案與 Sources', async () => {
    const { wrapper, words } = await opened(askRecord('a', 'done', { answer: { projects: [], conclusion: '', body: '一段文字', sources: [] } }))
    expect(words('.ask-body')).toBe('一段文字')
    expect(wrapper.find('[data-test="sources"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="answer-projects"]').exists()).toBe(false)
  })
})

describe('沒有回答成功', () => {
  it('寫出原因；按 Ask again 改用目前選的那一家，仍是同一題', async () => {
    const { wrapper, words } = await opened(askRecord('a', 'failed'))
    expect(words('[data-test="failure"]')).toBe('No answer from Claude CodeYou\'ve hit your limit.')
    await wrapper.get('[data-test="ask-again"]').trigger('click')
    await flushPromises()
    expect(gateway.askQuestion.mock.calls[0]![0]).toMatchObject({ id: 'a', question: '問題 a', tool: 'codex' })
    expect(wrapper.findAll('[data-record]')).toHaveLength(1)
    expect(wrapper.find('[data-test="stop"]').exists()).toBe(true)
  })

  it('確認用哪一家時按鈕顯示進行中；沒有能用的就在這一題列出工具', async () => {
    let answer = (_: null) => {}
    gateway.getSelectedAiTool.mockReturnValue(new Promise(resolve => answer = resolve))
    gateway.checkAiTools.mockResolvedValue({ ok: true, selected: null, statuses: { claude: { state: 'logged-out' }, codex: { state: 'logged-out' } } })
    const { wrapper } = await opened(askRecord('a', 'failed'))
    await wrapper.get('[data-test="ask-again"]').trigger('click')
    expect(wrapper.get('[data-test="ask-again"]').attributes('aria-busy')).toBe('true')
    answer(null)
    await flushPromises()
    expect(wrapper.get('[data-test="tools"]').text()).toContain('Log in')
    expect(wrapper.get('[data-test="ask-again"]').attributes('aria-busy')).toBe('false')
    expect(useAiToolsStore().active).toBeNull()
  })
})
