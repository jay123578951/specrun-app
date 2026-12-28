// @vitest-environment jsdom
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import BranchTree from './BranchTree.vue'
import { graph, sha } from './history-fixture'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

enableAutoUnmount(afterEach)

const writeText = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  writeText.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})

function tree(source = graph(), revealed = new Set<string>()) {
  return mount(BranchTree, { props: { graph: source, scope: 'mine', revealed, selected: null }, attachTo: document.body })
}

describe('樹狀圖', () => {
  it('中間的 commit 寫出數量，按下交出要展開的那幾筆', async () => {
    const wrapper = tree(graph({}, 30))

    const gap = wrapper.get('[data-test="gap"] button')
    expect(gap.text()).toBe('29 earlier commits')
    await gap.trigger('click')

    expect(wrapper.emitted('reveal')![0]![0]).toHaveLength(20)
    expect(wrapper.find('[data-test="fold"]').exists()).toBe(false)
  })

  it('展開後有 Fold commits', async () => {
    const wrapper = tree(graph(), new Set([sha(2)]))

    await wrapper.get('[data-test="fold"]').trigger('click')

    expect(wrapper.emitted('fold')).toHaveLength(1)
  })

  it('按分支名稱複製完整名稱、原處打勾，不打開 commit', async () => {
    const wrapper = tree()
    const label = wrapper.get('[data-test="branch-label"]')

    await label.trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledWith('jay')
    expect(label.find('.i-lucide-check').exists()).toBe(true)
    expect(wrapper.emitted('open')).toBeUndefined()
  })

  it('按編號複製 40 碼', async () => {
    const wrapper = tree()

    await wrapper.get('[data-copy-sha]').trigger('click')

    expect(writeText).toHaveBeenCalledWith(sha(3))
    expect(wrapper.emitted('open')).toBeUndefined()
  })

  it('複製失敗不打勾', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    const wrapper = tree()

    await wrapper.get('[data-test="branch-label"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('.i-lucide-check').exists()).toBe(false)
  })

  it('名稱、訊息與編號都是可聚焦的按鈕，名稱停留時顯示全名', () => {
    const wrapper = tree()

    for (const target of ['[data-test="branch-label"]', '[data-test="subject"]', '[data-copy-sha]'])
      expect(wrapper.get(target).element.tagName).toBe('BUTTON')
    expect(wrapper.get('[data-test="branch-label"]').attributes('title')).toBe('Copy jay')
  })

  it('作者去掉網域前綴，自己的省略', () => {
    const source = graph({}, 2)
    source.commits[0]!.author = 'jay'
    source.commits[1]!.author = 'CORP\\amy'
    const wrapper = tree(source, new Set([sha(1)]))

    expect(wrapper.findAll('[data-test="author"]').map(each => each.text())).toEqual(['', 'amy'])
  })

  it('超過上限時在最下方說明', () => {
    expect(tree(graph({ truncated: true })).get('[data-test="truncated"]').text()).toContain('10,000')
  })
})

describe('樹狀圖：一格一條分支', () => {
  const commit = (n: number, ...parents: number[]) => ({ sha: sha(n), parents: parents.map(sha), committedAt: Date.now() - (10 - n) * 60_000, author: 'amy', subject: `commit ${n}` })
  const local = (name: string, n: number) => ({ name, sha: sha(n), kind: 'local' as const, upstream: null })
  const remote = (name: string, n: number) => ({ name, sha: sha(n), kind: 'remote' as const, upstream: null })
  const labelsOf = (row: ReturnType<ReturnType<typeof tree>['get']>) => row.findAll('[data-test="branch-label"]').map(label => label.text())
  const x = (row: ReturnType<ReturnType<typeof tree>['get']>) => row.get('circle').attributes('cx')

  it('三條自己的分支：三格同一條線，只有目前分支是實心底色', async () => {
    const wrapper = tree(graph({ commits: [commit(3, 2), commit(2, 1), commit(1)], branches: [local('main', 1), local('develop', 2), local('jay', 3)] }))
    const rows = wrapper.findAll('[data-row]')

    expect(rows.map(labelsOf)).toEqual([['jay'], ['develop'], ['main']])
    expect(new Set(rows.map(x)).size).toBe(1)
    const css = await generate(classesIn(wrapper.element))
    const solid = wrapper.findAll('[data-test="branch-label"]').map(label => /var\(--c\) var\(--un-bg-opacity\)/.test(resolve(css, label.element)['background-color'] ?? ''))
    expect(solid).toEqual([true, false, false])
  })

  it('分出去的分支在另一條線上，接回分出去的那一筆', async () => {
    const wrapper = tree(graph({ commits: [commit(4, 2), commit(3, 2), commit(2, 1), commit(1)], branches: [local('jay', 3), remote('origin/amy', 4)], head: sha(3) }))
    await wrapper.setProps({ scope: 'all' })
    const other = wrapper.get(`[data-row="${sha(4)}"]`)
    const fork = wrapper.get(`[data-row="${sha(2)}"]`)

    expect(x(other)).not.toBe(x(wrapper.get(`[data-row="${sha(3)}"]`)))
    expect(x(fork)).toBe(x(wrapper.get(`[data-row="${sha(3)}"]`)))
    expect(fork.findAll('path').some(path => path.attributes('d')!.startsWith(`M${x(other)} 0C`))).toBe(true)
  })

  it('同一筆 commit 的兩個名稱與標籤在同一格，遠端的名稱是外框', async () => {
    const wrapper = tree(graph({ commits: [commit(2, 1), commit(1)], branches: [local('jay', 2), local('develop', 1), remote('origin/yachu', 1)], head: sha(2), tags: [{ name: 'v1', sha: sha(1) }] }))
    await wrapper.setProps({ scope: 'all' })
    const row = wrapper.get(`[data-row="${sha(1)}"]`)

    expect(labelsOf(row)).toEqual(['develop', 'origin/yachu'])
    expect(row.get('[data-test="tag"]').text()).toBe('v1')
    const [own, far] = row.findAll('[data-test="branch-label"]')
    const css = await generate(classesIn(wrapper.element))
    const outline = (label: typeof own) => /inset 0 0 0 1px/.test(Object.values(resolve(css, label!.element)).join(' '))
    expect(outline(far)).toBe(true)
    expect(outline(own)).toBe(false)
  })

  it('長名稱可以縮短，停留時看得到全名', async () => {
    const name = 'feat/data-query-class-status-and-a-very-long-tail'
    const label = tree(graph({ branches: [local(name, 3)], branch: name })).get('[data-test="branch-label"]')

    const css = await generate(classesIn(label.element))
    expect(resolve(css, label.get('span').element)).toMatchObject({ 'overflow': 'hidden', 'text-overflow': 'ellipsis', 'white-space': 'nowrap' })
    expect(resolve(css, label.get('span').element)['min-width']).toBeDefined()
    expect(label.attributes('title')).toContain(name)
  })

  it('訊息、作者、分支與標籤含 HTML 時當純文字', () => {
    const html = '<img src=x onerror=alert(1)>'
    const source = graph({ branches: [local(html, 3)], branch: html, tags: [{ name: html, sha: sha(3) }] })
    source.commits[0]!.subject = html
    source.commits[0]!.author = html
    const wrapper = tree(source)

    expect(wrapper.find('img').exists()).toBe(false)
    for (const name of ['branch-label', 'subject', 'author', 'tag'])
      expect(wrapper.get(`[data-test="${name}"]`).text()).toBe(html)
  })
})

describe('複製', () => {
  it('遠端分支複製完整名稱', async () => {
    const name = 'origin/feat/data-query-class-status'
    const wrapper = tree(graph({ branches: [{ name, sha: sha(1), kind: 'remote', upstream: null }, { name: 'jay', sha: sha(3), kind: 'local', upstream: name }] }))

    await wrapper.get(`[aria-label="Copy ${name}"]`).trigger('click')

    expect(writeText).toHaveBeenCalledWith(name)
  })

  it('打勾是短暫的；編號也在原處打勾', async () => {
    vi.useFakeTimers()
    const wrapper = tree()
    for (const selector of ['[data-test="branch-label"]', '[data-copy-sha]']) {
      const button = wrapper.get(selector)
      await button.trigger('click')
      await flushPromises()
      expect(button.find('.i-lucide-check').exists()).toBe(true)

      await vi.advanceTimersByTimeAsync(3000)
      expect(button.find('.i-lucide-check').exists()).toBe(false)
    }
  })

  it('焦點在那一筆 commit 裡時，可以移到編號按鈕上複製，不打開 commit', async () => {
    const wrapper = tree()
    const row = wrapper.get('[data-row]').element
    const button = wrapper.get('[data-copy-sha]')
    ;(wrapper.get('[data-test="subject"]').element as HTMLElement).focus()

    ;(button.element as HTMLElement).focus()
    expect(document.activeElement).toBe(button.element)
    expect(row.contains(button.element)).toBe(true)
    await button.trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledWith(sha(3))
    expect(button.find('.i-lucide-check').exists()).toBe(true)
    expect(wrapper.emitted('open')).toBeUndefined()
  })

  it('編號複製失敗不打勾', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    const wrapper = tree()

    await wrapper.get('[data-copy-sha]').trigger('click')
    await flushPromises()

    expect(wrapper.find('.i-lucide-check').exists()).toBe(false)
    expect(wrapper.emitted('open')).toBeUndefined()
  })
})

describe('目前分支複製後的勾', () => {
  it('用名稱的文字顏色，不是完成的綠色', async () => {
    const wrapper = tree()
    const label = wrapper.get('[data-test="branch-label"]')

    await label.trigger('click')
    await flushPromises()
    const css = await generate(classesIn(wrapper.element))

    expect(resolve(css, label.element).color).toContain('var(--sr-lane-ink)')
    expect(resolve(css, label.get('.i-lucide-check').element).color).toBe('inherit')
  })
})

describe('作者依清單寬度決定', () => {
  async function sized(others: number) {
    let resize!: () => void
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) {
        resize = callback
      }

      observe() {}
      disconnect() {}
    })
    const numbers = Array.from({ length: others }, (_, n) => n + 2)
    const commit = (n: number, ...parents: number[]) => ({ sha: sha(n), parents: parents.map(sha), committedAt: Date.now() - 1000, author: 'amy', subject: `commit ${n}` })
    const wrapper = tree(graph({
      commits: [...numbers.map(n => commit(n, 1)), commit(1)],
      branches: [{ name: 'jay', sha: sha(1), kind: 'local', upstream: null }, ...numbers.map(n => ({ name: `origin/b${n}`, sha: sha(n), kind: 'remote' as const, upstream: null }))],
      head: sha(1),
    }))
    await wrapper.setProps({ scope: 'all' })
    return async (width: number) => {
      Object.defineProperty(wrapper.element, 'clientWidth', { value: width, configurable: true })
      resize()
      await flushPromises()
      const css = await generate(classesIn(wrapper.element))
      return wrapper.findAll('[data-test="author"]').map(author => resolve(css, author.element).display !== 'none')
    }
  }

  it('清單 640px 每一筆都寫作者，304px 全部省略，拉寬後寫回來', async () => {
    const authorsAt = await sized(10)

    expect(await authorsAt(640)).toEqual(Array.from({ length: 11 }).fill(true))
    expect(await authorsAt(304)).toEqual(Array.from({ length: 11 }).fill(false))
    expect(await authorsAt(640)).toEqual(Array.from({ length: 11 }).fill(true))
  })

  it('同樣 500px：線少時寫作者，線很多時省略', async () => {
    const few = await sized(1)
    expect(await few(500)).toEqual([true, true])

    const many = await sized(30)
    expect(await many(500)).toEqual(Array.from({ length: 31 }).fill(false))
  })
})

describe('時間', () => {
  it('每一筆的 time 帶機器可讀的時間', () => {
    const source = graph({}, 2)
    const wrapper = tree(source, new Set([sha(1)]))

    expect(wrapper.findAll('time').map(each => each.attributes('datetime'))).toEqual(source.commits.map(each => new Date(each.committedAt).toISOString()))
  })
})
