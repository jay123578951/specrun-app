// @vitest-environment jsdom
import type { VueWrapper } from '@vue/test-utils'
import type { CliUpdateCheck, EnvironmentDiagnostics, WorkflowFilesEntry } from '../api'
import type { SettingsTab } from '../stores/settings'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useAppUpdateStore } from '../stores/app-update'
import { useChangesStore } from '../stores/changes'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import AppUpdateCard from './AppUpdateCard.vue'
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

/**
 * 開啟位置的禁用成因由四種減為三種（本張的 5.3）。這裡只驗說明文字，
 * 不驗 `settings.reveal()` 本身怎麼呼叫外殼——那是 4.1／opener.test.ts 的範圍。
 */

const CONFIG_LABEL = 'Show config file in its folder'
const PROJECT_LABEL = 'Open current project folder'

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

function openModal(diagnostics: EnvironmentDiagnostics | null, tab: SettingsTab = 'updates') {
  setActivePinia(createPinia())
  const store = useSettingsStore()
  store.isOpen = true
  store.diagnostics = diagnostics
  store.tab = tab
  const wrapper = mount(SettingsModal)
  mounted.push(wrapper)
  return { store, wrapper }
}

function hint(label: string) {
  const button = document.querySelector<HTMLElement>(`[aria-label="${label}"]`)
  if (!button)
    throw new Error(`not found: ${label}`)
  return { disabled: button.getAttribute('aria-disabled'), title: button.getAttribute('title') }
}

describe('settingsModal', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0))
      wrapper.unmount()
  })

  it('診斷還沒回來：兩個動作皆禁用，說明表明還在確認', () => {
    openModal(null, 'connection')

    const config = hint(CONFIG_LABEL)
    const project = hint(PROJECT_LABEL)
    expect(config.disabled).toBe('true')
    expect(project.disabled).toBe('true')
    expect(config.title).toBe('Checking whether this app can show a file in its folder.')
    expect(project.title).toBe(config.title)
  })

  it('這個平台辦不到：動作禁用，說明表明平台不支援', () => {
    openModal({ ...READY, canReveal: false }, 'connection')

    const config = hint(CONFIG_LABEL)
    expect(config.disabled).toBe('true')
    expect(config.title).toBe('Showing a file in its folder is not available on this platform.')
  })

  it('能力可用但該項沒有路徑：動作禁用，說明表明這一項沒有可開的路徑', () => {
    openModal({ ...READY, projectPath: null }, 'connection')

    const project = hint(PROJECT_LABEL)
    expect(project.disabled).toBe('true')
    expect(project.title).toBe('There is no path to show for this item yet.')
  })

  it('桌面視窗形態下可用：兩個動作皆不呈現為禁用', () => {
    openModal(READY, 'connection')

    const config = hint(CONFIG_LABEL)
    const project = hint(PROJECT_LABEL)
    expect(config.disabled).toBe('false')
    expect(project.disabled).toBe('false')
    expect(config.title).toBe('Show in Finder')
    expect(project.title).toBe('Open in Finder')
  })

  it('兩列的動作說明分得出來：title 與 aria-label 兩者皆彼此不同（design D6）', () => {
    openModal(READY, 'connection')

    const config = document.querySelector<HTMLElement>(`[aria-label="${CONFIG_LABEL}"]`)!
    const project = document.querySelector<HTMLElement>(`[aria-label="${PROJECT_LABEL}"]`)!

    expect(config.getAttribute('aria-label')).not.toBe(project.getAttribute('aria-label'))
    expect(config.getAttribute('title')).not.toBe(project.getAttribute('title'))
    expect(config.getAttribute('title')).toBe('Show in Finder')
    expect(project.getAttribute('title')).toBe('Open in Finder')
  })

  it('按下設定檔那一列呼叫 reveal 帶入設定檔路徑，不是專案路徑——目標與型別標示不能對錯行', async () => {
    const { store } = openModal(READY, 'connection')
    const revealSpy = vi.spyOn(store, 'reveal').mockResolvedValue()

    document.querySelector<HTMLButtonElement>(`[aria-label="${CONFIG_LABEL}"]`)!.click()

    expect(revealSpy).toHaveBeenCalledWith(READY.configPath)
    expect(revealSpy).not.toHaveBeenCalledWith(READY.projectPath)
  })

  it('按下目前專案那一列呼叫 reveal 帶入專案路徑，不是設定檔路徑——目標與型別標示不能對錯行', async () => {
    const { store } = openModal(READY, 'connection')
    const revealSpy = vi.spyOn(store, 'reveal').mockResolvedValue()

    document.querySelector<HTMLButtonElement>(`[aria-label="${PROJECT_LABEL}"]`)!.click()

    expect(revealSpy).toHaveBeenCalledWith(READY.projectPath)
    expect(revealSpy).not.toHaveBeenCalledWith(READY.configPath)
  })

  it('禁用的開啟位置動作仍可被鍵盤聚焦——不是原生 disabled，MUST NOT 被踢出 tab 序列', () => {
    openModal(null, 'connection')

    const button = document.querySelector<HTMLButtonElement>(`[aria-label="${CONFIG_LABEL}"]`)
    expect(button).not.toBeNull()
    expect(button!.disabled).toBe(false)
    expect(button!.hasAttribute('disabled')).toBe(false)
    // aria-disabled 是「看起來禁用」，原生 disabled 才會真的擋掉鍵盤聚焦；兩者不能混用
    expect(button!.getAttribute('aria-disabled')).toBe('true')
  })

  it('禁用原因同時掛在 aria-describedby 指向的說明上，不只在 title——輔助技術讀得到，不只指標停留能看到', () => {
    openModal(null, 'connection')

    const button = document.querySelector<HTMLButtonElement>(`[aria-label="${CONFIG_LABEL}"]`)!
    const describedById = button.getAttribute('aria-describedby')
    expect(describedById).toBeTruthy()

    const description = document.getElementById(describedById!)
    expect(description).not.toBeNull()
    expect(description!.textContent).toBe('Checking whether this app can show a file in its folder.')
    expect(description!.textContent).toBe(button.getAttribute('title'))
  })

  it('可用時不掛 aria-describedby——沒有禁用原因可講，不留一個指向空說明的殘留關聯', () => {
    openModal(READY, 'connection')

    const button = document.querySelector<HTMLButtonElement>(`[aria-label="${CONFIG_LABEL}"]`)!
    expect(button.hasAttribute('aria-describedby')).toBe(false)
  })

  it('開啟位置的禁用說明不佔用診斷區的條列，仍是三行', () => {
    openModal(READY, 'connection')

    const rows = document.querySelectorAll('dl > div')
    expect(rows).toHaveLength(3)
  })

  it('三種禁用成因的說明彼此不同，且不再有第四種措辭', () => {
    // 三種成因逐一掛載、讀完立刻 unmount 再換下一個——否則三個 modal 疊在
    // document.body 裡，querySelector 只會挑到最早那個的節點
    openModal(null, 'connection')
    const checking = hint(CONFIG_LABEL).title
    mounted.pop()!.unmount()

    openModal({ ...READY, canReveal: false }, 'connection')
    const unsupported = hint(CONFIG_LABEL).title
    mounted.pop()!.unmount()

    openModal({ ...READY, projectPath: null }, 'connection')
    const noPath = hint(PROJECT_LABEL).title
    mounted.pop()!.unmount()

    // 被移除的第四種措辭原文（見 SettingsModal.vue 對 main 的 diff 移除行）：
    // 'Showing a file in its folder is not available in the desktop app yet.'
    // 用它的獨有片語當查找字串——不是隨口挑的子字串，是真的會出現在舊措辭、
    // 不會出現在任何一句現行措辭裡的片段
    const reasons = [checking, unsupported, noPath]
    expect(new Set(reasons).size).toBe(3)
    for (const reason of reasons) {
      expect(reason).toBeDefined()
      expect(reason).not.toContain('desktop app yet')
    }
  })
  describe('更新檢查區塊', () => {
    const COMMAND = 'pnpm add -g @fission-ai/openspec@latest'
    const copyButton = (el: Element) => [...el.querySelectorAll('button')].find(button => button.textContent!.trim() === 'Copy command')
    const openspecRow = () => document.querySelector('[data-testid="openspec"]')!.textContent!.replace(/\s+/g, ' ').trim()

    function withCheck(patch: { checking?: boolean, check?: CliUpdateCheck | null }) {
      const { store } = openModal(READY)
      store.settings = { mode: 'auto', bin: 'openspec', version: '1.14.1', message: null }
      store.checkingUpdate = patch.checking ?? false
      store.updateCheck = patch.check ?? null
      return nextTick().then(() => document.querySelector<HTMLElement>('[data-testid="update-check"]'))
    }

    it('沒有結果也不在檢查：只有名稱與版本', async () => {
      expect(await withCheck({})).toBeNull()
      expect(openspecRow()).toBe('openspec 1.14.1')
    })

    it('還沒取得 openspec 的狀態：版本顯示 —，沒有 Not working 與 Fix connection', () => {
      openModal(READY)
      expect(openspecRow()).toBe('openspec —')
    })

    it('跑不動：Not working 與 Fix connection，按下換到 Connection 且焦點在該分頁按鈕', async () => {
      const { store } = openModal(READY)
      store.settings = { mode: 'auto', bin: null, version: null, message: 'not found' }
      await nextTick()
      expect(openspecRow()).toBe('openspec — Not working Fix connection')

      document.querySelector<HTMLButtonElement>('[data-testid="openspec"] button')!.click()
      await flushPromises()
      expect(store.tab).toBe('connection')
      expect(document.activeElement?.id).toBe('settings-tab-connection')
    })

    it('檢查中', async () => {
      const el = await withCheck({ checking: true })
      expect(el?.textContent).toContain('Checking for updates')
    })

    it('有新版且附指令：顯示版號與 Copy command，按鈕指向完整指令', async () => {
      const el = (await withCheck({ check: { status: 'available', latest: '1.15.0', command: COMMAND } }))!
      expect(el.textContent).toContain('1.15.0 available')
      const describedBy = copyButton(el)!.getAttribute('aria-describedby')!
      expect(document.getElementById(describedBy)!.textContent!.trim()).toBe(COMMAND)
    })

    it('有新版但沒有指令：只有版號，沒有複製鈕', async () => {
      const el = await withCheck({ check: { status: 'available', latest: '1.15.0' } })
      expect(el?.textContent).toContain('1.15.0 available')
      expect(el?.querySelector('button')).toBeNull()
      expect(el?.querySelector('[role="tooltip"]')).toBeNull()
    })

    it('已是最新版', async () => {
      const el = await withCheck({ check: { status: 'current' } })
      expect(el?.textContent).toContain('Up to date')
    })

    it('無法檢查', async () => {
      const el = await withCheck({ check: { status: 'unavailable' } })
      expect(el?.textContent).toContain('Can\'t check for updates right now')
    })

    it('複製鈕複製的是完整指令，成功後換成打勾、逾時復原', async () => {
      vi.useFakeTimers()
      try {
        const writeText = vi.fn().mockResolvedValue(undefined)
        Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
        const el = (await withCheck({ check: { status: 'available', latest: '1.15.0', command: COMMAND } }))!
        const button = copyButton(el)!
        const copied = () => button.querySelector('.i-lucide-check') !== null

        button.click()
        await vi.advanceTimersByTimeAsync(0)
        await nextTick()

        expect(writeText).toHaveBeenCalledWith(COMMAND)
        expect(copied()).toBe(true)

        await vi.advanceTimersByTimeAsync(2500)
        expect(copied()).toBe(false)
      }
      finally {
        vi.useRealTimers()
      }
    })

    it('結果就地呈現，不出 toast', async () => {
      await withCheck({ check: { status: 'unavailable' } })
      expect(document.querySelector('[data-testid="update-check"]')).not.toBeNull()
      expect(document.querySelector('[data-testid*="toast"], [role="alert"]')).toBeNull()
    })

    it('版本低於 1.14：說明需要 1.14 以上，沒有指令', async () => {
      const el = await withCheck({ check: { status: 'too-old' } })
      expect(el?.textContent).toContain('openspec 1.14 or later')
      expect(el?.querySelector('.i-lucide-triangle-alert')?.classList).toContain('text-error')
      expect(el?.querySelector('button')).toBeNull()
    })
  })

  describe('流程檔一覽區', () => {
    const entries: WorkflowFilesEntry[] = [
      { path: '/w/alpha', version: '1.13.1', status: 'behind' },
      { path: '/w/beta', version: '1.14.1', status: 'current' },
      { path: '/w/gamma', version: '1.15.0', status: 'ahead' },
      { path: '/w/delta', version: null, status: 'unset' },
      { path: '/w/epsilon', version: null, status: 'missing' },
      { path: '/w/zeta', version: '1.8.0', status: null },
    ]

    /** currentPath 為 null＝沒有目前專案；不在 list 裡＝暫時加入的目前專案 */
    function withEntries(list: WorkflowFilesEntry[] | null = entries, currentPath: string | null = '/w/alpha') {
      const ctx = openModal(READY)
      ctx.store.workflowFiles = list
      useProjectsStore().projects = (list ?? []).concat(currentPath && !list?.some(e => e.path === currentPath) ? [{ path: currentPath, version: null, status: null }] : []).map(e => ({
        path: e.path,
        name: e.path,
        current: e.path === currentPath,
        temporary: false,
        badge: null,
      }))
      return nextTick().then(() => ctx)
    }

    const toggle = () => document.querySelector<HTMLButtonElement>('[data-testid="workflow-others-toggle"]')!
    async function expand() {
      toggle().click()
      await nextTick()
    }

    const rows = () => [...document.querySelectorAll<HTMLElement>('[data-testid="workflow-row"]')]
    const updateButton = (name: string) => document.querySelector<HTMLButtonElement>(`[aria-label="Update ${name}"]`)

    it('六種列狀態各自呈現，只有落後列有 Update 按鈕', async () => {
      await withEntries()
      await expand()
      const text = rows().map(r => r.textContent!.replace(/\s+/g, ' ').trim())
      expect(text[0]).toContain('alpha')
      expect(text[0]).toContain('1.13.1')
      expect(text[0]).toContain('Behind CLI')
      expect(text[1]).toContain('Up to date')
      expect(text[2]).toContain('Newer than CLI')
      expect(text[3]).toContain('Not set up')
      expect(text[3]).toBe('deltaNot set up')
      expect(text[4]).toBe('epsilonFolder not found')
      expect(text[4]).toContain('Folder not found')
      expect(text[5]).toContain('1.8.0')
      expect(text[5]).not.toMatch(/Behind|Up to date|Newer|Not set up|not found/)
      expect(document.querySelectorAll('[aria-label^="Update "]')).toHaveLength(1)
      expect(updateButton('alpha')).not.toBeNull()
    })

    it('落後為橘色、最新為綠色、較新與未設定為灰色、找不到資料夾為紅色', async () => {
      await withEntries()
      await expand()
      const labels = ['Behind CLI', 'Up to date', 'Newer than CLI', 'Not set up', 'Folder not found']
      const colors = labels.map((label, index) => [...rows()[index]!.querySelectorAll('span')]
        .find(span => span.textContent!.trim() === label)!
        .className
        .match(/text-(?:attention|done|error|text-3|progress)/)?.[0])
      expect(colors).toEqual(['text-attention', 'text-done', 'text-text-3', 'text-text-3', 'text-error'])
    })

    it('沒有全部更新按鈕、沒有 git 資訊', async () => {
      await withEntries()
      await expand()
      const section = document.querySelector('[data-testid="workflow-files"]')!.textContent!
      expect(section).not.toMatch(/update all/i)
      expect(section).not.toMatch(/git|branch|uncommitted/i)
    })

    it('尚未讀到時顯示讀取中；整體失敗時顯示訊息；沒有專案時顯示空狀態', async () => {
      await withEntries(null)
      expect(document.querySelector('[data-testid="workflow-files"]')!.textContent).toContain('Reading project workflow files')
      mounted.pop()!.unmount()

      const { store } = await withEntries(null)
      store.workflowFilesError = 'nope'
      await nextTick()
      expect(document.querySelector('[data-testid="workflow-files"]')!.textContent).toContain('nope')
      mounted.pop()!.unmount()

      await withEntries([])
      expect(document.querySelector('[data-testid="workflow-files"]')!.textContent).toContain('No projects added yet')
    })

    it('按下 Update 帶入該專案路徑', async () => {
      const { store } = await withEntries()
      const spy = vi.spyOn(store, 'updateWorkflowFile').mockResolvedValue()
      updateButton('alpha')!.click()
      expect(spy).toHaveBeenCalledWith('/w/alpha')
    })

    it('更新中：按鈕禁用且標示忙碌，其他列照常', async () => {
      const { store } = await withEntries([
        { path: '/w/alpha', version: '1.13.1', status: 'behind' },
        { path: '/w/beta', version: '1.13.1', status: 'behind' },
      ])
      await expand()
      store.workflowOps['/w/alpha'] = { kind: 'updating' }
      await nextTick()
      const busy = updateButton('alpha')!
      expect(busy.disabled).toBe(true)
      expect(busy.getAttribute('aria-busy')).toBe('true')
      expect(busy.textContent).toContain('Updating')
      expect(updateButton('beta')!.disabled).toBe(false)
    })

    it('成功：列改為已是最新，按鈕消失，且不出 toast', async () => {
      const { store } = await withEntries()
      gateway.updateWorkflowFiles.mockResolvedValue({ ok: true })
      gateway.listWorkflowFiles.mockResolvedValue({
        ok: true,
        entries: entries.map(e => e.path === '/w/alpha' ? { ...e, version: '1.14.1', status: 'current' } : e),
      })
      updateButton('alpha')!.click()
      await vi.waitFor(() => expect(store.workflowOps['/w/alpha']?.kind).toBe('done'))
      await nextTick()
      expect(rows()[0]!.textContent).toContain('Up to date')
      expect(rows()[0]!.textContent).toContain('1.14.1')
      expect(updateButton('alpha')).toBeNull()
      expect(document.querySelector('[data-testid*="toast"], [role="alert"]')).toBeNull()
    })

    it('區塊位置在 openspec 更新檢查之後，Environment 不在這一頁', async () => {
      const { store } = await withEntries()
      store.settings = { mode: 'auto', bin: 'openspec', version: '1.14.1', message: null }
      store.updateCheck = { status: 'current' }
      await nextTick()
      const sections = [...document.querySelectorAll('section')]
      const idx = sections.findIndex(s => s.getAttribute('data-testid') === 'workflow-files')
      expect(idx).toBeGreaterThan(0)
      expect(sections[idx - 1]!.querySelector('[data-testid="update-check"]')).not.toBeNull()
      expect(document.querySelector('[role="dialog"]')!.textContent).not.toContain('Environment')
    })

    it('4 列落後就只有 4 個各自的 Update 按鈕', async () => {
      await withEntries([
        { path: '/w/a', version: '1.13.1', status: 'behind' },
        { path: '/w/b', version: '1.13.1', status: 'behind' },
        { path: '/w/c', version: '1.2.0', status: 'behind' },
        { path: '/w/d', version: '1.8.0', status: 'behind' },
        { path: '/w/e', version: '1.14.1', status: 'current' },
        { path: '/w/f', version: null, status: 'unset' },
      ], '/w/e')
      await expand()
      const buttons = [...document.querySelectorAll('[data-testid="workflow-files"] [aria-label^="Update "]')]
      expect(buttons).toHaveLength(4)
      expect(buttons.map(b => b.getAttribute('aria-label'))).toEqual(['Update a', 'Update b', 'Update c', 'Update d'])
    })

    it('cli 不可用（全部 status 為 null）：列出專案與版本，沒有狀態文字也沒有按鈕', async () => {
      await withEntries([
        { path: '/w/a', version: '1.13.1', status: null },
        { path: '/w/b', version: '1.14.1', status: null },
      ])
      await expand()
      expect(rows()).toHaveLength(2)
      expect(rows()[0]!.textContent).toContain('1.13.1')
      expect(rows()[1]!.textContent).toContain('1.14.1')
      expect(document.querySelector('[data-testid="workflow-files"] [aria-label^="Update "]')).toBeNull()
      expect(document.querySelector('[data-testid="workflow-files"]')!.textContent).not.toMatch(/Behind|Up to date|Newer|Update/)
    })

    it('實際點擊：更新中再點無效；另一列可同時更新，各自顯示結果', async () => {
      gateway.updateWorkflowFiles.mockReset()
      gateway.listWorkflowFiles.mockReset()
      const finish: Record<string, (v: unknown) => void> = {}
      gateway.updateWorkflowFiles.mockImplementation((path: string) => new Promise((r) => {
        finish[path] = r
      }))
      gateway.listWorkflowFiles.mockResolvedValue({
        ok: true,
        entries: [
          { path: '/w/alpha', version: '1.14.1', status: 'current' },
          { path: '/w/beta', version: '1.13.1', status: 'behind' },
        ],
      })
      const { store } = await withEntries([
        { path: '/w/alpha', version: '1.13.1', status: 'behind' },
        { path: '/w/beta', version: '1.13.1', status: 'behind' },
      ])
      await expand()
      updateButton('alpha')!.click()
      await nextTick()
      updateButton('alpha')!.click()
      expect(gateway.updateWorkflowFiles).toHaveBeenCalledTimes(1)
      updateButton('beta')!.click()
      await nextTick()
      expect(gateway.updateWorkflowFiles).toHaveBeenCalledTimes(2)
      expect(gateway.updateWorkflowFiles.mock.calls.map(c => c[0])).toEqual(['/w/alpha', '/w/beta'])

      finish['/w/beta']!({ ok: false, message: 'exit 2' })
      await vi.waitFor(() => expect(store.workflowOps['/w/beta']?.kind).toBe('failed'))
      finish['/w/alpha']!({ ok: true })
      await vi.waitFor(() => expect(store.workflowOps['/w/alpha']?.kind).toBe('done'))
      await nextTick()
      expect(rows()[0]!.textContent).toContain('Up to date')
      expect(updateButton('alpha')).toBeNull()
      expect(rows()[1]!.textContent).toContain('Update failed: exit 2')
      expect(updateButton('beta')!.disabled).toBe(false)
    })

    describe('目前專案置頂、其他專案收起', () => {
      const six: WorkflowFilesEntry[] = [
        { path: '/w/specrun-app', version: '1.13.1', status: 'behind' },
        { path: '/w/b', version: '1.13.1', status: 'behind' },
        { path: '/w/c', version: '1.2.0', status: 'behind' },
        { path: '/w/d', version: '1.8.0', status: 'behind' },
        { path: '/w/e', version: '1.14.1', status: 'current' },
        { path: '/w/f', version: null, status: 'unset' },
      ]
      const label = () => toggle().textContent!.replace(/\s+/g, ' ').trim()

      it('預設：最上方只有目前專案一列，其下一行顯示其餘數量與落後數，其餘各列未列出', async () => {
        await withEntries(six, '/w/specrun-app')
        expect(rows()).toHaveLength(1)
        expect(rows()[0]!.textContent).toContain('specrun-app')
        expect(rows()[0]!.textContent).toContain('Behind CLI')
        expect(label()).toBe('Other projects (5) · 3 behind')
        expect(toggle().getAttribute('aria-expanded')).toBe('false')
        expect(document.querySelector('[aria-label="Update b"]')).toBeNull()
      })

      it('點開：列出其餘 5 列，3 落後、1 最新、1 未設定；再點收起', async () => {
        await withEntries(six, '/w/specrun-app')
        await expand()
        expect(toggle().getAttribute('aria-expanded')).toBe('true')
        expect(document.getElementById(toggle().getAttribute('aria-controls')!)).not.toBeNull()
        const text = rows().map(r => r.textContent!)
        expect(text).toHaveLength(6)
        expect(text.slice(1).filter(t => t.includes('Behind CLI'))).toHaveLength(3)
        expect(text.slice(1).filter(t => t.includes('Up to date'))).toHaveLength(1)
        expect(text.slice(1).filter(t => t.includes('Not set up'))).toHaveLength(1)
        await expand()
        expect(rows()).toHaveLength(1)
        expect(toggle().getAttribute('aria-expanded')).toBe('false')
      })

      it('每次開啟 Settings 重新收起', async () => {
        gateway.getCliSettings.mockResolvedValue({ mode: 'auto', bin: 'openspec', version: '1.14.1', message: null })
        gateway.getDiagnostics.mockResolvedValue(READY)
        gateway.checkCliUpdate.mockResolvedValue({ status: 'current' })
        gateway.listWorkflowFiles.mockResolvedValue({ ok: true, entries: six })
        const { store } = await withEntries(six, '/w/specrun-app')
        await expand()
        expect(rows()).toHaveLength(6)
        store.close()
        await store.open()
        await vi.waitFor(() => expect(store.workflowFiles).not.toBeNull())
        await nextTick()
        expect(toggle().getAttribute('aria-expanded')).toBe('false')
        expect(rows()).toHaveLength(1)
      })

      it('沒有目前專案：最上方是一句說明，其他專案列出清單全部', async () => {
        await withEntries(six, null)
        expect(rows()).toHaveLength(0)
        expect(document.querySelector('[data-testid="workflow-no-current"]')!.textContent).toContain('isn\'t in your project list')
        expect(label()).toBe('Other projects (6) · 4 behind')
        await expand()
        expect(rows()).toHaveLength(6)
      })

      it('目前專案是暫時加入、不在清單：同樣以說明取代，清單全部列在其他專案', async () => {
        await withEntries(six, '/tmp/scratch')
        expect(document.querySelector('[data-testid="workflow-no-current"]')).not.toBeNull()
        expect(label()).toBe('Other projects (6) · 4 behind')
      })

      it('其他專案某列更新成功：該行落後數減 1', async () => {
        const { store } = await withEntries(six, '/w/specrun-app')
        await expand()
        gateway.updateWorkflowFiles.mockResolvedValue({ ok: true })
        gateway.listWorkflowFiles.mockResolvedValue({
          ok: true,
          entries: six.map(e => e.path === '/w/b' ? { ...e, version: '1.14.1', status: 'current' as const } : e),
        })
        updateButton('b')!.click()
        await vi.waitFor(() => expect(store.workflowOps['/w/b']?.kind).toBe('done'))
        await nextTick()
        expect(label()).toBe('Other projects (5) · 2 behind')
      })

      it('收起時更新中的列狀態保留，再展開仍顯示更新中', async () => {
        const { store } = await withEntries(six, '/w/specrun-app')
        await expand()
        store.workflowOps['/w/b'] = { kind: 'updating' }
        await expand()
        await expand()
        expect(updateButton('b')!.textContent).toContain('Updating')
      })

      it('展開按鈕可用鍵盤操作：是原生 button，且有 focus ring', async () => {
        await withEntries(six, '/w/specrun-app')
        expect(toggle().tagName).toBe('BUTTON')
        expect(toggle().getAttribute('type')).toBe('button')
        expect(toggle().className).toContain('kbd-focus')
      })
    })

    it('警告：就地顯示 CLI 給的警告文字', async () => {
      const { store } = await withEntries()
      store.workflowOps['/w/alpha'] = { kind: 'done', warning: 'Run with --force to clean up' }
      await nextTick()
      expect(rows()[0]!.textContent).toContain('Run with --force to clean up')
    })

    it('失敗：就地顯示訊息，Update 按鈕保留可再按', async () => {
      const { store } = await withEntries()
      store.workflowOps['/w/alpha'] = { kind: 'failed', message: 'exit code 1' }
      await nextTick()
      expect(rows()[0]!.textContent).toContain('Update failed: exit code 1')
      expect(updateButton('alpha')!.disabled).toBe(false)
    })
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

describe('settings 的分頁', () => {
  afterEach(() => {
    for (const wrapper of mounted.splice(0))
      wrapper.unmount()
  })

  const WORKING = { mode: 'auto', bin: 'openspec', version: '1.14.1', message: null } as const
  const BROKEN = { mode: 'auto', bin: null, version: null, message: 'not found' } as const

  const tabButton = (id: SettingsTab) => document.querySelector<HTMLButtonElement>(`#settings-tab-${id}`)!
  const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!
  const tabAlert = () => tabButton('connection').querySelector('.i-lucide-triangle-alert')
  const press = (target: EventTarget, key: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))

  it('左右方向鍵切換分頁，焦點跟著走', async () => {
    const { store } = openModal(READY)
    tabButton('updates').focus()

    press(tabButton('updates'), 'ArrowRight')
    await flushPromises()
    expect(store.tab).toBe('connection')
    expect(document.activeElement).toBe(tabButton('connection'))
    expect(tabButton('connection').getAttribute('aria-selected')).toBe('true')
    expect(tabButton('updates').getAttribute('tabindex')).toBe('-1')

    press(tabButton('connection'), 'ArrowLeft')
    await flushPromises()
    expect(store.tab).toBe('updates')
    expect(document.activeElement).toBe(tabButton('updates'))
  })

  it('updates 沒有路徑、偵測模式與診斷資訊', () => {
    const { store } = openModal(READY)
    store.settings = { ...WORKING }
    expect(document.querySelector('input')).toBeNull()
    expect(document.querySelector('dl')).toBeNull()
    expect(dialog().textContent).not.toMatch(/Auto-detect|Detect again|Live refresh|Config file/)
  })

  it('換頁再回來，輸入中的路徑仍在', async () => {
    const { store } = openModal(READY, 'connection')
    store.useManual()
    await nextTick()
    const input = () => document.querySelector<HTMLInputElement>('input[type="text"]')
    input()!.value = '/opt/openspec'
    input()!.dispatchEvent(new Event('input'))

    tabButton('updates').click()
    await nextTick()
    expect(input()).toBeNull()
    tabButton('connection').click()
    await nextTick()
    expect(input()!.value).toBe('/opt/openspec')
  })

  it('沒有任何動作按鈕時 Tab 仍留在視窗內', async () => {
    const { store } = openModal(READY)
    store.isOpen = false
    await nextTick()
    store.isOpen = true
    await flushPromises()

    tabButton('updates').focus()
    press(tabButton('updates'), 'Tab')
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Close settings')
  })

  it('分頁列沒有 data-tauri-drag-region', () => {
    openModal(READY)
    expect(dialog().querySelector('[data-tauri-drag-region]')).toBeNull()
  })

  it('connection 依序是路徑設定與診斷資訊，沒有版本更新與流程檔', () => {
    const { store } = openModal(READY, 'connection')
    store.settings = { ...WORKING }
    store.updateCheck = { status: 'current' }
    store.workflowFiles = []

    const headings = [...dialog().querySelectorAll('h3')].map(node => node.textContent!.trim())
    expect(headings).toEqual(['openspec CLI', 'Environment'])
    expect(dialog().querySelector('[data-testid="cli-status"]')).not.toBeNull()
    expect(dialog().querySelector('[data-testid="update-check"]')).toBeNull()
    expect(dialog().querySelector('[data-testid="workflow-files"]')).toBeNull()
    expect(dialog().textContent).not.toContain('Specrun')
  })

  it('updates 由上到下是 Specrun、openspec、流程檔', async () => {
    const { store } = openModal({ ...READY, appVersion: '0.7.1' })
    store.settings = { mode: 'auto', bin: 'openspec', version: '1.14.1', message: null }
    store.updateCheck = { status: 'current' }
    await nextTick()

    const sections = [...dialog().querySelectorAll('section')]
    expect(sections).toHaveLength(3)
    expect(sections[0]!.textContent).toContain('Specrun')
    expect(sections[1]!.querySelector('[data-testid="update-check"]')).not.toBeNull()
    expect(sections[2]!.getAttribute('data-testid')).toBe('workflow-files')
  })

  it('只有目前分頁是最亮的那一顆，aria 指向同一個內容區', async () => {
    openModal(READY)
    const state = () => (['updates', 'connection', 'ai-tools'] as const).map(id => [
      tabButton(id).getAttribute('aria-selected'),
      tabButton(id).classList.contains('tab-current'),
      tabButton(id).getAttribute('tabindex'),
    ])
    expect(state()).toEqual([['true', true, '0'], ['false', false, '-1'], ['false', false, '-1']])

    tabButton('connection').click()
    await nextTick()
    expect(state()).toEqual([['false', false, '-1'], ['true', true, '0'], ['false', false, '-1']])
    const panel = dialog().querySelector('[role="tabpanel"]')!
    expect(tabButton('connection').getAttribute('aria-controls')).toBe(panel.id)
    expect(panel.getAttribute('aria-labelledby')).toBe(tabButton('connection').id)
  })

  it('兩端再往外按方向鍵不動，帶修飾鍵的方向鍵不切換', async () => {
    const { store } = openModal(READY)
    press(tabButton('updates'), 'ArrowLeft')
    await flushPromises()
    expect(store.tab).toBe('updates')

    tabButton('updates').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', metaKey: true, bubbles: true }))
    await flushPromises()
    expect(store.tab).toBe('updates')

    gateway.checkAiTools.mockReturnValue(new Promise(() => {}))
    for (const id of ['updates', 'connection', 'ai-tools'] as const) {
      press(tabButton(id), 'ArrowRight')
      await flushPromises()
    }
    expect(store.tab).toBe('ai-tools')
    expect(document.activeElement).toBe(tabButton('ai-tools'))
  })

  it('換分頁後內容區從頂端開始', async () => {
    openModal(READY)
    const panel = dialog().querySelector<HTMLElement>('[role="tabpanel"]')!
    for (const id of ['connection', 'updates'] as const) {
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
      tabButton('connection').click()
      await nextTick()
      expect(dialog().querySelector('[data-testid="workflow-files"]')).toBeNull()
      tabButton('updates').click()
      await nextTick()
    }

    const update = [...list().querySelectorAll('button')].find(button => button.textContent!.trim() === 'Update')!
    update.click()
    await nextTick()
    await leaveAndReturn()
    expect(busy()).not.toBeNull()

    tabButton('connection').click()
    await nextTick()
    finish({ ok: true })
    await flushPromises()
    tabButton('updates').click()
    await nextTick()
    expect(busy()).toBeNull()
    expect(list().textContent).toContain('1.14.1')
    expect(list().textContent).not.toContain('1.13.1')
  })

  it('手動路徑還沒套用就換到 Updates，仍顯示生效中執行檔的檢查結果', async () => {
    const { store } = openModal(READY, 'connection')
    store.settings = { ...WORKING }
    store.updateCheck = { status: 'available', latest: '1.15.0' }
    store.useManual()
    store.setDraft('/opt/openspec')

    tabButton('updates').click()
    await nextTick()
    expect(dialog().querySelector('[data-testid="update-check"]')!.textContent).toContain('1.15.0')
  })

  it.each(['updates', 'connection'] as const)('%s 分頁：Tab 從最後一項回到第一項，Shift+Tab 反向，含分頁列之後的內容', async (tab) => {
    const { store } = openModal(READY, tab)
    store.isOpen = false
    await nextTick()
    store.isOpen = true
    await flushPromises()

    const close = document.querySelector<HTMLElement>('[aria-label="Close settings"]')!
    const last = tab === 'connection'
      ? document.querySelector<HTMLElement>(`[aria-label="${CONFIG_LABEL}"]`)!
      : tabButton('updates')

    last.focus()
    press(last, 'Tab')
    expect(document.activeElement).toBe(close)

    close.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(last)
  })

  it('打開後才得知跑不動：仍停在 Updates，Connection 分頁按鈕出現警示', async () => {
    const { store } = openModal(READY)
    expect(tabAlert()).toBeNull()

    store.settings = { ...BROKEN }
    await nextTick()
    expect(store.tab).toBe('updates')
    expect(tabButton('updates').getAttribute('aria-selected')).toBe('true')
    expect(dialog().querySelector('[data-testid="workflow-files"]')).not.toBeNull()
    expect(tabAlert()).not.toBeNull()
  })

  it('結果還沒取得：分頁按鈕與 Live refresh 都沒有警示圖示', () => {
    openModal(null, 'connection')
    expect(tabAlert()).toBeNull()
    expect(document.querySelector('dl > div .i-lucide-triangle-alert')).toBeNull()
  })

  it('有專案且已接上：沒有任何警示圖示', () => {
    const { store } = openModal(READY, 'connection')
    store.settings = { ...WORKING }
    expect(tabAlert()).toBeNull()
    expect(document.querySelector('dl > div .i-lucide-triangle-alert')).toBeNull()
  })

  it('輸入的路徑驗證失敗而原本的仍可用：就地顯示原因，分頁按鈕沒有警示圖示', async () => {
    gateway.applyCliPath.mockResolvedValue({ ok: false, message: 'spawn /nope ENOENT' })
    const { store } = openModal(READY, 'connection')
    store.settings = { ...WORKING }
    store.useManual()
    store.setDraft('/nope')

    await store.apply()
    await nextTick()
    expect(dialog().querySelector('[data-testid="cli-status"]')!.textContent).toContain('spawn /nope ENOENT')
    expect(tabAlert()).toBeNull()
  })

  it('跑不動：Connection 分頁按鈕有警示圖示與輔助文字', async () => {
    const { store } = openModal(READY)
    store.settings = { ...BROKEN }
    await nextTick()
    expect(tabAlert()).not.toBeNull()
    expect(tabButton('connection').textContent).toContain('needs attention')
  })

  it('有專案但沒接上：分頁按鈕與 Live refresh 都有警示圖示', async () => {
    const { store } = openModal({ ...READY, watching: false })
    store.settings = { ...WORKING }
    await nextTick()
    expect(tabAlert()).not.toBeNull()

    tabButton('connection').click()
    await nextTick()
    const row = document.querySelector('dl > div')!
    expect(row.textContent).toContain('Not connected')
    expect(row.querySelector('.i-lucide-triangle-alert')).not.toBeNull()
  })

  it('沒有專案：沒接上也沒有警示圖示', () => {
    openModal({ ...READY, projectPath: null, watching: false }, 'connection')
    expect(tabAlert()).toBeNull()
    expect(tabButton('connection').textContent).not.toContain('needs attention')
    expect(document.querySelector('dl > div .i-lucide-triangle-alert')).toBeNull()
  })

  it('修好後警示圖示消失，仍停在 Connection', async () => {
    const { store } = openModal(READY, 'connection')
    store.settings = { ...BROKEN }
    await nextTick()
    expect(tabAlert()).not.toBeNull()

    store.settings = { ...WORKING }
    await nextTick()
    expect(tabAlert()).toBeNull()
    expect(store.tab).toBe('connection')
  })
})

describe('settings 的 Specrun 區塊', () => {
  afterEach(() => {
    for (const wrapper of mounted.splice(0))
      wrapper.unmount()
    vi.unstubAllGlobals()
  })

  const section = () => document.querySelector('[data-testid="app-update"]')!
  const text = () => section().textContent!.replace(/\s+/g, ' ').trim()
  const buttons = () => [...section().querySelectorAll('button')].map(button => button.textContent!.trim())
  const press = (label: string) => [...section().querySelectorAll('button')].find(button => button.textContent!.trim() === label)!.click()

  async function toConnection() {
    useSettingsStore().tab = 'connection'
    await nextTick()
  }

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
    expect(text()).toBe('Specrun 0.7.1 Up to date')
    await toConnection()
    expect(document.querySelector('dl')!.textContent).not.toMatch(/App version|0\.7\.1/)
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
    expect(text()).toContain('Can\'t check for updates right now.')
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
    expect(text()).toContain('Specrun 0.7.1')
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

  it('失敗：原因、目前版本、Retry 與手動下載；打不開時出提示', async () => {
    const store = await opened({ kind: 'failed', version: '0.8.0', message: 'signature mismatch' })
    const retry = vi.spyOn(store, 'retry').mockResolvedValue()
    expect(text()).toContain('Update failed signature mismatch You\'re still on 0.7.1.')
    expect(buttons()).toEqual(['Retry', 'Download manually'])
    press('Retry')
    expect(retry).toHaveBeenCalledOnce()

    gateway.openUrl.mockResolvedValue({ status: 'failed' })
    press('Download manually')
    await flushPromises()
    expect(gateway.openUrl).toHaveBeenLastCalledWith('https://github.com/jay123578951/specrun-app/releases/latest')
    expect(useChangesStore().toasts.map(toast => toast.message)).toEqual(['Could not open this link.'])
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
      await flushPromises()
      expect(text()).toContain('Can\'t check for updates right now.')
      expect(useChangesStore().toasts).toEqual([])
      await toConnection()
      expect(document.querySelector('[data-testid="cli-status"]')).not.toBeNull()
      expect(document.querySelector('dl')!.textContent).toContain('/config.json')
    })

    it('更新失敗後開啟：原因與目前版本留著，不換成檢查中', async () => {
      await opened({ kind: 'failed', version: '0.8.0', message: 'connection reset' })
      deferredCheck()
      void useSettingsStore().open()
      await flushPromises()
      expect(text()).toContain('Update failed connection reset You\'re still on 0.7.1.')
      expect(buttons()).toEqual(['Retry', 'Download manually'])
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

describe('settings 的 Updates 分頁內容', () => {
  const COMMAND = 'pnpm add -g @fission-ai/openspec@latest'
  const WORKING = { mode: 'auto', bin: 'openspec', version: '1.14.1', message: null } as const

  const squash = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim()
  const find = (selector: string) => document.querySelector<HTMLElement>(selector)!
  const panel = () => find('[role="tabpanel"]')
  const workflow = () => find('[data-testid="workflow-files"]')
  const rows = () => [...document.querySelectorAll<HTMLElement>('[data-testid="workflow-row"]')]
  const copyButton = () => [...document.querySelectorAll('button')].find(button => button.textContent!.trim() === 'Copy command')!

  function useProjects(paths: string[], currentPath: string | null) {
    const projects = useProjectsStore()
    projects.currentPath = currentPath
    projects.projects = paths.map(path => ({ path, name: path, current: path === currentPath, temporary: false, badge: null }))
  }

  async function withWorkflow(entries: WorkflowFilesEntry[], currentPath: string | null) {
    const ctx = openModal(READY)
    ctx.store.settings = { ...WORKING }
    ctx.store.workflowFiles = entries
    useProjects(entries.map(entry => entry.path), currentPath)
    await nextTick()
    return ctx
  }

  async function withUpgrade(writeText: (text: string) => Promise<void>) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const ctx = openModal(READY)
    ctx.store.settings = { ...WORKING }
    ctx.store.updateCheck = { status: 'available', latest: '1.15.0', command: COMMAND }
    await nextTick()
    return ctx
  }

  afterEach(() => {
    for (const wrapper of mounted.splice(0))
      wrapper.unmount()
    vi.useRealTimers()
  })

  it('從打開起的第一眼：Specrun、openspec、流程檔標題、目前專案、其他專案依序出現，沒有 Connection 的內容', async () => {
    const entries: WorkflowFilesEntry[] = [
      { path: '/w/ds', version: '2.2.0', status: 'current' },
      ...['a', 'b', 'c'].map(name => ({ path: `/w/${name}`, version: '1.13.1', status: 'behind' as const })),
      ...['d', 'e', 'f', 'g'].map(name => ({ path: `/w/${name}`, version: '2.2.0', status: 'current' as const })),
    ]
    gateway.getCliSettings.mockResolvedValue({ mode: 'auto', bin: '/opt/bin/openspec', version: '2.2.0', message: null })
    gateway.getDiagnostics.mockResolvedValue({ ...READY, projectPath: '/w/ds', appVersion: '0.8.0' })
    gateway.listWorkflowFiles.mockResolvedValue({ ok: true, entries })
    let answer!: (result: CliUpdateCheck) => void
    gateway.checkCliUpdate.mockReturnValue(new Promise<CliUpdateCheck>(resolve => answer = resolve))
    setActivePinia(createPinia())
    useProjects(entries.map(entry => entry.path), '/w/ds')
    mounted.push(mount(SettingsModal))

    await useSettingsStore().open()
    await flushPromises()
    expect(squash(find('[data-testid="openspec"]'))).toBe('openspec 2.2.0 Checking for updates…')

    answer({ status: 'available', latest: '2.4.2', command: COMMAND })
    await flushPromises()
    const text = squash(panel())
    const positions = ['Specrun 0.8.0', 'openspec 2.2.0', '2.4.2 available', 'Project workflow files', 'ds', 'Other projects (7) · 3 behind']
      .map((line, index) => text.indexOf(line, index === 4 ? text.indexOf('Project workflow files') + 1 : 0))
    expect(positions.every(position => position >= 0)).toBe(true)
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
    expect(rows()).toHaveLength(1)
    expect(text).not.toMatch(/\/opt\/bin|\/config\.json|Auto-detect|Live refresh|Config file/)
  })

  it.each([
    ['檢查中', { kind: 'current' }, true, 'Specrun 0.7.1 Checking for updates…'],
    ['最新', { kind: 'current' }, false, 'Specrun 0.7.1 Up to date'],
    ['有新版', { kind: 'available', version: '0.8.0' }, false, 'Specrun 0.7.1 0.8.0 available What\'s new Update'],
    ['下載中', { kind: 'downloading', version: '0.8.0', downloadedBytes: 1_000_000, totalBytes: 4_000_000 }, false, 'Specrun 0.7.1 Downloading 0.8.0… 25% · 1.0 MB'],
    ['等待重新開啟', { kind: 'ready', version: '0.8.0' }, false, 'Specrun 0.7.1 0.8.0 is ready. Restart to finish. Restart'],
    ['失敗', { kind: 'failed', version: '0.8.0', message: 'boom' }, false, 'Specrun 0.7.1 Update failed boom You\'re still on 0.7.1. Retry Download manually'],
    ['無法檢查', { kind: 'unavailable' }, false, 'Specrun 0.7.1 Can\'t check for updates right now.'],
    ['瀏覽器形態', { kind: 'unsupported' }, false, 'Specrun 0.7.1'],
  ] as const)('區塊裡的 Specrun 一行（%s）：名稱、版本、狀態與按鈕在同一個區塊，依序出現', async (_, state, checking, expected) => {
    openModal({ ...READY, appVersion: '0.7.1' })
    const appUpdate = useAppUpdateStore()
    appUpdate.state = { ...state }
    appUpdate.checking = checking
    await nextTick()
    const section = find('[data-testid="app-update"]')
    expect(section.children).toHaveLength(1)
    const words = [...section.querySelectorAll('p, button')].map(squash).join(' ').replace(/\s+/g, ' ')
    expect(words).toBe(expected)
  })

  it('區塊裡的 Specrun 版本還沒取得：以 — 代替版本號', async () => {
    openModal(null)
    useAppUpdateStore().state = { kind: 'current' }
    await nextTick()
    expect(squash(find('[data-testid="app-update"]'))).toBe('Specrun — Up to date')
  })

  it('跑不動的完整原因只在 Connection：按 Fix connection 才看得到原因與路徑設定', async () => {
    const { store } = openModal(READY)
    store.settings = { mode: 'auto', bin: null, version: null, message: 'spawn openspec ENOENT' }
    await nextTick()
    expect(squash(panel())).not.toContain('ENOENT')

    find('[data-testid="openspec"] button').click()
    await flushPromises()
    expect(squash(find('[data-testid="cli-status"]'))).toContain('spawn openspec ENOENT')
    expect(document.querySelectorAll('input[type="radio"]')).toHaveLength(2)
  })

  it('版本低於 1.14：版本與需求寫在同一個區塊，提到 Archived 頁', async () => {
    const { store } = openModal(READY)
    store.settings = { ...WORKING, version: '1.13.2' }
    store.updateCheck = { status: 'too-old' }
    await nextTick()
    expect(squash(find('[data-testid="openspec"]'))).toBe('openspec 1.13.2 The Archived page and update checks need openspec 1.14 or later.')
  })

  it('複製成功讓輔助工具讀到 Copied，再按一次從最後一次起算復原時間', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn().mockResolvedValue(undefined)
    await withUpgrade(writeText)
    const announced = () => [...find('[data-testid="update-check"]').querySelectorAll('[role="status"]')].map(squash)
    expect(announced()).not.toContain('Copied')

    copyButton().click()
    await vi.advanceTimersByTimeAsync(2000)
    expect(announced()).toContain('Copied')
    copyButton().click()
    await vi.advanceTimersByTimeAsync(2000)
    expect(announced()).toContain('Copied')
    await vi.advanceTimersByTimeAsync(500)
    expect(announced()).not.toContain('Copied')
    expect(writeText).toHaveBeenCalledTimes(2)
  })

  it('剪貼簿被拒：不顯示成功', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    await withUpgrade(writeText)
    copyButton().click()
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith(COMMAND)
    expect(copyButton().querySelector('.i-lucide-check')).toBeNull()
    expect(squash(find('[data-testid="update-check"]'))).not.toContain('Copied')
  })

  it('完整指令平常藏著，滑鼠停在按鈕上才顯示；不截斷，太長就換行', async () => {
    await withUpgrade(vi.fn())
    const css = await generate(classesIn(document.body))
    const tooltip = find('[role="tooltip"]')
    const holder = tooltip.parentElement!
    expect(resolve(css, holder).visibility).toBe('hidden')
    expect(resolve(css, holder, ['hover']).visibility).toBe('visible')

    const own = resolve(css, tooltip)
    expect(own['text-overflow']).toBeUndefined()
    expect(own['white-space']).toBeUndefined()
    expect(own['overflow-wrap']).toBe('break-word')
    expect(tooltip.textContent!.trim()).toBe(COMMAND)
  })

  it('沒有版本號的流程檔：名稱與狀態後面什麼都沒有', async () => {
    const { store } = await withWorkflow([
      { path: '/w/now', version: null, status: 'current' },
      { path: '/w/late', version: null, status: 'behind' },
      { path: '/w/dunno', version: null, status: null },
    ], '/w/now')
    store.workflowOthersOpen = true
    await nextTick()
    expect(rows().map(squash)).toEqual(['nowUp to date', 'lateBehind CLI Update', 'dunno'])
  })

  it('更新後流程檔不再寫版本號：改為已是最新、沒有版本與按鈕', async () => {
    const entry: WorkflowFilesEntry = { path: '/w/ds', version: '1.14.1', status: 'behind' }
    await withWorkflow([entry], '/w/ds')
    gateway.updateWorkflowFiles.mockResolvedValue({ ok: true })
    gateway.listWorkflowFiles.mockResolvedValue({ ok: true, entries: [{ ...entry, version: null, status: 'current' }] })
    rows()[0]!.querySelector('button')!.click()
    await flushPromises()
    expect(rows().map(squash)).toEqual(['dsUp to date'])
  })

  it('專案名稱取路徑最後一段，每一列停在名稱上看得到完整路徑', async () => {
    const { store } = await withWorkflow([
      { path: '/home/u/work/ds', version: '1.14.1', status: 'current' },
      { path: 'C:\\code\\api\\', version: '1.14.1', status: 'current' },
    ], '/home/u/work/ds')
    store.workflowOthersOpen = true
    await nextTick()
    expect(rows().map(row => row.querySelector('span[title]')!).map(name => [squash(name), name.getAttribute('title')]))
      .toEqual([['ds', '/home/u/work/ds'], ['api', 'C:\\code\\api\\']])
  })

  it('流程檔區只有標題與各列：沒有說明文字；清單只有目前專案時沒有 Other projects', async () => {
    await withWorkflow([{ path: '/w/ds', version: '1.14.1', status: 'current' }], '/w/ds')
    expect(squash(workflow()).replace(/ /g, '')).toBe('ProjectworkflowfilesdsUptodate1.14.1')
    expect(document.querySelector('[data-testid="workflow-others-toggle"]')).toBeNull()
  })

  it('目前專案不在清單與整份讀取失敗的句子照規格逐字', async () => {
    const { store } = await withWorkflow([{ path: '/w/a', version: '1.14.1', status: 'current' }], null)
    expect(squash(find('[data-testid="workflow-no-current"]'))).toBe('The current project isn\'t in your project list.')
    store.workflowFiles = null
    store.workflowFilesError = 'EACCES'
    await nextTick()
    expect(squash(workflow())).toBe('Project workflow files Can\'t read project workflow files: EACCES')
  })
})

describe('settings 的 AI tools 分頁', () => {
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

  it('打開 Settings 仍停在 Updates，分頁依序三個；換到 AI tools 才檢查', async () => {
    const store = await openSettings()
    expect(store.tab).toBe('updates')
    expect([...dialog().querySelectorAll('[role="tab"]')].map(tab => tab.textContent!.trim())).toEqual(['Updates', 'Connection', 'AI tools'])
    document.querySelector<HTMLButtonElement>('#settings-tab-connection')!.click()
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
    expect(dialog().querySelector('[data-testid="app-update"], [data-testid="openspec"], [data-testid="workflow-files"], [data-testid="cli-status"], dl')).toBeNull()
  })

  it('都沒登入：分頁按鈕沒有警示圖示', async () => {
    gateway.checkAiTools.mockResolvedValue({ ok: true, statuses: { claude: OUT, codex: OUT }, selected: null })
    await openSettings()
    await goToAiTools()
    expect(tabButton().textContent!.trim()).toBe('AI tools')
    expect(tabButton().querySelector('[aria-hidden]')).toBeNull()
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
    expect(store.tab).toBe('updates')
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
    expect(row('codex').textContent).toContain('Codex: Logged in')
    expect(row('codex').querySelector('input')!.checked).toBe(true)
  })

  it('等待登入時換到別的分頁：登入不中斷，換回來看得到結果', async () => {
    await openSettings()
    await goToAiTools()
    let finish!: (value: unknown) => void
    gateway.loginAiTool.mockReturnValue(new Promise(resolve => finish = resolve))
    buttonIn('codex', 'Log in')!.click()
    await nextTick()

    document.querySelector<HTMLButtonElement>('#settings-tab-updates')!.click()
    await flushPromises()
    await goToAiTools()
    expect(buttonIn('codex', 'Waiting for browser…')).toBeDefined()

    document.querySelector<HTMLButtonElement>('#settings-tab-updates')!.click()
    await flushPromises()
    finish({ kind: 'logged-in', statuses: { claude: IN, codex: IN } })
    gateway.checkAiTools.mockReturnValue(new Promise(() => {}))
    await flushPromises()
    await goToAiTools()
    expect(row('codex').textContent).toContain('Codex: Logged in')
    expect(row('codex').querySelector('input')!.checked).toBe(true)
  })

  it('目前分頁是 AI tools 時，內容區指向它', async () => {
    await openSettings()
    await goToAiTools()
    expect(tabButton().getAttribute('aria-selected')).toBe('true')
    expect(tabButton().classList.contains('tab-current')).toBe(true)
    expect(dialog().querySelector('[role="tabpanel"]')!.getAttribute('aria-labelledby')).toBe(tabButton().id)
  })

  it('在 AI tools 按 Tab，焦點在最後一顆與第一顆之間繞回', async () => {
    await openSettings()
    await goToAiTools()
    const close = dialog().querySelector<HTMLButtonElement>('[aria-label="Close settings"]')!
    const tab = (from: HTMLElement, shiftKey = false) => {
      from.focus()
      from.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true }))
      return document.activeElement
    }
    expect(tab(checkAgain())).toBe(close)
    expect(tab(close, true)).toBe(checkAgain())
  })
})
