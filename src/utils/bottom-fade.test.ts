// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref, useTemplateRef } from 'vue'
import { useBottomFade } from './bottom-fade'

let observers: { callback: () => void, observed: Element[], connected: boolean }[] = []

beforeEach(() => {
  observers = []
  vi.stubGlobal('ResizeObserver', class {
    state: (typeof observers)[number]
    constructor(callback: () => void) {
      this.state = { callback, observed: [], connected: true }
      observers.push(this.state)
    }

    observe(el: Element) { this.state.observed.push(el) }
    disconnect() { this.state.connected = false }
  })
})
afterEach(() => vi.unstubAllGlobals())

async function setup() {
  const shown = ref(false)
  let fade!: ReturnType<typeof useBottomFade>
  const wrapper = mount(defineComponent(() => {
    const scroller = useTemplateRef<HTMLElement>('scroller')
    const content = useTemplateRef<HTMLElement>('content')
    fade = useBottomFade(scroller, content)
    return () => shown.value ? h('div', { ref: 'scroller' }, [h('div', { ref: 'content' })]) : null
  }))
  const show = async (value: boolean) => {
    shown.value = value
    await nextTick()
    await nextTick()
  }
  const resize = (scrollHeight: number, clientHeight: number, scrollTop: number) => {
    const size = { scrollHeight, clientHeight, scrollTop }
    for (const [name, value] of Object.entries(size))
      Object.defineProperty(wrapper.element, name, { value, configurable: true })
    observers.at(-1)!.callback()
  }
  return { wrapper, show, resize, fade }
}

describe('useBottomFade', () => {
  it('清單出現時開始量，消失時停止，再出現重新量', async () => {
    const { wrapper, show, resize, fade } = await setup()
    expect(observers).toHaveLength(0)

    await show(true)
    expect(observers[0]!.observed).toEqual([wrapper.element, wrapper.element.firstElementChild])
    resize(500, 300, 0)
    expect([fade.overflows.value, fade.moreBelow.value]).toEqual([true, true])

    await show(false)
    expect(observers[0]!.connected).toBe(false)
    expect([fade.overflows.value, fade.moreBelow.value]).toEqual([false, false])

    await show(true)
    expect(observers).toHaveLength(2)
    expect(observers[1]!.connected).toBe(true)
    wrapper.unmount()
    expect(observers[1]!.connected).toBe(false)
  })

  it.each([
    [300, 0, false, false],
    [301, 0, false, false],
    [500, 0, true, true],
    [500, 198.5, true, true],
    [500, 199, true, false],
    [500, 200, true, false],
  ])('內容高 %i、可見 300、捲到 %d：放不下 %s、下面還有 %s', async (scrollHeight, scrollTop, overflows, moreBelow) => {
    const { show, resize, fade } = await setup()
    await show(true)
    resize(scrollHeight, 300, scrollTop)
    expect([fade.overflows.value, fade.moreBelow.value]).toEqual([overflows, moreBelow])
  })
})
