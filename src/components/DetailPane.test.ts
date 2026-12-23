// @vitest-environment jsdom
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h, nextTick } from 'vue'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import DetailPane from './DetailPane.vue'

enableAutoUnmount(afterEach)
afterEach(() => {
  vi.useRealTimers()
  document.body.replaceChildren()
})

const props = { collapseLabel: 'detail', identityKey: 'a', contentKey: 'proposal', name: 'add-thing', copyLabel: 'change name' }
const slots = {
  tabs: () => h('button', 'tab'),
  batch: () => h('button', 'Check all'),
  status: () => h('span', { id: 'status' }, '1 of 2 tasks done'),
  default: () => h('p', { id: 'body' }, 'body'),
}

function mounted(extra: Record<string, unknown> = {}) {
  const wrapper = mount(DetailPane, { props: { ...props, ...extra }, slots, attachTo: document.body })
  const scroller = wrapper.get('header').element.nextElementSibling as HTMLElement
  return { wrapper, scroller, faded: () => scroller.classList.contains('opacity-0') }
}

describe('detailPane', () => {
  it('按鈕那一排由左到右為收合、分頁、批次勾選、複製，沒有 refresh', async () => {
    const { wrapper } = mounted()
    expect(wrapper.get('header').findAll('button').map(button => button.attributes('aria-label') ?? button.text()))
      .toEqual(['Collapse detail (Esc)', 'tab', 'Check all', 'Copy change name'])
    await wrapper.get('button[aria-label^="Collapse"]').trigger('click')
    expect(wrapper.emitted('collapse')).toHaveLength(1)
  })

  it('名稱、狀態列、內文依序在同一個捲動區裡，按鈕那一排不在；兩塊之間沒有線，上緣漸變', async () => {
    const { wrapper, scroller } = mounted()
    expect(scroller.textContent!.replace(/\s+/g, ' ')).toMatch(/add-thing.*1 of 2 tasks done.*body/)
    expect(scroller.contains(wrapper.get('header').element)).toBe(false)

    const css = await generate(classesIn(wrapper.element))
    const style = resolve(css, scroller)
    expect(style['overflow-y']).toBe('auto')
    expect(style['mask-image']).toBe('linear-gradient(transparent,#000 18px)')
    for (const el of [wrapper.element, wrapper.get('header').element, scroller])
      expect(Object.keys(resolve(css, el)).filter(key => /^border-.*width$/.test(key))).toEqual([])
  })

  it('尺寸照 design D1：一般視窗與窄視窗', async () => {
    const { wrapper, scroller } = mounted()
    const css = await generate(classesIn(wrapper.element))
    const wide = css.replace(/@media \(max-width: 960px\)\{[\s\S]*?\n\}/g, '')
    const header = wrapper.get('header').element
    const title = wrapper.get('h2').element
    const status = wrapper.get('[data-status]').element
    const measure = (sheet: string) => {
      const of = (el: Element) => resolve(sheet, el)
      const size = of(title)['font-size']!.match(/var\((--[\w-]+)\)/)![1]
      return [
        [of(header)['padding-top'], of(header)['padding-inline'], of(header)['padding-bottom'], of(header).gap],
        [of(scroller)['padding-top'], of(scroller)['padding-inline'], of(scroller)['padding-bottom']],
        [css.match(new RegExp(`${size}:\\s*([\\d.]+px)`))![1], of(title)['--un-leading'], of(title)['letter-spacing']],
        [of(status)['margin-top'], of(status)['margin-bottom'], of(status)['column-gap']],
      ]
    }
    expect(measure(wide)).toEqual([['23px', '36px', '10px', '12px'], ['26px', '36px', '72px'], ['26px', '1.28', '-0.018em'], ['11px', '32px', '18px']])
    expect(measure(css)).toEqual([['23px', '20px', '10px', '9px'], ['20px', '24px', '72px'], ['22px', '1.28', '-0.018em'], ['11px', '24px', '18px']])
    expect(resolve(css, title.parentElement!)['max-width']).toBe('680px')
    expect(resolve(css, title)['text-overflow']).toBeUndefined()
  })

  it('stale 時狀態列多出 Not refreshed，停留時有說明', async () => {
    const { wrapper } = mounted()
    expect(wrapper.text()).not.toContain('Not refreshed')
    await wrapper.setProps({ stale: true })
    expect(wrapper.get('[data-status]').findAll('span').at(-1)!.text()).toBe('Not refreshed')
    expect(wrapper.get('[data-status] [title]').attributes('title')).toContain('loaded earlier')
  })

  it('複製後 2.5 秒內換到另一筆，複製鈕是還沒複製的樣子', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const { wrapper } = mounted()
    const copy = () => wrapper.get('button[aria-label="Copy change name"]')

    await copy().trigger('click')
    await flushPromises()
    expect(copy().attributes('title')).toBe('Copied')

    await wrapper.setProps({ identityKey: 'b', name: 'other-thing' })
    expect(copy().attributes('title')).toBe('Copy change name')
    expect(copy().find('.i-lucide-copy').exists()).toBe(true)
    expect(copy().find('.i-lucide-check').exists()).toBe(false)

    await copy().trigger('click')
    expect(writeText).toHaveBeenLastCalledWith('other-thing')
  })

  describe('換內容', () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ['performance', 'requestAnimationFrame', 'cancelAnimationFrame'] }))

    it.each([{ identityKey: 'b' }, { contentKey: 'design' }])('%o：回到頂端並淡入', async (change) => {
      const { wrapper, scroller, faded } = mounted()
      vi.advanceTimersByTime(1000)
      scroller.scrollTop = 400
      await wrapper.setProps(change)
      expect(scroller.scrollTop).toBe(0)
      expect(faded()).toBe(true)

      await flushPromises()
      vi.advanceTimersByTime(50)
      await nextTick()
      expect(faded()).toBe(false)
    })

    it('連續切換時只換內容，不播放淡入', async () => {
      const { wrapper, faded } = mounted()
      vi.advanceTimersByTime(1000)
      await wrapper.setProps({ identityKey: 'b' })
      for (const identityKey of ['c', 'd', 'e']) {
        vi.advanceTimersByTime(40)
        await wrapper.setProps({ identityKey })
        expect(faded()).toBe(false)
      }
    })
  })
})
