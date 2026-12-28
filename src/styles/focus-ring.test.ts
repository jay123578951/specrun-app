// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { trackInputModality } from '../utils/input-modality'
import { classesIn, element, generate, resolve } from './uno-styles'

const read = (file: string) => readFileSync(join(import.meta.dirname, file), 'utf8')

function input(type: string, className = 'kbd-focus'): HTMLElement {
  const el = element(className, 'input')
  el.setAttribute('type', type)
  return el
}

function markdown(html: string, selector: string): Element {
  const body = element('md-body', 'div')
  body.innerHTML = html
  return body.querySelector(selector)!
}

let ringed: Record<string, Element>
let typing: Record<string, Element>
let css = ''

beforeAll(async () => {
  trackInputModality()
  ringed = {
    button: element('btn'),
    closeButton: element('icon-btn'),
    select: element('kbd-focus', 'select'),
    checkbox: input('checkbox'),
    radio: input('radio'),
    errorText: element('kbd-focus', 'pre'),
    markdownBlock: markdown('<pre></pre>', 'pre'),
    markdownLink: markdown('<a href="#">x</a>', 'a'),
    markdownRef: markdown('<span class="md-ref">x</span>', 'span'),
    markdownTask: markdown('<input type="checkbox" class="task-list-item-checkbox" data-line="0">', 'input'),
  }
  typing = {
    textarea: element('kbd-focus', 'textarea'),
    textInput: input('text'),
  }
  css = [await generate(classesIn(document.body)), read('markdown.css'), read('interactions.css')].join('\n')
})

const outlineStyle = (el: Element) => resolve(css, el, ['focus-visible'])['outline-style']
function hidden(elements: Record<string, Element>): string[] {
  return Object.entries(elements)
    .filter(([, el]) => outlineStyle(el) === 'none')
    .map(([name]) => name)
}

function pointer(): void {
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
}

function key(init: KeyboardEventInit, target: Element = document.body): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }))
}

describe('焦點框跟著最近一次操作', () => {
  beforeEach(() => {
    key({ key: 'Tab' })
  })

  it('滑鼠操作後，文字輸入以外的每個控制項都不畫焦點框', () => {
    pointer()

    expect(hidden(ringed)).toEqual(Object.keys(ringed))
  })

  it('滑鼠操作後，文字輸入照樣畫焦點框', () => {
    pointer()

    expect(hidden(typing)).toEqual([])
  })

  it.each(['Tab', 'Enter', ' ', 'Escape'])('按下 %j 後每個控制項都畫焦點框', (pressed) => {
    pointer()
    key({ key: pressed })

    expect(hidden(ringed)).toEqual([])
  })

  it('shift＋Tab 與 option＋Tab 也算鍵盤操作', () => {
    for (const modifier of [{ shiftKey: true }, { altKey: true }]) {
      pointer()
      key({ key: 'Tab', ...modifier })

      expect(hidden(ringed)).toEqual([])
    }
  })

  it('只按修飾鍵或系統快速鍵不算改用鍵盤', () => {
    pointer()
    key({ key: 'Shift', shiftKey: true })
    key({ key: 'Meta', metaKey: true })
    key({ key: 'c', metaKey: true })
    key({ key: 'Control', ctrlKey: true })
    key({ key: 'Alt', altKey: true })
    key({ key: 'CapsLock' })

    expect(hidden(ringed)).toEqual(Object.keys(ringed))
  })

  it('彈窗攔下事件往外傳，仍然記得是哪一種操作', () => {
    const dialog = element('', 'div')
    dialog.addEventListener('keydown', event => event.stopPropagation())
    dialog.addEventListener('pointerdown', event => event.stopPropagation())

    dialog.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    expect(hidden(ringed)).toEqual(Object.keys(ringed))

    key({ key: 'Escape' }, dialog)
    expect(hidden(ringed)).toEqual([])
  })
})
