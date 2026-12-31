// @vitest-environment jsdom
import type { AiToolId, AiToolLoginResult, AiToolStatus } from '../api/ai-tools'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h, nextTick } from 'vue'
import { AI_TOOLS } from '../api/ai-tools'
import { useAiToolsStore } from '../stores/ai-tools'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import AiToolList from './AiToolList.vue'

const gateway = vi.hoisted(() => ({
  checkAiTools: vi.fn(),
  selectAiTool: vi.fn(),
  loginAiTool: vi.fn(),
  cancelAiToolLogin: vi.fn(),
}))

vi.mock('../api', () => ({ gateway }))

const IN: AiToolStatus = { state: 'logged-in' }
const OUT: AiToolStatus = { state: 'logged-out' }
const MISSING: AiToolStatus = { state: 'not-installed' }
const broken = (reason: string): AiToolStatus => ({ state: 'unknown', reason })

let wrapper: ReturnType<typeof mount>

function serve(claude: AiToolStatus, codex: AiToolStatus, selected: AiToolId | null = null) {
  gateway.checkAiTools.mockResolvedValue({ ok: true, statuses: { claude, codex }, selected })
}

async function show(claude: AiToolStatus, codex: AiToolStatus, selected: AiToolId | null = null) {
  serve(claude, codex, selected)
  await useAiToolsStore().check()
  await nextTick()
}

const row = (id: AiToolId) => wrapper.get(`[data-testid="ai-tool-${id}"]`)
const radio = (id: AiToolId) => row(id).get<HTMLInputElement>('input[type="radio"]').element
const statusText = (id: AiToolId) => row(id).get(`[id="${radio(id).getAttribute('aria-describedby')}"]`).text()
const buttons = (id: AiToolId) => row(id).findAll('button').filter(each => !each.classes('icon-btn')).map(each => each.text())
const button = (id: AiToolId, text: string) => row(id).findAll('button').find(each => each.text() === text)!
const chosen = () => AI_TOOLS.map(tool => tool.id).filter(id => radio(id).checked)

function holdLogin() {
  let finish!: (result: AiToolLoginResult) => void
  gateway.loginAiTool.mockReturnValueOnce(new Promise(resolve => finish = resolve))
  return async (result: AiToolLoginResult) => {
    finish(result)
    await flushPromises()
  }
}

describe('aiToolList', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.selectAiTool.mockResolvedValue({ ok: true })
    gateway.cancelAiToolLogin.mockResolvedValue(undefined)
    wrapper = mount(AiToolList, { attachTo: document.body })
  })
  afterEach(() => wrapper.unmount())

  describe('狀態', () => {
    it('還沒有結果：依序列出兩家，都是 Checking…，沒有 Log in，圓點不能點', () => {
      expect(wrapper.findAll('label').map(each => each.text())).toEqual(['Claude', 'OpenAI'])
      for (const { id, name } of AI_TOOLS) {
        expect(statusText(id)).toBe(`${name}: Checking…`)
        expect(buttons(id)).toEqual([])
        expect(radio(id).disabled).toBe(true)
      }
    })

    it('一家登入、一家沒安裝：沒安裝的有安裝指令，沒有 Log in', async () => {
      await show(IN, MISSING)
      expect(statusText('claude')).toBe('Claude: Logged in')
      expect(statusText('codex')).toBe('OpenAI: Not installed')
      expect(row('codex').get('code').text()).toBe('curl -fsSL https://chatgpt.com/codex/install.sh | sh')
      expect(buttons('codex')).toEqual([])
      expect(row('claude').find('code').exists()).toBe(false)
    })

    it('一家查不出來：附上原因，沒有 Log in 與安裝指令，另一家不受影響', async () => {
      await show(IN, broken('Error loading configuration'))
      expect(statusText('codex')).toBe('OpenAI: Couldn\'t check')
      expect(row('codex').text()).toContain('Error loading configuration')
      expect(buttons('codex')).toEqual([])
      expect(row('codex').find('code').exists()).toBe(false)
      expect(statusText('claude')).toBe('Claude: Logged in')
      expect(row('claude').text()).not.toContain('Error loading')
    })

    it('重新檢查期間保留原本的狀態', async () => {
      await show(IN, OUT)
      gateway.checkAiTools.mockReturnValueOnce(new Promise(() => {}))
      void useAiToolsStore().check()
      await nextTick()
      expect(statusText('claude')).toBe('Claude: Logged in')
      expect(statusText('codex')).toBe('OpenAI: Not logged in')
    })

    it('安裝好之後：Not installed 變成 Not logged in，安裝指令換成 Log in', async () => {
      await show(IN, MISSING)
      await show(IN, OUT)
      expect(statusText('codex')).toBe('OpenAI: Not logged in')
      expect(row('codex').find('code').exists()).toBe(false)
      expect(buttons('codex')).toEqual(['Log in'])
    })

    it('兩家都沒安裝：各自有安裝指令與複製鈕，都沒有 Log in，圓點不能點', async () => {
      await show(MISSING, MISSING)
      expect(AI_TOOLS.map(({ id }) => row(id).get('code').text())).toEqual([
        'curl -fsSL https://claude.ai/install.sh | bash',
        'curl -fsSL https://chatgpt.com/codex/install.sh | sh',
      ])
      for (const { id, product } of AI_TOOLS) {
        expect(row(id).find(`[aria-label="Copy ${product} install command"]`).exists()).toBe(true)
        expect(buttons(id)).toEqual([])
        expect(radio(id).disabled).toBe(true)
      }
    })

    it('沒有任何可以輸入帳號、密碼或 API key 的欄位', async () => {
      await show(OUT, MISSING)
      expect(wrapper.findAll('input, textarea').map(each => each.attributes('type'))).toEqual(['radio', 'radio'])
    })

    it('沒有圖片與標誌', async () => {
      await show(IN, OUT)
      expect(wrapper.find('img, svg').exists()).toBe(false)
    })
  })

  describe('選擇', () => {
    it('換一家：圓點移過去並記住', async () => {
      await show(IN, IN, 'claude')
      expect(chosen()).toEqual(['claude'])
      radio('codex').click()
      await flushPromises()
      expect(chosen()).toEqual(['codex'])
      expect(gateway.selectAiTool.mock.calls).toEqual([['codex']])
    })

    it('方向鍵可以切換：兩個圓點是同一組原生單選鈕', async () => {
      await show(IN, IN, 'claude')
      expect(AI_TOOLS.map(({ id }) => radio(id).type)).toEqual(['radio', 'radio'])
      expect(radio('claude').name).not.toBe('')
      expect(radio('codex').name).toBe(radio('claude').name)
      expect(AI_TOOLS.every(({ id }) => !radio(id).disabled)).toBe(true)
    })

    it('沒登入的工具圓點不能點，旁邊有 Log in', async () => {
      await show(IN, OUT)
      radio('codex').click()
      await flushPromises()
      expect(gateway.selectAiTool).not.toHaveBeenCalled()
      expect(chosen()).toEqual(['claude'])
      expect(buttons('codex')).toEqual(['Log in'])
    })

    it('沒選過：只有一家登入就在那一家，兩家都登入時都是空的，點了才有', async () => {
      await show(OUT, IN)
      expect(chosen()).toEqual(['codex'])
      await show(IN, IN)
      expect(chosen()).toEqual([])
      radio('claude').click()
      await flushPromises()
      expect(chosen()).toEqual(['claude'])
      expect(gateway.selectAiTool.mock.calls).toEqual([['claude']])
    })

    it('只有一家登入時自動用它，但不當成使用者選過：另一家登入後兩個圓點都是空的', async () => {
      await show(IN, OUT)
      expect(chosen()).toEqual(['claude'])
      expect(gateway.selectAiTool).not.toHaveBeenCalled()
      await show(IN, IN)
      expect(chosen()).toEqual([])
    })

    it.each([
      ['沒有安裝', MISSING],
      ['查不出來', broken('boom')],
    ])('選定的那家變成%s：圓點仍在那一家，不改用另一家', async (_, claude) => {
      await show(claude, IN, 'claude')
      expect(chosen()).toEqual(['claude'])
      expect(gateway.selectAiTool).not.toHaveBeenCalled()
    })

    it('選定的那家登入過期：圓點留著並有 Log in，可以自己改選另一家', async () => {
      await show(OUT, IN, 'claude')
      expect(chosen()).toEqual(['claude'])
      expect(statusText('claude')).toBe('Claude: Not logged in')
      expect(buttons('claude')).toEqual(['Log in'])
      radio('codex').click()
      await flushPromises()
      expect(chosen()).toEqual(['codex'])
    })

    it.each([
      ['沒有登入', OUT],
      ['沒有安裝', MISSING],
      ['查不出來', broken('boom')],
    ])('選定的那家%s：圓點是選取的且沒有停用，沒選定的那家沒登入時仍停用', async (_, status) => {
      for (const { id } of AI_TOOLS) {
        await show(status, status, id)
        const other = AI_TOOLS.find(tool => tool.id !== id)!.id
        expect([radio(id).checked, radio(id).disabled]).toEqual([true, false])
        expect([radio(other).checked, radio(other).disabled]).toEqual([false, true])
      }
    })

    it('沒有換成功：圓點回到原本的那一家', async () => {
      await show(IN, IN, 'claude')
      gateway.selectAiTool.mockResolvedValue({ ok: false, message: 'offline' })
      radio('codex').click()
      await flushPromises()
      expect(chosen()).toEqual(['claude'])
    })
  })

  describe('登入', () => {
    it('等待時：按鈕寫 Waiting for browser…、旁邊有 Cancel、另一家的 Log in 不能按', async () => {
      await show(OUT, OUT)
      holdLogin()
      await button('codex', 'Log in').trigger('click')
      expect(buttons('codex')).toEqual(['Waiting for browser…', 'Cancel'])

      const other = button('claude', 'Log in')
      expect(other.attributes('aria-disabled')).toBe('true')
      await other.trigger('click')
      await button('codex', 'Waiting for browser…').trigger('click')
      expect(gateway.loginAiTool.mock.calls).toEqual([['codex']])
    })

    it.each([
      ['登入另一家', IN, 'claude', 'codex'],
      ['登入唯一的一家', OUT, null, 'codex'],
    ] as const)('%s：變成 Logged in，圓點移過去', async (_, claude, selected, id) => {
      await show(claude, OUT, selected)
      const finish = holdLogin()
      await button(id, 'Log in').trigger('click')
      await finish({ kind: 'logged-in', statuses: { claude, codex: IN } })
      expect(statusText(id)).toBe('OpenAI: Logged in')
      expect(buttons(id)).toEqual([])
      expect(chosen()).toEqual([id])
    })

    it('取消：停完之前寫 Cancelling…，之後恢復 Log in，不顯示錯誤，圓點不變', async () => {
      await show(IN, OUT)
      const finish = holdLogin()
      gateway.cancelAiToolLogin.mockReturnValue(new Promise(() => {}))
      await button('codex', 'Log in').trigger('click')
      await button('codex', 'Cancel').trigger('click')
      expect(buttons('codex')).toEqual(['Cancelling…', 'Cancel'])
      expect(button('codex', 'Cancel').attributes('aria-disabled')).toBe('true')

      await finish({ kind: 'cancelled' })
      expect(buttons('codex')).toEqual(['Log in'])
      expect(row('codex').text()).not.toContain('Login failed')
      expect(chosen()).toEqual(['claude'])
    })

    it.each([
      ['失敗', 'Error: network is unreachable'],
      ['超過 10 分鐘', 'Stopped after waiting 10 minutes for the login to finish.'],
    ])('%s：恢復 Log in，寫出原因與登入指令', async (_, reason) => {
      await show(OUT, IN)
      const finish = holdLogin()
      await button('claude', 'Log in').trigger('click')
      await finish({ kind: 'failed', reason })
      expect(buttons('claude')).toEqual(['Log in'])
      expect(row('claude').text()).toContain(reason)
      expect(row('claude').get('code').text()).toBe('claude auth login')
      expect(row('codex').text()).not.toContain(reason)
    })

    it('失敗後在終端機登入：變成 Logged in，失敗的說明消失', async () => {
      await show(OUT, OUT)
      gateway.loginAiTool.mockResolvedValue({ kind: 'failed', reason: 'no network' })
      await button('claude', 'Log in').trigger('click')
      await flushPromises()
      await show(IN, OUT)
      expect(statusText('claude')).toBe('Claude: Logged in')
      expect(row('claude').text()).not.toContain('no network')
      expect(row('claude').find('code').exists()).toBe(false)
    })
  })

  it('兩家登入都失敗：各自寫自己的原因與登入指令', async () => {
    await show(OUT, OUT)
    for (const { id, name } of AI_TOOLS) {
      gateway.loginAiTool.mockResolvedValueOnce({ kind: 'failed', reason: `${id} broke` })
      await button(id, 'Log in').trigger('click')
      await flushPromises()
      expect(row(id).find(`[aria-label="Copy ${name} login command"]`).exists()).toBe(true)
    }
    expect(AI_TOOLS.map(({ id }) => row(id).get('code').text())).toEqual(['claude auth login', 'codex login'])
    for (const { id } of AI_TOOLS)
      expect(row(id).text()).toContain(`${id} broke`)
  })

  it('複製安裝指令與登入指令', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await show(OUT, MISSING)
    gateway.loginAiTool.mockResolvedValue({ kind: 'failed', reason: 'no network' })
    await button('claude', 'Log in').trigger('click')
    await flushPromises()

    await wrapper.get('[aria-label="Copy Claude login command"]').trigger('click')
    await wrapper.get('[aria-label="Copy Codex install command"]').trigger('click')
    expect(writeText.mock.calls).toEqual([['claude auth login'], ['curl -fsSL https://chatgpt.com/codex/install.sh | sh']])
  })

  it('登入失敗：原因寫在同一句 Login failed. 後面，接著登入提示與指令框，每一家各自一段', async () => {
    await show(OUT, OUT)
    for (const { id } of AI_TOOLS) {
      gateway.loginAiTool.mockResolvedValueOnce({ kind: 'failed', reason: `${id} broke` })
      await button(id, 'Log in').trigger('click')
      await flushPromises()
    }
    const css = await generate(classesIn(wrapper.element))
    for (const { id, name } of AI_TOOLS) {
      expect(statusText(id)).toBe(`${name}: Not logged in`)
      const failure = row(id).findAll('p').find(each => each.text().startsWith('Login failed.'))!
      expect(failure.text().replace(/\s+/g, ' ')).toBe(`Login failed. ${id} broke`)
      const hint = row(id).findAll('p').find(each => each.text() === 'You can also log in from your terminal:')!
      expect(resolve(css, hint.element)['margin-top']).toBe('4px')
      const note = failure.element.closest('[role="status"]')!.parentElement!
      expect(resolve(css, note)['padding-top']).toBe('8px')
      expect(resolve(css, note)['padding-bottom']).toBe('16px')
      expect(resolve(css, note)['padding-left']).toBe('28px')
      expect(note.querySelector('.font-mono:not(code)')).toBeNull()
    }
  })

  it('沒有要說明的事時，那一段不佔位置', async () => {
    await show(IN, OUT)
    const css = await generate(classesIn(wrapper.element))
    for (const { id } of AI_TOOLS) {
      const note = row(id).findAll('[role="status"]')[1]!.element.parentElement!
      expect(resolve(css, note)['padding-top']).toBeUndefined()
      expect(resolve(css, note)['padding-bottom']).toBeUndefined()
    }
  })

  it('指令框的複製按鈕是 28px、圓角 6 的方形，點擊範圍 44px', async () => {
    await show(MISSING, MISSING)
    const css = await generate(classesIn(wrapper.element))
    const copies = AI_TOOLS.map(({ id }) => row(id).get('code + button').element)
    expect(copies).toHaveLength(2)
    for (const copy of copies) {
      const own = resolve(css, copy)
      expect([own.width, own.height, own['border-radius']]).toEqual(['28px', '28px', '6px'])
      expect(resolve(css, copy, [], 'before').inset).toBe('-8px')
    }
  })

  it('螢幕報讀：狀態與原因都寫進原本就在畫面上的 role="status"', async () => {
    const regions = row('codex').findAll('[role="status"]').map(each => each.element)
    expect(regions).toHaveLength(2)
    await show(IN, broken('Error loading configuration'))
    expect(row('codex').findAll('[role="status"]').map(each => each.element)).toEqual(regions)
    expect(regions.map(each => each.textContent!.trim())).toEqual(['OpenAI: Couldn\'t check', 'Error loading configuration'])
    expect(radio('codex').getAttribute('aria-describedby')).toBe(regions[0]!.id)
  })

  it('同一頁有兩份清單：單選鈕各自成一組，每個圓點指到自己那一份的狀態文字', async () => {
    const page = mount({ render: () => h('div', [h(AiToolList), h(AiToolList)]) })
    await show(IN, OUT)
    const lists = page.findAll('[role="radiogroup"]')
    const names = lists.map(list => new Set(list.findAll<HTMLInputElement>('input[type="radio"]').map(each => each.element.name)))
    expect(names.map(each => each.size)).toEqual([1, 1])
    expect(new Set(names.flatMap(each => [...each])).size).toBe(2)

    const described = lists.flatMap(list => list.findAll('input[type="radio"]').map(each => list.get(`[id="${each.attributes('aria-describedby')}"]`)))
    expect(described.map(each => each.text())).toEqual(['Claude: Logged in', 'OpenAI: Not logged in', 'Claude: Logged in', 'OpenAI: Not logged in'])
    expect(new Set(described.map(each => each.attributes('id'))).size).toBe(4)
    page.unmount()
  })

  it('五種狀態各用自己的顏色', async () => {
    const color = (id: AiToolId) => row(id).get(`[id="${radio(id).getAttribute('aria-describedby')}"]`).classes().filter(name => name.startsWith('text-'))
    expect(AI_TOOLS.map(({ id }) => color(id))).toEqual([['text-text-3'], ['text-text-3']])
    await show(IN, OUT)
    expect(AI_TOOLS.map(({ id }) => color(id))).toEqual([['text-done'], ['text-text-3']])
    await show(MISSING, broken('boom'))
    expect(AI_TOOLS.map(({ id }) => color(id))).toEqual([['text-text-3'], ['text-error']])
  })

  it('不能選的圓點比較淡；選定的那家登出後圓點仍選著、不變淡', async () => {
    const look = async () => {
      const css = await generate(classesIn(document.body))
      return AI_TOOLS.map(({ id }) => {
        const value = resolve(css, radio(id)).opacity ?? '1'
        return Number.parseFloat(value) / (value.endsWith('%') ? 100 : 1)
      })
    }
    await show(OUT, OUT)
    for (const opacity of await look())
      expect(opacity).toBeLessThan(1)

    await show(OUT, IN, 'claude')
    expect(await look()).toEqual([1, 1])
    expect(radio('claude').checked).toBe(true)
    expect(radio('claude').disabled).toBe(false)
  })

  it('沒安裝的說明寫工具本身的名稱，清單上仍是 Claude 與 OpenAI', async () => {
    await show(MISSING, MISSING)
    expect(AI_TOOLS.map(({ id }) => row(id).findAll('p').map(each => each.text()).find(text => text.startsWith('To install')))).toEqual([
      'To install Claude Code, run this in your terminal:',
      'To install Codex, run this in your terminal:',
    ])
    expect(wrapper.findAll('label').map(each => each.text())).toEqual(['Claude', 'OpenAI'])
  })

  it('等待中的兩顆按鈕是同一組，相距 6px', async () => {
    await show(OUT, IN)
    holdLogin()
    await button('claude', 'Log in').trigger('click')
    const group = button('claude', 'Cancel').element.parentElement!
    const css = await generate(classesIn(document.body))

    expect(resolve(css, group).gap).toBe('6px')
  })

  it('log in 與 Cancel 平常是 text-2，滑過是 text；不能按的滑過不變', async () => {
    async function brightness(expected: [string, boolean][]) {
      const css = await generate(classesIn(document.body))
      const found = wrapper.findAll<HTMLButtonElement>('button.btn')
      expect(found.map(each => [each.text(), each.element.getAttribute('aria-disabled') === 'true'])).toEqual(expected)
      for (const { element } of found) {
        const label = element.textContent!.trim()
        const disabled = element.getAttribute('aria-disabled') === 'true'
        expect(resolve(css, element).color, label).toContain('var(--sr-text-2)')
        expect(resolve(css, element, ['hover']).color, label).toContain(disabled ? 'var(--sr-text-2)' : 'var(--sr-text)')
        for (const child of element.querySelectorAll('*'))
          expect(resolve(css, child).color ?? 'inherit', label).toBe('inherit')
      }
    }

    await show(OUT, OUT)
    await brightness([['Log in', false], ['Log in', false]])
    holdLogin()
    await button('claude', 'Log in').trigger('click')
    await brightness([['Waiting for browser…', true], ['Cancel', false], ['Log in', true]])
  })

  it('焦點所在的按鈕消失時，焦點留在清單裡', async () => {
    await show(IN, OUT)
    const finish = holdLogin()
    const logIn = button('codex', 'Log in').element
    logIn.focus()
    logIn.click()
    await nextTick()
    expect(document.activeElement).toBe(logIn)

    button('codex', 'Cancel').element.focus()
    await finish({ kind: 'cancelled' })
    expect(document.activeElement).toBe(wrapper.get('[role="radiogroup"]').element)
  })
})
