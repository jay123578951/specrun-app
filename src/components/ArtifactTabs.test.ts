// @vitest-environment jsdom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import ArtifactTabs from './ArtifactTabs.vue'

enableAutoUnmount(afterEach)
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
})

const items = [{ id: 'proposal', missing: false }, { id: 'design', missing: false }, { id: 'tasks', missing: true }]

function mounted(current = 'design') {
  const wrapper = mount(ArtifactTabs, {
    props: { items, current, idPrefix: 'x-', onSelect: (id: string) => wrapper.setProps({ current: id }) },
    attachTo: document.body,
  })
  return { wrapper, tab: (id: string) => wrapper.get<HTMLButtonElement>(`#x-tab-${id}`) }
}

describe('artifactTabs', () => {
  it('讀屏：一組分頁，讀得出目前是哪一個與它對應的內容', () => {
    const { wrapper, tab } = mounted()
    expect(wrapper.attributes('role')).toBe('tablist')
    const tabs = wrapper.findAll('[role="tab"]')
    expect(tabs.map(item => item.text())).toEqual(['proposal', 'design', 'tasks'])
    expect(tabs.map(item => item.attributes('aria-selected'))).toEqual(['false', 'true', 'false'])
    expect(tabs.map(item => item.attributes('tabindex'))).toEqual(['-1', '0', '-1'])
    expect(tab('design').attributes('aria-controls')).toBe('x-panel-design')
  })

  it('外觀：目前的最亮，其餘有底色，還沒建立的只有外框；選中後還沒建立的也是最亮的底色；大小都相同', async () => {
    const { wrapper, tab } = mounted()
    const look = async (id: string, hover = false) =>
      resolve(await generate(classesIn(wrapper.element)), tab(id).element, hover ? ['hover'] : [])
    const box = (style: Record<string, string>) => [style.height, style['padding-inline'], style['border-radius'], style['font-size']]

    const current = await look('design')
    const plain = await look('proposal')
    const missing = await look('tasks')
    expect(current['background-color']).toContain('--sr-tab-active)')
    expect(current.color).toContain('--sr-bright)')
    expect(plain.color).not.toContain('--sr-bright)')
    expect(plain['background-color']).toContain('--sr-tab)')
    expect((await look('proposal', true))['background-color']).toContain('--sr-tab-hover)')
    expect(missing['background-color'] ?? 'transparent').toBe('transparent')
    expect(missing['--un-shadow']).toContain('var(--sr-line)')
    expect(box(plain)).toEqual(box(current))
    expect(box(missing)).toEqual(box(current))
    expect(current.height).toBe('32px')

    await tab('tasks').trigger('click')
    expect((await look('tasks'))['background-color']).toContain('--sr-tab-active)')
    expect((await look('design'))['background-color']).toContain('--sr-tab)')
  })

  it('左右鍵切換並移動焦點，到頭就停；帶修飾鍵不作用', async () => {
    const { wrapper, tab } = mounted()
    tab('design').element.focus()
    await tab('design').trigger('keydown', { key: 'ArrowRight' })
    await vi.waitFor(() => expect(document.activeElement).toBe(tab('tasks').element))
    await tab('tasks').trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.emitted('select')).toEqual([['tasks']])

    await tab('tasks').trigger('keydown', { key: 'ArrowLeft', metaKey: true })
    await tab('tasks').trigger('keydown', { key: 'ArrowLeft' })
    await vi.waitFor(() => expect(document.activeElement).toBe(tab('design').element))
    expect(wrapper.emitted('select')).toEqual([['tasks'], ['design']])
  })

  it('放不下時自己橫向捲動，目前的分頁捲進來', async () => {
    const { wrapper, tab } = mounted()
    const revealed = () => vi.mocked(Element.prototype.scrollIntoView).mock.contexts.at(-1)
    expect(revealed()).toBe(tab('design').element)
    await wrapper.setProps({ current: 'tasks' })
    expect(revealed()).toBe(tab('tasks').element)

    const css = await generate(classesIn(wrapper.element))
    expect(resolve(css, wrapper.element)['overflow-x']).toBe('auto')
    expect(resolve(css, tab('tasks').element)['flex-shrink']).toBe('0')
  })
})
