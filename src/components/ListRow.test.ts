// @vitest-environment jsdom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { h } from 'vue'
import ListRow from './ListRow.vue'

enableAutoUnmount(afterEach)

describe('listRow 給讀屏的描述', () => {
  const withIcon = { icon: () => h('span', { 'aria-label': 'In progress' }) }

  function described(summary: string | null, slots: Record<string, () => unknown>) {
    const wrapper = mount(ListRow, { props: { name: 'a', current: false, summary }, slots, attachTo: document.body })
    const ids = wrapper.get('article').attributes('aria-describedby')!.split(' ')
    return ids.map(id => document.getElementById(id))
  }

  it.each([['有狀態圖示', withIcon], ['沒有狀態圖示', {}]])('%s、有摘要：描述包含摘要文字', (_, slots) => {
    const targets = described('Because.', slots)
    expect(targets).not.toContain(null)
    expect(targets.map(el => el?.textContent?.trim())).toContain('Because.')
  })

  it.each([['有狀態圖示', withIcon], ['沒有狀態圖示', {}]])('%s、沒有摘要：每個 id 都指到存在的元素', (_, slots) => {
    for (const summary of [null, '']) {
      const targets = described(summary, slots)
      expect(targets.length).toBeGreaterThan(0)
      expect(targets).not.toContain(null)
    }
  })
})
