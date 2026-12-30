// @vitest-environment jsdom
import type { Answer, AskRecord } from '../api/ask/types'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { renderMarkdown } from '../markdown/render'
import { useAiToolsStore } from '../stores/ai-tools'
import { useAskStore } from '../stores/ask'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import { askRecord, askSteps, NOW } from './ask-fixture'
import AskPage from './AskPage.vue'
import AskTurn from './AskTurn.vue'

const gateway = vi.hoisted(() => ({
  askQuestion: vi.fn(),
  saveAskRecord: vi.fn(),
  listProjectIntros: vi.fn(),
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
  gateway.listProjectIntros.mockResolvedValue({ ok: true, intros: [] })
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

  it('按 Stop：寫成已停止與秒數，動作留著，焦點留在這一塊', async () => {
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
    expect(document.activeElement).toBe(wrapper.get('textarea').element)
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

  it('依序為專案、結論、補充內容、來源；圖片不載入，連結不能點，來源能點', async () => {
    const { wrapper, words } = await opened(askRecord('a', 'done', { answer }))
    expect(words('[data-test="answer-projects"]')).toBe('ds')
    expect(words('article').split('Claude Code').at(-1)).toMatch(/^ ?ds ?分兩步。 ?圖 連結 ?Sources/)
    expect(wrapper.find('article img').exists()).toBe(false)
    expect(wrapper.find('article a').exists()).toBe(false)
    expect(wrapper.findAll('[data-test="sources"] li').map(each => each.text().replace(/\s+/g, ' '))).toEqual(['badge審核退回ds', 'submit.tsLines 2–5ds'])
    expect(wrapper.findAll('[data-test="sources"] button').map(each => each.text())).toEqual(['badge', '審核', '退回', 'submit.ts', 'Lines 2–5'])
  })

  it('沒照格式：整段文字照樣顯示，沒有專案與 Sources', async () => {
    const { wrapper, words } = await opened(askRecord('a', 'done', { answer: { projects: [], conclusion: '', body: '一段文字', sources: [] } }))
    expect(words('.ask-body')).toBe('一段文字')
    expect(wrapper.find('[data-test="sources"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="answer-projects"]').exists()).toBe(false)
  })
})

describe('一題裡的每一次問答', () => {
  function followedUp() {
    const record = askRecord('a', 'failed')
    record.turns.push(askRecord('b', 'done').turns[0])
    return record
  }

  // jsdom 不排版，`offsetTop` 一律是 0
  function placeArticles() {
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return this.tagName === 'ARTICLE' ? [...this.parentElement!.children].indexOf(this) * 500 : 0
    })
  }

  afterEach(() => vi.restoreAllMocks())

  it('由舊到新列出，打開時捲到最後一次的問題；失敗的問題與原因留著', async () => {
    placeArticles()
    const { wrapper } = await opened(followedUp())
    expect(wrapper.findAll('[data-test="asked"]').map(each => each.text())).toEqual(['問題 a', '問題 b'])
    expect(wrapper.get('[data-test="failure"]').text()).toContain('hit your limit')
    expect(wrapper.get('[role="region"]').element.scrollTop).toBe(480)
  })

  it('送出追問後捲到新的問題，回答完成時不捲', async () => {
    placeArticles()
    let finish!: (result: unknown) => void
    gateway.askQuestion.mockReturnValue(new Promise(done => finish = done))
    const { wrapper } = await opened(followedUp())
    useAskStore().draft = '三'
    await useAskStore().submit()
    await flushPromises()
    const region = wrapper.get('[role="region"]').element
    expect(region.scrollTop).toBe(980)

    region.scrollTop = 100
    finish({ kind: 'answered', answer: { projects: [], conclusion: '好。', body: '', sources: [] } })
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(wrapper.findAll('.ask-lead').at(-1)!.text()).toBe('好。')
    expect(region.scrollTop).toBe(100)
  })
})

describe('沒有回答成功', () => {
  it('寫出原因', async () => {
    const { words } = await opened(askRecord('a', 'failed'))
    expect(words('[data-test="failure"]')).toBe('No answer from Claude CodeYou\'ve hit your limit.')
  })

  it('追問時沒有能用的工具：在這一題列出工具', async () => {
    gateway.getSelectedAiTool.mockResolvedValue(null)
    gateway.checkAiTools.mockResolvedValue({ ok: true, selected: null, statuses: { claude: { state: 'logged-out' }, codex: { state: 'logged-out' } } })
    const { wrapper } = await opened(askRecord('a', 'failed'))
    useAskStore().draft = '二'
    await useAskStore().submit()
    await flushPromises()
    expect(wrapper.get('[data-test="tools"]').text()).toContain('Log in')
    expect(useAiToolsStore().active).toBeNull()
  })
})

describe('一題的版面與捲動', () => {
  afterEach(() => vi.restoreAllMocks())

  function twoTurns(id: string) {
    const record = askRecord(id, 'done')
    record.turns.push(askRecord(`${id}2`, 'done', { tool: 'codex' }).turns[0])
    return record
  }

  it('兩次由不同工具回答時，各自寫著回答的工具', async () => {
    const { wrapper } = await opened(twoTurns('a'))
    expect(wrapper.findAll('[data-test="work"]').map(each => each.text().split(' with ')[1])).toEqual(['Claude Code', 'Codex'])
  })

  it('只有問答的區域捲動，輸入框在它下面而且不被擠掉；問題可以選取', async () => {
    const { wrapper } = await opened(twoTurns('a'))
    const main = wrapper.get('main').element
    const region = wrapper.get('[role="region"]').element
    const composer = wrapper.get('form').element.parentElement!.parentElement!
    const css = await generate(classesIn(main))

    expect(resolve(css, main)).toMatchObject({ 'flex-direction': 'column', 'overflow': 'hidden' })
    expect(resolve(css, region)['overflow-y']).toBe('auto')
    expect(resolve(css, region)['min-height']).toBe('calc(var(--spacing) * 0)')
    expect(resolve(css, region).flex).toBeDefined()
    expect(resolve(css, composer)['flex-shrink']).toBe('0')
    expect(region.nextElementSibling).toBe(composer)
    expect(region.contains(composer)).toBe(false)
    for (let node: Element | null = wrapper.get('[data-test="asked"]').element; node; node = node.parentElement)
      expect(resolve(css, node)['user-select']).not.toBe('none')
  })

  it('換到另一題時，捲到那一題最後一次的問題', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return this.tagName === 'ARTICLE' ? [...this.parentElement!.children].indexOf(this) * 500 : 0
    })
    const { wrapper } = await opened(twoTurns('a'))
    const other = twoTurns('b')
    other.turns.push(askRecord('b3', 'done').turns[0])
    useAskStore().records.push(other)
    wrapper.get('[role="region"]').element.scrollTop = 7
    useAskStore().open('b')
    await flushPromises()
    expect(wrapper.get('[role="region"]').element.scrollTop).toBe(980)
    useAskStore().open('a')
    await flushPromises()
    expect(wrapper.get('[role="region"]').element.scrollTop).toBe(480)
  })

  it('前面的回答比較晚畫好而變高時，仍停在最後一次的問題', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      if (this.tagName !== 'ARTICLE' || !this.previousElementSibling)
        return 0
      return this.previousElementSibling.querySelector('.ask-lead p') ? 900 : 300
    })
    const { wrapper } = await opened(twoTurns('a'))
    await vi.waitFor(() => expect(wrapper.get('[role="region"]').element.scrollTop).toBe(880))
  })

  async function scrolledAway() {
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return this.tagName === 'ARTICLE' ? [...this.parentElement!.children].indexOf(this) * 500 : 0
    })
    const { wrapper } = await opened(twoTurns('a'))
    await vi.waitFor(() => expect(wrapper.findAll('.ask-lead p')).toHaveLength(2))
    await flushPromises()
    const region = wrapper.get('[role="region"]')
    const drawn = async (index: number) => {
      wrapper.findAllComponents(AskTurn)[index]!.vm.$emit('rendered')
      await nextTick()
    }
    return { region, drawn }
  }

  it.each(['wheel', 'touchstart', 'pointerdown', 'keydown'])('使用者自己捲動（%s）之後，前面的圖畫好不再拉回', async (event) => {
    const { region, drawn } = await scrolledAway()
    region.element.scrollTop = 7
    await region.get('article').trigger(event)
    await drawn(0)
    expect(region.element.scrollTop).toBe(7)
  })

  it('沒有操作時，前面的圖畫好就拉回最後一次的問題；最後一次的圖畫好不拉', async () => {
    const { region, drawn } = await scrolledAway()
    region.element.scrollTop = 7
    await drawn(1)
    expect(region.element.scrollTop).toBe(7)
    await drawn(0)
    expect(region.element.scrollTop).toBe(480)
  })

  it('操作過後再追問一次：捲到新的問題，前面的圖畫好也照舊拉回', async () => {
    const { region, drawn } = await scrolledAway()
    await region.trigger('wheel')
    useAskStore().draft = '三'
    await useAskStore().submit()
    await flushPromises()
    expect(region.element.scrollTop).toBe(980)
    region.element.scrollTop = 7
    await drawn(0)
    expect(region.element.scrollTop).toBe(980)
  })
})
