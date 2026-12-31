// @vitest-environment jsdom
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { version } from '../../package.json'
import { useAppUpdateStore } from '../stores/app-update'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import AppSidebar from './AppSidebar.vue'
import AppUpdateCard from './AppUpdateCard.vue'

const gateway = vi.hoisted(() => ({
  checkAppUpdate: vi.fn(),
  installAppUpdate: vi.fn(),
  restartApp: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)
beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
})

const downloading = { kind: 'downloading', version: '0.8.0', downloadedBytes: 40, totalBytes: 100 } as const
const lines = (card: { findAll: (selector: string) => { text: () => string }[] }) => card.findAll('p').map(p => p.text())
const sidebar = () => mount(AppSidebar, { global: { stubs: { BrandMark: true } } })

describe('側欄更新卡片', () => {
  it.each(['unchecked', 'current', 'unavailable', 'unsupported'] as const)('%s：不輸出任何元素', (kind) => {
    useAppUpdateStore().state = { kind }
    expect(mount(AppUpdateCard).find('*').exists()).toBe(false)
  })

  it.each([
    [{ kind: 'available', version: '0.8.0' } as const, ['New version', 'Specrun 0.8.0 is available'], 'Update', 'update'],
    [{ kind: 'ready', version: '0.8.0' } as const, ['Update ready', 'Restart to use 0.8.0'], 'Restart', 'restart'],
    [{ kind: 'failed', version: '0.8.0', message: 'x' } as const, ['Update failed', `You're still on ${version}`], 'Retry', 'retry'],
  ])('%o：標題、說明、按鈕與按下的動作', async (state, text, label, action) => {
    const store = useAppUpdateStore()
    store.state = state
    const spy = vi.spyOn(store, action as 'update').mockResolvedValue()
    const card = mount(AppUpdateCard)
    expect(lines(card)).toEqual(text)
    const button = card.get('button')
    expect(button.text()).toBe(label)
    // 原生 button：Enter 由瀏覽器轉成 click
    expect(button.attributes('type')).toBe('button')
    const described = button.attributes('aria-describedby')!.split(' ').map(id => card.get(`[id="${id}"]`).text())
    expect(described).toEqual(text)
    await button.trigger('click')
    expect(spy).toHaveBeenCalledOnce()
  })

  it('下載中：顯示百分比，按下不觸發任何動作', async () => {
    const store = useAppUpdateStore()
    store.state = downloading
    const spies = (['update', 'retry', 'restart'] as const).map(name => vi.spyOn(store, name).mockResolvedValue())
    const card = mount(AppUpdateCard)
    expect(lines(card)).toEqual(['Downloading…', 'You can keep working'])
    const button = card.get('button')
    expect(button.text()).toBe('40%')
    expect((button.get('[data-fill]').element as HTMLElement).style.width).toBe('40%')
    expect(button.attributes('aria-disabled')).toBe('true')
    await button.trigger('click')
    for (const spy of spies)
      expect(spy).not.toHaveBeenCalled()
  })

  it('沒有總大小：進度條是空的', () => {
    useAppUpdateStore().state = { ...downloading, totalBytes: null }
    const button = mount(AppUpdateCard).get('button')
    expect(button.text()).toBe('')
    expect(button.find('[data-fill]').exists()).toBe(false)
  })

  it('在 Add project 那一排上方；live region 先在，狀態改變才讀得出來', async () => {
    const wrapper = sidebar()
    const region = wrapper.get('[role="status"]')
    expect(region.find('*').exists()).toBe(false)
    expect(region.element.nextElementSibling!.textContent).toContain('Add project')

    useAppUpdateStore().state = { kind: 'available', version: '0.8.0' }
    await nextTick()
    expect(region.text()).toContain('New version')
  })

  it('沒有卡片時，live region 在版面上不佔高度也不佔間距', async () => {
    const wrapper = sidebar()
    const region = wrapper.get('[role="status"]').element
    const css = await generate(classesIn(wrapper.element))

    expect(region.textContent).toBe('')
    const box = Object.entries(resolve(css, region)).filter(([name]) => /^(?:padding|margin|height|min-height|border)/.test(name))
    expect(box.filter(([, value]) => !/^0(?:px)?(?: solid)?$/.test(value))).toEqual([])
    const parent = resolve(css, region.parentElement!)
    expect(parent.display).toBeUndefined()
    expect(parent.gap).toBeUndefined()
  })

  it('各狀態都在同一個 live region、同一顆按鈕，焦點不掉', async () => {
    const wrapper = mount(AppSidebar, { attachTo: document.body, global: { stubs: { BrandMark: true } } })
    const region = wrapper.get('[role="status"]').element
    const store = useAppUpdateStore()
    store.state = { kind: 'available', version: '0.8.0' }
    await nextTick()
    const button = region.querySelector('button')!
    button.focus()

    for (const [state, title, shown] of [
      [downloading, 'Downloading…', '40%'],
      [{ ...downloading, downloadedBytes: 70 }, 'Downloading…', '70%'],
      [{ kind: 'ready', version: '0.8.0' }, 'Update ready', 'Restart'],
      [{ kind: 'failed', version: '0.8.0', message: 'x' }, 'Update failed', 'Retry'],
    ] as const) {
      store.state = state
      await nextTick()
      expect(wrapper.get('[role="status"]').element).toBe(region)
      expect(region.querySelector('p')!.textContent!.trim()).toBe(title)
      expect(button.textContent!.trim()).toBe(shown)
      expect(document.activeElement).toBe(button)
    }
  })

  it('視窗高度低於 640px：縮成一排，不顯示說明，標題不換行', async () => {
    useAppUpdateStore().state = { kind: 'ready', version: '0.8.0' }
    const card = mount(AppUpdateCard, { attachTo: document.body }).element as HTMLElement
    const css = await generate(classesIn(card))
    expect(css).toContain('@media (max-height:639px)')
    const tall = css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '')
    const [, title, description, button] = [...card.children] as HTMLElement[]

    expect(resolve(tall, card)['flex-direction']).toBe('column')
    expect(resolve(tall, description!).display).toBeUndefined()
    expect(resolve(tall, button!).width).toBe('100%')

    expect(resolve(css, card)['flex-direction']).toBe('row')
    expect(resolve(css, description!).display).toBe('none')
    expect(resolve(css, title!)['white-space']).toBe('nowrap')
    expect([resolve(css, button!).width, resolve(css, button!).height, resolve(css, button!)['min-width']]).toEqual(['auto', '28px', '58px'])
  })

  it('剛按下與重試時重新檢查：進度條是空的；收到資料才填滿；下載中再按不會重複下載', async () => {
    let progress!: (value: { downloadedBytes: number, totalBytes: number | null }) => void
    let finish!: (result: unknown) => void
    gateway.installAppUpdate.mockImplementation((onProgress) => {
      progress = onProgress
      return new Promise(resolve => finish = resolve)
    })
    const store = useAppUpdateStore()
    store.state = { kind: 'available', version: '0.8.0' }
    const card = mount(AppUpdateCard)
    const button = card.get('button')
    const bar = () => [button.text(), button.find('[data-fill]').exists()]

    await button.trigger('click')
    expect(lines(card)[0]).toBe('Downloading…')
    expect(bar()).toEqual(['', false])
    await button.trigger('click')
    expect(gateway.installAppUpdate).toHaveBeenCalledOnce()

    progress({ downloadedBytes: 5, totalBytes: null })
    await nextTick()
    expect(bar()).toEqual(['', false])
    progress({ downloadedBytes: 25, totalBytes: 100 })
    await nextTick()
    expect(bar()).toEqual(['25%', true])

    finish({ ok: false, message: 'x' })
    await flushPromises()
    gateway.checkAppUpdate.mockReturnValue(new Promise(() => {}))
    await button.trigger('click')
    expect(lines(card)[0]).toBe('Downloading…')
    expect(bar()).toEqual(['', false])
    expect(button.attributes('aria-disabled')).toBe('true')
  })

  it('下載中的按鈕：輔助工具讀到標題與說明，百分比與填滿的部分讀不到', () => {
    useAppUpdateStore().state = downloading
    const card = mount(AppUpdateCard)
    const button = card.get('button')
    const named = (name: string) => card.get(`[id="${button.attributes(name)}"]`).text()
    expect([named('aria-labelledby'), named('aria-describedby')]).toEqual(['Downloading…', 'You can keep working'])
    expect(button.findAll('span').map(span => span.attributes('aria-hidden'))).toEqual(['true', 'true'])
  })

  async function styles(state: ReturnType<typeof useAppUpdateStore>['state']) {
    useAppUpdateStore().state = state
    const card = mount(AppUpdateCard, { attachTo: document.body }).element as HTMLElement
    const short = await generate(classesIn(card))
    const tall = short.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '')
    const [box, title, description, button] = [...card.children] as HTMLElement[]
    return { card, box: box!, icon: box!.firstElementChild!, title: title!, description: description!, button: button!, short, tall }
  }

  it('完整卡片的尺寸照 design D3', async () => {
    const { card, box, icon, title, description, button, tall } = await styles({ kind: 'available', version: '0.8.0' })
    const of = (el: Element) => resolve(tall, el)
    expect([of(card).padding, of(card)['margin-bottom'], of(card)['background-color']]).toEqual(['14px', '10px', expect.stringContaining('--sr-update-card')])
    expect(of(card)['border-radius']).toContain('modal')
    expect([of(box).width, of(box).height, of(box)['border-radius'], of(icon).width, of(icon).height]).toEqual(['32px', '32px', '9px', '17px', '17px'])
    expect(of(box)['background-color']).toContain('var(--sr-update-icon)')
    expect(of(title)['font-size']).toContain('ui-count')
    expect(of(description)['font-size']).toContain('ui-menu')
    expect(of(description).color).toContain('--sr-text-3')
    expect([of(button).height, of(button).width]).toEqual(['32px', '100%'])
  })

  it('按鈕是灰底、沒有淡邊，滑過與按下遞亮；下載中滑過不變', async () => {
    const idle = await styles({ kind: 'available', version: '0.8.0' })
    const bg = (states: ('hover' | 'active')[]) => resolve(idle.tall, idle.button, states)['background-color']
    expect([bg([]), bg(['hover']), bg(['hover', 'active'])]).toEqual(['', '-hover', '-active'].map(each => expect.stringContaining(`var(--sr-update-action${each})`)))
    expect(resolve(idle.tall, idle.button)['box-shadow']).toBeUndefined()
    expect(resolve(idle.tall, idle.button)['--un-border-style']).toBeUndefined()

    document.body.replaceChildren()
    const busy = await styles(downloading)
    expect(resolve(busy.tall, busy.button, ['hover', 'active'])).toEqual(resolve(busy.tall, busy.button))
    expect(resolve(busy.tall, busy.button)['background-color']).toContain('var(--sr-update-progress)')
    expect(resolve(busy.tall, busy.button.querySelector('[data-fill]')!)['background-color']).toContain('var(--sr-update-progress-fill)')
    expect(resolve(idle.tall, idle.button)['transition-property']?.split(',')).toEqual(expect.arrayContaining(['background-color', 'scale']))
  })

  it.each([
    ['available', 'accent-bright'],
    ['downloading', 'text-3'],
    ['ready', 'done'],
    ['failed', 'error'],
  ] as const)('%s 的圖示顏色是 %s', async (kind, name) => {
    const { icon, tall } = await styles(kind === 'downloading' ? downloading : { kind, version: '0.8.0', message: 'x' })
    expect(resolve(tall, icon).color).toContain(`var(--sr-${name})`)
  })

  it('縮成一排的圖示 16px、沒有方塊', async () => {
    const { box, icon, short } = await styles({ kind: 'available', version: '0.8.0' })
    expect([resolve(short, box).width, resolve(short, icon).width, resolve(short, icon).height]).toEqual(['16px', '16px', '16px'])
    expect(resolve(short, box)['background-color']).toBe('transparent')
  })

  it.each(['available', 'ready', 'failed'] as const)('%s：鍵盤 Tab 到得了按鈕', (kind) => {
    useAppUpdateStore().state = { kind, version: '0.8.0', message: 'x' }
    const button = mount(AppUpdateCard, { attachTo: document.body }).get('button')
    expect(button.attributes('tabindex')).toBeUndefined()
    expect(button.attributes('disabled')).toBeUndefined()
    button.element.focus()
    expect(document.activeElement).toBe(button.element)
  })
})
