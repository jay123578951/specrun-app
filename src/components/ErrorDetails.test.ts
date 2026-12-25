// @vitest-environment jsdom
import type { Toast } from '../stores/changes'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useChangesStore } from '../stores/changes'
import { useProjectsStore } from '../stores/projects'
import { askClaudeText } from '../utils/ask-claude'
import ErrorDetails from './ErrorDetails.vue'

vi.mock('../api', () => ({ gateway: {} }))

enableAutoUnmount(afterEach)

// jsdom 沒有實作 showModal()／close()
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
})

const detail = '"openspec list --json" did not finish within 15000ms.\nsecond line'

function propsOf({ message, detail = '' }: Toast) {
  const project = useProjectsStore().currentProject
  return {
    title: message,
    detail,
    project: project?.name,
    copyText: askClaudeText({ message, detail, projectPath: project?.path }),
  }
}

function open() {
  const store = useChangesStore()
  store.notify('Refresh failed.', detail, 'refresh')
  return mount(ErrorDetails, { props: propsOf(store.toasts[0]!), attachTo: document.body })
}

function stubClipboard(writeText: ReturnType<typeof vi.fn>): void {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
}

describe('errorDetails', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    useProjectsStore().projects = [
      { path: '/Users/me/code/ds', name: 'ds', current: true, temporary: false, badge: null },
    ]
  })
  afterEach(() => vi.useRealTimers())

  it('掛載即開啟，呈現去掉句點的標題、專案名稱與完整原因', () => {
    const wrapper = open()

    expect(wrapper.get('dialog').element.open).toBe(true)
    expect(wrapper.get('h2').text()).toBe('Refresh failed')
    expect(wrapper.get('header').text()).toContain('ds')
    expect(wrapper.get('pre').element.textContent).toBe(detail)
  })

  it.each([
    ['Close', '[data-test="close"]', 'click'],
    ['關閉鈕', 'button[aria-label="Close"]', 'click'],
    ['點彈窗以外', 'dialog', 'pointerdown'],
  ])('%s 會關閉', async (_, selector, event) => {
    const wrapper = open()

    await wrapper.get(selector).trigger(event)

    expect(wrapper.get('dialog').element.open).toBe(false)
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('點內容不會關', async () => {
    const wrapper = open()

    await wrapper.get('pre').trigger('pointerdown')
    await wrapper.get('dialog > div').trigger('pointerdown')

    expect(wrapper.get('dialog').element.open).toBe(true)
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('彈窗內的 keydown 不會傳到 window', async () => {
    const onKeydown = vi.fn()
    window.addEventListener('keydown', onKeydown)
    const wrapper = open()

    await wrapper.get('pre').trigger('keydown', { key: 'Escape' })
    window.removeEventListener('keydown', onKeydown)

    expect(onKeydown).not.toHaveBeenCalled()
  })

  it('打開期間原本的提示被收掉，彈窗內容仍在', async () => {
    const wrapper = open()

    useChangesStore().resolveToasts('refresh')
    await wrapper.setProps({ title: 'Other.', detail: '', copyText: '' })

    expect(wrapper.get('h2').text()).toBe('Refresh failed')
    expect(wrapper.get('pre').element.textContent).toBe(detail)
  })

  it('複製成功顯示 Copied，2.5 秒後復原', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubClipboard(writeText)
    const wrapper = open()
    const button = wrapper.get('[data-test="copy"]')
    const status = wrapper.get('[role="status"]')
    expect(status.text()).toBe('')

    await button.trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('In the project at /Users/me/code/ds,'))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining(detail))
    expect(button.text()).toBe('Copied')
    expect(button.find('.i-lucide-check').exists()).toBe(true)
    expect(status.text()).toBe('Copied')

    await vi.advanceTimersByTimeAsync(2500)

    expect(button.text()).toBe('Copy')
    expect(status.text()).toBe('')
  })

  it('剪貼簿被拒時不顯示 Copied', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    stubClipboard(writeText)
    const wrapper = open()

    await wrapper.get('[data-test="copy"]').trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalled()
    expect(wrapper.get('[data-test="copy"]').text()).toBe('Copy')
    expect(wrapper.find('.i-lucide-check').exists()).toBe(false)
    expect(wrapper.get('[role="status"]').text()).toBe('')
  })

  it('以 showModal() 開成擋住背後操作的彈窗', () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal')

    open()

    expect(showModal).toHaveBeenCalledTimes(1)
    showModal.mockRestore()
  })

  it('有多個專案時，名稱與複製的路徑取目前那一個', async () => {
    useProjectsStore().projects = [
      { path: '/Users/me/code/ui', name: 'ui', current: false, temporary: false, badge: null },
      { path: '/Users/me/code/ds', name: 'ds', current: true, temporary: false, badge: null },
    ]
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubClipboard(writeText)
    const wrapper = open()

    await wrapper.get('[data-test="copy"]').trigger('click')

    expect(wrapper.get('header span').text()).toBe('ds')
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/^In the project at \/Users\/me\/code\/ds, /))
  })

  it('沒有目前專案時不顯示名稱，複製的文字沒有路徑那一句', async () => {
    useProjectsStore().projects = []
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubClipboard(writeText)
    const wrapper = open()

    await wrapper.get('[data-test="copy"]').trigger('click')

    expect(wrapper.find('header span:not([aria-hidden])').exists()).toBe(false)
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/^specrun showed this error:\n\nRefresh failed\.\n\nDetails:\n/))
  })

  it('200 行的原因完整放進原因區', () => {
    const long = Array.from({ length: 200 }, (_, i) => `line ${i + 1}`).join('\n')
    const store = useChangesStore()
    store.notify('Refresh failed.', long, 'refresh')

    const wrapper = mount(ErrorDetails, { props: propsOf(store.toasts[0]!) })

    expect(wrapper.get('pre').element.textContent).toBe(long)
  })

  it('標題只省略結尾的句點，中間的保留', () => {
    const store = useChangesStore()
    store.notify('Could not read openspec/config.yaml.', detail)

    const wrapper = mount(ErrorDetails, { props: propsOf(store.toasts[0]!) })

    expect(wrapper.get('h2').text()).toBe('Could not read openspec/config.yaml')
  })

  it('關閉彈窗與複製都不會動到提示清單', async () => {
    stubClipboard(vi.fn().mockResolvedValue(undefined))
    const wrapper = open()
    const before = useChangesStore().toasts

    await wrapper.get('[data-test="copy"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-test="close"]').trigger('click')

    expect(useChangesStore().toasts).toEqual(before)
    expect(useChangesStore().toasts).toHaveLength(1)
  })

  it('瀏覽器自己關掉彈窗時也通知外層', () => {
    const wrapper = open()

    wrapper.get('dialog').element.close()

    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('不攔掉 Esc 的預設行為，瀏覽器才關得了彈窗', () => {
    const wrapper = open()
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })

    wrapper.get('pre').element.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(false)
  })

  it('復原前再複製一次，重新計 2.5 秒', async () => {
    vi.useFakeTimers()
    stubClipboard(vi.fn().mockResolvedValue(undefined))
    const wrapper = open()
    const button = wrapper.get('[data-test="copy"]')

    await button.trigger('click')
    await vi.advanceTimersByTimeAsync(2000)
    await button.trigger('click')
    await vi.advanceTimersByTimeAsync(2499)

    expect(button.text()).toBe('Copied')

    await vi.advanceTimersByTimeAsync(1)

    expect(button.text()).toBe('Copy')
  })
})
