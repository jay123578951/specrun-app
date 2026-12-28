// @vitest-environment jsdom
import type { GitCommitResult } from '../api/git/types'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import CommitDetails from './CommitDetails.vue'
import { detail, sha } from './history-fixture'

const gateway = vi.hoisted(() => ({ getGitCommit: vi.fn() }))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
})

async function show(result: GitCommitResult) {
  gateway.getGitCommit.mockResolvedValue(result)
  const wrapper = mount(CommitDetails, { props: { path: '/p', sha: sha(3) } })
  await flushPromises()
  return wrapper
}

describe('commit 的內容', () => {
  it('一般的 commit 顯示訊息、作者、編號、上一筆與檔案的增減', async () => {
    const wrapper = await show({ kind: 'ready', commit: detail(3, { body: 'why' }) })

    expect(wrapper.get('[data-test="commit-subject"]').text()).toBe('feat: commit 3')
    expect(wrapper.get('[data-test="commit-body"]').text()).toBe('why')
    expect(wrapper.get('[data-test="commit-author"]').text()).toBe('amy')
    expect(wrapper.text()).toContain('Changed')
    expect(wrapper.get('[data-test="file"]').text()).toContain('+12')
    expect(wrapper.get('[data-test="file"]').text()).toContain('−3')

    await wrapper.get('[data-test="parent"]').trigger('click')
    expect(wrapper.emitted('go')).toEqual([[sha(2)]])
  })

  it('合併的 commit 列出兩個上一筆，標題為 Brought in', async () => {
    const wrapper = await show({ kind: 'ready', commit: detail(3, { parents: [sha(2), sha(1)] }) })

    expect(wrapper.findAll('[data-test="parent"]')).toHaveLength(2)
    expect(wrapper.text()).toContain('Parents')
    expect(wrapper.text()).toContain('Brought in')
  })

  it('超過 300 個檔案只列前 300 個', async () => {
    const files = Array.from({ length: 305 }, (_, n) => ({ path: `f${n}`, status: 'A' as const, added: null, deleted: null }))
    const wrapper = await show({ kind: 'ready', commit: detail(3, { files }) })

    expect(wrapper.findAll('[data-test="file"]')).toHaveLength(300)
    expect(wrapper.get('[data-test="more-files"]').text()).toBe('and 5 more')
  })

  it('讀不到', async () => {
    const wrapper = await show({ kind: 'read-failed', output: 'bad object' })

    expect(wrapper.text()).toContain('Could not read this commit.')
  })

  it('快速點兩筆只顯示後面那一筆', async () => {
    let first!: (result: GitCommitResult) => void
    gateway.getGitCommit.mockImplementationOnce(() => new Promise((done) => {
      first = done
    }))
    gateway.getGitCommit.mockResolvedValue({ kind: 'ready', commit: detail(2) })
    const wrapper = mount(CommitDetails, { props: { path: '/p', sha: sha(3) } })

    await wrapper.setProps({ sha: sha(2) })
    first({ kind: 'ready', commit: detail(3) })
    await flushPromises()

    expect(wrapper.get('[data-test="commit-subject"]').text()).toBe('feat: commit 2')
  })
})

describe('commit 的內容：規格補充', () => {
  const writeText = vi.fn()

  beforeEach(() => {
    writeText.mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  })

  const ready = (parts: Parameters<typeof detail>[1] = {}) => ({ kind: 'ready' as const, commit: detail(3, parts) })

  it('日期與 7 碼編號；按下複製 40 碼並打勾', async () => {
    const wrapper = await show(ready({ committedAt: new Date(2026, 2, 4, 5, 6).getTime() }))
    const button = wrapper.get('[data-test="commit-sha"]')

    expect(wrapper.text()).toContain('2026-03-04 05:06')
    expect(button.text()).toBe(sha(3).slice(0, 7))
    await button.trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledWith(sha(3))
    expect(button.find('.i-lucide-check').exists()).toBe(true)
  })

  it('複製失敗不打勾', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    const wrapper = await show(ready())

    await wrapper.get('[data-test="commit-sha"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('.i-lucide-check').exists()).toBe(false)
  })

  it('增加的行數用綠色、減少的用紅色，都帶符號；二進位檔不寫行數', async () => {
    const wrapper = await show(ready({ files: [
      { path: 'a.ts', status: 'M', added: 12, deleted: 3 },
      { path: '圖 片.png', status: 'A', added: null, deleted: null },
    ] }))
    const [text, binary] = wrapper.findAll('[data-test="file"]')

    const css = await generate(classesIn(wrapper.element))
    const colorOf = (content: string) => resolve(css, text!.findAll('span').find(span => span.text() === content)!.element).color
    expect(colorOf('+12')).toContain('var(--sr-diff-add)')
    expect(colorOf('−3')).toContain('var(--sr-diff-del)')
    expect(binary!.text()).toContain('圖 片.png')
    expect(binary!.text()).not.toMatch(/[+−]/)
  })

  it('訊息、作者與檔名含 HTML 時當純文字', async () => {
    const html = '<img src=x onerror=alert(1)>'
    const wrapper = await show(ready({ subject: html, body: html, author: html, files: [{ path: html, status: 'A', added: 1, deleted: 0 }] }))

    expect(wrapper.find('img').exists()).toBe(false)
    for (const name of ['commit-subject', 'commit-body', 'commit-author'])
      expect(wrapper.get(`[data-test="${name}"]`).text()).toBe(html)
  })
})

describe('檔案清單的字體與狀態字母', () => {
  const files = (['A', 'M', 'D', 'T'] as const).map(status => ({ path: `src/dir/${status}.ts`, status, added: 1, deleted: 0 }))

  it('每個字母都有說明', async () => {
    const wrapper = await show({ kind: 'ready', commit: detail(3, { files }) })
    const letters = wrapper.findAll('[data-test="file"] [role="img"]')

    expect(letters.map(each => [each.text(), each.attributes('title'), each.attributes('aria-label')])).toEqual([
      ['A', 'Added', 'Added'],
      ['M', 'Modified', 'Modified'],
      ['D', 'Deleted', 'Deleted'],
      ['T', 'Type changed', 'Type changed'],
    ])
  })

  it('每個檔名與資料夾是一般介面字體；狀態字母與 commit 編號是等寬', async () => {
    const wrapper = await show({ kind: 'ready', commit: detail(3, { files }) })
    const css = await generate(classesIn(wrapper.element))
    const fontOf = (el: Element | null): string => !el ? '' : resolve(css, el)['font-family']?.replace('inherit', '') || fontOf(el.parentElement)

    for (const [index, row] of wrapper.findAll('[data-test="file"]').entries()) {
      for (const text of [`${files[index]!.status}.ts`, 'src/dir']) {
        const el = row.findAll('span').find(span => span.text() === text)!
        expect(fontOf(el.element), text).not.toMatch(/mono/i)
      }
      expect(fontOf(row.get('[role="img"]').element), files[index]!.status).toMatch(/mono/i)
    }
    for (const id of ['commit-sha', 'parent'])
      expect(fontOf(wrapper.get(`[data-test="${id}"]`).element), id).toMatch(/mono/i)
  })
})
