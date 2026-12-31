// @vitest-environment jsdom
import type { CliSettings, CliUpdateCheck } from '../api'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useSettingsStore } from '../stores/settings'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import SettingsOpenspec from './SettingsOpenspec.vue'

const gateway = vi.hoisted(() => ({
  getCliSettings: vi.fn(),
  getDiagnostics: vi.fn(),
  checkAppUpdate: vi.fn(),
  applyCliPath: vi.fn(),
  redetectCli: vi.fn(),
  checkCliUpdate: vi.fn(),
  listWorkflowFiles: vi.fn(),
  listChanges: vi.fn(),
  listParked: vi.fn(),
  listArchived: vi.fn(),
  listProjects: vi.fn(),
}))

vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)

const COMMAND = 'pnpm add -g @fission-ai/openspec@latest'
const BIN = '/Users/demo/Library/pnpm/openspec'
const WORKING: CliSettings = { mode: 'auto', bin: BIN, version: '1.14.1', message: null }
const BROKEN: CliSettings = { mode: 'auto', bin: null, version: null, message: 'spawn openspec ENOENT' }
const GONE: CliSettings = { mode: 'override', bin: '/Users/demo/bin/openspec', version: null, message: 'does not exist' }

function squash(el: Element): string {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const words: string[] = []
  while (walker.nextNode())
    words.push(walker.currentNode.textContent!)
  return words.join(' ').replace(/\s+/g, ' ').trim()
}
const find = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const versionRow = () => find('[data-testid="openspec-version"]')
const locationRow = () => find('[data-testid="openspec-location"]')
const statusRow = () => find('[data-testid="cli-status"]')
const HINT = 'To upgrade openspec, run this in your terminal:'
const copyButton = () => document.querySelector<HTMLButtonElement>('[aria-label="Copy openspec upgrade command"]')
const button = (label: string) => [...document.querySelectorAll('button')].find(item => item.textContent!.trim() === label)!
const input = () => find<HTMLInputElement>('input[aria-label="Path to the openspec executable"]')
const order = () => [...document.querySelectorAll<HTMLElement>('[data-testid]')].map(el => el.dataset.testid)

async function render(current: CliSettings | null, check: CliUpdateCheck | null = null) {
  const store = useSettingsStore()
  store.settings = current
  store.updateCheck = check
  store.diagnostics = { configPath: '/Users/demo/Library/Application Support/specrun-app/config.json', projectPath: null, watching: true, appVersion: '0.0.0', canReveal: true }
  mount(SettingsOpenspec, { attachTo: document.body })
  await nextTick()
  return store
}

beforeEach(() => {
  document.body.innerHTML = ''
  setActivePinia(createPinia())
  vi.resetAllMocks()
  gateway.checkCliUpdate.mockResolvedValue({ status: 'current' })
  gateway.listWorkflowFiles.mockResolvedValue({ ok: true, entries: [] })
  gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: [] })
  gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
  gateway.listArchived.mockResolvedValue({ ok: true, targetPath: '/p', items: [] })
  gateway.listProjects.mockResolvedValue({ ok: true, snapshot: { projects: [], currentPath: null, badgesIncluded: true } })
})

afterEach(() => vi.useRealTimers())

describe('排列與三項的值', () => {
  it('可用時依序 Version、Location、Status', async () => {
    await render(WORKING)
    expect(order()).toEqual(['openspec-version', 'openspec-location', 'cli-status'])
    expect(squash(statusRow())).toBe('Status Specrun runs openspec to read your changes and specs Working')
    expect(squash(locationRow())).toContain('Found automatically')
    expect(squash(versionRow())).toBe('Version 1.14.1')
  })

  it('還沒取得結果：三項都是 —，沒有 Not working', async () => {
    await render(null)
    expect(squash(versionRow())).toBe('Version —')
    expect(squash(locationRow())).toBe('Location — Change')
    expect(squash(statusRow())).toBe('Status Specrun runs openspec to read your changes and specs —')
  })

  it('跑不動：Status、Location、Version，完整原因寫在 Status 的名稱下面', async () => {
    await render(BROKEN)
    expect(order()).toEqual(['cli-status', 'openspec-location', 'openspec-version'])
    expect(squash(statusRow())).toBe('Status spawn openspec ENOENT Not working')
    expect(squash(locationRow())).toBe('Location Not found Detect again Change')
    expect(squash(versionRow())).toBe('Version Unknown until openspec works —')
  })

  it('手動指定的路徑失效：Set by you、那個路徑與 Change，Use auto-detect 按 Change 後才出現', async () => {
    await render(GONE)
    expect(squash(locationRow())).toContain('Set by you')
    expect(locationRow().querySelector('[title]')!.getAttribute('title')).toBe(GONE.bin)
    expect(squash(statusRow())).toBe('Status does not exist Not working')
    expect(button('Detect again')).toBeUndefined()
    expect(button('Use auto-detect')).toBeUndefined()

    button('Change').click()
    await nextTick()
    expect(button('Use auto-detect')).toBeDefined()
  })

  it('路徑以短的寫法呈現，輔助工具讀得到完整的', async () => {
    await render({ ...WORKING, bin: '/Users/demo/Library/pnpm/global/5/node_modules/.bin/openspec' })
    const path = locationRow().querySelector('[title]')!
    expect(path.querySelector('[aria-hidden]')!.textContent).toBe('~/Library/…/.bin/openspec')
    expect(path.querySelector('.sr-only')!.textContent).toBe(path.getAttribute('title'))
  })
})

describe('路徑的兩種模式', () => {
  it('平常沒有輸入欄；按 Change 換成只有改路徑的一頁，帶入目前路徑並全選', async () => {
    await render(WORKING)
    expect(input()).toBeNull()
    button('Change').click()
    await nextTick()
    expect(input().value).toBe(BIN)
    expect(document.activeElement).toBe(input())
    expect([input().selectionStart, input().selectionEnd]).toEqual([0, BIN.length])
    expect(button('Change')).toBeUndefined()
    expect(button('Detect again')).toBeDefined()
    expect(order()).toEqual(['openspec-location'])
    expect(squash(locationRow())).toBe('Run which openspec in your terminal and paste the path here. Detect again Cancel Verify & apply')
    expect(gateway.redetectCli).not.toHaveBeenCalled()
  })

  it('改路徑的一頁由上到下是說明、輸入欄、原因、一排按鈕；重新偵測在左，另外兩顆在右', async () => {
    const store = await render(WORKING)
    button('Change').click()
    await nextTick()
    store.applyError = 'spawn /nope ENOENT'
    await nextTick()

    const hint = find('[data-testid="openspec-location"] > p')
    const reason = document.getElementById('openspec-path-error')!
    const stacked = [hint, input(), reason, button('Detect again'), button('Cancel'), button('Verify & apply')]
    for (const [index, item] of stacked.slice(1).entries())
      expect(stacked[index]!.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    const actions = button('Cancel').parentElement!
    expect(button('Verify & apply').parentElement).toBe(actions)
    expect(actions.contains(button('Detect again'))).toBe(false)
    const foot = actions.parentElement!
    expect(button('Detect again').parentElement).toBe(foot)
    const css = await generate(classesIn(document.body))
    expect(resolve(css, foot)['justify-content']).toBe('space-between')
    expect(resolve(css, actions).gap).toBe('6px')
  })

  it('沒有找到時按 Change 再按 Detect again 仍找不到：回到三項，焦點在 Change', async () => {
    await render(BROKEN)
    gateway.redetectCli.mockResolvedValue(BROKEN)
    button('Change').click()
    await nextTick()
    button('Detect again').click()
    await flushPromises()
    expect(input()).toBeNull()
    expect(order()).toEqual(['cli-status', 'openspec-location', 'openspec-version'])
    expect(document.activeElement).toBe(button('Change'))
  })

  it('自動偵測時按 Change 再按 Detect again：路徑換成偵測到的，輸入欄收起', async () => {
    await render(WORKING)
    gateway.redetectCli.mockResolvedValue({ ...WORKING, bin: '/opt/bin/openspec', version: '2.2.0' })
    button('Change').click()
    await nextTick()
    button('Detect again').click()
    await flushPromises()
    expect(gateway.redetectCli).toHaveBeenCalledOnce()
    expect(input()).toBeNull()
    expect(locationRow().querySelector('[title]')!.getAttribute('title')).toBe('/opt/bin/openspec')
    expect(squash(versionRow())).toContain('2.2.0')
    expect(squash(statusRow())).toContain('Working')
    expect(document.activeElement).toBe(button('Change'))
  })

  it('輸入欄裡的長路徑不縮短', async () => {
    const bin = '/Users/demo/Library/pnpm/global/5/node_modules/.bin/openspec'
    await render({ ...WORKING, bin })
    button('Change').click()
    await nextTick()
    expect(input().value).toBe(bin)
  })

  it('執行檔只是命令名時：畫面寫 openspec，輸入欄留空', async () => {
    await render({ ...WORKING, bin: 'openspec' })
    expect(squash(locationRow())).toContain('openspec')
    button('Change').click()
    await nextTick()
    expect(input().value).toBe('')
  })

  it('按 Cancel：輸入欄收起、焦點回到 Change，下次帶入生效的路徑', async () => {
    const store = await render(WORKING)
    button('Change').click()
    await nextTick()
    store.setDraft('/x/openspec')
    button('Cancel').click()
    await flushPromises()
    expect(input()).toBeNull()
    expect(document.activeElement).toBe(button('Change'))
    button('Change').click()
    await nextTick()
    expect(input().value).toBe(BIN)
  })

  it('驗證失敗：原因在輸入欄下面，輸入欄留著；按 Cancel 回去後 Status 仍是 Working', async () => {
    await render(WORKING)
    gateway.applyCliPath.mockResolvedValue({ ok: false, message: 'spawn /nope ENOENT' })
    button('Change').click()
    await nextTick()
    input().value = '/nope'
    input().dispatchEvent(new Event('input'))
    button('Verify & apply').click()
    await flushPromises()
    expect(squash(locationRow())).toContain('spawn /nope ENOENT')
    expect(input()).not.toBeNull()

    input().value = '/nope2'
    input().dispatchEvent(new Event('input'))
    await nextTick()
    expect(squash(locationRow())).not.toContain('ENOENT')

    button('Cancel').click()
    await nextTick()
    expect(squash(statusRow())).toContain('Working')
    expect(squash(statusRow())).not.toContain('Not working')
  })

  it('驗證失敗：輸入欄標成無效並以原因作說明，改動輸入後兩者消失', async () => {
    await render(WORKING)
    gateway.applyCliPath.mockResolvedValue({ ok: false, message: 'spawn /nope ENOENT' })
    button('Change').click()
    await nextTick()
    expect(input().hasAttribute('aria-invalid')).toBe(false)
    expect(input().hasAttribute('aria-describedby')).toBe(false)

    button('Verify & apply').click()
    await flushPromises()
    expect(input().getAttribute('aria-invalid')).toBe('true')
    const reason = document.getElementById(input().getAttribute('aria-describedby')!)!
    expect(reason.textContent!.trim()).toBe('spawn /nope ENOENT')

    input().value = '/nope2'
    input().dispatchEvent(new Event('input'))
    await nextTick()
    expect(input().hasAttribute('aria-invalid')).toBe(false)
    expect(input().hasAttribute('aria-describedby')).toBe(false)
  })

  it.each([
    ['在輸入欄按 Enter', input, (el: HTMLElement) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))],
    ['按 Verify & apply', () => button('Verify & apply'), (el: HTMLElement) => el.click()],
  ] as const)('%s 驗證失敗而焦點在停用期間掉了：回到原本那一個', async (_, control, submit) => {
    await render(WORKING)
    gateway.applyCliPath.mockResolvedValue({ ok: false, message: 'spawn /nope ENOENT' })
    button('Change').click()
    await nextTick()
    const from = control()
    from.focus()
    submit(from)
    from.blur()
    expect(document.activeElement).toBe(document.body)
    await flushPromises()
    expect(document.activeElement).toBe(control())
  })

  it('驗證途中焦點已移到別處：失敗後不搶回來', async () => {
    await render(WORKING)
    gateway.applyCliPath.mockResolvedValue({ ok: false, message: 'spawn /nope ENOENT' })
    button('Change').click()
    await nextTick()
    const elsewhere = document.body.appendChild(document.createElement('button'))
    input().focus()
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    elsewhere.focus()
    await flushPromises()
    expect(squash(locationRow())).toContain('spawn /nope ENOENT')
    expect(document.activeElement).toBe(elsewhere)
  })

  it('按 Enter 套用成功：收起、焦點回到 Change', async () => {
    await render(WORKING)
    gateway.applyCliPath.mockResolvedValue({ ok: true, settings: { ...WORKING, mode: 'override' } })
    button('Change').click()
    await nextTick()
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await flushPromises()
    expect(input()).toBeNull()
    expect(squash(locationRow())).toContain('Set by you')
    expect(document.activeElement).toBe(button('Change'))
  })

  it('改回自動偵測', async () => {
    await render({ ...WORKING, mode: 'override' })
    gateway.redetectCli.mockResolvedValue(WORKING)
    button('Change').click()
    await nextTick()
    button('Use auto-detect').click()
    await flushPromises()
    expect(input()).toBeNull()
    expect(squash(locationRow())).toContain('Found automatically')
    expect(document.activeElement).toBe(button('Change'))
  })

  it('找不到時按 Detect again 修好：順序恢復、焦點回到 Change', async () => {
    await render(BROKEN)
    gateway.redetectCli.mockResolvedValue(WORKING)
    button('Detect again').focus()
    button('Detect again').click()
    await flushPromises()
    expect(order()).toEqual(['openspec-version', 'openspec-location', 'cli-status'])
    expect(squash(statusRow())).toContain('Working')
    expect(document.activeElement).toBe(button('Change'))
  })

  it('找不到時按 Detect again 仍找不到：焦點留在 Detect again', async () => {
    await render(BROKEN)
    gateway.redetectCli.mockResolvedValue(BROKEN)
    button('Detect again').click()
    await flushPromises()
    expect(document.activeElement).toBe(button('Detect again'))
  })

  it.each([
    ['偵測', 'Detect again'],
    ['驗證', 'Verify & apply'],
  ])('%s 進行中：這一項的按鈕與輸入欄都不能按，按下的那一顆轉圈', async (kind, label) => {
    await render(WORKING)
    gateway.redetectCli.mockReturnValue(new Promise(() => {}))
    gateway.applyCliPath.mockReturnValue(new Promise(() => {}))
    button('Change').click()
    await nextTick()
    button(label).click()
    await nextTick()
    const controls = [...locationRow().querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input')]
    expect(controls).toHaveLength(4)
    expect(controls.every(control => control.disabled)).toBe(true)
    expect(controls.filter(control => control.querySelector('.animate-spin')).map(control => control.textContent!.trim()), kind).toEqual([label])
  })
})

describe('打開的結果晚到', () => {
  const NEXT: CliSettings = { mode: 'override', bin: '/opt/bin/openspec', version: '2.2.0', message: null }

  async function changeBeforeResult(current: CliSettings | null) {
    const store = await render(current)
    let answer!: (result: CliSettings) => void
    gateway.getCliSettings.mockReturnValue(new Promise<CliSettings>(resolve => answer = resolve))
    gateway.checkAppUpdate.mockResolvedValue({ status: 'current' })
    void store.open()
    button('Change').click()
    await nextTick()
    return {
      store,
      async arrive(result: CliSettings) {
        answer(result)
        await flushPromises()
      },
    }
  }
  function type(value: string) {
    input().value = value
    input().dispatchEvent(new Event('input'))
  }

  it('改過草稿：輸入欄不變', async () => {
    const { arrive } = await changeBeforeResult(WORKING)
    type('/x/openspec')
    input().setSelectionRange(2, 2)

    await arrive(NEXT)

    expect(input().value).toBe('/x/openspec')
    expect([input().selectionStart, input().selectionEnd]).toEqual([2, 2])
  })

  it.each([
    ['原本有路徑', WORKING],
    ['原本還沒有結果', null],
  ])('沒改過草稿（%s）：帶入新的生效路徑並全選', async (_, current) => {
    const { arrive } = await changeBeforeResult(current)

    await arrive(NEXT)

    expect(input().value).toBe(NEXT.bin)
    expect(document.activeElement).toBe(input())
    expect([input().selectionStart, input().selectionEnd]).toEqual([0, NEXT.bin!.length])
  })

  it('結果是跑不動：仍在改路徑的一頁，草稿與焦點還在', async () => {
    const { arrive } = await changeBeforeResult(WORKING)
    type('/x/openspec')
    const field = input()

    await arrive(BROKEN)

    expect(order()).toEqual(['openspec-location'])
    expect(input()).toBe(field)
    expect(field.value).toBe('/x/openspec')
    expect(document.activeElement).toBe(field)
  })

  it('草稿空白按 Verify 出現提示：結果帶入路徑時提示消失', async () => {
    const { arrive } = await changeBeforeResult(null)
    button('Verify & apply').click()
    await nextTick()
    expect(squash(locationRow())).toContain('Enter the path to the openspec executable.')

    await arrive(WORKING)

    expect(input().value).toBe(BIN)
    expect(squash(locationRow())).not.toContain('Enter the path to the openspec executable.')
    expect(input().hasAttribute('aria-invalid')).toBe(false)
  })
})

describe('進行中焦點移到升級指令的複製按鈕', () => {
  it.each([
    ['驗證成功', 'Verify & apply'],
    ['偵測完成', 'Detect again'],
  ])('%s後不被搶走', async (_, label) => {
    await render(WORKING, { status: 'available', latest: '1.15.0', command: COMMAND })
    gateway.applyCliPath.mockResolvedValue({ ok: true, settings: { ...WORKING, mode: 'override' } })
    gateway.redetectCli.mockResolvedValue(WORKING)
    gateway.checkCliUpdate.mockResolvedValue({ status: 'available', latest: '1.15.0', command: COMMAND })
    let reloaded!: () => void
    gateway.listChanges.mockReturnValue(new Promise((resolve) => {
      reloaded = () => resolve({ ok: true, targetPath: '/p', changes: [] })
    }))
    button('Change').click()
    await nextTick()
    button(label).click()
    await flushPromises()
    expect(input()).toBeNull()
    expect(button('Change').disabled).toBe(true)
    const copy = copyButton()!
    copy.focus()

    reloaded()
    await flushPromises()

    expect(button('Change').disabled).toBe(false)
    expect(document.activeElement).toBe(copy)
  })
})

describe('更新檢查', () => {
  it('打開 Settings：先顯示檢查中，取得結果後換成檢查結果', async () => {
    gateway.getCliSettings.mockResolvedValue(WORKING)
    gateway.getDiagnostics.mockResolvedValue(null)
    gateway.checkAppUpdate.mockResolvedValue({ status: 'current' })
    let answer!: (result: CliUpdateCheck) => void
    gateway.checkCliUpdate.mockReturnValue(new Promise<CliUpdateCheck>(resolve => answer = resolve))
    mount(SettingsOpenspec, { attachTo: document.body })

    await useSettingsStore().open()
    await flushPromises()
    expect(squash(versionRow())).toBe('Version Checking for updates… 1.14.1')

    answer({ status: 'available', latest: '1.15.0' })
    await flushPromises()
    expect(squash(versionRow())).toBe('Version 1.15.0 available 1.14.1')
  })

  it('檢查中', async () => {
    const store = await render(WORKING)
    store.checkingUpdate = true
    await nextTick()
    expect(squash(versionRow())).toBe('Version Checking for updates… 1.14.1')
  })

  it.each([
    [{ status: 'current' }, 'Version Up to date 1.14.1'],
    [{ status: 'unavailable' }, 'Version Can\'t check for updates right now 1.14.1'],
    [{ status: 'too-old' }, 'Version The Archived page and update checks need 1.14 or later 1.14.1'],
    [{ status: 'available', latest: '1.15.0' }, 'Version 1.15.0 available 1.14.1'],
  ] as const)('%o', async (check, expected) => {
    await render(WORKING, check as CliUpdateCheck)
    expect(squash(versionRow())).toBe(expected)
    expect(versionRow().querySelector('button')).toBeNull()
    expect(versionRow().querySelector('[role="tooltip"]')).toBeNull()
  })

  it('版本太舊的圖示是錯誤色', async () => {
    await render(WORKING, { status: 'too-old' })
    expect(versionRow().querySelector('.i-lucide-triangle-alert')!.classList).toContain('text-error')
  })

  async function withUpgrade(writeText: (text: string) => Promise<void> = vi.fn(), command = COMMAND) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    return render(WORKING, { status: 'available', latest: '1.15.0', command })
  }
  const code = () => versionRow().querySelector('code')

  it('有新版且附指令：Version 下面直接寫說明、完整指令與複製按鈕', async () => {
    await withUpgrade()
    expect(squash(versionRow())).toBe(`Version 1.15.0 available 1.14.1 ${HINT} ${COMMAND}`)
    expect(code()!.textContent).toBe(COMMAND)
    expect(copyButton()!.title).toBe('Copy openspec upgrade command')
    expect([...versionRow().querySelectorAll('button')]).toEqual([copyButton()])
    expect(versionRow().querySelector('[role="tooltip"]')).toBeNull()
  })

  it('按複製按鈕：寫入完整指令，短暫顯示已複製後復原', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn().mockResolvedValue(undefined)
    await withUpgrade(writeText)

    copyButton()!.click()
    await vi.advanceTimersByTimeAsync(0)
    expect(writeText).toHaveBeenCalledExactlyOnceWith(COMMAND)
    expect(copyButton()!.title).toBe('Copied')
    expect(copyButton()!.querySelector('.i-lucide-check')).not.toBeNull()

    await vi.advanceTimersByTimeAsync(2500)
    expect(copyButton()!.title).toBe('Copy openspec upgrade command')
    expect(copyButton()!.querySelector('.i-lucide-check')).toBeNull()
  })

  it('剪貼簿被拒：不顯示已複製', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    await withUpgrade(writeText)
    copyButton()!.click()
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith(COMMAND)
    expect(copyButton()!.title).toBe('Copy openspec upgrade command')
    expect(copyButton()!.querySelector('.i-lucide-check')).toBeNull()
  })

  it('很長的指令不用滑過就看得到全部，換行不截斷', async () => {
    const long = `pnpm add -g ${'@fission-ai/openspec@latest '.repeat(8).trim()}`
    await withUpgrade(vi.fn(), long)
    const css = await generate(classesIn(document.body))
    expect(code()!.textContent).toBe(long)
    expect(resolve(css, code()!)['overflow-wrap']).toBe('break-word')
    for (let element: Element | null = code(); element && element !== document.body; element = element.parentElement) {
      const own = resolve(css, element)
      expect(own.visibility).toBeUndefined()
      expect(own['white-space']).toBeUndefined()
      expect(own['text-overflow']).toBeUndefined()
    }
  })

  it('重新檢查中不顯示舊指令，查完再顯示', async () => {
    const store = await withUpgrade()
    let answer!: (result: CliUpdateCheck) => void
    gateway.checkCliUpdate.mockReturnValue(new Promise<CliUpdateCheck>(resolve => answer = resolve))
    void store.checkUpdate()
    await nextTick()
    expect(code()).toBeNull()
    expect(squash(versionRow())).not.toContain(HINT)
    expect(copyButton()).toBeNull()

    answer({ status: 'available', latest: '1.15.0', command: COMMAND })
    await flushPromises()
    expect(code()!.textContent).toBe(COMMAND)
  })

  it('openspec 不能用時不顯示指令', async () => {
    await render(BROKEN, { status: 'available', latest: '1.15.0', command: COMMAND })
    expect(versionRow().querySelector('code')).toBeNull()
    expect(squash(versionRow())).toBe('Version Unknown until openspec works —')
  })

  it.each([
    ['重新檢查', (store: ReturnType<typeof useSettingsStore>) => {
      gateway.checkCliUpdate.mockReturnValue(new Promise(() => {}))
      void store.checkUpdate()
    }],
    ['openspec 變成不能用', (store: ReturnType<typeof useSettingsStore>) => {
      store.settings = GONE
    }],
  ])('焦點在複製按鈕而指令框因%s消失：焦點移到 Change', async (_, hide) => {
    const store = await withUpgrade()
    copyButton()!.focus()
    hide(store)
    await flushPromises()
    expect(copyButton()).toBeNull()
    expect(document.activeElement).toBe(button('Change'))
  })

  it('焦點不在複製按鈕上時，指令框消失不搬焦點', async () => {
    const store = await withUpgrade()
    gateway.checkCliUpdate.mockReturnValue(new Promise(() => {}))
    void store.checkUpdate()
    await flushPromises()
    expect(document.activeElement).toBe(document.body)
  })

  it('輸入中的路徑不影響生效執行檔的檢查結果；結果不出 toast', async () => {
    const store = await render(WORKING, { status: 'available', latest: '1.15.0' })
    store.editPath()
    store.setDraft('/opt/openspec')
    store.cancelEditPath()
    await nextTick()
    expect(squash(versionRow())).toContain('1.15.0 available')
    expect(document.querySelector('[data-testid*="toast"], [role="alert"]')).toBeNull()
  })
})

describe('按鈕的距離與文字亮度', () => {
  const gapBetween = async (first: HTMLElement, second: HTMLElement) => {
    expect(second.parentElement).toBe(first.parentElement)
    const css = await generate(classesIn(document.body))
    for (const item of [first, second]) {
      const margins = Object.entries(resolve(css, item)).filter(([property, value]) => property.startsWith('margin') && value !== '0')
      expect(margins).toEqual([])
    }
    return resolve(css, first.parentElement!).gap
  }

  it('找不到 openspec：Detect again 與 Change 相距 6px，按 Change 後的 Cancel 與 Verify & apply 也是', async () => {
    await render(BROKEN)
    expect(await gapBetween(button('Detect again'), button('Change'))).toBe('6px')
    button('Change').click()
    await nextTick()
    expect(await gapBetween(button('Cancel'), button('Verify & apply'))).toBe('6px')
  })

  async function expectTextBrightness(labels: string[]) {
    const css = await generate(classesIn(document.body))
    const found = [...document.querySelectorAll<HTMLButtonElement>('button.btn')]
    expect(found.map(item => item.textContent!.trim())).toEqual(labels)
    for (const item of found) {
      const label = item.textContent!.trim()
      expect(resolve(css, item).color, label).toContain('var(--sr-text-2)')
      expect(resolve(css, item, ['hover']).color, label).toContain('var(--sr-text)')
      for (const child of item.querySelectorAll('*'))
        expect(resolve(css, child).color ?? 'inherit', label).toBe('inherit')
    }
  }

  it('每一顆按鈕平常是 text-2，滑過是 text：找不到 openspec 時與按 Change 後', async () => {
    await render(BROKEN)
    await expectTextBrightness(['Detect again', 'Change'])
    button('Change').click()
    await nextTick()
    await expectTextBrightness(['Detect again', 'Cancel', 'Verify & apply'])
  })

  it('每一顆按鈕平常是 text-2，滑過是 text：有升級指令時的 Change、Use auto-detect', async () => {
    await render({ ...WORKING, mode: 'override' }, { status: 'available', latest: '1.15.0', command: COMMAND })
    await expectTextBrightness(['Change'])
    button('Change').click()
    await nextTick()
    await expectTextBrightness(['Use auto-detect', 'Cancel', 'Verify & apply'])
  })

  it('路徑很長時，左邊的 Location 有最小寬度', async () => {
    await render({ ...WORKING, bin: `/opt/${'very-long-folder/'.repeat(12)}openspec` })
    const css = (await generate(classesIn(document.body))).replace(/@media[^{]*\{[\s\S]*?\n\}/g, '')
    const left = [...locationRow().querySelectorAll('p')].find(p => p.textContent!.trim() === 'Location')!.parentElement!
    expect(resolve(css, left)['min-width']).toBe('min-content')
  })

  it('路徑的數字等寬', async () => {
    await render(WORKING)
    const css = await generate(classesIn(document.body))
    expect(resolve(css, locationRow().querySelector('[title]')!)['--un-numeric-spacing']).toBe('tabular-nums')
  })
})
