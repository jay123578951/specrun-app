// @vitest-environment jsdom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick, reactive, ref } from 'vue'
import { useFocusFallback } from './focus-fallback'

enableAutoUnmount(afterEach)

const state = reactive({ outer: 0, inner: 0, showInner: true, showButton: true })

const Inner = defineComponent(() => {
  const root = ref<HTMLElement | null>(null)
  useFocusFallback(root, [() => state.inner])
  return () => h('div', { 'ref': root, 'tabindex': -1, 'data-name': 'inner' }, state.showButton ? [h('button', { 'data-name': 'target' })] : [])
})

const Outer = defineComponent(() => {
  const root = ref<HTMLElement | null>(null)
  useFocusFallback(root, [() => state.outer])
  return () => h('div', [
    h('button', { 'data-name': 'outside' }),
    h('div', { 'ref': root, 'tabindex': -1, 'data-name': 'outer' }, [state.showInner ? h(Inner) : null]),
  ])
})

const find = (name: string) => document.querySelector<HTMLElement>(`[data-name="${name}"]`)!
const focused = () => document.activeElement!.getAttribute('data-name') ?? document.activeElement!.tagName

async function change(patch: Partial<typeof state>) {
  Object.assign(state, patch)
  await nextTick()
  await nextTick()
}

const orders = {
  兩層一起掛上: async () => {},
  內層後來才掛上: async () => {
    await change({ showInner: true })
  },
  內層卸載後再掛上: async () => {
    await change({ showInner: false })
    await change({ showInner: true })
  },
}

describe.each(Object.entries(orders))('useFocusFallback 兩層容器：%s', (order, arrange) => {
  beforeEach(async () => {
    Object.assign(state, { outer: 0, inner: 0, showInner: order !== '內層後來才掛上', showButton: true })
    mount(Outer, { attachTo: document.body })
    await arrange()
    find('target').focus()
    expect(focused()).toBe('target')
  })

  it('兩層的來源同時變動、按鈕消失：焦點在內層', async () => {
    await change({ outer: 1, inner: 1, showButton: false })
    expect(focused()).toBe('inner')
  })

  it('只有外層的來源變動、按鈕消失：焦點在內層', async () => {
    await change({ outer: 1, showButton: false })
    expect(focused()).toBe('inner')
  })

  it('內層跟著消失：焦點在外層', async () => {
    await change({ outer: 1, inner: 1, showInner: false })
    expect(focused()).toBe('outer')
  })

  it('按鈕沒消失：焦點不動', async () => {
    await change({ outer: 1, inner: 1 })
    expect(focused()).toBe('target')
  })

  it('焦點在容器外：不動焦點', async () => {
    find('outside').focus()
    await change({ outer: 1, inner: 1, showButton: false })
    expect(focused()).toBe('outside')
  })

  it('焦點原本就在 body：不動焦點', async () => {
    find('target').blur()
    await change({ outer: 1, inner: 1, showButton: false })
    expect(focused()).toBe('BODY')
  })
})
