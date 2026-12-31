// @vitest-environment jsdom
import type { VueWrapper } from '@vue/test-utils'
import type { EnvironmentDiagnostics } from '../api'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useAppUpdateStore } from '../stores/app-update'
import { useChangesStore } from '../stores/changes'
import { useSettingsStore } from '../stores/settings'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import AppUpdateCard from './AppUpdateCard.vue'
import SettingsModal from './SettingsModal.vue'

const gateway = vi.hoisted(() => ({
  getCliSettings: vi.fn(),
  getDiagnostics: vi.fn(),
  checkCliUpdate: vi.fn(),
  listWorkflowFiles: vi.fn(),
  openUrl: vi.fn(),
  checkAppUpdate: vi.fn(async () => ({ status: 'current' })),
  installAppUpdate: vi.fn(),
}))

vi.mock('../api', () => ({ gateway }))

const CONFIG_LABEL = 'Show config file in its folder'
const PROJECT_LABEL = 'Open current project folder'

const READY: EnvironmentDiagnostics = {
  configPath: '/config.json',
  projectPath: '/project',
  watching: true,
  appVersion: '0.0.0',
  canReveal: true,
}

const mounted: VueWrapper[] = []

function openModal(diagnostics: EnvironmentDiagnostics | null) {
  setActivePinia(createPinia())
  const store = useSettingsStore()
  store.isOpen = true
  store.diagnostics = diagnostics
  store.tab = 'about'
  mounted.push(mount(SettingsModal, { attachTo: document.body }))
  return { store }
}

function squash(el: Element): string {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const words: string[] = []
  while (walker.nextNode())
    words.push(walker.currentNode.textContent!)
  return words.join(' ').replace(/\s+/g, ' ').trim()
}
const environment = () => document.querySelector<HTMLElement>('[data-testid="environment"]')!

function hint(label: string) {
  const button = document.querySelector<HTMLElement>(`[aria-label="${label}"]`)
  if (!button)
    throw new Error(`not found: ${label}`)
  return { disabled: button.getAttribute('aria-disabled'), title: button.getAttribute('title') }
}

describe('settings 的唯讀診斷資訊', () => {
  afterEach(() => {
    for (const wrapper of mounted.splice(0))
      wrapper.unmount()
  })

  it('診斷還沒回來：兩個動作皆禁用，說明表明還在確認', () => {
    openModal(null)

    const config = hint(CONFIG_LABEL)
    const project = hint(PROJECT_LABEL)
    expect(config.disabled).toBe('true')
    expect(project.disabled).toBe('true')
    expect(config.title).toBe('Checking whether this app can show a file in its folder.')
    expect(project.title).toBe(config.title)
  })

  it('這個平台辦不到：動作禁用，說明表明平台不支援', () => {
    openModal({ ...READY, canReveal: false })

    const config = hint(CONFIG_LABEL)
    expect(config.disabled).toBe('true')
    expect(config.title).toBe('Showing a file in its folder is not available on this platform.')
  })

  it('路徑很長時，Current project 與 Config file 的名稱各自有最小寬度', async () => {
    const long = `/opt/${'very-long-folder/'.repeat(12)}`
    openModal({ ...READY, projectPath: `${long}project`, configPath: `${long}config.json` })
    const css = (await generate(classesIn(environment()))).replace(/@media[^{]*\{[\s\S]*?\n\}/g, '')

    for (const label of ['Current project', 'Config file']) {
      const name = [...environment().querySelectorAll('p')].find(p => p.textContent!.trim() === label)!
      expect(resolve(css, name.parentElement!)['min-width'], label).toBe('min-content')
    }
  })

  it('能力可用但該項沒有路徑：動作禁用，說明表明這一項沒有可開的路徑', () => {
    openModal({ ...READY, projectPath: null })

    const project = hint(PROJECT_LABEL)
    expect(project.disabled).toBe('true')
    expect(project.title).toBe('There is no path to show for this item yet.')
  })

  it('桌面視窗形態下可用：兩個動作皆不呈現為禁用', () => {
    openModal(READY)

    const config = hint(CONFIG_LABEL)
    const project = hint(PROJECT_LABEL)
    expect(config.disabled).toBe('false')
    expect(project.disabled).toBe('false')
    expect(config.title).toBe('Show in Finder')
    expect(project.title).toBe('Open in Finder')
  })

  it('兩列的動作說明分得出來：title 與 aria-label 兩者皆彼此不同（design D6）', () => {
    openModal(READY)

    const config = document.querySelector<HTMLElement>(`[aria-label="${CONFIG_LABEL}"]`)!
    const project = document.querySelector<HTMLElement>(`[aria-label="${PROJECT_LABEL}"]`)!

    expect(config.getAttribute('aria-label')).not.toBe(project.getAttribute('aria-label'))
    expect(config.getAttribute('title')).not.toBe(project.getAttribute('title'))
    expect(config.getAttribute('title')).toBe('Show in Finder')
    expect(project.getAttribute('title')).toBe('Open in Finder')
  })

  it('按下設定檔那一列呼叫 reveal 帶入設定檔路徑，不是專案路徑——目標與型別標示不能對錯行', async () => {
    const { store } = openModal(READY)
    const revealSpy = vi.spyOn(store, 'reveal').mockResolvedValue()

    document.querySelector<HTMLButtonElement>(`[aria-label="${CONFIG_LABEL}"]`)!.click()

    expect(revealSpy).toHaveBeenCalledWith(READY.configPath)
    expect(revealSpy).not.toHaveBeenCalledWith(READY.projectPath)
  })

  it('按下目前專案那一列呼叫 reveal 帶入專案路徑，不是設定檔路徑——目標與型別標示不能對錯行', async () => {
    const { store } = openModal(READY)
    const revealSpy = vi.spyOn(store, 'reveal').mockResolvedValue()

    document.querySelector<HTMLButtonElement>(`[aria-label="${PROJECT_LABEL}"]`)!.click()

    expect(revealSpy).toHaveBeenCalledWith(READY.projectPath)
    expect(revealSpy).not.toHaveBeenCalledWith(READY.configPath)
  })

  it('禁用的開啟位置動作仍可被鍵盤聚焦——不是原生 disabled，MUST NOT 被踢出 tab 序列', () => {
    openModal(null)

    const button = document.querySelector<HTMLButtonElement>(`[aria-label="${CONFIG_LABEL}"]`)
    expect(button).not.toBeNull()
    expect(button!.disabled).toBe(false)
    expect(button!.hasAttribute('disabled')).toBe(false)
    // aria-disabled 是「看起來禁用」，原生 disabled 才會真的擋掉鍵盤聚焦；兩者不能混用
    expect(button!.getAttribute('aria-disabled')).toBe('true')
  })

  it('禁用原因同時掛在 aria-describedby 指向的說明上，不只在 title——輔助技術讀得到，不只指標停留能看到', () => {
    openModal(null)

    const button = document.querySelector<HTMLButtonElement>(`[aria-label="${CONFIG_LABEL}"]`)!
    const describedById = button.getAttribute('aria-describedby')
    expect(describedById).toBeTruthy()

    const description = document.getElementById(describedById!)
    expect(description).not.toBeNull()
    expect(description!.textContent).toBe('Checking whether this app can show a file in its folder.')
    expect(description!.textContent).toBe(button.getAttribute('title'))
  })

  it('可用時不掛 aria-describedby——沒有禁用原因可講，不留一個指向空說明的殘留關聯', () => {
    openModal(READY)

    const button = document.querySelector<HTMLButtonElement>(`[aria-label="${CONFIG_LABEL}"]`)!
    expect(button.hasAttribute('aria-describedby')).toBe(false)
  })

  it('開啟位置的禁用說明不佔用診斷區的條列，仍是三項', () => {
    openModal({ ...READY, canReveal: false })

    expect([...environment().querySelectorAll('p.truncate')].map(squash)).toEqual(['Live refresh', 'Current project', 'Config file'])
  })

  it('三種禁用成因的說明彼此不同，且不再有第四種措辭', () => {
    // 三種成因逐一掛載、讀完立刻 unmount 再換下一個——否則三個 modal 疊在
    // document.body 裡，querySelector 只會挑到最早那個的節點
    openModal(null)
    const checking = hint(CONFIG_LABEL).title
    mounted.pop()!.unmount()

    openModal({ ...READY, canReveal: false })
    const unsupported = hint(CONFIG_LABEL).title
    mounted.pop()!.unmount()

    openModal({ ...READY, projectPath: null })
    const noPath = hint(PROJECT_LABEL).title
    mounted.pop()!.unmount()

    const reasons = [checking, unsupported, noPath]
    expect(new Set(reasons).size).toBe(3)
    for (const reason of reasons) {
      expect(reason).toBeDefined()
      expect(reason).not.toContain('desktop app yet')
    }
  })
  it('即時刷新：說明作用；沒接上且有目前專案時附警示圖示，沒有目前專案時不附', async () => {
    const { store } = openModal({ ...READY, watching: false })
    const live = () => environment().querySelector('.min-h-\\[60px\\]')!
    expect(squash(live())).toBe('Live refresh Updates the screen when project files change Not connected')
    expect(live().querySelector('.i-lucide-triangle-alert')).not.toBeNull()

    store.diagnostics = { ...READY, projectPath: null, watching: false }
    await nextTick()
    expect(squash(live())).toContain('Not connected')
    expect(live().querySelector('.i-lucide-triangle-alert')).toBeNull()

    store.diagnostics = null
    await nextTick()
    expect(squash(live())).toBe('Live refresh Updates the screen when project files change —')
  })

  it('即時刷新已接上：寫 Connected，沒有警示圖示', () => {
    openModal(READY)
    const live = environment().querySelector('.min-h-\\[60px\\]')!
    expect(squash(live)).toBe('Live refresh Updates the screen when project files change Connected')
    expect(live.querySelector('.i-lucide-triangle-alert')).toBeNull()
  })

  it.each([
    ['診斷還沒回來', null],
    ['平台不支援', { ...READY, canReveal: false }],
    ['沒有路徑', { ...READY, projectPath: null }],
  ])('按不了的開啟按鈕（%s）按下去不呼叫 reveal', (_, diagnostics) => {
    const { store } = openModal(diagnostics)
    const reveal = vi.spyOn(store, 'reveal').mockResolvedValue()
    document.querySelector<HTMLButtonElement>(`[aria-label="${PROJECT_LABEL}"]`)!.click()
    expect(reveal).not.toHaveBeenCalled()
  })

  it('沒有目前專案：明確寫出，按鈕看得到、按不了', () => {
    openModal({ ...READY, projectPath: null })
    expect(squash(environment())).toContain('Current project No project selected')
    expect(hint(PROJECT_LABEL).disabled).toBe('true')
  })

  it('路徑用短的寫法，停上去與輔助工具拿到完整的', () => {
    const configPath = '/Users/demo/Library/Application Support/specrun-app/config.json'
    openModal({ ...READY, configPath, projectPath: '/Users/demo/Desktop/project-1' })
    const paths = [...environment().querySelectorAll('span[title]')]
    expect(paths.map(path => path.querySelector('[aria-hidden]')!.textContent)).toEqual(['~/Desktop/project-1', '~/Library/…/specrun-app/config.json'])
    expect(paths.map(path => path.querySelector('.sr-only')!.textContent)).toEqual(['/Users/demo/Desktop/project-1', configPath])
    expect(paths[1]!.getAttribute('title')).toBe(configPath)
  })
})

describe('settings 的 Specrun 區塊', () => {
  afterEach(() => {
    for (const wrapper of mounted.splice(0))
      wrapper.unmount()
    vi.unstubAllGlobals()
  })

  const section = () => document.querySelector('[data-testid="app-update"]')!
  const text = () => squash(section())
  const buttons = () => [...section().querySelectorAll('button')].map(button => button.textContent!.trim())
  const press = (label: string) => [...section().querySelectorAll('button')].find(button => button.textContent!.trim() === label)!.click()

  async function opened(state: ReturnType<typeof useAppUpdateStore>['state']) {
    openModal({ ...READY, appVersion: '0.7.1' })
    const store = useAppUpdateStore()
    store.state = state
    await nextTick()
    return store
  }

  it('在最上方列出版本；診斷區不再列', async () => {
    await opened({ kind: 'current' })
    expect(document.querySelector('[role="dialog"] section')).toBe(section())
    expect(text()).toBe('Specrun Up to date 0.7.1')
    expect(environment().textContent).not.toMatch(/App version|0\.7\.1/)
  })

  it('檢查中換成已是最新版', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {})
    const store = await opened({ kind: 'unchecked' })
    gateway.checkAppUpdate.mockClear()
    const checked = store.check()
    await nextTick()
    expect(text()).toContain('Checking for updates…')
    await checked
    await nextTick()
    expect(text()).toContain('Up to date')
  })

  it('已知有新版時再查：維持版本與 Update', async () => {
    const store = await opened({ kind: 'available', version: '0.8.0' })
    store.checking = true
    await nextTick()
    expect(text()).toContain('0.8.0 available')
    expect(text()).not.toContain('Checking')
    expect(buttons()).toEqual(['What\'s new', 'Update'])
  })

  it('無法檢查', async () => {
    await opened({ kind: 'unavailable' })
    expect(text()).toContain('Can\'t check for updates right now')
    expect(buttons()).toEqual([])
  })

  it('瀏覽器形態：只列版本，查詢回覆前也不顯示檢查中', async () => {
    const store = await opened({ kind: 'unchecked' })
    store.checking = true
    await nextTick()
    expect(text()).toBe('Specrun 0.7.1')
    store.state = { kind: 'unsupported' }
    await nextTick()
    expect(text()).toBe('Specrun 0.7.1')
    expect(buttons()).toEqual([])
  })

  it('下載中：進度與已下載大小，與 store 同步，沒有另外的按鈕', async () => {
    const store = await opened({ kind: 'downloading', version: '0.8.0', downloadedBytes: 7_200_000, totalBytes: 18_000_000 })
    expect(text()).toContain('Downloading 0.8.0… 40% · 7.2 MB')
    expect(buttons()).toEqual([])
    store.state = { kind: 'downloading', version: '0.8.0', downloadedBytes: 9_000_000, totalBytes: null }
    await nextTick()
    expect(text()).toContain('Downloading 0.8.0… 9.0 MB')
    expect(text()).not.toContain('%')
  })

  it('等待重新開啟：版本仍是舊版，Restart 呼叫 store', async () => {
    const store = await opened({ kind: 'ready', version: '0.8.0' })
    const restart = vi.spyOn(store, 'restart').mockResolvedValue()
    expect(text()).toContain('0.7.1')
    expect(text()).toContain('0.8.0 is ready. Restart to finish.')
    press('Restart')
    expect(restart).toHaveBeenCalledOnce()
  })

  it('按 What\'s new 開該版本的發佈頁面，不開始下載', async () => {
    const store = await opened({ kind: 'available', version: '0.8.0' })
    const update = vi.spyOn(store, 'update').mockResolvedValue()
    gateway.openUrl.mockResolvedValue({ status: 'opened' })
    press('What\'s new')
    expect(gateway.openUrl).toHaveBeenLastCalledWith('https://github.com/jay123578951/specrun-app/releases/tag/v0.8.0')
    expect(update).not.toHaveBeenCalled()
    press('Update')
    expect(update).toHaveBeenCalledOnce()
  })

  it('失敗：版本、手動下載與 Retry 在同一排，原因接在下面；打不開時出提示', async () => {
    const store = await opened({ kind: 'failed', version: '0.8.0', message: 'signature mismatch' })
    const retry = vi.spyOn(store, 'retry').mockResolvedValue()
    expect(text()).toBe('Specrun Update failed 0.7.1 Download manually Retry signature mismatch')
    expect(text()).not.toContain('still on')
    expect(buttons()).toEqual(['Download manually', 'Retry'])
    const version = [...section().querySelectorAll('span')].find(span => span.textContent === '0.7.1')!
    const [download, retry_] = section().querySelectorAll('button')
    expect(download!.parentElement).toBe(retry_!.parentElement)
    expect(download!.parentElement!.parentElement).toBe(version.parentElement)
    press('Retry')
    expect(retry).toHaveBeenCalledOnce()

    gateway.openUrl.mockResolvedValue({ status: 'failed' })
    press('Download manually')
    await flushPromises()
    expect(gateway.openUrl).toHaveBeenLastCalledWith('https://github.com/jay123578951/specrun-app/releases/latest')
    expect(useChangesStore().toasts.map(toast => toast.message)).toEqual(['Could not open this link.'])
  })

  it.each([
    ['檢查中', { kind: 'current' }, true, 'Specrun Checking for updates… 0.7.1'],
    ['最新', { kind: 'current' }, false, 'Specrun Up to date 0.7.1'],
    ['有新版', { kind: 'available', version: '0.8.0' }, false, 'Specrun 0.8.0 available 0.7.1 What\'s new Update'],
    ['下載中', { kind: 'downloading', version: '0.8.0', downloadedBytes: 1_000_000, totalBytes: 4_000_000 }, false, 'Specrun Downloading 0.8.0… 25% · 1.0 MB 0.7.1'],
    ['等待重新開啟', { kind: 'ready', version: '0.8.0' }, false, 'Specrun 0.8.0 is ready. Restart to finish. 0.7.1 Restart'],
    ['失敗', { kind: 'failed', version: '0.8.0', message: 'boom' }, false, 'Specrun Update failed 0.7.1 Download manually Retry boom'],
    ['無法檢查', { kind: 'unavailable' }, false, 'Specrun Can\'t check for updates right now 0.7.1'],
    ['瀏覽器形態', { kind: 'unsupported' }, false, 'Specrun 0.7.1'],
  ] as const)('區塊裡的 Specrun 一項（%s）：名稱、狀態、版本與按鈕依序出現', async (_, state, checking, expected) => {
    openModal({ ...READY, appVersion: '0.7.1' })
    const appUpdate = useAppUpdateStore()
    appUpdate.state = { ...state }
    appUpdate.checking = checking
    await nextTick()
    expect(squash(document.querySelector('[data-testid="app-update"]')!)).toBe(expected)
  })

  it('區塊裡的 Specrun 版本還沒取得：以 — 代替版本號', async () => {
    openModal(null)
    useAppUpdateStore().state = { kind: 'current' }
    await nextTick()
    expect(squash(document.querySelector('[data-testid="app-update"]')!)).toBe('Specrun Up to date —')
  })

  describe('經由開啟 Settings 走完整流程', () => {
    function deferredCheck() {
      let answer!: (result: unknown) => void
      gateway.checkAppUpdate.mockReset().mockImplementation(() => new Promise<any>(resolve => (answer = resolve)))
      return (result: unknown) => answer(result)
    }

    beforeEach(() => {
      gateway.getCliSettings.mockResolvedValue({ mode: 'auto', bin: null, version: null, message: null })
      gateway.getDiagnostics.mockResolvedValue({ ...READY, appVersion: '0.7.1' })
      gateway.listWorkflowFiles.mockResolvedValue({ ok: true, entries: [] })
    })

    afterEach(() => {
      gateway.checkAppUpdate.mockReset().mockResolvedValue({ status: 'current' })
      gateway.installAppUpdate.mockReset()
    })

    it.each(['current', 'unavailable'] as const)('先前查到 %s：開啟後先顯示檢查中，回覆後換成結果', async (before) => {
      await opened({ kind: before })
      const answer = deferredCheck()
      void useSettingsStore().open()
      useSettingsStore().tab = 'about'
      await nextTick()
      expect(text()).toContain('Checking for updates…')
      answer({ status: 'current' })
      await flushPromises()
      expect(text()).toContain('Up to date')
      expect(text()).not.toContain('Checking')
    })

    it('已知有新版時開啟：查詢途中仍是那一版與 Update', async () => {
      await opened({ kind: 'available', version: '0.8.0' })
      deferredCheck()
      void useSettingsStore().open()
      useSettingsStore().tab = 'about'
      await flushPromises()
      expect(gateway.checkAppUpdate).toHaveBeenCalledOnce()
      expect(text()).toContain('0.8.0 available')
      expect(text()).not.toContain('Checking')
      expect(buttons()).toEqual(['What\'s new', 'Update'])
    })

    it('查不成：就地寫出，不出 toast，其他區塊照常', async () => {
      await opened({ kind: 'current' })
      gateway.checkAppUpdate.mockReset().mockResolvedValue({ status: 'unavailable' })
      await useSettingsStore().open()
      useSettingsStore().tab = 'about'
      await flushPromises()
      expect(text()).toContain('Can\'t check for updates right now')
      expect(useChangesStore().toasts).toEqual([])
      expect(environment().textContent).toContain('/config.json')
      useSettingsStore().tab = 'openspec'
      await nextTick()
      expect(document.querySelector('[data-testid="cli-status"]')).not.toBeNull()
    })

    it('更新失敗後開啟：原因與目前版本留著，不換成檢查中', async () => {
      await opened({ kind: 'failed', version: '0.8.0', message: 'connection reset' })
      deferredCheck()
      void useSettingsStore().open()
      useSettingsStore().tab = 'about'
      await flushPromises()
      expect(text()).toContain('Update failed 0.7.1 Download manually Retry connection reset')
      expect(buttons()).toEqual(['Download manually', 'Retry'])
    })

    it('側欄按下更新後開啟：同一次下載的進度與大小，不另外開始', async () => {
      await opened({ kind: 'available', version: '0.8.0' })
      let progress!: (value: { downloadedBytes: number, totalBytes: number | null }) => void
      gateway.installAppUpdate.mockImplementation((onProgress) => {
        progress = onProgress
        return new Promise(() => {})
      })
      gateway.checkAppUpdate.mockClear()

      const card = mount(AppUpdateCard)
      mounted.push(card)
      await card.get('button').trigger('click')
      progress({ downloadedBytes: 7_200_000, totalBytes: 18_000_000 })
      await useSettingsStore().open()
      useSettingsStore().tab = 'about'
      await flushPromises()
      expect(text()).toContain('Downloading 0.8.0… 40% · 7.2 MB')
      progress({ downloadedBytes: 9_000_000, totalBytes: 18_000_000 })
      await nextTick()
      expect(text()).toContain('Downloading 0.8.0… 50% · 9.0 MB')
      expect(card.text()).toContain('50%')
      expect(gateway.installAppUpdate).toHaveBeenCalledOnce()
      expect(gateway.checkAppUpdate).not.toHaveBeenCalled()
    })

    it('按下 Update 後按鈕消失，焦點仍在 Settings 內', async () => {
      await opened({ kind: 'available', version: '0.8.0' })
      gateway.installAppUpdate.mockReturnValue(new Promise(() => {}))
      const update = [...section().querySelectorAll('button')].find(button => button.textContent!.trim() === 'Update')!
      update.focus()
      update.click()
      await flushPromises()
      expect(buttons()).toEqual([])
      expect(document.querySelector('[role="dialog"]')!.contains(document.activeElement)).toBe(true)
    })

    it('發佈頁面打得開時不出提示，打不開時出提示', async () => {
      await opened({ kind: 'available', version: '0.8.0' })
      gateway.openUrl.mockResolvedValue({ status: 'opened' })
      press('What\'s new')
      await flushPromises()
      expect(useChangesStore().toasts).toEqual([])
      gateway.openUrl.mockResolvedValue({ status: 'failed' })
      press('What\'s new')
      await flushPromises()
      expect(useChangesStore().toasts.map(toast => toast.message)).toEqual(['Could not open this link.'])
    })
  })
})

describe('about 的按鈕與路徑樣式', () => {
  afterEach(() => {
    for (const wrapper of mounted.splice(0))
      wrapper.unmount()
  })

  async function show(state: ReturnType<typeof useAppUpdateStore>['state']) {
    openModal(READY)
    useAppUpdateStore().state = state
    await nextTick()
    return generate(classesIn(document.body))
  }

  const section = () => document.querySelector('[data-testid="app-update"]')!
  const buttons = () => [...section().querySelectorAll<HTMLButtonElement>('button.btn')]
  const labels = () => buttons().map(button => button.textContent!.trim())
  const states = {
    available: { kind: 'available', version: '0.8.0' },
    failed: { kind: 'failed', version: '0.8.0', message: 'boom' },
    ready: { kind: 'ready', version: '0.8.0' },
  } as const

  it.each([
    [states.available, ['What\'s new', 'Update']],
    [states.failed, ['Download manually', 'Retry']],
  ] as const)('同一組的兩顆相距 6px：%o', async (state, expected) => {
    const css = await show({ ...state })
    const [first, second] = buttons()
    expect(labels()).toEqual(expected)
    expect(second!.parentElement).toBe(first!.parentElement)
    expect(resolve(css, first!.parentElement!).gap).toBe('6px')
    for (const button of [first!, second!])
      expect(Object.entries(resolve(css, button)).filter(([property, value]) => property.startsWith('margin') && value !== '0')).toEqual([])
  })

  it.each([
    [states.available, ['What\'s new', 'Update']],
    [states.failed, ['Download manually', 'Retry']],
    [states.ready, ['Restart']],
  ] as const)('每一顆按鈕平常是 text-2，滑過是 text：%o', async (state, expected) => {
    const css = await show({ ...state })
    expect(labels()).toEqual(expected)
    for (const button of buttons()) {
      const label = button.textContent!.trim()
      expect(resolve(css, button).color, label).toContain('var(--sr-text-2)')
      expect(resolve(css, button, ['hover']).color, label).toContain('var(--sr-text)')
      for (const child of button.querySelectorAll('*'))
        expect(resolve(css, child).color ?? 'inherit', label).toBe('inherit')
    }
  })

  it('版本號與兩個路徑的數字等寬', async () => {
    const css = await show({ kind: 'current' })
    const version = [...section().querySelectorAll('span')].find(span => span.textContent === READY.appVersion)!
    const paths = [...environment().querySelectorAll('span[title]')]
    expect(paths).toHaveLength(2)
    for (const element of [version, ...paths])
      expect(resolve(css, element)['--un-numeric-spacing']).toBe('tabular-nums')
  })
})
