// @vitest-environment jsdom
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAskStore } from '../stores/ask'
import { useProjectIntrosStore } from '../stores/project-intros'
import { useProjectsStore } from '../stores/projects'
import { askProject } from './ask-fixture'
import AskProjectPicker from './AskProjectPicker.vue'

const gateway = vi.hoisted(() => ({ listProjectIntros: vi.fn(), saveProjectIntro: vi.fn() }))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
})

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  gateway.listProjectIntros.mockResolvedValue({ ok: true, intros: [{ path: '/ds', text: '正式系統', by: 'ai' }] })
  useProjectsStore().projects = [askProject('ds', true), askProject('project-1')]
})

async function opened() {
  const wrapper = mount(AskProjectPicker, { attachTo: document.body })
  const trigger = wrapper.get<HTMLElement>('[data-test="scope"]')
  await trigger.trigger('click')
  await flushPromises()
  const notes = () => wrapper.findAll('[role="menuitemcheckbox"]').map(each => each.text())
  const edit = () => wrapper.get<HTMLElement>('[data-test="edit-intros"]')
  return { wrapper, trigger, notes, edit }
}

describe('選單裡的介紹', () => {
  it('有介紹的第二行是介紹，沒有的是資料夾位置', async () => {
    const { notes } = await opened()
    expect(notes().slice(1)).toEqual(['ds正式系統', 'project-1/project-1'])
  })

  it('打開視窗：選單收起，已經選的專案不變', async () => {
    useAskStore().chooseProjects(['/ds'])
    const { wrapper, trigger, edit } = await opened()
    await edit().trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(document.querySelector('dialog')?.textContent).toContain('Project intros')
    expect(trigger.text()).toBe('ds')
  })

  it('只用鍵盤：上下鍵移得到 Edit project intros，關閉視窗後焦點回到按鈕', async () => {
    const { trigger, edit } = await opened()
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    expect(document.activeElement).toBe(edit().element)
    await edit().trigger('click')
    await flushPromises()
    document.querySelector('dialog')!.close()
    await flushPromises()
    expect(document.querySelector('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger.element)
  })

  it('最下面那一項在捲動區域外面', async () => {
    const { edit } = await opened()
    expect(edit().element.parentElement!.getAttribute('role')).toBe('menu')
  })
})

describe('選單裡的介紹：其他情境', () => {
  it('選單開著時寫好的介紹直接出現', async () => {
    gateway.saveProjectIntro.mockResolvedValue({ ok: true })
    const { notes } = await opened()
    await useProjectIntrosStore().save('/project-1', '測試系統')
    await flushPromises()
    expect(notes().slice(1)).toEqual(['ds正式系統', 'project-1測試系統'])
  })

  it('介紹讀不到時第二行都是資料夾位置，Edit project intros 仍在', async () => {
    gateway.listProjectIntros.mockResolvedValue({ ok: false, message: 'broken' })
    const { notes, edit } = await opened()
    expect(notes().slice(1)).toEqual(['ds/ds', 'project-1/project-1'])
    expect(edit().text()).toBe('Edit project intros')
  })

  it.each([
    { where: '向下', top: 100, cls: 'top-[calc(100%-4px)]' },
    { where: '向上', top: 700, cls: 'bottom-[50px]' },
  ])('專案很多、選單$where展開時，最下面那一項不在捲動區域裡', async ({ top, cls }) => {
    useProjectsStore().projects = Array.from({ length: 40 }, (_, index) => askProject(`p${index}`))
    vi.stubGlobal('innerHeight', 800)
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top, bottom: top + 30 } as DOMRect)
    try {
      const { wrapper, edit } = await opened()
      const menu = wrapper.get<HTMLElement>('[role="menu"]')
      expect(menu.classes()).toContain(cls)
      const scroller = menu.get('.overflow-y-auto')
      expect(scroller.findAll('[role="menuitemcheckbox"]')).toHaveLength(41)
      expect(scroller.element.contains(edit().element)).toBe(false)
      expect(menu.element.lastElementChild).toBe(edit().element)
      expect(menu.element.style.maxHeight).toBe('340px')
    }
    finally {
      rect.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('改完直接按 Esc：Esc 沒被攔下，視窗關閉時存起來，焦點回到按鈕', async () => {
    gateway.saveProjectIntro.mockResolvedValue({ ok: true })
    const { trigger, edit } = await opened()
    await edit().trigger('click')
    await flushPromises()
    const input = document.querySelector<HTMLTextAreaElement>('[data-project="/ds"] textarea')!
    input.focus()
    input.value = '改過'
    input.dispatchEvent(new Event('input'))
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    input.dispatchEvent(esc)
    expect(esc.defaultPrevented).toBe(false)
    // jsdom does not close a modal <dialog> on Escape; browsers do
    document.querySelector('dialog')!.close()
    await flushPromises()
    expect(gateway.saveProjectIntro).toHaveBeenCalledWith('/ds', '改過')
    expect(document.querySelector('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger.element)
  })

  it('視窗不在輸入框的 form 裡，在裡面按 Enter 不會送出問題', async () => {
    const form = document.body.appendChild(document.createElement('form'))
    const wrapper = mount(AskProjectPicker, { attachTo: form })
    await wrapper.get('[data-test="scope"]').trigger('click')
    await wrapper.get('[data-test="edit-intros"]').trigger('click')
    await flushPromises()
    expect(document.querySelector('dialog')).not.toBeNull()
    expect(form.querySelector('dialog')).toBeNull()
    wrapper.unmount()
    form.remove()
  })
})
