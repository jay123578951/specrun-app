// @vitest-environment jsdom
import type { AiToolStatuses } from '../api/ai-tools'
import type { ProjectIntro, ProjectIntroRequest, ProjectIntroResult } from '../api/ask/types'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { useChangesStore } from '../stores/changes'
import { useProjectIntrosStore } from '../stores/project-intros'
import { useProjectsStore } from '../stores/projects'
import { askProject } from './ask-fixture'
import ProjectIntrosDialog from './ProjectIntrosDialog.vue'

const gateway = vi.hoisted(() => ({
  listProjectIntros: vi.fn(),
  saveProjectIntro: vi.fn(),
  writeProjectIntro: vi.fn(),
  checkAiTools: vi.fn(),
  getSelectedAiTool: vi.fn(),
  selectAiTool: vi.fn(),
  loginAiTool: vi.fn(),
}))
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

let stored: ProjectIntro[]
let runs: { request: ProjectIntroRequest, finish: (result?: ProjectIntroResult) => Promise<void> }[]

function serveTools(claude: boolean, codex: boolean, selected: 'claude' | 'codex' | null) {
  const status = (loggedIn: boolean) => ({ state: loggedIn ? 'logged-in' as const : 'logged-out' as const })
  const statuses: AiToolStatuses = { claude: status(claude), codex: status(codex) }
  gateway.getSelectedAiTool.mockResolvedValue(selected)
  gateway.checkAiTools.mockResolvedValue({ ok: true, statuses, selected })
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  stored = [{ path: '/ds', text: 'AI 寫的', by: 'ai' }, { path: '/ui', text: '自己寫的', by: 'user' }]
  runs = []
  gateway.listProjectIntros.mockImplementation(async () => ({ ok: true, intros: [...stored] }))
  gateway.saveProjectIntro.mockResolvedValue({ ok: true })
  gateway.writeProjectIntro.mockImplementation((request: ProjectIntroRequest) => new Promise<ProjectIntroResult>(resolve => runs.push({
    request,
    finish: async (result = { kind: 'written', intro: { path: request.path, text: '新的介紹', by: 'ai' } }) => {
      resolve(result)
      await flushPromises()
    },
  })))
  serveTools(true, false, 'claude')
  useProjectsStore().projects = ['ds', 'ui', 'project-1', 'p4', 'p5'].map(name => askProject(name))
})

async function opened() {
  const wrapper = mount(ProjectIntrosDialog, { attachTo: document.body })
  await flushPromises()
  const row = (name: string) => wrapper.get(`[data-project="/${name}"]`)
  const input = (name: string) => row(name).get<HTMLTextAreaElement>('textarea')
  const rewrite = async (name: string) => {
    await row(name).get('[data-test="rewrite"]').trigger('click')
    await flushPromises()
  }
  const status = (name: string) => row(name).get('[data-test="status"]').text()
  return { wrapper, row, input, rewrite, status }
}

async function type(input: ReturnType<Awaited<ReturnType<typeof opened>>['input']>, text: string) {
  input.element.focus()
  await input.setValue(text)
}

async function leave(input: ReturnType<Awaited<ReturnType<typeof opened>>['input']>) {
  input.element.blur()
  await flushPromises()
}

async function fill() {
  stored = []
  await useProjectIntrosStore().fill(['/ds', '/ui', '/project-1', '/p4', '/p5'], 'claude', '怎麼做？')
}

describe('視窗的內容', () => {
  it('依清單順序列出；背後正在補的顯示狀態且沒有 Rewrite', async () => {
    await fill()
    const { wrapper, row, input, status } = await opened()
    expect(wrapper.findAll('h3').map(each => each.text())).toEqual(['ds', 'ui', 'project-1', 'p4', 'p5'])
    expect(['ds', 'ui', 'project-1'].map(status)).toEqual(['Reading the project', 'Reading the project', 'Reading the project'])
    expect(['p4', 'p5'].map(status)).toEqual(['Waiting', 'Waiting'])
    expect(wrapper.find('[data-test="rewrite"]').exists()).toBe(false)
    expect(input('ds').element.readOnly).toBe(true)
    expect(input('p4').element.readOnly).toBe(false)

    await runs[0]!.finish()
    expect(input('ds').element.value).toBe('新的介紹')
    expect(input('ds').element.readOnly).toBe(false)
    expect(row('ds').find('[data-test="rewrite"]').exists()).toBe(true)
  })

  it('還沒有介紹時輸入框是空的，有提示文字', async () => {
    const { input } = await opened()
    expect(input('project-1').element.value).toBe('')
    expect(input('project-1').attributes('placeholder')).toContain('next time')
  })

  it('讀不到時寫出原因與 Try again，沒有輸入框', async () => {
    gateway.listProjectIntros.mockResolvedValueOnce({ ok: false, message: 'Could not read the project intros: broken' })
    const wrapper = mount(ProjectIntrosDialog, { attachTo: document.body })
    await flushPromises()
    expect(wrapper.text().split('Could not read the project intros')).toHaveLength(2)
    expect(wrapper.get('[data-test="read-failed"]').text()).toContain('broken')
    expect(wrapper.find('textarea').exists()).toBe(false)
    await wrapper.get('[data-test="retry"]').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('textarea')).toHaveLength(5)
  })

  it('讀取中寫 Loading…，沒有輸入框；讀到後換成清單', async () => {
    let finish!: (value: unknown) => void
    gateway.listProjectIntros.mockReturnValueOnce(new Promise(resolve => finish = resolve))
    const wrapper = mount(ProjectIntrosDialog, { attachTo: document.body })
    await flushPromises()
    expect(wrapper.findAll('[role="status"]').map(each => each.text())).toContain('Loading…')
    expect(wrapper.find('textarea').exists()).toBe(false)
    finish({ ok: true, intros: [] })
    await flushPromises()
    expect(wrapper.text()).not.toContain('Loading…')
    expect(wrapper.findAll('textarea')).toHaveLength(5)
  })

  it('沒寫成的原因，自己寫好之後消失', async () => {
    await fill()
    const { row, input } = await opened()
    await runs[0]!.finish({ kind: 'failed', reason: 'You\'ve hit your limit.', toolFailed: true })
    expect(row('ds').get('[data-test="write-failure"]').text()).toContain('Could not write this intro.')
    expect(row('ds').text()).toContain('You\'ve hit your limit.')
    await type(input('ds'), '我寫的')
    await leave(input('ds'))
    expect(row('ds').find('[data-test="write-failure"]').exists()).toBe(false)
  })
})

describe('修改介紹', () => {
  it('離開輸入框就存，顯示 Saved；沒改不存', async () => {
    const { input, status } = await opened()
    input('ds').element.focus()
    await leave(input('ds'))
    expect(gateway.saveProjectIntro).not.toHaveBeenCalled()
    await type(input('ds'), '改過')
    await leave(input('ds'))
    expect(gateway.saveProjectIntro).toHaveBeenCalledWith('/ds', '改過')
    expect(status('ds')).toBe('Saved')
  })

  it('還在輸入框裡就關閉也會存', async () => {
    const { wrapper, input } = await opened()
    await type(input('ds'), '改過')
    wrapper.unmount()
    await flushPromises()
    expect(gateway.saveProjectIntro).toHaveBeenCalledWith('/ds', '改過')
  })

  it('關閉時才發現存不進去，跳提示', async () => {
    gateway.saveProjectIntro.mockResolvedValue({ ok: false, message: 'Could not save this intro: full' })
    const { wrapper, input } = await opened()
    await type(input('ds'), '改過')
    wrapper.unmount()
    await flushPromises()
    expect(useChangesStore().toasts.map(toast => toast.message)).toEqual(['Could not save this intro: full'])
  })

  it('存不進去時字還在，下方寫出原因', async () => {
    gateway.saveProjectIntro.mockResolvedValue({ ok: false, message: 'Could not save this intro: full' })
    const { row, input } = await opened()
    await type(input('ds'), '改過')
    await leave(input('ds'))
    expect(input('ds').element.value).toBe('改過')
    expect(row('ds').get('[data-test="save-failure"]').text()).toBe('Could not save this intro: full')
  })

  it('正在打字時別的專案寫好不影響；焦點在上面但沒打字時跟著更新', async () => {
    await fill()
    const { input } = await opened()
    await type(input('p4'), '打到一半')
    await runs[0]!.finish()
    expect(input('p4').element.value).toBe('打到一半')
    input('ui').element.focus()
    await runs[1]!.finish()
    expect(input('ui').element.value).toBe('新的介紹')
    await leave(input('ui'))
    expect(gateway.saveProjectIntro).not.toHaveBeenCalledWith('/ui', expect.anything())
  })

  it('打字中的排隊專案輪到時，先存起打的字，不讓 AI 寫', async () => {
    await fill()
    const { input, status } = await opened()
    await type(input('p4'), '打到一半')
    await runs[0]!.finish()
    expect(gateway.saveProjectIntro).toHaveBeenCalledWith('/p4', '打到一半')
    expect(input('p4').element.readOnly).toBe(false)
    expect(status('p4')).toBe('Saved')
  })
})

describe('重寫介紹', () => {
  it('由 AI 寫的不用確認；寫好之前保留原本的介紹', async () => {
    const { row, input, rewrite, status } = await opened()
    ;(row('ds').get('[data-test="rewrite"]').element as HTMLElement).focus()
    await rewrite('ds')
    expect(runs.map(run => run.request.path)).toEqual(['/ds'])
    expect(status('ds')).toBe('Reading the project')
    expect(input('ds').element.value).toBe('AI 寫的')
    expect(document.activeElement).toBe(row('ds').element)
    await runs[0]!.finish()
    expect(input('ds').element.value).toBe('新的介紹')
  })

  it('使用者寫的先確認；取消後焦點回到 Rewrite', async () => {
    const { row, rewrite } = await opened()
    await rewrite('ui')
    expect(document.activeElement).toBe(row('ui').get('[data-test="cancel-rewrite"]').element)
    await row('ui').get('[data-test="cancel-rewrite"]').trigger('click')
    await flushPromises()
    expect(runs).toHaveLength(0)
    expect(document.activeElement).toBe(row('ui').get('[data-test="rewrite"]').element)
  })

  it('確認後開始寫', async () => {
    const { row, rewrite } = await opened()
    await rewrite('ui')
    await row('ui').get('[data-test="confirm-rewrite"]').trigger('click')
    await flushPromises()
    expect(runs.map(run => run.request.path)).toEqual(['/ui'])
    expect(document.activeElement).toBe(row('ui').element)
  })

  it('剛改完就按：先存，再問', async () => {
    const { row, input, rewrite } = await opened()
    await type(input('ds'), '改過')
    await rewrite('ds')
    expect(gateway.saveProjectIntro).toHaveBeenCalledWith('/ds', '改過')
    expect(row('ds').find('[data-test="confirm"]').exists()).toBe(true)
    expect(runs).toHaveLength(0)
  })

  it('存不進去就不重寫', async () => {
    gateway.saveProjectIntro.mockResolvedValue({ ok: false, message: 'full' })
    const { input, rewrite } = await opened()
    await type(input('ds'), '改過')
    await rewrite('ds')
    expect(runs).toHaveLength(0)
    expect(input('ds').element.value).toBe('改過')
  })

  it('確認用哪一家的期間，按鈕寫 Checking your AI tools', async () => {
    gateway.getSelectedAiTool.mockReturnValue(new Promise(() => {}))
    const { row, rewrite } = await opened()
    await rewrite('ds')
    expect(row('ds').get('[data-test="rewrite"]').text()).toBe('Checking your AI tools')
  })

  it('都沒登入時列出工具清單，切回 App 重新檢查；登入後收起，不自動寫', async () => {
    serveTools(false, false, null)
    const { wrapper, rewrite } = await opened()
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
    await rewrite('ds')
    expect(wrapper.find('[role="radiogroup"]').exists()).toBe(true)
    serveTools(false, true, 'codex')
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(wrapper.find('[role="radiogroup"]').exists()).toBe(false)
    expect(runs).toHaveLength(0)
  })
})

describe('其他情境', () => {
  it('清空後存空字串', async () => {
    const { input } = await opened()
    await type(input('ds'), '')
    await leave(input('ds'))
    expect(gateway.saveProjectIntro).toHaveBeenCalledWith('/ds', '')
    expect(useProjectIntrosStore().introOf('/ds')).toBeNull()
  })

  it('排隊時自己寫好就不再排隊', async () => {
    await fill()
    const { input, status } = await opened()
    await type(input('p4'), '自己寫')
    await leave(input('p4'))
    expect(status('p4')).toBe('Saved')
    await runs[0]!.finish()
    expect(runs.map(run => run.request.path)).not.toContain('/p4')
  })

  it('重寫失敗時原本的介紹還在，下方寫出原因', async () => {
    const { row, input, rewrite } = await opened()
    await rewrite('ds')
    await runs[0]!.finish({ kind: 'failed', reason: 'network', toolFailed: false })
    expect(input('ds').element.value).toBe('AI 寫的')
    expect(row('ds').get('[data-test="write-failure"]').text()).toContain('network')
  })

  it('已經有 3 個在寫時顯示 Waiting，有一個結束後先寫它', async () => {
    await fill()
    stored = [{ path: '/p5', text: '舊的', by: 'ai' }]
    const { rewrite, status } = await opened()
    await runs[0]!.finish()
    await useProjectIntrosStore().load()
    await flushPromises()
    await rewrite('ds')
    expect(status('ds')).toBe('Waiting')
    await runs[1]!.finish()
    expect(runs.at(-1)!.request.path).toBe('/ds')
  })

  it('確認裡按 Esc 等於取消，視窗不關', async () => {
    const { row, rewrite } = await opened()
    await rewrite('ui')
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.activeElement!.dispatchEvent(event)
    await flushPromises()
    expect(event.defaultPrevented).toBe(true)
    expect(row('ui').find('[data-test="confirm"]').exists()).toBe(false)
    expect(document.activeElement).toBe(row('ui').get('[data-test="rewrite"]').element)
  })

  it('焦點在確認框本身時按 Esc 也只取消確認', async () => {
    const { row, rewrite } = await opened()
    await rewrite('ui')
    const box = row('ui').get<HTMLElement>('[data-test="confirm"]').element
    box.focus()
    expect(document.activeElement).toBe(box)
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    box.dispatchEvent(event)
    await flushPromises()
    expect(event.defaultPrevented).toBe(true)
    expect(row('ui').find('[data-test="confirm"]').exists()).toBe(false)
    expect(document.activeElement).toBe(row('ui').get('[data-test="rewrite"]').element)
    expect(runs).toHaveLength(0)
  })

  it('清單列著時再按 Rewrite：不執行 AI，把清單捲到看得到；登入後再按才寫', async () => {
    const scroll = vi.fn()
    HTMLElement.prototype.scrollIntoView = scroll
    onTestFinished(() => {
      delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView
    })
    const { wrapper, rewrite } = await opened()
    await rewrite('ds')
    serveTools(false, false, 'claude')
    await runs[0]!.finish({ kind: 'failed', reason: 'expired', toolFailed: true })
    scroll.mockClear()

    await rewrite('ds')

    expect(runs).toHaveLength(1)
    expect(wrapper.find('[role="radiogroup"]').exists()).toBe(true)
    expect(scroll.mock.contexts).toEqual([wrapper.get('[data-test="tools"]').element])
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' })

    const status = { state: 'logged-in' as const }
    gateway.loginAiTool.mockResolvedValue({ kind: 'logged-in', statuses: { claude: status, codex: status } })
    await wrapper.get('[aria-label="Log in (Claude Code)"]').trigger('click')
    await flushPromises()
    expect(runs).toHaveLength(1)
    await rewrite('ds')
    expect(runs).toHaveLength(2)
  })

  it.each(['關掉視窗之前', '關掉視窗之後'])('%s查到沒登入，在別處登入後再打開：清單收起，按 Rewrite 直接開始寫', async (when) => {
    const first = await opened()
    await first.rewrite('ds')
    serveTools(false, false, 'claude')
    const expire = () => runs[0]!.finish({ kind: 'failed', reason: 'expired', toolFailed: true })
    if (when === '關掉視窗之前')
      await expire()
    first.wrapper.unmount()
    if (when === '關掉視窗之後')
      await expire()
    expect(useProjectIntrosStore().listsTools).toBe(true)
    gateway.checkAiTools.mockClear()

    const again = await opened()
    expect(again.wrapper.find('[role="radiogroup"]').exists()).toBe(false)
    expect(again.row('ds').text()).toContain('expired')
    await again.rewrite('ds')

    expect(runs).toHaveLength(2)
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
  })

  it('在視窗裡登入 Codex 後清單收起，不自動寫，焦點留在視窗裡', async () => {
    serveTools(false, false, null)
    const status = (loggedIn: boolean) => ({ state: loggedIn ? 'logged-in' as const : 'logged-out' as const })
    gateway.loginAiTool.mockResolvedValue({ kind: 'logged-in', statuses: { claude: status(false), codex: status(true) } })
    const { wrapper, rewrite } = await opened()
    await rewrite('ds')
    const login = wrapper.get('[aria-label="Log in (Codex)"]')
    ;(login.element as HTMLElement).focus()
    await login.trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="radiogroup"]').exists()).toBe(false)
    expect(runs).toHaveLength(0)
    expect(document.activeElement).not.toBe(document.body)
  })

  it('很長的名稱截斷、很長的原因換行', async () => {
    const long = 'a-very-long-project-name'.repeat(5)
    useProjectsStore().projects = [askProject(long)]
    const { row, rewrite } = await opened()
    await rewrite(long)
    await runs[0]!.finish({ kind: 'failed', reason: 'x'.repeat(300), toolFailed: false })
    expect(row(long).get('h3').classes()).toContain('truncate')
    expect(row(long).get('h3').attributes('title')).toBe(long)
    expect(row(long).get('[data-test="write-failure"] > div').classes()).toContain('[overflow-wrap:anywhere]')
  })
})

describe('補充情境', () => {
  it('存不進去後，那個專案自己寫好也不換掉打的字', async () => {
    gateway.saveProjectIntro.mockResolvedValue({ ok: false, message: 'full' })
    await fill()
    const { input } = await opened()
    await type(input('p4'), '打到一半')
    await runs[0]!.finish()
    const own = runs.find(run => run.request.path === '/p4')!
    await own.finish()
    expect(useProjectIntrosStore().introOf('/p4')?.text).toBe('新的介紹')
    expect(input('p4').element.value).toBe('打到一半')
  })

  it('清空後下次送出問題會請 AI 重寫', async () => {
    gateway.saveProjectIntro.mockImplementation(async (path: string) => {
      stored = stored.filter(intro => intro.path !== path)
      return { ok: true }
    })
    const { input } = await opened()
    await type(input('ds'), '  \n ')
    await leave(input('ds'))
    expect(gateway.saveProjectIntro).toHaveBeenCalledWith('/ds', '')
    await useProjectIntrosStore().fill(['/ds', '/ui'], 'claude', '問題')
    expect(runs.map(run => run.request.path)).toEqual(['/ds'])
  })

  it('剛改完就按而存檔還沒回來：存完才詢問，只存一次', async () => {
    let done!: (result: { ok: true }) => void
    gateway.saveProjectIntro.mockReturnValue(new Promise(resolve => done = resolve))
    const { row, input, rewrite } = await opened()
    await type(input('ds'), '改過')
    await rewrite('ds')
    expect(row('ds').find('[data-test="confirm"]').exists()).toBe(false)
    expect(runs).toHaveLength(0)
    done({ ok: true })
    await flushPromises()
    expect(row('ds').find('[data-test="confirm"]').exists()).toBe(true)
    expect(gateway.saveProjectIntro).toHaveBeenCalledTimes(1)
  })

  it('重新開始寫時原因消失；關閉再打開原因還在', async () => {
    const first = await opened()
    await first.rewrite('ds')
    await runs[0]!.finish({ kind: 'failed', reason: 'network', toolFailed: false })
    first.wrapper.unmount()
    const { row, rewrite } = await opened()
    expect(row('ds').text()).toContain('network')
    await rewrite('ds')
    expect(row('ds').find('[data-test="write-failure"]').exists()).toBe(false)
  })

  it('關閉視窗不停止正在寫的', async () => {
    const { wrapper, rewrite } = await opened()
    const signals: AbortSignal[] = []
    gateway.writeProjectIntro.mockImplementation((_request: ProjectIntroRequest, signal: AbortSignal) => {
      signals.push(signal)
      return new Promise(() => {})
    })
    await rewrite('ds')
    wrapper.unmount()
    await flushPromises()
    expect(signals.map(signal => signal.aborted)).toEqual([false])
    expect(useProjectIntrosStore().statusOf('/ds')).toBe('writing')
  })

  it('按 Rewrite 沒寫成而且可能是登入過期時列出工具清單', async () => {
    const { wrapper, input, rewrite } = await opened()
    await rewrite('ds')
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
    serveTools(false, false, 'claude')
    await runs[0]!.finish({ kind: 'failed', reason: 'expired', toolFailed: true })
    expect(wrapper.find('[role="radiogroup"]').exists()).toBe(true)
    expect(input('ds').element.value).toBe('AI 寫的')
  })

  it('兩家都登入但沒選過：列出清單，選了之後收起、不自動寫，焦點留在視窗裡', async () => {
    serveTools(true, true, null)
    gateway.selectAiTool.mockResolvedValue({ ok: true })
    const { wrapper, rewrite } = await opened()
    await rewrite('ds')
    expect(runs).toHaveLength(0)
    const radio = wrapper.get<HTMLInputElement>('input[value="codex"]')
    radio.element.focus()
    await radio.setValue(true)
    await flushPromises()
    expect(wrapper.find('[role="radiogroup"]').exists()).toBe(false)
    expect(runs).toHaveLength(0)
    expect(wrapper.element.contains(document.activeElement)).toBe(true)
  })

  it('沒有列工具清單時切回 App 不檢查', async () => {
    await opened()
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
  })

  it('按 Try again 後按鈕消失，焦點留在視窗裡', async () => {
    gateway.listProjectIntros.mockResolvedValueOnce({ ok: false, message: 'broken' })
    const wrapper = mount(ProjectIntrosDialog, { attachTo: document.body })
    await flushPromises()
    const retry = wrapper.get<HTMLElement>('[data-test="retry"]')
    retry.element.focus()
    await retry.trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="retry"]').exists()).toBe(false)
    expect(document.activeElement).not.toBe(document.body)
    expect(document.querySelector('dialog')!.contains(document.activeElement)).toBe(true)
  })

  it('只在改過的那一個專案旁顯示 Saved', async () => {
    const { input, status } = await opened()
    await type(input('ui'), '改過')
    await leave(input('ui'))
    expect(['ds', 'ui', 'project-1'].map(status)).toEqual(['', 'Saved', ''])
  })
})

describe('輸入框與 Rewrite 的排法', () => {
  const LINE = 22

  // jsdom has no layout: fake `scrollHeight` as one line per `\n`, and 0 while the <dialog> is closed, as browsers report for hidden content
  beforeEach(() => {
    Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', {
      configurable: true,
      get(this: HTMLTextAreaElement) {
        if (this.closest('dialog')?.open === false)
          return 0
        return Math.max(this.rows, this.value.split('\n').length) * LINE
      },
    })
    return () => {
      delete (HTMLTextAreaElement.prototype as { scrollHeight?: number }).scrollHeight
    }
  })

  const lines = (count: number) => Array.from({ length: count }, (_, index) => `第 ${index} 行`).join('\n')

  it('每個專案的 Rewrite 都在輸入框裡、排在文字區後面', async () => {
    const { row } = await opened()
    for (const name of ['ds', 'ui', 'project-1']) {
      const box = row(name).get('[data-test="box"]')
      const controls = box.findAll('textarea, button').map(each => each.element.tagName)
      expect(controls).toEqual(['TEXTAREA', 'BUTTON'])
      expect(box.get('button').attributes('data-test')).toBe('rewrite')
    }
  })

  it('按在文字區以外的地方，游標進到那一個文字區', async () => {
    const { row, input } = await opened()
    for (const name of ['ds', 'ui']) {
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      row(name).get('[data-test="box"]').element.dispatchEvent(event)
      expect(document.activeElement).toBe(input(name).element)
      expect(event.defaultPrevented).toBe(true)
    }
  })

  it('按在文字區或 Rewrite 上不攔下瀏覽器原本的動作', async () => {
    const { row, input } = await opened()
    for (const target of [input('ds').element, row('ds').get('[data-test="rewrite"] span').element]) {
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      target.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
    }
  })

  it.each(['打開時才讀介紹', '介紹已經讀好'])('%s：第一次打開時每個文字區跟著自己的文字高', async (when) => {
    stored = [{ path: '/ds', text: lines(4), by: 'ai' }, { path: '/ui', text: lines(30), by: 'user' }]
    if (when === '介紹已經讀好')
      await useProjectIntrosStore().load()
    const { input } = await opened()
    expect(['ds', 'ui', 'project-1'].map(name => input(name).element.style.height)).toEqual(['88px', '200px', '44px'])
  })

  it('打字與 AI 寫好之後高度跟著變', async () => {
    const { input, rewrite } = await opened()
    await type(input('ds'), lines(5))
    await flushPromises()
    expect(input('ds').element.style.height).toBe('110px')
    await type(input('ds'), '一行')
    await flushPromises()
    expect(input('ds').element.style.height).toBe('44px')
    await leave(input('ds'))
    await rewrite('project-1')
    await runs[0]!.finish({ kind: 'written', intro: { path: '/project-1', text: lines(6), by: 'ai' } })
    expect(input('project-1').element.style.height).toBe('132px')
  })
})
