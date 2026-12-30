// @vitest-environment jsdom
import type { AiToolId } from '../api/ai-tools'
import type { AskRecord, Turn } from '../api/ask/types'
import type { OpenTerminalRequest, OpenTerminalResult, TerminalId } from '../api/terminals'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { handoffText } from '../api/ask/handoff'
import { renderMarkdown } from '../markdown/render'
import { useChangesStore } from '../stores/changes'
import { useProjectsStore } from '../stores/projects'
import { useTerminalHandoffStore } from '../stores/terminal-handoff'
import { askProject, askRecord } from './ask-fixture'
import AskHandoff from './AskHandoff.vue'
import AskThread from './AskThread.vue'

const gateway = vi.hoisted(() => ({
  listTerminals: vi.fn(),
  selectTerminal: vi.fn(),
  openInTerminal: vi.fn(),
  getSelectedAiTool: vi.fn(),
  checkAiTools: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)

beforeAll(async () => {
  await renderMarkdown('warmup')
})

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  useProjectsStore().projects = [askProject('ds', true), askProject('ui')]
  gateway.selectTerminal.mockResolvedValue({ ok: true })
  gateway.openInTerminal.mockResolvedValue({ ok: true })
  serveTerminals(['rex', 'ghostty', 'terminal'])
  serveTool('claude')
})

afterEach(() => {
  document.body.innerHTML = ''
})

function serveTerminals(terminals: TerminalId[], selected: TerminalId | null = null) {
  gateway.listTerminals.mockResolvedValue({ terminals, selected })
}

function serveTool(selected: AiToolId | null) {
  gateway.getSelectedAiTool.mockResolvedValue(selected)
}

const request = () => gateway.openInTerminal.mock.calls[0]![0] as OpenTerminalRequest
const toasts = () => useChangesStore().toasts.map(toast => [toast.tone, toast.message, toast.detail])

async function thread(record: AskRecord) {
  const wrapper = mount(AskThread, { props: { record }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

async function shown(record: AskRecord = askRecord('a', 'done'), index = 0) {
  void useTerminalHandoffStore().load()
  const wrapper = mount(AskHandoff, { props: { record, turnIndex: index }, attachTo: document.body })
  await flushPromises()
  const get = <T extends Element = HTMLElement>(name: string) => wrapper.get<T>(`[data-test="${name}"]`)
  const has = (name: string) => wrapper.find(`[data-test="${name}"]`).exists()
  const press = async (name: string) => {
    await get(name).trigger('click')
    await flushPromises()
  }
  const key = async (key: string) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    document.activeElement!.dispatchEvent(event)
    await flushPromises()
    return event
  }
  const items = () => wrapper.findAll('[role="menuitemradio"]')
  const menu = () => wrapper.find('[role="menu"]').exists()
  return { wrapper, get, has, press, key, items, menu }
}

function records(...questions: string[]): AskRecord {
  const record = askRecord('a', 'done', { question: questions[0] })
  record.turns.push(...questions.slice(1).map(question => askRecord('a', 'done', { question }).turns[0]))
  return record
}

function answeredWith(answer: Partial<Extract<Turn, { status: 'done' }>['answer']>, overrides: Record<string, unknown> = {}): AskRecord {
  return askRecord('a', 'done', { answer: { projects: [], conclusion: '分兩步。', body: '', sources: [], ...answer }, ...overrides })
}

describe('帶到終端機的入口', () => {
  it('按一次就打開，沒有展開任何東西', async () => {
    serveTerminals(['rex', 'terminal'], 'rex')
    const record = askRecord('a', 'done')
    const view = await shown(record)
    expect(view.get('continue').text()).toBe('Continue in Rex')
    await view.press('continue')
    expect(request()).toEqual({ terminal: 'rex', tool: 'claude', project: '/ds', text: handoffText(record.turns) })
    expect(view.wrapper.find('textarea, select, [role="group"], [role="menu"]').exists()).toBe(false)
    expect(view.wrapper.text()).toBe('Continue in Rex')
    expect(toasts()).toEqual([['success', 'Opened in Rex', undefined]])
  })

  it.each(['running', 'failed', 'stopped'] as const)('%s 的那一次沒有入口', async (status) => {
    const wrapper = await thread(askRecord('a', status))
    expect(wrapper.findAll('article')).toHaveLength(1)
    expect(wrapper.find('[data-test="continue"]').exists()).toBe(false)
  })

  it('每一次成功的回答各有一顆，排在 Copy answer 右邊', async () => {
    const wrapper = await thread(records('第一次', '第二次'))
    const articles = wrapper.findAll('article')
    expect(articles).toHaveLength(2)
    for (const article of articles) {
      const next = article.get('[data-test="copy-answer"]').element.nextElementSibling!
      expect(next.contains(article.get('[data-test="continue"]').element)).toBe(true)
    }
  })

  it('外觀是一般按鈕，有箭頭時相接的那一側是直角', async () => {
    const view = await shown()
    for (const name of ['continue', 'choose-terminal']) {
      expect(view.get(name).classes()).toContain('btn')
      expect(view.get(name).classes()).not.toContain('btn-primary')
    }
    expect(view.get('continue').classes()).toContain('!rounded-r-0')
    expect(view.get('choose-terminal').classes()).toContain('!rounded-l-0')
  })

  it('不是 macOS 時沒有按鈕', async () => {
    serveTerminals([])
    const view = await shown()
    expect([view.has('continue'), view.has('choose-terminal')]).toEqual([false, false])
  })
})

describe('帶過去的內容', () => {
  it('兩個專案的來源都帶過去，開在第一個專案', async () => {
    const projects = [{ path: '/ds', name: 'ds' }, { path: '/ui', name: 'ui' }]
    const sources = projects.map(project => ({ project, path: 'spec.md', name: 'spec', notes: [{ text: '條件', line: 3 }] }))
    const view = await shown(answeredWith({ projects, sources }))
    await view.press('continue')
    expect(request().project).toBe('/ds')
    expect(request().text).toContain('- /ds/spec.md:3（條件）\n- /ui/spec.md:3（條件）')
  })

  it('按第三次的回答：只帶到第三次', async () => {
    const record = records('第一問', '第二問', '第三問', '第四問')
    const wrapper = await thread(record)
    await wrapper.findAll('[data-test="continue"]')[2]!.trigger('click')
    await flushPromises()
    expect(request().text).toBe(handoffText(record.turns.slice(0, 3)))
    expect(request().text).not.toContain('第四問')
  })
})

describe('開在哪個資料夾', () => {
  it('回答沒寫出專案時開在查過的那一個，title 寫出專案', async () => {
    const view = await shown(answeredWith({}, { steps: [{ kind: 'read', project: 'ui', label: 'x', at: 0 }] }))
    expect(view.get('continue').attributes('title')).toBe('Opens in ui')
    await view.press('continue')
    expect(request().project).toBe('/ui')
  })

  it('沒有任何資料夾時不能按', async () => {
    useProjectsStore().projects = []
    const view = await shown(answeredWith({}))
    expect(view.get('continue').attributes('aria-disabled')).toBe('true')
    await view.press('continue')
    expect(gateway.openInTerminal).not.toHaveBeenCalled()
  })
})

describe('用哪一家 AI', () => {
  const answeredByClaude = () => askRecord('a', 'done', { tool: 'claude' })

  it('之後改選 Codex：打開的是 Codex', async () => {
    const view = await shown(answeredByClaude())
    serveTool('codex')
    await view.press('continue')
    expect(request().tool).toBe('codex')
  })

  it('還沒選過、或已經登出：都不檢查登入，直接打開', async () => {
    serveTool(null)
    const view = await shown(answeredByClaude())
    await view.press('continue')
    expect(request().tool).toBe('claude')
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
  })
})

describe('選擇終端機', () => {
  it('選單列出可以用的；選了換掉每一個回答的名稱、不打開', async () => {
    const wrapper = await thread(records('第一次', '第二次'))
    await wrapper.findAll('[data-test="choose-terminal"]')[0]!.trigger('click')
    await flushPromises()
    const items = wrapper.findAll('[role="menuitemradio"]')
    expect(items.map(each => each.text())).toEqual(['Rex', 'Ghostty', 'Terminal'])
    expect(document.activeElement).toBe(items[2]!.element)
    await items[1]!.trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-test="continue"]').map(each => each.text())).toEqual(['Continue in Ghostty', 'Continue in Ghostty'])
    expect(gateway.selectTerminal).toHaveBeenCalledWith('ghostty')
    expect(gateway.openInTerminal).not.toHaveBeenCalled()
  })

  it('打開另一題時寫著記住的名稱', async () => {
    serveTerminals(['rex', 'terminal'], 'rex')
    const wrapper = await thread(askRecord('b', 'done'))
    expect(wrapper.get('[data-test="continue"]').text()).toBe('Continue in Rex')
  })

  it('只用鍵盤走完；Esc 只收選單，焦點回到箭頭', async () => {
    const outside = vi.fn()
    window.addEventListener('keydown', outside)
    const view = await shown()
    const arrow = view.get('choose-terminal')
    ;(arrow.element as HTMLElement).focus()
    await arrow.trigger('keydown', { key: 'ArrowDown' })
    await flushPromises()
    outside.mockClear()
    const escape = await view.key('Escape')
    expect(escape.defaultPrevented).toBe(true)
    expect(outside).not.toHaveBeenCalled()
    expect(view.menu()).toBe(false)
    expect(document.activeElement).toBe(arrow.element)
    expect((await view.key('Escape')).defaultPrevented).toBe(false)
    window.removeEventListener('keydown', outside)

    await arrow.trigger('keydown', { key: 'ArrowDown' })
    await flushPromises()
    await view.key('Home')
    ;(document.activeElement as HTMLElement).click()
    await flushPromises()
    expect(view.get('continue').text()).toBe('Continue in Rex')
    expect(document.activeElement).toBe(arrow.element)
  })

  it('上下鍵繞著換項目，Tab 收起選單並回到箭頭', async () => {
    const view = await shown()
    await view.press('choose-terminal')
    const focused = () => document.activeElement!.textContent!.trim()
    const visited = [focused()]
    for (const key of ['ArrowDown', 'ArrowUp', 'End', 'Home']) {
      await view.key(key)
      visited.push(focused())
    }
    expect(visited).toEqual(['Terminal', 'Rex', 'Terminal', 'Terminal', 'Rex'])
    await view.key('Tab')
    expect(view.menu()).toBe(false)
    expect(document.activeElement).toBe(view.get('choose-terminal').element)
  })

  it('點選單以外的地方收起選單', async () => {
    const view = await shown()
    await view.press('choose-terminal')
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await flushPromises()
    expect(view.menu()).toBe(false)
  })
})

describe('列出哪些終端機', () => {
  it('同一題有好幾次回答只讀一次；換一題與打開選單時重讀', async () => {
    const wrapper = await thread(records('第一次', '第二次'))
    expect(gateway.listTerminals).toHaveBeenCalledTimes(1)
    wrapper.unmount()
    const other = await thread(askRecord('b', 'done'))
    expect(gateway.listTerminals).toHaveBeenCalledTimes(2)
    await other.get('[data-test="choose-terminal"]').trigger('click')
    await flushPromises()
    expect(gateway.listTerminals).toHaveBeenCalledTimes(3)
  })

  it('剛裝好的，再打開選單就有', async () => {
    serveTerminals(['rex', 'terminal'])
    const view = await shown()
    serveTerminals(['rex', 'ghostty', 'terminal'])
    await view.press('choose-terminal')
    expect(view.items().map(each => each.text())).toEqual(['Rex', 'Ghostty', 'Terminal'])
  })

  it('沒裝的不在選單裡', async () => {
    const view = await shown()
    await view.press('choose-terminal')
    expect(view.items().map(each => each.text())).not.toContain('iTerm')
  })

  it('記住的被移除時寫 Continue in Terminal', async () => {
    serveTerminals(['ghostty', 'terminal'], 'rex')
    const view = await shown()
    expect(view.get('continue').text()).toBe('Continue in Terminal')
  })

  it('第一次讀到之前寫 Continue in terminal，不能按', async () => {
    gateway.listTerminals.mockReturnValue(new Promise(() => {}))
    const view = await shown()
    expect(view.get('continue').text()).toBe('Continue in terminal')
    expect(view.get('continue').attributes('aria-disabled')).toBe('true')
    await view.press('continue')
    expect(gateway.openInTerminal).not.toHaveBeenCalled()
  })

  it('重讀期間名稱不閃動', async () => {
    serveTerminals(['rex', 'terminal'], 'rex')
    const view = await shown()
    gateway.listTerminals.mockReturnValue(new Promise(() => {}))
    await view.press('choose-terminal')
    expect(view.get('continue').text()).toBe('Continue in Rex')
    expect(view.get('continue').attributes('aria-disabled')).toBe('false')
  })

  it('只有一個終端機時沒有箭頭，按鈕兩端都是半圓', async () => {
    serveTerminals(['terminal'])
    const view = await shown()
    expect(view.has('choose-terminal')).toBe(false)
    expect(view.get('continue').classes()).not.toContain('!rounded-r-0')
  })
})

describe('打開終端機', () => {
  it('打開期間全部不能按、只有按下的那一顆轉圈，焦點不掉', async () => {
    gateway.openInTerminal.mockReturnValue(new Promise(() => {}))
    const wrapper = await thread(records('第一次', '第二次'))
    const [first, second] = wrapper.findAll('[data-test="continue"]')
    const arrows = wrapper.findAll('[data-test="choose-terminal"]')
    ;(second!.element as HTMLElement).focus()
    await second!.trigger('click')
    await flushPromises()
    for (const button of [first!, second!, ...arrows]) {
      expect(button.attributes('aria-disabled')).toBe('true')
      // 瀏覽器會讓帶 `disabled` 的按鈕失去焦點，jsdom 不會
      expect(button.attributes('disabled')).toBeUndefined()
    }
    expect([first, second].map(each => each!.attributes('aria-busy'))).toEqual(['false', 'true'])
    expect([first, second].map(each => each!.find('.animate-spin').exists())).toEqual([false, true])
    expect(document.activeElement).toBe(second!.element)
    await arrows[0]!.trigger('click')
    await arrows[0]!.trigger('keydown', { key: 'ArrowDown' })
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
  })

  it('很快地按兩次只打開一次', async () => {
    gateway.openInTerminal.mockReturnValue(new Promise(() => {}))
    const view = await shown()
    void view.get('continue').trigger('click')
    await view.press('continue')
    expect(gateway.openInTerminal).toHaveBeenCalledOnce()
  })

  it.each([
    ['成功', { ok: true }, ['success', 'Opened in Terminal', undefined]],
    ['失敗', { ok: false, reason: 'boom' }, ['error', 'boom', undefined]],
  ] as const)('打開期間換到別題，%s的提示照樣出現', async (_, result, toast) => {
    let finish!: (result: OpenTerminalResult) => void
    gateway.openInTerminal.mockReturnValue(new Promise(resolve => finish = resolve))
    const view = await shown()
    await view.press('continue')
    view.wrapper.unmount()
    finish(result)
    await flushPromises()
    expect(toasts()).toEqual([toast])
  })

  it('打不開：紅色提示寫原因，按鈕可以再按', async () => {
    gateway.openInTerminal.mockResolvedValue({ ok: false, reason: 'ds is no longer in the project list.' })
    const view = await shown()
    await view.press('continue')
    expect(toasts()).toEqual([['error', 'ds is no longer in the project list.', undefined]])
    expect(view.wrapper.text()).toBe('Continue in Terminal')
    expect(view.get('continue').attributes('aria-disabled')).toBe('false')
    await view.press('continue')
    expect(gateway.openInTerminal).toHaveBeenCalledTimes(2)
  })
})
