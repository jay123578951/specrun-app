// @vitest-environment jsdom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useAppUpdateStore } from '../stores/app-update'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import AppSidebar from './AppSidebar.vue'
import AppUpdateRow from './AppUpdateRow.vue'

vi.mock('../api', () => ({ gateway: {} }))

enableAutoUnmount(afterEach)
beforeEach(() => setActivePinia(createPinia()))

const words = (text: string) => text.replace(/\s+/g, ' ').trim()
const downloading = { kind: 'downloading', version: '0.8.0', downloadedBytes: 40, totalBytes: 100 } as const

describe('側欄更新列', () => {
  it.each(['unchecked', 'current', 'unavailable', 'unsupported'] as const)('%s：不輸出任何元素', (kind) => {
    useAppUpdateStore().state = { kind }
    expect(mount(AppUpdateRow).find('*').exists()).toBe(false)
  })

  it.each([
    [{ kind: 'available', version: '0.8.0' } as const, 'Update to 0.8.0', 'update'],
    [{ kind: 'ready', version: '0.8.0' } as const, 'Restart to update', 'restart'],
    [{ kind: 'failed', version: '0.8.0', message: 'x' } as const, 'Update failed Retry', 'retry'],
  ])('%o：文案與按下的動作', async (state, text, action) => {
    const store = useAppUpdateStore()
    store.state = state
    const spy = vi.spyOn(store, action as 'update').mockResolvedValue()
    const button = mount(AppUpdateRow).get('button')
    expect(words(button.findAll('span').map(span => span.text()).join(' '))).toBe(text)
    // 原生 button：Enter 由瀏覽器轉成 click
    expect(button.attributes('type')).toBe('button')
    await button.trigger('click')
    expect(spy).toHaveBeenCalledOnce()
  })

  it('下載中：顯示百分比，按下不觸發任何動作', async () => {
    const store = useAppUpdateStore()
    store.state = downloading
    const spies = (['update', 'retry', 'restart'] as const).map(name => vi.spyOn(store, name).mockResolvedValue())
    const button = mount(AppUpdateRow).get('button')
    expect(button.text()).toContain('Downloading…')
    expect(button.text()).toContain('40%')
    expect(button.attributes('aria-disabled')).toBe('true')
    await button.trigger('click')
    for (const spy of spies)
      expect(spy).not.toHaveBeenCalled()
  })

  it('沒有總大小：不顯示百分比', () => {
    useAppUpdateStore().state = { ...downloading, totalBytes: null }
    expect(mount(AppUpdateRow).text()).toBe('Downloading…')
  })

  it('在側欄 Settings 正上方；live region 先在，狀態改變才讀得出來', async () => {
    const wrapper = mount(AppSidebar, { global: { stubs: { ProjectSwitcher: true, BrandMark: true } } })
    const region = wrapper.get('[role="status"]')
    expect(region.find('*').exists()).toBe(false)
    expect(region.element.nextElementSibling!.textContent).toContain('Settings')

    useAppUpdateStore().state = { kind: 'available', version: '0.8.0' }
    await nextTick()
    expect(region.text()).toBe('Update to 0.8.0')
  })

  it('沒有這一行時，live region 在版面上不佔高度也不佔間距', async () => {
    const wrapper = mount(AppSidebar, { global: { stubs: { ProjectSwitcher: true, BrandMark: true } } })
    const region = wrapper.get('[role="status"]').element
    const css = await generate(classesIn(wrapper.element))

    expect(region.textContent).toBe('')
    const box = Object.entries(resolve(css, region)).filter(([name]) => /^(?:padding|margin|height|min-height|border)/.test(name))
    expect(box.filter(([, value]) => !/^0(?:px)?(?: solid)?$/.test(value))).toEqual([])
    const parent = resolve(css, region.parentElement!)
    expect(parent.display).toBeUndefined()
    expect(parent.gap).toBeUndefined()
  })

  it('百分比跟著下載進度增加；各狀態都在同一個 live region 內換字', async () => {
    const wrapper = mount(AppSidebar, { global: { stubs: { ProjectSwitcher: true, BrandMark: true } } })
    const region = wrapper.get('[role="status"]').element
    const store = useAppUpdateStore()
    const spoken = () => words([...region.querySelectorAll('button > span:not([aria-hidden])')].map(span => span.textContent).join(' '))

    for (const [state, text, shown] of [
      [downloading, 'Downloading…', '40%'],
      [{ ...downloading, downloadedBytes: 70 }, 'Downloading…', '70%'],
      [{ kind: 'ready', version: '0.8.0' }, 'Restart to update', ''],
      [{ kind: 'failed', version: '0.8.0', message: 'x' }, 'Update failed Retry', ''],
    ] as const) {
      store.state = state
      await nextTick()
      expect(wrapper.get('[role="status"]').element).toBe(region)
      expect(spoken()).toBe(text)
      expect(region.textContent!.match(/\d+%/)?.[0] ?? '').toBe(shown)
    }
  })

  it.each(['available', 'ready', 'failed'] as const)('%s：鍵盤 Tab 到得了這一行', (kind) => {
    useAppUpdateStore().state = { kind, version: '0.8.0', message: 'x' }
    const button = mount(AppUpdateRow, { attachTo: document.body }).get('button')
    expect(button.attributes('tabindex')).toBeUndefined()
    expect(button.attributes('disabled')).toBeUndefined()
    button.element.focus()
    expect(document.activeElement).toBe(button.element)
  })
})
