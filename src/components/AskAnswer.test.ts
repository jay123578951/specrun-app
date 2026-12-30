// @vitest-environment jsdom
import type { VueWrapper } from '@vue/test-utils'
import type { Answer } from '../api/ask/types'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanSvg } from '../markdown/clean-svg'
import { renderMarkdown } from '../markdown/render'
import { useAskStore } from '../stores/ask'
import { useChangesStore } from '../stores/changes'
import { askRecord } from './ask-fixture'
import AskAnswer from './AskAnswer.vue'

const drawDiagram = vi.hoisted(() => vi.fn())
const copyDiagramImage = vi.hoisted(() => vi.fn())
vi.mock('../markdown/diagram', () => ({ drawDiagram }))
vi.mock('../utils/diagram-png', () => ({ copyDiagramImage }))

enableAutoUnmount(afterEach)

const ASKED = { record: askRecord('a', 'done'), turnIndex: 0 }

const write = vi.fn()
const writeText = vi.fn()

beforeAll(async () => {
  await renderMarkdown('warmup')
  // jsdom 沒有 dialog 的開關與 ClipboardItem
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
  vi.stubGlobal('ClipboardItem', class {
    constructor(public items: Record<string, Blob>) {}
  })
  Object.defineProperty(navigator, 'clipboard', { value: { write, writeText }, configurable: true })
})

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  drawDiagram.mockImplementation(async (source: string) => {
    if (source.includes('broken'))
      throw new Error('bad')
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.textContent = source
    return svg
  })
})

const diagram = (source: string) => `\`\`\`mermaid\n${source}\n\`\`\``

// 放大的 `<dialog>` 關著的時候也在 `figure` 裡
function diagramButtons(within: Pick<VueWrapper, 'findAll'>, selector = 'button') {
  return within.findAll<HTMLButtonElement>(selector).filter(each => !each.element.closest('dialog'))
}

async function answered(body: string) {
  const answer: Answer = { projects: [], conclusion: '結論', body, sources: [] }
  const wrapper = mount(AskAnswer, { props: { answer, answeredAt: 0, ...ASKED }, attachTo: document.body })
  await flushPromises()
  await new Promise(resolve => setTimeout(resolve))
  return { wrapper, toasts: () => useChangesStore().toasts.map(({ tone, message, detail }) => [tone, message, detail]) }
}

describe('回答裡的圖', () => {
  it('畫好的圖照原本的位置，有三顆按鈕，畫完往上通知', async () => {
    const { wrapper } = await answered(`前\n\n${diagram('flowchart')}\n\n後`)
    expect(wrapper.get('[data-test="diagram"]').element.firstElementChild!.localName).toBe('svg')
    expect(diagramButtons(wrapper, 'figure button').map(each => each.text() || each.attributes('aria-label'))).toEqual(['Copy image', 'Copy Mermaid', 'Enlarge diagram'])
    expect([...wrapper.element.children].map(each => each.localName)).toEqual(['div', 'div', 'figure', 'div', 'div'])
    expect(wrapper.emitted('rendered')!.length).toBeGreaterThanOrEqual(4)
  })

  it('畫不出來：寫明並列出原文，沒有按鈕，其他照常', async () => {
    const { wrapper } = await answered(`前\n\n${diagram('broken <x>')}`)
    expect(wrapper.get('figure').text()).toContain('This diagram could not be drawn.')
    expect(wrapper.get('figure pre').text()).toBe('broken <x>')
    expect(diagramButtons(wrapper, 'figure button')).toHaveLength(0)
    expect(wrapper.findAll('figure dialog button').map(each => each.attributes('aria-label'))).toEqual(['Close'])
    expect(wrapper.find('[data-test="enlarge"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="copy-image"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('前')
  })

  it('畫好的圖有名稱；圖自己有 accTitle 時指向它', async () => {
    drawDiagram.mockImplementation(async (source: string) => cleanSvg(source.includes('titled')
      ? '<svg xmlns="http://www.w3.org/2000/svg" aria-labelledby="t"><title id="t">送審流程</title></svg>'
      : '<svg xmlns="http://www.w3.org/2000/svg"/>'))
    const { wrapper } = await answered(`${diagram('plain')}\n\n${diagram('titled')}`)
    const [plain, titled] = wrapper.findAll('[data-test="diagram"] svg')
    expect(plain!.attributes('aria-label')).toBe('Diagram')
    expect(plain!.attributes('aria-labelledby')).toBeUndefined()
    // ARIA 算名稱時 `aria-labelledby` 排在 `aria-label` 前面
    expect(titled!.get(`[id="${titled!.attributes('aria-labelledby')}"]`).text()).toBe('送審流程')
  })

  it('畫不出來的原始文字區是有名稱的區域，鍵盤停得到', async () => {
    const { wrapper } = await answered(diagram('broken'))
    const source = wrapper.get('figure pre')
    expect(source.attributes()).toMatchObject({ 'role': 'region', 'aria-label': 'Diagram source', 'tabindex': '0' })
  })

  it('放大與關閉，焦點回到放大的按鈕', async () => {
    const { wrapper } = await answered(diagram('flowchart'))
    await wrapper.get('[data-test="enlarge"]').trigger('click')
    const dialog = wrapper.get('dialog')
    expect(dialog.element.open).toBe(true)
    expect(dialog.find('svg').exists()).toBe(true)
    await dialog.trigger('click')
    expect(dialog.element.open).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('[data-test="enlarge"]').element)
  })

  it.each([
    ['關閉按鈕', 'dialog button[aria-label="Close"]'],
    ['放大的圖', 'dialog svg'],
    ['圖以外的空白處', 'dialog'],
  ])('放大後按%s：關閉、清掉放大的圖、焦點回到放大的按鈕', async (_, target) => {
    const { wrapper } = await answered(diagram('flowchart'))
    await wrapper.get('[data-test="enlarge"]').trigger('click')
    const dialog = wrapper.get('dialog')
    expect(dialog.element.open).toBe(true)
    await wrapper.get(target).trigger('click')
    expect(dialog.element.open).toBe(false)
    expect(dialog.find('svg').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('[data-test="enlarge"]').element)
    expect(wrapper.find('[data-test="diagram"] svg').exists()).toBe(true)
  })

  it('複製原始文字與圖片', async () => {
    const { wrapper, toasts } = await answered(diagram('flowchart TD'))
    await wrapper.get('[data-test="copy-mermaid"]').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('flowchart TD')
    expect(toasts()).toEqual([['success', 'Mermaid source copied', undefined]])
    await wrapper.get('[data-test="copy-image"]').trigger('click')
    await flushPromises()
    expect(toasts()).toEqual([['success', 'Diagram copied', undefined]])
  })

  it('圖片放不進剪貼簿：紅色提示與原因', async () => {
    copyDiagramImage.mockRejectedValue(new Error('denied'))
    const { wrapper, toasts } = await answered(diagram('flowchart TD'))
    await wrapper.get('[data-test="copy-image"]').trigger('click')
    await flushPromises()
    expect(toasts()).toEqual([['error', 'Could not copy the diagram.', 'denied']])
  })
})

describe('複製回答', () => {
  async function copied(body: string) {
    const harness = await answered(body)
    await harness.wrapper.get('[data-test="copy-answer"]').trigger('click')
    await flushPromises()
    return harness
  }

  it.each([
    ['有圖', diagram('flowchart'), 'Answer copied, without the diagram'],
    ['沒有圖', '| a |\n| - |\n| 1 |', 'Answer copied'],
  ])('%s的提示', async (_, body, message) => {
    const { toasts } = await copied(body)
    expect(write.mock.calls[0]![0][0].items).toHaveProperty(['text/html'])
    expect(write.mock.calls[0]![0][0].items).toHaveProperty(['text/plain'])
    expect(toasts()).toEqual([['success', message, undefined]])
  })

  it('失敗：紅色提示與原因', async () => {
    write.mockRejectedValue(new Error('denied'))
    const { toasts } = await copied('文字')
    expect(toasts()).toEqual([['error', 'Could not copy the answer.', 'denied']])
  })

  it('步驟中間有圖：貼到文件與純文字的步驟 3 都從 3 開始', async () => {
    await copied(`1. 甲\n2. 乙\n\n${diagram('flowchart')}\n\n3. 丙`)
    const { items } = write.mock.calls[0]![0][0]
    expect(await items['text/plain'].text()).toBe('結論\n\n1. 甲\n2. 乙\n\n（這裡有一張圖）\n\n3. 丙')
    const pasted = new DOMParser().parseFromString(await items['text/html'].text(), 'text/html')
    expect([...pasted.body.children].map(each => each.localName)).toEqual(['p', 'ol', 'p', 'ol'])
    expect(pasted.body.lastElementChild!.getAttribute('start')).toBe('3')
  })

  it('只複製這一次的回答', async () => {
    await answered('第一次')
    const second = await copied('第二次')
    const text = await write.mock.calls[0]![0][0].items['text/plain'].text()
    expect(text).toBe('結論\n\n第二次')
    expect(second.wrapper.exists()).toBe(true)
  })
})

describe('圖的其他情況', () => {
  it('圖還沒畫好時，前後的文字與來源以外的內容先顯示', async () => {
    drawDiagram.mockReturnValue(new Promise(() => {}))
    const { wrapper } = await answered(`前文\n\n${diagram('flowchart')}\n\n後文`)
    expect(wrapper.find('[data-test="drawing"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('前文')
    expect(wrapper.text()).toContain('後文')
    expect(diagramButtons(wrapper, 'figure button')).toHaveLength(0)
  })

  it('兩張圖各自畫，一張畫不出來不影響另一張', async () => {
    const { wrapper } = await answered(`${diagram('sequenceDiagram')}\n\n${diagram('broken')}\n\n${diagram('pie')}`)
    const figures = wrapper.findAll('figure')
    expect(figures.map(each => each.find('[data-test="diagram"] svg').exists())).toEqual([true, false, true])
    expect(figures.map(each => diagramButtons(each).length)).toEqual([3, 0, 3])
  })

  it('沒有照格式的回答，裡面的圖照樣畫', async () => {
    const answer: Answer = { projects: [], conclusion: '', body: `直接講\n\n${diagram('flowchart')}`, sources: [] }
    const wrapper = mount(AskAnswer, { props: { answer, answeredAt: 0, ...ASKED } })
    await flushPromises()
    expect(wrapper.find('[data-test="diagram"] svg').exists()).toBe(true)
  })

  it('三顆按鈕鍵盤都停得到', async () => {
    const { wrapper } = await answered(diagram('flowchart'))
    const buttons = diagramButtons(wrapper, 'figure button')
    expect(buttons).toHaveLength(3)
    for (const button of buttons) {
      button.element.focus()
      expect(document.activeElement).toBe(button.element)
    }
  })

  it('複製含畫不出來的圖的回答：換成說明，提示寫沒有包含圖', async () => {
    const { wrapper, toasts } = await answered(diagram('broken'))
    await wrapper.get('[data-test="copy-answer"]').trigger('click')
    await flushPromises()
    const text = await write.mock.calls[0]![0][0].items['text/plain'].text()
    expect(text).toBe('結論\n\n（這裡有一張圖）')
    expect(toasts()).toEqual([['success', 'Answer copied, without the diagram', undefined]])
  })
})

describe('來源的按鈕', () => {
  const project = { path: '/ds', name: 'ds' }
  const answer: Answer = {
    projects: [],
    conclusion: '結論',
    body: '',
    sources: [
      { project, path: 'openspec/specs/badge/spec.md', name: 'badge', notes: [{ text: '審核規則', line: 3 }, { text: '退回', line: 9 }] },
      { project, path: 'src/submit.ts', name: 'submit.ts', notes: [{ text: '', line: 2, endLine: 5 }] },
      { project, path: 'README.md', name: 'README.md', notes: [] },
    ],
  }

  function sources() {
    const openSource = vi.spyOn(useAskStore(), 'openSource').mockResolvedValue()
    const wrapper = mount(AskAnswer, { props: { answer, answeredAt: 4321, ...ASKED }, attachTo: document.body })
    const rows = () => wrapper.findAll('[data-test="sources"] li')
    return { wrapper, openSource, rows }
  }

  it('每一筆的名稱與每一個說明都是按鈕；沒有說明也沒有行號的只有名稱', () => {
    const { rows } = sources()
    expect(rows().map(row => row.findAll('button').map(each => each.text()))).toEqual([
      ['badge', '審核規則', '退回'],
      ['submit.ts', 'Lines 2–5'],
      ['README.md'],
    ])
    for (const row of rows()) {
      for (const button of row.findAll('button'))
        expect(button.attributes('type')).toBe('button')
    }
  })

  it('按名稱開第一個引用，按說明開那一個引用，帶著回答完成的時間，焦點在按的按鈕', async () => {
    const { openSource, rows } = sources()
    const [badge, submit, readme] = answer.sources
    const cases = [
      [0, 0, badge, badge!.notes[0]],
      [0, 1, badge, badge!.notes[0]],
      [0, 2, badge, badge!.notes[1]],
      [1, 0, submit, submit!.notes[0]],
      [1, 1, submit, submit!.notes[0]],
      [2, 0, readme, undefined],
    ] as const

    for (const [row, index, source, note] of cases) {
      const button = rows()[row]!.findAll('button')[index]!
      await button.trigger('click')
      expect(openSource).toHaveBeenLastCalledWith(source, note, 4321)
      expect(document.activeElement).toBe(button.element)
    }
    expect(openSource).toHaveBeenCalledTimes(cases.length)
  })

  it('正在看的那一個說明標成目前', async () => {
    const { wrapper } = sources()
    const [badge] = answer.sources
    useAskStore().source = { source: badge!, note: badge!.notes[1], answeredAt: 4321, tab: 'answer', content: { kind: 'loading' } }
    await flushPromises()
    expect(wrapper.findAll('[data-test="source-note"]').map(each => each.attributes('aria-current'))).toEqual([undefined, 'true', undefined])
  })
})
