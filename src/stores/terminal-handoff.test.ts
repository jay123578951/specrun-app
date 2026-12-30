import type { Turn } from '../api/ask/types'
import type { OpenTerminalResult, TerminalId } from '../api/terminals'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { handoffText } from '../api/ask/handoff'
import { askProject, askRecord } from '../components/ask-fixture'
import { useChangesStore } from './changes'
import { useProjectsStore } from './projects'
import { useTerminalHandoffStore } from './terminal-handoff'

const gateway = vi.hoisted(() => ({
  listTerminals: vi.fn(),
  selectTerminal: vi.fn(),
  openInTerminal: vi.fn(),
  getSelectedAiTool: vi.fn(),
  checkAiTools: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

const ASKED = { record: 'a', turn: 0 }
const TURNS = askRecord('a', 'done').turns

const store = () => useTerminalHandoffStore()
const toasts = () => useChangesStore().toasts.map(toast => [toast.tone, toast.message, toast.detail])
const open = (asked = ASKED) => store().open(asked, TURNS, '/ds')

function serveTerminals(terminals: TerminalId[], selected: TerminalId | null = null) {
  gateway.listTerminals.mockResolvedValue({ terminals, selected })
}

function reopenApp() {
  setActivePinia(createPinia())
}

beforeEach(() => {
  reopenApp()
  vi.resetAllMocks()
  gateway.selectTerminal.mockResolvedValue({ ok: true })
  gateway.openInTerminal.mockResolvedValue({ ok: true })
  gateway.getSelectedAiTool.mockResolvedValue('claude')
  serveTerminals(['rex', 'ghostty', 'terminal'])
})

describe('選擇終端機', () => {
  it('還沒選過時是 Terminal', async () => {
    await store().load()
    expect(store().terminal).toBe('terminal')
  })

  it('選一次就記住：重開 App 後仍是 Rex', async () => {
    serveTerminals(['rex', 'terminal'], 'rex')
    reopenApp()
    await store().load()
    expect(store().terminal).toBe('rex')
  })

  it('只是選：馬上換掉並記住，不打開', async () => {
    await store().load()
    await store().select('ghostty')
    expect(store().terminal).toBe('ghostty')
    expect(gateway.selectTerminal).toHaveBeenCalledWith('ghostty')
    expect(gateway.openInTerminal).not.toHaveBeenCalled()
  })

  it('清單還在讀的時候選了別的，讀回來的舊值不蓋掉', async () => {
    let finish!: (result: { terminals: TerminalId[], selected: TerminalId | null }) => void
    gateway.listTerminals.mockReturnValue(new Promise(resolve => finish = resolve))
    const loading = store().load()
    await store().select('ghostty')
    finish({ terminals: ['rex', 'ghostty', 'terminal'], selected: 'rex' })
    await loading
    expect(store().terminal).toBe('ghostty')
  })

  it('設定檔不能寫入：這次執行期間仍用選的，重開 App 後回到原本的', async () => {
    gateway.selectTerminal.mockResolvedValue({ ok: false, message: 'x' })
    await store().load()
    await store().select('rex')
    await store().load()
    expect(store().terminal).toBe('rex')
    reopenApp()
    await store().load()
    expect(store().terminal).toBe('terminal')
  })
})

describe('列出哪些終端機', () => {
  it('記住的被移除時用 Terminal，裝回來就恢復', async () => {
    serveTerminals(['terminal'], 'rex')
    await store().load()
    expect(store().terminal).toBe('terminal')
    expect(gateway.selectTerminal).not.toHaveBeenCalled()
    serveTerminals(['rex', 'terminal'], 'rex')
    await store().load()
    expect(store().terminal).toBe('rex')
  })

  it('重讀期間沿用上次的清單與名稱', async () => {
    serveTerminals(['rex', 'terminal'], 'rex')
    await store().load()
    gateway.listTerminals.mockReturnValue(new Promise(() => {}))
    void store().load()
    expect([store().terminals, store().terminal]).toEqual([['rex', 'terminal'], 'rex'])
  })

  it('讀清單本身失敗時只列 Terminal', async () => {
    gateway.listTerminals.mockRejectedValue(new Error('boom'))
    await store().load()
    expect([store().terminals, store().terminal]).toEqual([['terminal'], 'terminal'])
  })
})

describe('開在哪個資料夾', () => {
  const ds = { path: '/ds', name: 'ds' }
  const ui = { path: '/ui', name: 'ui' }
  const turn = (answered: typeof ds[], overrides: Partial<Turn> = {}) => ({
    ...askRecord('a', 'done', { answer: { projects: answered, conclusion: '', body: '', sources: [] } }).turns[0],
    ...overrides,
  }) as Turn
  const stepIn = (project: string) => ({ kind: 'read' as const, project, label: 'x', at: 0 })

  beforeEach(() => {
    useProjectsStore().projects = [askProject('ds'), askProject('ui', true), askProject('web')]
  })

  it('回答列出的第一個專案，不看查過的與指定的', () => {
    expect(store().folderOf(turn([ui, ds], { steps: [stepIn('web')], scope: [askProject('web')] }))).toEqual(ui)
  })

  it('回答沒寫時用先查的那一個', () => {
    expect(store().folderOf(turn([], { steps: [stepIn('web'), stepIn('ds')], scope: [ds] }))?.path).toBe('/web')
  })

  it('查過但不在清單、也沒指定的略過', () => {
    expect(store().folderOf(turn([], { steps: [stepIn('gone'), stepIn('ds')] }))?.path).toBe('/ds')
  })

  it('沒查過時用指定的', () => {
    expect(store().folderOf(turn([], { scope: [ds] }))?.path).toBe('/ds')
  })

  it('都沒有時用側欄目前的專案', () => {
    expect(store().folderOf(turn([]))?.path).toBe('/ui')
  })

  it('沒有任何資料夾', () => {
    useProjectsStore().projects = []
    expect(store().folderOf(turn([]))).toBeNull()
  })
})

describe('用哪一家 AI', () => {
  const sentTool = () => gateway.openInTerminal.mock.calls[0]![0].tool

  it('打開的是 Settings 選的那一家，不管回答的是哪一家', async () => {
    gateway.getSelectedAiTool.mockResolvedValue('codex')
    await open()
    expect(sentTool()).toBe('codex')
  })

  it('還沒選過時用回答這一次的那一家', async () => {
    gateway.getSelectedAiTool.mockResolvedValue(null)
    const turns = askRecord('a', 'done', { tool: 'codex' }).turns
    await store().open(ASKED, turns, '/ds')
    expect(sentTool()).toBe('codex')
  })

  it('讀不到選的是哪一家時用回答這一次的那一家', async () => {
    gateway.getSelectedAiTool.mockRejectedValue(new Error('boom'))
    await open()
    expect(sentTool()).toBe('claude')
    expect(toasts()).toEqual([['success', 'Opened in Terminal', undefined]])
  })

  it('不檢查登入狀態', async () => {
    await open()
    gateway.getSelectedAiTool.mockResolvedValue(null)
    await open()
    expect(gateway.openInTerminal).toHaveBeenCalledTimes(2)
    expect(gateway.checkAiTools).not.toHaveBeenCalled()
  })
})

describe('打開與打不開', () => {
  it('送出終端機、工具、資料夾與內容', async () => {
    await open()
    expect(gateway.openInTerminal).toHaveBeenCalledWith({ terminal: 'terminal', tool: 'claude', project: '/ds', text: handoffText(TURNS) })
  })

  it('成功兩次只留一則綠色提示', async () => {
    await open()
    await open()
    expect(toasts()).toEqual([['success', 'Opened in Terminal', undefined]])
  })

  it('失敗：紅色提示直接寫原因，可以再按，只留最後一則', async () => {
    gateway.openInTerminal.mockResolvedValueOnce({ ok: false, reason: '第一次' }).mockResolvedValueOnce({ ok: false, reason: '第二次' })
    await open()
    expect(toasts()).toEqual([['error', '第一次', undefined]])
    expect(store().opening).toBeNull()
    await open()
    expect(toasts()).toEqual([['error', '第二次', undefined]])
    await open()
    expect(toasts()).toEqual([['success', 'Opened in Terminal', undefined]])
  })

  it('成功之後失敗，只留紅色提示', async () => {
    await open()
    gateway.openInTerminal.mockResolvedValue({ ok: false, reason: 'boom' })
    await open()
    expect(toasts()).toEqual([['error', 'boom', undefined]])
  })

  it('呼叫本身失敗時也跳紅色提示', async () => {
    gateway.openInTerminal.mockRejectedValue(new Error('boom'))
    await open()
    expect(toasts()).toEqual([['error', 'boom', undefined]])
    expect(store().opening).toBeNull()
  })

  it('打開期間按哪一個回答都不會再打開', async () => {
    let finish!: (result: OpenTerminalResult) => void
    gateway.openInTerminal.mockReturnValue(new Promise(resolve => finish = resolve))
    const first = open()
    await open()
    await open({ record: 'b', turn: 1 })
    expect(store().opening).toEqual(ASKED)
    finish({ ok: true })
    await first
    expect(gateway.openInTerminal).toHaveBeenCalledOnce()
    expect(store().opening).toBeNull()
  })
})
