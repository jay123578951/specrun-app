// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import CommandHint from './CommandHint.vue'

describe('commandHint', () => {
  it('寫出說明與指令；指令換了之後按鈕不再顯示已複製', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const wrapper = mount(CommandHint, { props: { hint: 'Run this:', command: 'first', copyLabel: 'demo command' } })
    expect(wrapper.get('p').text()).toBe('Run this:')
    expect(wrapper.get('code').text()).toBe('first')

    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('first')
    expect(wrapper.get('button').attributes('title')).toBe('Copied')

    await wrapper.setProps({ command: 'second' })
    expect(wrapper.get('code').text()).toBe('second')
    expect(wrapper.get('button').attributes('title')).toBe('Copy demo command')
  })
})
