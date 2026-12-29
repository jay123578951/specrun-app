// @vitest-environment jsdom
import type { SpecListResult } from '../api'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { useSpecsStore } from '../stores/specs'
import { useViewStore } from '../stores/view'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import SpecsView from './SpecsView.vue'

const gateway = vi.hoisted(() => ({ listSpecs: vi.fn(), getSpecContent: vi.fn() }))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)
beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  gateway.getSpecContent.mockResolvedValue({ ok: true, content: '' })
})
afterEach(() => document.body.replaceChildren())

const specs = [{ id: 'change-list', requirementCount: 15 }, { id: 'brand-mark', requirementCount: 1 }, { id: 'app-shell', requirementCount: 3 }]

async function view(result: unknown = { ok: true, targetPath: '/p', specs }) {
  const projects = useProjectsStore()
  projects.loaded = true
  projects.currentPath = '/p'
  projects.projects = [{ path: '/p', name: 'p', current: true, temporary: false, badge: null }]
  gateway.listSpecs.mockResolvedValue(result as SpecListResult)
  useViewStore().currentView = 'specs'
  const wrapper = mount(SpecsView, { attachTo: document.body })
  await flushPromises()
  return wrapper
}

const words = (text: string) => text.replace(/\s+/g, ' ').trim()

async function visibleText(root: Element): Promise<string> {
  const css = await generate(classesIn(document.body))
  const copy = root.cloneNode(true) as Element
  const originals = [...root.querySelectorAll('*')]
  const copies = [...copy.querySelectorAll('*')]
  originals.forEach((el, i) => {
    if (resolve(css, el).display === 'none')
      copies[i]!.remove()
  })
  return words(copy.textContent!)
}

describe('specsView 清單', () => {
  it('每一筆是名稱與 requirement 數、沒有圖示，順序照引擎；頁名後面是總數', async () => {
    const wrapper = await view()
    const rows = wrapper.findAll('article')
    expect(rows.map(row => words(row.text()))).toEqual(['change-list15 requirements', 'brand-mark1 requirement', 'app-shell3 requirements'])
    for (const row of rows) {
      expect(row.find('svg').exists()).toBe(false)
      expect(row.find('p').exists()).toBe(false)
    }
    expect(words(wrapper.get('header').text())).toMatch(/^Specs ?3$/)
  })

  it('清單變窄時每一筆的數量只留數字', async () => {
    const wrapper = await view()
    wrapper.get('main').element.setAttribute('data-narrow', '')
    const rows = wrapper.findAll('article')
    const shown = await Promise.all(rows.map(row => visibleText(row.element)))
    expect(shown).toEqual(['change-list15', 'brand-mark1', 'app-shell3'])
  })

  it('讀取失敗時頁名後面不報總數', async () => {
    const wrapper = await view({ ok: false, targetPath: '/p', error: { kind: 'call-failed', message: 'x' } })
    expect(wrapper.get('header').text()).toBe('Specs')
    expect(wrapper.text()).toContain('Could not load specs')
  })

  it.each([
    ['not-openspec-project', 'Specrun found no openspec/ directory at this path.'],
    ['cli-unavailable', 'Specrun could not run the openspec command.'],
  ])('%s：說明裡的 App 名是 Specrun', async (kind, sentence) => {
    const wrapper = await view({ ok: false, targetPath: '/p', error: { kind, message: 'x' } })
    expect(words(wrapper.text())).toContain(sentence)
  })

  it('openspec 跑不動：Open settings 指定停在 Connection', async () => {
    const open = vi.spyOn(useSettingsStore(), 'open').mockResolvedValue()
    const wrapper = await view({ ok: false, targetPath: '/p', error: { kind: 'cli-unavailable', message: 'x' } })
    await wrapper.findAll('button').find(button => button.text() === 'Open settings')!.trigger('click')
    expect(open).toHaveBeenCalledExactlyOnceWith('connection')
  })

  it('點一筆打開、該筆標為目前，再點一次收合', async () => {
    const wrapper = await view()
    const row = wrapper.get('article')
    await row.trigger('click')
    expect(useSpecsStore().openId).toBe('change-list')
    expect(row.attributes('aria-current')).toBe('true')
    await row.trigger('click')
    expect(useSpecsStore().openId).toBeNull()
    expect(row.attributes('aria-current')).toBeUndefined()
  })

  it('刷新期間清單留在原地，只有 Refresh 在轉', async () => {
    const wrapper = await view()
    gateway.listSpecs.mockReturnValue(new Promise(() => {}))
    await wrapper.get('button[aria-label="Refresh"]').trigger('click')
    expect(wrapper.get('button[aria-label="Refresh"]').attributes('aria-busy')).toBe('true')
    expect(wrapper.findAll('article')).toHaveLength(3)
    expect(wrapper.find('[data-skeleton-row]').exists()).toBe(false)
  })
})
