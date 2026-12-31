// @vitest-environment jsdom
import type { VueWrapper } from '@vue/test-utils'
import type { EnvironmentDiagnostics, WorkflowFilesEntry } from '../api'
import type { SettingsTab } from '../stores/settings'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useSettingsStore } from '../stores/settings'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import SettingsModal from './SettingsModal.vue'

const gateway = vi.hoisted(() => ({
  getCliSettings: vi.fn(),
  getDiagnostics: vi.fn(),
  checkCliUpdate: vi.fn(),
  listWorkflowFiles: vi.fn(),
  updateWorkflowFiles: vi.fn(),
  applyCliPath: vi.fn(),
  openUrl: vi.fn(),
  checkAppUpdate: vi.fn(async () => ({ status: 'current' })),
  installAppUpdate: vi.fn(),
  checkAiTools: vi.fn(),
  loginAiTool: vi.fn(),
}))

vi.mock('../api', () => ({ gateway }))

const READY: EnvironmentDiagnostics = {
  configPath: '/config.json',
  projectPath: '/project',
  watching: true,
  appVersion: '0.0.0',
  canReveal: true,
}

// Settings modal 走 `<Teleport to="body">`：VTU 的 wrapper 只涵蓋掛載根，
// 遠端節點不在那棵子樹下，要查得用 document 直接找，並在每個案例結束後自己
// unmount——否則下個案例的節點會疊在 document.body 裡，選到的變成前一個案例的舊節點。
const mounted: VueWrapper[] = []

function openModal(diagnostics: EnvironmentDiagnostics | null, tab: SettingsTab = 'projects') {
  setActivePinia(createPinia())
  const store = useSettingsStore()
  store.isOpen = true
  store.diagnostics = diagnostics
  store.tab = tab
  const wrapper = mount(SettingsModal)
  mounted.push(wrapper)
  return { store, wrapper }
}

describe('settingsModal', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0))
      wrapper.unmount()
  })

  describe('焦點留在 modal 內（Tab 拉回）', () => {
    async function openedWithOutsideButton() {
      const outside = document.createElement('button')
      document.body.append(outside)
      const ctx = openModal(READY)
      // keydown 監聽在 isOpen 由關變開時才掛上，所以關了再開
      ctx.store.isOpen = false
      await nextTick()
      ctx.store.isOpen = true
      await nextTick()
      await nextTick()
      return { ...ctx, outside }
    }
    const focusables = () => [...document.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
    )].filter(el => el.getAttribute('tabindex') !== '-1' && !!el.closest('[role="dialog"], [aria-modal="true"]'))

    it('焦點在 modal 外時：Tab 拉回第一項、Shift+Tab 拉回最後一項', async () => {
      const { outside } = await openedWithOutsideButton()
      const items = focusables()
      expect(items.length).toBeGreaterThan(1)

      outside.focus()
      expect(document.activeElement).toBe(outside)
      const forward = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true })
      window.dispatchEvent(forward)
      expect(forward.defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(items[0])

      outside.focus()
      const backward = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true })
      window.dispatchEvent(backward)
      expect(backward.defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(items.at(-1))
      outside.remove()
    })
  })
})

describe('settings 的分類', () => {
  afterEach(() => {
    for (const wrapper of mounted.splice(0))
      wrapper.unmount()
  })

  const WORKING = { mode: 'auto', bin: 'openspec', version: '1.14.1', message: null } as const
  const BROKEN = { mode: 'auto', bin: null, version: null, message: 'not found' } as const

  const tabButton = (id: SettingsTab) => document.querySelector<HTMLButtonElement>(`#settings-tab-${id}`)!
  const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!
  const tabAlert = (id: SettingsTab = 'openspec') => tabButton(id).querySelector('.i-lucide-triangle-alert')
  const press = (target: EventTarget, key: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))

  it('上下方向鍵切換分類，焦點跟著走；左右鍵不切換', async () => {
    const { store } = openModal(READY, 'openspec')
    expect(dialog().querySelector('[role="tablist"]')!.getAttribute('aria-orientation')).toBe('vertical')
    tabButton('openspec').focus()

    press(tabButton('openspec'), 'ArrowDown')
    await flushPromises()
    expect(store.tab).toBe('projects')
    expect(document.activeElement).toBe(tabButton('projects'))
    expect(tabButton('projects').getAttribute('aria-selected')).toBe('true')
    expect(tabButton('openspec').getAttribute('tabindex')).toBe('-1')

    for (const key of ['ArrowLeft', 'ArrowRight']) {
      press(tabButton('projects'), key)
      await flushPromises()
      expect(store.tab).toBe('projects')
    }

    press(tabButton('projects'), 'ArrowUp')
    await flushPromises()
    expect(store.tab).toBe('openspec')
    expect(document.activeElement).toBe(tabButton('openspec'))
  })

  it('左邊依序四個分類，各有圖示與 title，右邊最上面寫出分類名稱', async () => {
    openModal(READY, 'openspec')
    const tabs = [...dialog().querySelectorAll<HTMLElement>('[role="tab"]')]
    const names = ['openspec', 'Projects', 'AI tools', 'About']
    expect(tabs.map(tab => tab.textContent!.trim())).toEqual(names)
    expect(tabs.map(tab => tab.title)).toEqual(names)
    expect(tabs.map(tab => tab.querySelector('[data-tab-icon]')!.className.match(/i-lucide-[a-z-]+/)![0]))
      .toEqual(['i-lucide-terminal', 'i-lucide-folder', 'i-lucide-sparkles', 'i-lucide-info'])
    expect(dialog().querySelector('h3')!.textContent!.trim()).toBe('openspec')

    tabButton('about').click()
    await nextTick()
    expect(dialog().querySelector('h3')!.textContent!.trim()).toBe('About')
  })

  async function layouts() {
    const css = await generate(classesIn(dialog()))
    const media = /@media \(max-width:\s*(\d+)px\)\s*\{([\s\S]*?)\n\}/g
    const blocks = [...css.matchAll(media)]
    const base = css.replace(media, '')
    return (width: number) => (el: Element) =>
      resolve(base + blocks.filter(block => width <= Number(block[1])).map(block => block[2]).join('\n'), el)
  }

  it.each([
    [688, true],
    [689, false],
  ])('視窗寬 %ipx 時左邊只留圖示：%s', async (width, iconsOnly) => {
    const { store } = openModal(READY, 'openspec')
    store.settings = { ...BROKEN }
    await nextTick()
    const style = (await layouts())(width)
    const columns = style(dialog())['grid-template-columns']

    expect(columns).toContain(iconsOnly ? '54px' : '184px')
    for (const tab of dialog().querySelectorAll<HTMLElement>('[role="tab"]')) {
      const name = tab.querySelector('[data-tab-icon] + span')!
      expect(style(name).position === 'absolute' && style(name).width === '1px').toBe(iconsOnly)
      expect(style(name).display).not.toBe('none')
      expect(tab.title).toBe(name.textContent!.trim())
    }
    expect(style(tabAlert()!).display).not.toBe('none')
    expect(style(tabAlert()!).width).not.toBe('1px')
    expect(tabButton('openspec').textContent).toContain('needs attention')
  })

  it('換分類時視窗高度與左邊寬度不變，選中的分類是 settings-selected 的底色', async () => {
    gateway.checkAiTools.mockReturnValue(new Promise(() => {}))
    openModal(READY, 'openspec')
    for (const id of ['openspec', 'projects', 'ai-tools', 'about'] as const) {
      tabButton(id).click()
      await nextTick()
      const style = (await layouts())(1280)
      expect(style(dialog()).height).toBe('520px')
      expect(style(dialog())['max-height']).toBe('88%')
      expect(style(dialog())['grid-template-columns']).toContain('184px')
      expect(style(tabButton(id))['background-color']).toContain('--sr-settings-selected')
    }
  })

  it.each(['metaKey', 'ctrlKey', 'altKey', 'shiftKey'])('按著 %s 的上下鍵不切換分類', async (modifier) => {
    const { store } = openModal(READY, 'projects')
    for (const key of ['ArrowUp', 'ArrowDown']) {
      tabButton('projects').dispatchEvent(new KeyboardEvent('keydown', { key, [modifier]: true, bubbles: true, cancelable: true }))
      await flushPromises()
      expect(store.tab).toBe('projects')
    }
  })

  it('兩種問題同時發生：openspec 與 About 都有警示，其他兩類沒有', async () => {
    const { store } = openModal({ ...READY, watching: false }, 'projects')
    store.settings = { ...BROKEN }
    await nextTick()

    for (const id of ['openspec', 'about'] as const) {
      expect(tabAlert(id)).not.toBeNull()
      expect(tabButton(id).textContent).toContain('needs attention')
    }
    for (const id of ['projects', 'ai-tools'] as const) {
      expect(tabAlert(id)).toBeNull()
      expect(tabButton(id).textContent).not.toContain('needs attention')
    }
  })

  it('結果還沒取得：四個分類都沒有警示', () => {
    openModal(null, 'openspec')
    const list = dialog().querySelector('[role="tablist"]')!
    expect(list.querySelector('.i-lucide-triangle-alert')).toBeNull()
    expect(list.textContent).not.toContain('needs attention')
  })

  it('projects 沒有路徑、偵測模式與診斷資訊', () => {
    const { store } = openModal(READY)
    store.settings = { ...WORKING }
    expect(document.querySelector('input')).toBeNull()
    expect(document.querySelector('[data-testid="environment"]')).toBeNull()
    expect(dialog().textContent).not.toMatch(/Auto-detect|Detect again|Live refresh|Config file/)
  })

  it('換頁再回來，輸入中的路徑仍在', async () => {
    const { store } = openModal(READY, 'openspec')
    store.editPath()
    await nextTick()
    const input = () => document.querySelector<HTMLInputElement>('input[type="text"]')
    input()!.value = '/opt/openspec'
    input()!.dispatchEvent(new Event('input'))

    tabButton('projects').click()
    await nextTick()
    expect(input()).toBeNull()
    tabButton('openspec').click()
    await nextTick()
    expect(input()!.value).toBe('/opt/openspec')
  })

  it('改路徑時右邊標題寫 Location、左邊仍選著 openspec；換分類再回來仍是這一頁，Esc 關閉整個 Settings', async () => {
    const { store } = openModal(READY, 'openspec')
    store.isOpen = false
    await nextTick()
    store.isOpen = true
    store.settings = { ...WORKING }
    await flushPromises()
    const title = () => dialog().querySelector('h3')!.textContent!.trim()

    dialog().querySelector<HTMLButtonElement>('[data-action="change"]')!.click()
    await nextTick()
    expect(title()).toBe('Location')
    expect(tabButton('openspec').getAttribute('aria-selected')).toBe('true')

    tabButton('about').click()
    await nextTick()
    expect(title()).toBe('About')
    tabButton('openspec').click()
    await nextTick()
    expect(title()).toBe('Location')
    const input = dialog().querySelector<HTMLInputElement>('input[type="text"]')!
    expect(dialog().querySelector('[data-testid="openspec-version"]')).toBeNull()

    press(input, 'Escape')
    expect(store.isOpen).toBe(false)
  })

  it('沒有任何動作按鈕時 Tab 仍留在視窗內', async () => {
    const { store } = openModal(READY)
    store.isOpen = false
    await nextTick()
    store.isOpen = true
    await flushPromises()

    const close = dialog().querySelector<HTMLElement>('[aria-label="Close settings"]')!
    close.focus()
    press(close, 'Tab')
    expect(document.activeElement).toBe(tabButton('projects'))
  })

  it('焦點在升級指令的複製按鈕：按 Esc 關閉整個 Settings', async () => {
    const { store } = openModal(READY, 'openspec')
    store.isOpen = false
    await nextTick()
    store.isOpen = true
    store.settings = { ...WORKING }
    store.updateCheck = { status: 'available', latest: '1.15.0', command: 'pnpm add -g openspec' }
    await flushPromises()
    const copy = dialog().querySelector<HTMLButtonElement>('[aria-label="Copy openspec upgrade command"]')!
    copy.focus()
    press(copy, 'Escape')
    expect(store.isOpen).toBe(false)
  })

  it('分類清單沒有 data-tauri-drag-region', () => {
    openModal(READY)
    expect(dialog().querySelector('[data-tauri-drag-region]')).toBeNull()
  })

  it.each([
    ['openspec', ['openspec-version', 'openspec-location', 'cli-status']],
    ['projects', ['workflow-files']],
    ['ai-tools', ['ai-tools']],
    ['about', ['app-update', 'environment']],
  ] as const)('%s 分類只放自己的內容', async (tab, ids) => {
    gateway.checkAiTools.mockReturnValue(new Promise(() => {}))
    const { store } = openModal(READY, tab)
    store.settings = { ...WORKING }
    await nextTick()
    const found = [...dialog().querySelectorAll<HTMLElement>('[role="tabpanel"] [data-testid]')]
      .map(el => el.dataset.testid!)
      .filter(id => !id.startsWith('ai-tool-'))
    expect(found).toEqual(ids)
  })

  it('從打開起的第一眼：openspec 選中，右邊依序 Version、Location、Status，沒有流程檔與診斷資訊', async () => {
    gateway.getCliSettings.mockResolvedValue({ mode: 'auto', bin: '/opt/bin/openspec', version: '2.2.0', message: null })
    gateway.getDiagnostics.mockResolvedValue(READY)
    gateway.checkCliUpdate.mockResolvedValue({ status: 'available', latest: '2.4.2', command: 'pnpm add -g openspec' })
    gateway.listWorkflowFiles.mockResolvedValue({ ok: true, entries: [] })
    setActivePinia(createPinia())
    mounted.push(mount(SettingsModal))

    await useSettingsStore().open()
    await flushPromises()

    expect(tabButton('openspec').getAttribute('aria-selected')).toBe('true')
    const text = dialog().querySelector('[role="tabpanel"]')!.textContent!
    const positions = ['Version', '2.4.2 available', '2.2.0', 'To upgrade openspec, run this in your terminal:', 'pnpm add -g openspec', 'Location', '/opt/bin/openspec', 'Change', 'Status', 'Working']
      .map(line => text.indexOf(line))
    expect(positions.every(position => position >= 0)).toBe(true)
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
    expect(text).not.toMatch(/Workflow files|Live refresh|Config file/)
  })

  it('只有目前分類有底色，aria 指向同一個內容區', async () => {
    openModal(READY, 'openspec')
    const ids = ['openspec', 'projects', 'ai-tools', 'about'] as const
    const expectCurrent = (current: SettingsTab) => {
      for (const id of ids) {
        const own = id === current
        expect(tabButton(id).getAttribute('aria-selected')).toBe(String(own))
        expect(tabButton(id).classList.contains('bg-settings-selected')).toBe(own)
        expect(tabButton(id).getAttribute('tabindex')).toBe(own ? '0' : '-1')
      }
    }
    expectCurrent('openspec')

    tabButton('projects').click()
    await nextTick()
    expectCurrent('projects')
    const panel = dialog().querySelector('[role="tabpanel"]')!
    expect(tabButton('projects').getAttribute('aria-controls')).toBe(panel.id)
    expect(panel.getAttribute('aria-labelledby')).toBe(tabButton('projects').id)
  })

  it('兩端再往外按方向鍵不動，帶修飾鍵的方向鍵不切換', async () => {
    const { store } = openModal(READY, 'openspec')
    press(tabButton('openspec'), 'ArrowUp')
    await flushPromises()
    expect(store.tab).toBe('openspec')

    tabButton('openspec').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', metaKey: true, bubbles: true }))
    await flushPromises()
    expect(store.tab).toBe('openspec')

    gateway.checkAiTools.mockReturnValue(new Promise(() => {}))
    for (const id of ['openspec', 'projects', 'ai-tools', 'about'] as const) {
      press(tabButton(id), 'ArrowDown')
      await flushPromises()
    }
    expect(store.tab).toBe('about')
    expect(document.activeElement).toBe(tabButton('about'))
  })

  it('換分類後內容區從頂端開始', async () => {
    openModal(READY)
    const panel = dialog().querySelector<HTMLElement>('[role="tabpanel"]')!
    for (const id of ['openspec', 'projects'] as const) {
      panel.scrollTop = 120
      tabButton(id).click()
      await nextTick()
      expect(panel.scrollTop).toBe(0)
    }
  })

  it('更新流程檔途中換頁再回來，仍顯示更新中，完成後換頁回來仍是結果', async () => {
    const entry = { path: '/repos/ds', status: 'behind', version: '1.13.1' } as WorkflowFilesEntry
    let finish!: (value: unknown) => void
    gateway.updateWorkflowFiles.mockReturnValue(new Promise(resolve => finish = resolve))
    gateway.listWorkflowFiles.mockResolvedValue({ ok: true, entries: [{ ...entry, status: 'current', version: '1.14.1' }] })
    const { store } = openModal(READY)
    store.settings = { ...WORKING }
    store.workflowFiles = [entry]
    store.workflowOthersOpen = true
    await nextTick()

    const list = () => dialog().querySelector<HTMLElement>('[data-testid="workflow-files"]')!
    const busy = () => list().querySelector('[aria-busy="true"]')
    const leaveAndReturn = async () => {
      tabButton('openspec').click()
      await nextTick()
      expect(dialog().querySelector('[data-testid="workflow-files"]')).toBeNull()
      tabButton('projects').click()
      await nextTick()
    }

    const update = [...list().querySelectorAll('button')].find(button => button.textContent!.trim() === 'Update')!
    update.click()
    await nextTick()
    await leaveAndReturn()
    expect(busy()).not.toBeNull()

    tabButton('openspec').click()
    await nextTick()
    finish({ ok: true })
    await flushPromises()
    tabButton('projects').click()
    await nextTick()
    expect(busy()).toBeNull()
    expect(list().textContent).toContain('1.14.1')
    expect(list().textContent).not.toContain('1.13.1')
  })

  it('手動路徑還沒套用就換分類再回來，仍顯示生效中執行檔的檢查結果', async () => {
    const { store } = openModal(READY, 'openspec')
    store.settings = { ...WORKING }
    store.updateCheck = { status: 'available', latest: '1.15.0' }
    store.editPath()
    store.setDraft('/opt/openspec')

    tabButton('projects').click()
    await nextTick()
    tabButton('openspec').click()
    await nextTick()
    store.cancelEditPath()
    await nextTick()
    expect(dialog().querySelector('[data-testid="openspec-version"]')!.textContent).toContain('1.15.0')
  })

  it.each(['openspec', 'projects', 'about'] as const)('%s 分類：Tab 在第一項與最後一項之間繞回', async (tab) => {
    const { store } = openModal(READY, tab)
    store.isOpen = false
    await nextTick()
    store.isOpen = true
    await flushPromises()

    const first = tabButton(tab)
    const last = dialog().querySelector<HTMLElement>({
      openspec: '[data-action="change"]',
      projects: '[aria-label="Close settings"]',
      about: '[aria-label="Show config file in its folder"]',
    }[tab])!

    last.focus()
    press(last, 'Tab')
    expect(document.activeElement).toBe(first)

    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(last)
  })

  it('打開後才得知跑不動：仍停在 Projects，openspec 分類出現警示', async () => {
    const { store } = openModal(READY, 'projects')
    expect(tabAlert()).toBeNull()

    store.settings = { ...BROKEN }
    await nextTick()
    expect(store.tab).toBe('projects')
    expect(tabButton('projects').getAttribute('aria-selected')).toBe('true')
    expect(dialog().querySelector('[data-testid="workflow-files"]')).not.toBeNull()
    expect(tabAlert()).not.toBeNull()
  })

  it('結果還沒取得：分類與 Live refresh 都沒有警示圖示', () => {
    openModal(null, 'about')
    expect(tabAlert()).toBeNull()
    expect(document.querySelector('[data-testid="environment"] .i-lucide-triangle-alert')).toBeNull()
  })

  it('有專案且已接上：沒有任何警示圖示', () => {
    const { store } = openModal(READY, 'about')
    store.settings = { ...WORKING }
    expect(tabAlert()).toBeNull()
    expect(document.querySelector('[data-testid="environment"] .i-lucide-triangle-alert')).toBeNull()
  })

  it('輸入的路徑驗證失敗而原本的仍可用：就地顯示原因，分類沒有警示圖示', async () => {
    gateway.applyCliPath.mockResolvedValue({ ok: false, message: 'spawn /nope ENOENT' })
    const { store } = openModal(READY, 'openspec')
    store.settings = { ...WORKING }
    store.editPath()
    store.setDraft('/nope')

    await store.apply()
    await nextTick()
    expect(dialog().querySelector('[data-testid="openspec-location"]')!.textContent).toContain('spawn /nope ENOENT')
    expect(tabAlert()).toBeNull()
  })

  it('跑不動：openspec 分類有警示圖示與輔助文字', async () => {
    const { store } = openModal(READY)
    store.settings = { ...BROKEN }
    await nextTick()
    expect(tabAlert()).not.toBeNull()
    expect(tabButton('openspec').textContent).toContain('needs attention')
  })

  it('有專案但沒接上：只有 About 分類與 Live refresh 有警示圖示', async () => {
    const { store } = openModal({ ...READY, watching: false }, 'openspec')
    store.settings = { ...WORKING }
    await nextTick()
    expect(tabAlert('about')).not.toBeNull()
    expect(tabAlert('openspec')).toBeNull()
    expect(tabButton('about').textContent).toContain('needs attention')

    tabButton('about').click()
    await nextTick()
    const row = document.querySelector('[data-testid="environment"] .min-h-\\[60px\\]')!
    expect(row.textContent).toContain('Not connected')
    expect(row.querySelector('.i-lucide-triangle-alert')).not.toBeNull()
  })

  it('沒有專案：沒接上也沒有警示圖示', () => {
    openModal({ ...READY, projectPath: null, watching: false }, 'about')
    expect(dialog().querySelector('[role="tablist"] .i-lucide-triangle-alert')).toBeNull()
    expect(dialog().querySelector('[role="tablist"]')!.textContent).not.toContain('needs attention')
    expect(document.querySelector('[data-testid="environment"] .i-lucide-triangle-alert')).toBeNull()
  })

  it('修好後警示圖示消失，仍停在 openspec', async () => {
    const { store } = openModal(READY, 'openspec')
    store.settings = { ...BROKEN }
    await nextTick()
    expect(tabAlert()).not.toBeNull()

    store.settings = { ...WORKING }
    await nextTick()
    expect(tabAlert()).toBeNull()
    expect(store.tab).toBe('openspec')
  })
})

describe('settings 的 AI tools 分類', () => {
  const OUT = { state: 'logged-out' }
  const IN = { state: 'logged-in' }

  beforeEach(() => {
    gateway.checkAiTools.mockReset().mockResolvedValue({ ok: true, statuses: { claude: IN, codex: OUT }, selected: 'claude' })
    gateway.loginAiTool.mockReset()
    gateway.getCliSettings.mockResolvedValue({ mode: 'auto', bin: 'openspec', version: '2.2.0', message: null })
    gateway.getDiagnostics.mockResolvedValue(READY)
    gateway.checkCliUpdate.mockResolvedValue({ status: 'current' })
    gateway.listWorkflowFiles.mockResolvedValue({ ok: true, entries: [] })
  })
  afterEach(() => {
    for (const wrapper of mounted.splice(0))
      wrapper.unmount()
  })

  const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!
  const tabButton = () => document.querySelector<HTMLButtonElement>('#settings-tab-ai-tools')!
  const checkAgain = () => [...dialog().querySelectorAll('button')].find(button => button.textContent!.trim() === 'Check again')!
  const row = (id: string) => dialog().querySelector<HTMLElement>(`[data-testid="ai-tool-${id}"]`)!
  const buttonIn = (id: string, text: string) => [...row(id).querySelectorAll('button')].find(button => button.textContent!.trim() === text)

  async function openSettings() {
    setActivePinia(createPinia())
    const store = useSettingsStore()
    mounted.push(mount(SettingsModal, { attachTo: document.body }))
    void store.open()
    await flushPromises()
    return store
  }

  async function goToAiTools() {
    tabButton().click()
    await flushPromises()
  }

  it('說明文字提到自己時寫 Specrun', async () => {
    await openSettings()
    await goToAiTools()
    const intro = dialog().querySelector('[data-testid="ai-tools"] p')!.textContent!.replace(/\s+/g, ' ').trim()
    expect(intro).toBe('Specrun uses the AI tool you pick here, with your own account. You log in on the tool\'s own page, so Specrun never sees your password or API key.')
  })

  it('打開 Settings 停在 openspec，分類依序四個；換到 AI tools 才檢查', async () => {
    const store = await openSettings()
    expect(store.tab).toBe('openspec')
    expect([...dialog().querySelectorAll('[role="tab"]')].map(tab => tab.textContent!.trim())).toEqual(['openspec', 'Projects', 'AI tools', 'About'])
    document.querySelector<HTMLButtonElement>('#settings-tab-openspec')!.click()
    await flushPromises()
    expect(gateway.checkAiTools).not.toHaveBeenCalled()

    await goToAiTools()
    expect(gateway.checkAiTools).toHaveBeenCalledTimes(1)
  })

  it('有兩家的狀態與 Check again，沒有版本更新、流程檔與路徑設定', async () => {
    await openSettings()
    await goToAiTools()
    expect(row('claude').textContent).toContain('Logged in')
    expect(row('codex').textContent).toContain('Not logged in')
    expect(checkAgain()).toBeDefined()
    expect(dialog().querySelector('[data-testid="app-update"], [data-testid="openspec-version"], [data-testid="workflow-files"], [data-testid="cli-status"], [data-testid="environment"]')).toBeNull()
  })

  it('都沒登入：分類按鈕沒有警示圖示', async () => {
    gateway.checkAiTools.mockResolvedValue({ ok: true, statuses: { claude: OUT, codex: OUT }, selected: null })
    await openSettings()
    await goToAiTools()
    expect(tabButton().textContent!.trim()).toBe('AI tools')
    expect(tabButton().querySelector('.i-lucide-triangle-alert')).toBeNull()
  })

  it('check again 檢查期間顯示進行中，再按不多檢查，焦點不會掉', async () => {
    await openSettings()
    await goToAiTools()
    let finish!: (value: unknown) => void
    gateway.checkAiTools.mockReturnValue(new Promise(resolve => finish = resolve))
    checkAgain().focus()
    checkAgain().click()
    await nextTick()
    expect(checkAgain().getAttribute('aria-busy')).toBe('true')
    expect(checkAgain().querySelector('.animate-spin')).not.toBeNull()
    expect(checkAgain().disabled).toBe(false)
    expect(row('claude').textContent).toContain('Logged in')
    checkAgain().click()
    expect(gateway.checkAiTools).toHaveBeenCalledTimes(2)

    finish({ ok: true, statuses: { claude: IN, codex: IN }, selected: 'claude' })
    await flushPromises()
    expect(checkAgain().getAttribute('aria-busy')).toBe('false')
    expect(document.activeElement).toBe(checkAgain())
  })

  it('等待登入時關掉再打開：仍在等待；完成後寫 Logged in，圓點在這個工具', async () => {
    const store = await openSettings()
    await goToAiTools()
    let finish!: (value: unknown) => void
    gateway.loginAiTool.mockReturnValue(new Promise(resolve => finish = resolve))
    buttonIn('codex', 'Log in')!.click()
    await nextTick()

    store.close()
    await flushPromises()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    void store.open()
    await flushPromises()
    expect(store.tab).toBe('openspec')
    await goToAiTools()
    expect(buttonIn('codex', 'Waiting for browser…')).toBeDefined()

    store.close()
    await flushPromises()
    finish({ kind: 'logged-in', statuses: { claude: IN, codex: IN } })
    gateway.checkAiTools.mockReturnValue(new Promise(() => {}))
    await flushPromises()
    void store.open()
    await flushPromises()
    await goToAiTools()
    expect(row('codex').textContent).toContain('OpenAI: Logged in')
    expect(row('codex').querySelector('input')!.checked).toBe(true)
  })

  it('等待登入時換到別的分類：登入不中斷，換回來看得到結果', async () => {
    await openSettings()
    await goToAiTools()
    let finish!: (value: unknown) => void
    gateway.loginAiTool.mockReturnValue(new Promise(resolve => finish = resolve))
    buttonIn('codex', 'Log in')!.click()
    await nextTick()

    document.querySelector<HTMLButtonElement>('#settings-tab-projects')!.click()
    await flushPromises()
    await goToAiTools()
    expect(buttonIn('codex', 'Waiting for browser…')).toBeDefined()

    document.querySelector<HTMLButtonElement>('#settings-tab-projects')!.click()
    await flushPromises()
    finish({ kind: 'logged-in', statuses: { claude: IN, codex: IN } })
    gateway.checkAiTools.mockReturnValue(new Promise(() => {}))
    await flushPromises()
    await goToAiTools()
    expect(row('codex').textContent).toContain('OpenAI: Logged in')
    expect(row('codex').querySelector('input')!.checked).toBe(true)
  })

  it('目前分類是 AI tools 時，內容區指向它', async () => {
    await openSettings()
    await goToAiTools()
    expect(tabButton().getAttribute('aria-selected')).toBe('true')
    expect(tabButton().classList.contains('bg-settings-selected')).toBe(true)
    expect(dialog().querySelector('[role="tabpanel"]')!.getAttribute('aria-labelledby')).toBe(tabButton().id)
  })

  it('在 AI tools 按 Tab，焦點在最後一顆與第一顆之間繞回', async () => {
    await openSettings()
    await goToAiTools()
    const first = tabButton()
    const tab = (from: HTMLElement, shiftKey = false) => {
      from.focus()
      from.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true }))
      return document.activeElement
    }
    const last = buttonIn('codex', 'Log in')!
    expect(tab(last)).toBe(first)
    expect(tab(first, true)).toBe(last)
  })
})
