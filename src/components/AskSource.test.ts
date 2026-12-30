import type { VueWrapper } from '@vue/test-utils'
// @vitest-environment jsdom
import type { AskSourceContent, AskSourceView } from '../stores/ask'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { markNote } from '../api/ask/cited-lines'
import { renderMarkdown } from '../markdown/render'
import { useChangesStore } from '../stores/changes'
import { generate, resolve } from '../styles/uno-styles'
import AskSource from './AskSource.vue'

vi.mock('../api', () => ({ gateway: {} }))

enableAutoUnmount(afterEach)

const ANSWERED_AT = 1000
const VIEW_PX = 300
const CONTENT_PX = 100_000
const CHANGED = 'The cited lines have changed since this answer.'
const MAYBE_MOVED = 'This file changed after the answer. The marked lines may have moved.'
const CODE_LINE_PX = 21
const CODE_TOP_PX = 4
const BLOCK_PX = 20
const SPREAD_PX = 6

const scrolls = new WeakMap<Element, number>()

beforeAll(async () => {
  await renderMarkdown('warmup')
})

beforeEach(() => {
  setActivePinia(createPinia())
  // jsdom 不排版：捲動區給固定大小，Markdown 區塊的位置照 `data-lines` 排，一行 20px
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(VIEW_PX)
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(CONTENT_PX)
  vi.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(function (this: Element) {
    return scrolls.get(this) ?? 0
  })
  vi.spyOn(Element.prototype, 'scrollTop', 'set').mockImplementation(function (this: Element, value: number) {
    scrolls.set(this, value)
  })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [start, end] = (this as HTMLElement).dataset.lines?.split('-').map(Number) ?? []
    const top = start === undefined ? 0 : (start - 1) * BLOCK_PX
    const bottom = end === undefined ? 0 : end * BLOCK_PX
    return { top, bottom, height: bottom - top, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) } as DOMRect
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

const file = (...lines: string[]) => lines.map(line => `${line}\n`).join('')
const numbered = (count: number) => Array.from({ length: count }, (_, index) => `const v${index + 1} = ${index + 1}`)

function shown(path: string, text: string, modifiedAt = 0): AskSourceContent {
  return { kind: 'shown', path, fullPath: `/Users/me/ds/${path}`, text, modifiedAt }
}

interface Options {
  path?: string
  name?: string
  note?: AskSourceView['note']
  content: AskSourceContent
}

async function open({ path = 'src/submit.ts', name = 'submit.ts', note, content }: Options) {
  const view: AskSourceView = {
    source: { project: { path: '/Users/me/ds', name: 'ds' }, path, name, notes: note ? [note] : [] },
    note,
    answeredAt: ANSWERED_AT,
    tab: 'source',
    content,
  }
  const wrapper = mount(AskSource, { props: { view }, attachTo: document.body })
  await flushPromises()
  const region = () => wrapper.get('[role="region"][aria-label="Source file"]')
  const cited = () => wrapper.findAll<HTMLElement>('[data-test="cited"]').map(each => ({
    top: Number.parseFloat(each.element.style.top),
    height: Number.parseFloat(each.element.style.height),
  }))
  const warning = () => wrapper.find('[data-test="source-warning"]').exists() ? wrapper.get('[data-test="source-warning"]').text() : null
  const scrolled = () => region().element.scrollTop
  return { wrapper, region, cited, warning, scrolled }
}

const codeBlock = (start: number, end = start) => [{ top: CODE_TOP_PX + (start - 1) * CODE_LINE_PX, height: (end - start + 1) * CODE_LINE_PX }]
const codeScroll = (line: number) => CODE_TOP_PX + (line - 1) * CODE_LINE_PX - VIEW_PX / 3
const markdownBlock = (start: number, end = start) => [{ top: (start - 1) * BLOCK_PX - SPREAD_PX, height: (end - start + 1) * BLOCK_PX + SPREAD_PX * 2 }]

describe('原文的樣子', () => {
  it('規格：標題、清單與表格照排好的樣子顯示，沒有 # 與 -', async () => {
    const text = file('# 標章', '', '- 甲', '- 乙', '', '| 欄 |', '| --- |', '| 值 |')
    const { wrapper } = await open({ path: 'openspec/specs/badge/spec.md', content: shown('openspec/specs/badge/spec.md', text) })

    expect(wrapper.get('h1').text()).toBe('標章')
    expect(wrapper.findAll('li').map(each => each.text())).toEqual(['甲', '乙'])
    expect(wrapper.get('td').text()).toBe('值')
    expect(wrapper.get('.md-body').text()).not.toMatch(/[#|]|- /)
    expect(wrapper.find('[data-test="line-numbers"]').exists()).toBe(false)
  })

  it('副檔名大寫也照排好的樣子顯示', async () => {
    const { wrapper } = await open({ path: 'README.MD', content: shown('README.MD', '# t\n') })
    expect(wrapper.find('.md-body h1').exists()).toBe(true)
  })

  it('程式碼：每一行有行號，內容照原文，行號選不到、不折行、可以左右捲', async () => {
    const text = file('<b>不是標籤</b>', '', '# 不是標題', '  縮排', '')
    const { wrapper, region } = await open({ content: shown('src/submit.ts', text) })
    const numbers = wrapper.get('[data-test="line-numbers"]').element
    const code = wrapper.get('[data-test="code"]').element

    expect(numbers.textContent).toBe('1\n2\n3\n4\n5\n')
    expect(code.textContent).toBe(text)
    expect(code.children).toHaveLength(0)
    expect([numbers.localName, code.localName]).toEqual(['pre', 'pre'])

    const css = await generate([...numbers.classList, ...code.classList, ...region().classes()])
    expect(resolve(css, numbers)['user-select']).toBe('none')
    expect(resolve(css, code)['user-select']).toBeUndefined()
    expect(resolve(css, code)['white-space']).toBeUndefined()
    expect(resolve(css, region().element).overflow).toBe('auto')
  })

  it('程式碼：行高是整數 px，行號與內容兩欄相同', async () => {
    const { wrapper } = await open({ content: shown('src/submit.ts', file('a', 'b')) })
    const columns = [wrapper.get('[data-test="line-numbers"]').element, wrapper.get('[data-test="code"]').element]
    const classes: string[] = []
    for (const column of columns) {
      for (let each: Element | null = column; each; each = each.parentElement)
        classes.push(...each.classList)
    }
    const css = await generate(classes)
    const lineHeightOf = (element: Element): string | undefined => (element as HTMLElement).style.lineHeight
      || resolve(css, element)['line-height']
      || (element.parentElement ? lineHeightOf(element.parentElement) : undefined)
    const heights = columns.map(lineHeightOf)

    for (const height of heights)
      expect(height).toMatch(/^\d+px$/)
    expect(heights).toEqual([`${CODE_LINE_PX}px`, `${CODE_LINE_PX}px`])
  })

  it('原文裡的圖片不載入、連結不能點、HTML 不執行', async () => {
    const text = file(
      '![徽章](https://evil.test/a.png)',
      '',
      '[官網](https://evil.test/b) <https://evil.test/c> [相對](./other.md)',
      '',
      '<img src="https://evil.test/d.png"><script>alert(1)</script>',
    )
    const { wrapper } = await open({ path: 'README.md', content: shown('README.md', text) })
    const body = wrapper.get('.md-body')

    expect(body.element.querySelectorAll('img, a, script, iframe, [src], [href]')).toHaveLength(0)
    expect(body.text()).toContain('徽章')
    expect(body.text()).toContain('<script>alert(1)</script>')
  })

  it('任務清單：勾選框停用，點了沒有變化', async () => {
    const { wrapper } = await open({ path: 'tasks.md', content: shown('tasks.md', '- [ ] 甲\n- [x] 乙\n') })
    const boxes = wrapper.findAll<HTMLInputElement>('input[type="checkbox"]')

    expect(boxes.map(box => box.element.disabled)).toEqual([true, true])
    for (const box of boxes)
      box.element.click()
    expect(boxes.map(box => box.element.checked)).toEqual([false, true])
  })

  it('原文裡的 Mermaid 顯示成文字', async () => {
    const { wrapper } = await open({ path: 'd.md', content: shown('d.md', '```mermaid\nflowchart TD\n```\n') })
    expect(wrapper.get('.md-body pre').text()).toContain('flowchart TD')
    expect(wrapper.find('.md-body svg').exists()).toBe(false)
  })

  it('讀取中', async () => {
    const { wrapper, region, cited, warning } = await open({ content: { kind: 'loading' } })
    expect(wrapper.get('[data-test="source-loading"] [role="status"]').text()).toBe('Reading the file')
    expect(region().text()).not.toContain('Could not open')
    expect(cited()).toEqual([])
    expect(warning()).toBeNull()
    expect(wrapper.find('[aria-label="Copy file path"]').exists()).toBe(false)
  })

  it('讀完之後換成內容並捲到引用處', async () => {
    const note = { text: '', line: 40 }
    const { wrapper, cited, scrolled } = await open({ note, content: { kind: 'loading' } })
    await wrapper.setProps({ view: { ...wrapper.props('view'), content: shown('src/submit.ts', file(...numbered(80))) } })
    await flushPromises()

    expect(wrapper.find('[data-test="source-loading"]').exists()).toBe(false)
    expect(cited()).toEqual(codeBlock(40))
    expect(scrolled()).toBeCloseTo(codeScroll(40))
  })

  it('不能顯示：在原文的位置寫原因與檔案的位置', async () => {
    const reason = 'This file is larger than 2 MB.'
    const { wrapper, region, warning } = await open({ note: { text: '', line: 2 }, content: { kind: 'failed', reason } })

    expect(region().get('[role="alert"]').text()).toContain(reason)
    expect(region().get('[role="alert"]').text()).toContain('ds / src/submit.ts')
    expect(wrapper.find('[data-test="code"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Copy file path"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="close-source"]').exists()).toBe(true)
    expect(warning()).toBeNull()
  })

  it('名稱與位置很長：截斷，滑鼠移上去看得到全部', async () => {
    const name = 'a-very-long-capability-name-'.repeat(6)
    const path = `openspec/specs/${name}/spec.md`
    const { wrapper } = await open({ path, name, content: shown(path, '# t\n') })
    const title = wrapper.get('h2')
    const location = wrapper.get('[data-test="location"]')

    expect(title.attributes('title')).toBe(name)
    expect(location.text()).toBe(`ds / ${path}`)
    expect(location.attributes('title')).toBe(`/Users/me/ds/${path}`)
    const css = await generate([...title.classes(), ...location.classes()])
    for (const each of [title, location])
      expect(resolve(css, each.element)).toMatchObject({ 'text-overflow': 'ellipsis', 'overflow': 'hidden', 'white-space': 'nowrap' })
  })

  it('複製檔案位置：寫進完整位置，按鈕換成打勾，不跳提示', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const { wrapper } = await open({ content: shown('src/submit.ts', 'a\n') })
    const button = wrapper.get('[aria-label="Copy file path"]')

    await button.trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledExactlyOnceWith('/Users/me/ds/src/submit.ts')
    expect(button.find('.i-lucide-check').exists()).toBe(true)
    expect(useChangesStore().toasts).toEqual([])
  })

  it('打開後焦點在原文的捲動區；關閉鈕送出 close', async () => {
    const { wrapper, region } = await open({ content: shown('src/submit.ts', 'a\n') })
    expect(document.activeElement).toBe(region().element)
    expect(region().attributes('tabindex')).toBe('0')
    await wrapper.get('[aria-label="Close source"]').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})

describe('標出引用的地方', () => {
  const proposal = file(
    '# 提案',
    '',
    '前面的段落',
    '',
    '## 改了什麼',
    '',
    '- 一',
    '- 二',
    '- 三',
    '- 四',
    '- 五',
    '- 六',
    '',
    '後面的段落',
  )

  it('引用標題與六項清單：同一片底色，前後的段落不在裡面，捲到開頭', async () => {
    const note = markNote({ text: '', line: 5, endLine: 12 }, proposal)
    const { cited, warning, scrolled } = await open({ path: 'proposal.md', note, content: shown('proposal.md', proposal) })

    expect(cited()).toEqual(markdownBlock(5, 12))
    expect(warning()).toBeNull()
    expect(scrolled()).toBeCloseTo((5 - 1) * BLOCK_PX - VIEW_PX / 3)
  })

  it('巢狀清單只引用子項目：母項目不標', async () => {
    const text = file('- 母', '  - 子一', '  - 子二', '- 另一個')
    const note = markNote({ text: '', line: 3 }, text)
    const { cited } = await open({ path: 'a.md', note, content: shown('a.md', text) })
    expect(cited()).toEqual(markdownBlock(3))
  })

  it('巢狀清單只引用母項目那一行：標到第一個子項目之前', async () => {
    const text = file('- 母', '  - 子一', '  - 子二', '- 另一個')
    const note = markNote({ text: '', line: 1 }, text)
    const { cited } = await open({ path: 'a.md', note, content: shown('a.md', text) })
    expect(cited()).toEqual(markdownBlock(1))
  })

  it('引用表格的一列：只標那一列', async () => {
    const text = file('| h |', '| - |', '| 甲 |', '| 乙 |', '| 丙 |')
    const note = markNote({ text: '', line: 4 }, text)
    const { cited } = await open({ path: 'a.md', note, content: shown('a.md', text) })
    expect(cited()).toEqual(markdownBlock(4))
  })

  it('引用一行程式：捲到那一行，只有它有底色', async () => {
    const text = file(...numbered(30))
    const note = markNote({ text: '', line: 14 }, text)
    const { cited, scrolled } = await open({ note, content: shown('src/submit.ts', text) })

    expect(cited()).toEqual(codeBlock(14))
    expect(scrolled()).toBeCloseTo(codeScroll(14))
  })

  it('引用比畫面長：停在開頭', async () => {
    const text = file(...numbered(200))
    const note = markNote({ text: '', line: 50, endLine: 150 }, text)
    const { cited, scrolled } = await open({ note, content: shown('src/submit.ts', text) })

    expect(cited()).toEqual(codeBlock(50, 150))
    expect(scrolled()).toBeCloseTo(codeScroll(50))
  })

  it.each([
    ['程式碼', 'src/submit.ts'],
    ['Markdown', 'a.md'],
  ])('沒有行號（%s）：從開頭顯示，沒有底色也沒有提醒', async (_, path) => {
    const { cited, warning, scrolled } = await open({ path, note: { text: '說明' }, content: shown(path, file('a', 'b'), ANSWERED_AT + 1) })
    expect(cited()).toEqual([])
    expect(warning()).toBeNull()
    expect(scrolled()).toBe(0)
  })

  it('來源一個說明都沒有：一樣從開頭顯示', async () => {
    const { cited, warning, scrolled } = await open({ content: shown('src/submit.ts', file('a'), ANSWERED_AT + 1) })
    expect(cited()).toEqual([])
    expect(warning()).toBeNull()
    expect(scrolled()).toBe(0)
  })

  it('視窗寬度改變、文字重新換行：底色跟著重算', async () => {
    const resizes: (() => void)[] = []
    // jsdom 沒有 ResizeObserver
    vi.stubGlobal('ResizeObserver', class {
      constructor(private readonly resize: () => void) {}

      observe() {
        resizes.push(this.resize)
      }

      disconnect() {}
    })
    const text = file('甲', '', '乙')
    const note = markNote({ text: '', line: 3 }, text)
    const { wrapper, cited } = await open({ path: 'a.md', note, content: shown('a.md', text) })
    expect(cited()).toEqual(markdownBlock(3))

    const paragraph = wrapper.findAll('[data-lines]')[1]!.element
    Object.defineProperty(paragraph, 'getBoundingClientRect', { value: () => ({ top: 200, bottom: 260 }) })
    for (const resize of resizes)
      resize()
    await flushPromises()

    expect(cited()).toEqual([{ top: 200 - SPREAD_PX, height: 60 + SPREAD_PX * 2 }])
    vi.unstubAllGlobals()
  })

  it('底色放在文字後面', async () => {
    const text = file('a', 'b')
    const note = markNote({ text: '', line: 1 }, text)
    for (const path of ['a.ts', 'a.md']) {
      const { wrapper } = await open({ path, note, content: shown(path, text) })
      const block = wrapper.get('[data-test="cited"]').element
      const following = block.nextElementSibling!
      const css = await generate([...block.classList, ...following.classList])
      expect(resolve(css, block).position).toBe('absolute')
      expect(resolve(css, following).position).toBe('relative')
    }
  })
})

describe('引用範圍裡的行內 code 底色', () => {
  const text = file(
    '前段 `before`',
    '',
    '中段 `middle`',
    '',
    '```ts',
    'const highlighted = 1',
    '```',
    '',
    '```',
    'plain block',
    '```',
    '',
    '後段 `after`',
  )

  const codes = (wrapper: VueWrapper) => [...wrapper.get('.md-body').element.querySelectorAll('pre, :not(pre) > code')]
  const textsOf = (elements: Element[]) => elements.map(each => each.textContent!.trim())
  const tinted = (wrapper: VueWrapper) => textsOf(codes(wrapper).filter(each => each.hasAttribute('data-on-cited')))

  async function cite(wrapper: VueWrapper<InstanceType<typeof AskSource>>, note: AskSourceView['note']) {
    await wrapper.setProps({ view: { ...wrapper.props('view'), note } })
    await flushPromises()
  }

  it('只有範圍內的行內 code 換底色，程式碼區塊不換；範圍改變或沒有標示後跟著更新', async () => {
    const { wrapper, cited } = await open({ path: 'a.md', note: markNote({ text: '', line: 3, endLine: 7 }, text), content: shown('a.md', text) })
    expect(textsOf(codes(wrapper))).toEqual(['before', 'middle', 'const highlighted = 1', 'plain block', 'after'])
    expect(tinted(wrapper)).toEqual(['middle'])

    await cite(wrapper, markNote({ text: '', line: 9, endLine: 13 }, text))
    expect(tinted(wrapper)).toEqual(['after'])

    await cite(wrapper, { text: '說明' })
    expect(cited()).toEqual([])
    expect(tinted(wrapper)).toEqual([])

    await cite(wrapper, markNote({ text: '', line: 1, endLine: 13 }, text))
    expect(tinted(wrapper)).toEqual(['before', 'middle', 'after'])

    await cite(wrapper, { text: '', line: 1, mark: 'stale' })
    expect(cited()).toEqual([])
    expect(tinted(wrapper)).toEqual([])
  })

  it.each([
    ['母項目那一行', 1, 1, ['parent']],
    ['子項目', 2, 2, ['child']],
    ['母子兩行', 1, 2, ['parent', 'child']],
  ])('巢狀清單引用%s：行內 code 只有範圍內的換底色', async (_, line, endLine, expected) => {
    const nested = file('- 母 `parent`', '  - 子 `child`', '- 另一個 `other`')
    const { wrapper } = await open({ path: 'a.md', note: markNote({ text: '', line, endLine }, nested), content: shown('a.md', nested) })
    expect(tinted(wrapper)).toEqual(expected)
  })
})

describe('看原文的配色', () => {
  const markdownCss = readFileSync(join(import.meta.dirname, '../styles/markdown.css'), 'utf8')
  const background = async (element: Element) => resolve(await generate([...element.classList]), element)['background-color']

  it('程式檔的內容區是黑底', async () => {
    const { region } = await open({ content: shown('src/submit.ts', 'a\n') })
    expect(await background(region().element)).toContain('var(--sr-bg)')
  })

  it.each<[string, string, AskSourceContent]>([
    ['.md', 'a.md', shown('a.md', '# t\n')],
    ['讀取中', 'src/submit.ts', { kind: 'loading' }],
    ['不能顯示', 'src/submit.ts', { kind: 'failed', reason: 'no' }],
  ])('%s：內容區不是黑底', async (_, path, content) => {
    const { region } = await open({ path, content })
    expect(await background(region().element)).toBeUndefined()
  })

  it.each(['a.ts', 'a.md'])('%s：引用的範圍用選到那一列的底色', async (path) => {
    const text = file('a', 'b')
    const { wrapper } = await open({ path, note: markNote({ text: '', line: 1 }, text), content: shown(path, text) })
    expect(await background(wrapper.get('[data-test="cited"]').element)).toContain('var(--sr-selected)')
  })

  it('行號用最淡的文字色', async () => {
    const { wrapper } = await open({ content: shown('src/submit.ts', 'a\n') })
    const numbers = wrapper.get('[data-test="line-numbers"]').element
    expect(resolve(await generate([...numbers.classList]), numbers).color).toContain('var(--sr-text-3)')
  })

  it.each([
    ['緊排清單', file('- [x] 甲 `done`', '- [ ] 乙 `todo`')],
    ['寬排清單', file('- [x] 甲 `done`', '', '- [ ] 乙 `todo`')],
  ])('%s：引用範圍裡，完成任務的行內 code 不加底色，未完成的照舊', async (_, text) => {
    const { wrapper } = await open({ path: 'tasks.md', note: markNote({ text: '', line: 1, endLine: 3 }, text), content: shown('tasks.md', text) })
    const [done, todo] = wrapper.findAll('.md-body code').map(each => resolve(markdownCss, each.element)['background-color'])
    expect(done).toBe('transparent')
    expect(todo).toBe('var(--sr-control-row)')
  })

  it('分隔線、引言的直線、表格的橫線：只有引用範圍裡的調亮一階', async () => {
    const block = (quote: string, ...rows: string[]) => [`> ${quote}`, '', '---', '', '| h |', '| - |', ...rows]
    const text = file(...block('引言一', '| 甲 |', '| 乙 |'), '', '隔開', '', ...block('引言二', '| 丙 |'))
    const { wrapper } = await open({ path: 'a.md', note: markNote({ text: '', line: 1, endLine: 8 }, text), content: shown('a.md', text) })
    const colors = (selector: string) => [...wrapper.get('.md-body').element.querySelectorAll(selector)]
      .map(each => resolve(markdownCss, each)['border-color'])
    const lit = 'var(--sr-link-line)'

    expect(colors('blockquote')).toEqual([lit, undefined])
    expect(colors('hr')).toEqual([lit, undefined])
    expect(colors('th, td')).toEqual([lit, lit, lit, undefined, undefined])
  })

  it('引言裡只引用到其中一段：直線一樣調亮', async () => {
    const text = file('> 甲', '>', '> 乙')
    const { wrapper } = await open({ path: 'a.md', note: markNote({ text: '', line: 3 }, text), content: shown('a.md', text) })
    expect(resolve(markdownCss, wrapper.get('blockquote').element)['border-color']).toBe('var(--sr-link-line)')
  })
})

describe('回答之後檔案改過', () => {
  const lines = numbered(80)
  const note = markNote({ text: '', line: 40, endLine: 45 }, file(...lines))
  const later = ANSWERED_AT + 1

  it('其他地方改過：標出引用的那一段，沒有提醒', async () => {
    const changed = lines.with(2, '改寫過')
    const { cited, warning } = await open({ note, content: shown('src/submit.ts', file(...changed), later) })
    expect(cited()).toEqual(codeBlock(40, 45))
    expect(warning()).toBeNull()
  })

  it('往下移了 20 行：標出 60 到 65 行，沒有提醒', async () => {
    const moved = [...Array.from<string>({ length: 20 }).fill('new'), ...lines]
    const { cited, warning, scrolled } = await open({ note, content: shown('src/submit.ts', file(...moved), later) })
    expect(cited()).toEqual(codeBlock(60, 65))
    expect(scrolled()).toBeCloseTo(codeScroll(60))
    expect(warning()).toBeNull()
  })

  it.each([['檔案的時間比較晚', later], ['檔案的時間沒有比較晚', 0]])('引用的內容改了一個字（%s）：寫在原文上方，沒有標示，停在原本行號', async (_, modifiedAt) => {
    const changed = lines.with(41, `${lines[41]}!`)
    const { wrapper, region, cited, warning, scrolled } = await open({ note, content: shown('src/submit.ts', file(...changed), modifiedAt) })

    expect(warning()).toBe(CHANGED)
    expect(cited()).toEqual([])
    expect(scrolled()).toBeCloseTo(codeScroll(40))
    const notice = wrapper.get('[data-test="source-warning"]').element
    expect(region().element.contains(notice)).toBe(false)
    expect(notice.compareDocumentPosition(region().element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('改過的 Markdown：同一句提醒，停在原本行號', async () => {
    const before = file('# t', '', '甲', '', '乙')
    const { cited, warning, scrolled } = await open({
      path: 'a.md',
      note: markNote({ text: '', line: 5 }, before),
      content: shown('a.md', before.replace('乙', '丙'), later),
    })
    expect(warning()).toBe(CHANGED)
    expect(cited()).toEqual([])
    expect(scrolled()).toBeCloseTo((5 - 1) * BLOCK_PX - VIEW_PX / 3)
  })

  it.each([['a.ts'], ['a.md']])('%s 變短到原本行號之外：停在結尾', async (path) => {
    const { warning, scrolled } = await open({ path, note, content: shown(path, file('只剩一行'), later) })
    expect(warning()).toBe(CHANGED)
    // 超過最大值的部分瀏覽器會夾回結尾
    if (path === 'a.md')
      expect(scrolled()).toBeGreaterThanOrEqual(CONTENT_PX - VIEW_PX)
    else
      expect(scrolled()).toBeCloseTo(codeScroll(2))
  })
})

describe('以前問的題目看原文', () => {
  const text = file(...numbered(30))
  const note = { text: '', line: 10, endLine: 12 }

  it.each([['比回答早', ANSWERED_AT - 1], ['跟回答同一刻', ANSWERED_AT]])('檔案沒有動過（%s）：標出原本的行號，沒有提醒', async (_, modifiedAt) => {
    const { cited, warning } = await open({ note, content: shown('src/submit.ts', text, modifiedAt) })
    expect(cited()).toEqual(codeBlock(10, 12))
    expect(warning()).toBeNull()
  })

  it('檔案動過：標出原本的行號，上方寫標示可能不準', async () => {
    const { cited, warning, scrolled } = await open({ note, content: shown('src/submit.ts', text, ANSWERED_AT + 1) })
    expect(cited()).toEqual(codeBlock(10, 12))
    expect(scrolled()).toBeCloseTo(codeScroll(10))
    expect(warning()).toBe(MAYBE_MOVED)
  })

  it.each([['動過', ANSWERED_AT + 1, MAYBE_MOVED], ['沒動過', 0, null]])('行號超出檔案（%s）：不標示', async (_, modifiedAt, expected) => {
    const { cited, warning, scrolled } = await open({ note: { text: '', line: 99 }, content: shown('src/submit.ts', text, modifiedAt) })
    expect(cited()).toEqual([])
    expect(warning()).toBe(expected)
    expect(scrolled()).toBe(0)
  })
})

describe('找到搬走的來源', () => {
  it.each([
    ['封存', 'openspec/changes/archive/2026-12-01-add-ask-page/proposal.md'],
    ['Park', '.git/specrun-app/parked/add-ask-page/proposal.md'],
  ])('%s之後：寫現在的位置、照樣標出引用處，不另外提醒', async (_, current) => {
    const text = file('# t', '', '內容')
    const original = 'openspec/changes/add-ask-page/proposal.md'
    const { wrapper, cited, warning } = await open({
      path: original,
      name: 'add-ask-page',
      note: markNote({ text: '', line: 3 }, text),
      content: shown(current, text, ANSWERED_AT + 1),
    })
    expect(wrapper.get('[data-test="location"]').text()).toBe(`ds / ${current}`)
    expect(cited()).toEqual(markdownBlock(3))
    expect(warning()).toBeNull()
    expect(wrapper.text()).not.toMatch(/moved|archived|parked from/i)
  })
})
