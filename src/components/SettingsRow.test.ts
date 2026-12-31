// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { h } from 'vue'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import SettingsGroup from './SettingsGroup.vue'
import SettingsRow from './SettingsRow.vue'

const wide = (css: string) => css.replace(/@media[^{]*\{[\s\S]*?\n\}/g, '')

describe('settingsRow', () => {
  it('名稱與說明在左、值與按鈕在右，下面接內容', () => {
    const wrapper = mount(SettingsRow, {
      props: { label: 'Version', description: 'Up to date' },
      slots: { default: '<span>2.4.2</span><button>Change</button>', below: '<p>more</p>' },
    })
    const [row, below] = wrapper.element.children
    const [left, value, button] = row!.children

    expect([...left!.children].map(node => node.textContent!.trim())).toEqual(['Version', 'Up to date'])
    expect(value!.textContent).toBe('2.4.2')
    expect(button!.textContent).toBe('Change')
    expect(below!.textContent).toBe('more')
  })

  it('沒有說明與下面的內容時不留空位，名稱上下置中', async () => {
    const wrapper = mount(SettingsRow, { props: { label: 'Config file' } })
    const row = wrapper.element.firstElementChild!
    const css = await generate(classesIn(wrapper.element))

    expect(wrapper.element.children).toHaveLength(1)
    expect(row.firstElementChild!.children).toHaveLength(1)
    expect(resolve(css, row)['align-items']).toBe('center')
    expect(resolve(css, row)['min-height']).toBe('60px')
  })

  it('名稱太長時截斷，左邊可以縮', async () => {
    const wrapper = mount(SettingsRow, { props: { label: 'x'.repeat(200) } })
    const left = wrapper.element.firstElementChild!.firstElementChild!
    const css = await generate(classesIn(wrapper.element))

    expect(resolve(css, left.firstElementChild!)['text-overflow']).toBe('ellipsis')
    expect(resolve(css, left).flex).toContain('1')
    expect(resolve(wide(css), left)['min-width']).toBe('calc(var(--spacing) * 0)')
  })

  it('keepName：左邊最窄就是名稱的寬度，不會被右邊擠掉', async () => {
    const wrapper = mount(SettingsRow, { props: { label: 'Config file', keepName: true } })
    const left = wrapper.element.firstElementChild!.firstElementChild!
    const css = await generate(classesIn(wrapper.element))

    expect(resolve(wide(css), left)['min-width']).toBe('min-content')
  })

  it('下面接的內容跟那一列隔 8px、底下留 16px，13px 的 text-3、行高 1.5', async () => {
    const wrapper = mount(SettingsRow, { props: { label: 'Version' }, slots: { below: '<p>more</p>' } })
    const below = wrapper.element.lastElementChild!
    const css = await generate(classesIn(wrapper.element))

    expect(resolve(css, below)['padding-top']).toBe('8px')
    expect(resolve(css, below)['padding-bottom']).toBe('16px')
    expect(resolve(css, below)['font-size']).toContain('--text-ui-sm-fontSize')
    expect(resolve(css, below).color).toContain('--sr-text-3)')
    expect(resolve(css, below)['line-height']).toBe('1.5')
  })

  it('名稱比說明亮，字級與間距照 design D6', async () => {
    const wrapper = mount(SettingsRow, { props: { label: 'Version', description: 'Up to date' } })
    const row = wrapper.element.firstElementChild!
    const [name, description] = row.firstElementChild!.children
    const css = wide(await generate(classesIn(wrapper.element)))

    expect(resolve(css, row)['padding-block']).toBe('10px')
    expect(resolve(css, row)['font-size']).toContain('--text-ui-sm-fontSize')
    expect(resolve(css, row).color).toContain('--sr-text-2)')
    expect(resolve(css, name!)['font-size']).toContain('--text-ui-count-fontSize')
    expect(resolve(css, name!)['font-weight']).toContain('medium')
    expect(resolve(css, name!).color).toContain('--sr-text)')
    expect(resolve(css, description!).color).toContain('--sr-text-3)')
  })
})

describe('settingsGroup', () => {
  it('第二項起上面有線，第一項沒有', async () => {
    const wrapper = mount(SettingsGroup, {
      attachTo: document.body,
      props: { title: 'Environment' },
      slots: { default: () => [h(SettingsRow, { label: 'a' }), h(SettingsRow, { label: 'b' })] },
    })
    const [first, second] = wrapper.element.lastElementChild.children
    const css = await generate(classesIn(wrapper.element))

    const group = wrapper.element.lastElementChild
    const title = wrapper.get('h4').element
    expect(resolve(css, group)['border-radius']).toBe('var(--radius-lg)')
    expect(resolve(css, group)['padding-inline']).toBe('16px')
    expect(resolve(css, title)['font-size']).toContain('--text-ui-sm-fontSize')
    expect(resolve(css, title)['font-weight']).toContain('semibold')
    expect(resolve(css, title.parentElement!)['margin-bottom']).toBe('8px')
    expect(wrapper.get('h4').text()).toBe('Environment')
    expect(resolve(css, first)['border-top-width']).toBeUndefined()
    expect(resolve(css, second)['border-top-width']).toBe('1px')
    expect(resolve(css, second)['border-color']).toContain('--sr-settings-divider')
    expect(resolve(css, wrapper.element.lastElementChild)['background-color']).toContain('--sr-settings-group')
    wrapper.unmount()
  })

  it('組與組之間 22px，第一組上面不留', async () => {
    const wrapper = mount({
      render: () => h('div', [h(SettingsGroup, { title: 'a' }), h(SettingsGroup, { title: 'b' })]),
    }, { attachTo: document.body })
    const [first, second] = wrapper.element.children
    const css = await generate(classesIn(wrapper.element))

    expect(resolve(css, first)['margin-top']).toBe('calc(var(--spacing) * 0)')
    expect(resolve(css, second)['margin-top']).toBe('22px')
    wrapper.unmount()
  })
})
