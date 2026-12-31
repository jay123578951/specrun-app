// @vitest-environment jsdom
import type { WorkflowFilesEntry } from '../api'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import SettingsProjects from './SettingsProjects.vue'

const gateway = vi.hoisted(() => ({
  getCliSettings: vi.fn(),
  getDiagnostics: vi.fn(),
  checkCliUpdate: vi.fn(),
  checkAppUpdate: vi.fn(),
  listWorkflowFiles: vi.fn(),
  updateWorkflowFiles: vi.fn(),
}))

vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)

const WORKING = { mode: 'auto', bin: 'openspec', version: '1.14.1', message: null } as const

const entries: WorkflowFilesEntry[] = [
  { path: '/w/alpha', version: '1.13.1', status: 'behind' },
  { path: '/w/beta', version: '1.14.1', status: 'current' },
  { path: '/w/gamma', version: '1.15.0', status: 'ahead' },
  { path: '/w/delta', version: null, status: 'unset' },
  { path: '/w/epsilon', version: null, status: 'missing' },
  { path: '/w/zeta', version: '1.8.0', status: null },
]

const six: WorkflowFilesEntry[] = [
  { path: '/w/project-1', version: '1.13.1', status: 'behind' },
  { path: '/w/b', version: '1.13.1', status: 'behind' },
  { path: '/w/c', version: '1.2.0', status: 'behind' },
  { path: '/w/d', version: '1.8.0', status: 'behind' },
  { path: '/w/e', version: '1.14.1', status: 'current' },
  { path: '/w/f', version: null, status: 'unset' },
]

function squash(el: Element): string {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const words: string[] = []
  while (walker.nextNode())
    words.push(walker.currentNode.textContent!)
  return words.join(' ').replace(/\s+/g, ' ').trim()
}
const section = () => document.querySelector<HTMLElement>('[data-testid="workflow-files"]')!
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-testid="workflow-row"]')]
const toggle = () => document.querySelector<HTMLButtonElement>('[data-testid="workflow-others-toggle"]')!
const noCurrent = () => document.querySelector<HTMLElement>('[data-testid="workflow-no-current"]')!
const updateButton = (name: string) => document.querySelector<HTMLButtonElement>(`[aria-label="Update ${name}"]`)!
const titles = () => [...section().querySelectorAll('h4')].map(squash)

/** currentPath 為 null＝沒有目前專案；不在 list 裡＝暫時加入的目前專案 */
async function withEntries(list: WorkflowFilesEntry[] | null, currentPath: string | null = list?.[0]?.path ?? null) {
  const store = useSettingsStore()
  store.settings = { ...WORKING }
  store.workflowFiles = list
  const projects = useProjectsStore()
  const paths = (list ?? []).map(entry => entry.path)
  if (currentPath && !paths.includes(currentPath))
    paths.push(currentPath)
  projects.currentPath = currentPath
  projects.projects = paths.map(path => ({ path, name: path, current: path === currentPath, temporary: false, badge: null }))
  mount(SettingsProjects, { attachTo: document.body })
  await nextTick()
  return store
}

async function expand() {
  toggle().click()
  await nextTick()
}

beforeEach(() => {
  document.body.innerHTML = ''
  setActivePinia(createPinia())
  vi.resetAllMocks()
})

describe('列的狀態', () => {
  it('六種列狀態各自呈現，只有落後列有 Update 按鈕', async () => {
    await withEntries(entries)
    await expand()
    expect(rows().map(squash)).toEqual([
      'alpha Behind CLI 1.13.1 Update',
      'beta Up to date 1.14.1',
      'gamma Newer than CLI 1.15.0',
      'delta Not set up',
      'epsilon Folder not found',
      'zeta 1.8.0',
    ])
    expect(document.querySelectorAll('[aria-label^="Update "]')).toHaveLength(1)
    expect(section().textContent).not.toMatch(/update all|git|branch|uncommitted/i)
  })

  it('狀態寫在專案名稱下面，版本號與按鈕在右邊', async () => {
    await withEntries(entries)
    const row = rows()[0]!
    const name = row.querySelector('span[title]')!.closest('p')!
    const below = name.nextElementSibling!
    expect(squash(below)).toBe('Behind CLI')
    const column = name.parentElement!
    const right = [...column.parentElement!.children].slice([...column.parentElement!.children].indexOf(column) + 1)
    expect(right.map(squash)).toEqual(['1.13.1', 'Update'])
  })

  it('流程檔的專案名稱太長仍可截斷', async () => {
    await withEntries([{ path: `/w/${'x'.repeat(200)}`, version: '1.14.1', status: 'current' }])
    const name = rows()[0]!.querySelector('span[title]')!.closest('p')!
    const css = (await generate(classesIn(rows()[0]!))).replace(/@media[^{]*\{[\s\S]*?\n\}/g, '')

    expect(resolve(css, name)['text-overflow']).toBe('ellipsis')
    expect(resolve(css, name.parentElement!)['min-width']).toBe('calc(var(--spacing) * 0)')
  })

  it('落後為橘色、最新為綠色、較新與未設定為灰色、找不到資料夾為紅色', async () => {
    await withEntries(entries)
    await expand()
    const labels = ['Behind CLI', 'Up to date', 'Newer than CLI', 'Not set up', 'Folder not found']
    const colors = labels.map((label, index) => [...rows()[index]!.querySelectorAll('span')]
      .find(span => span.textContent!.trim() === label)!
      .className)
    expect(colors).toEqual(['text-attention', 'text-done', 'text-text-3', 'text-text-3', 'text-error'])
  })

  it('cli 不可用（全部 status 為 null）：列出專案與版本，沒有狀態、按鈕與落後數', async () => {
    const store = await withEntries([
      { path: '/w/a', version: '1.13.1', status: null },
      { path: '/w/b', version: '1.14.1', status: null },
    ])
    store.settings = { mode: 'auto', bin: null, version: null, message: 'x' }
    await nextTick()
    await expand()
    expect(rows().map(squash)).toEqual(['a 1.13.1', 'b 1.14.1'])
    expect(squash(toggle())).toBe('1 project')
    expect(section().querySelector('[aria-label^="Update "]')).toBeNull()
  })

  it('沒有版本號的流程檔：只有名稱與狀態；判斷不出的只有名稱', async () => {
    await withEntries([
      { path: '/w/now', version: null, status: 'current' },
      { path: '/w/late', version: null, status: 'behind' },
      { path: '/w/dunno', version: null, status: null },
    ])
    await expand()
    expect(rows().map(squash)).toEqual(['now Up to date', 'late Behind CLI Update', 'dunno'])
  })

  it('專案名稱取路徑最後一段，停在名稱上看得到完整路徑', async () => {
    await withEntries([
      { path: '/Users/demo/work/ds', version: '1.14.1', status: 'current' },
      { path: 'C:\\code\\api\\', version: '1.14.1', status: 'current' },
    ])
    await expand()
    expect(rows().map(row => row.querySelector('span[title]')!).map(name => [squash(name), name.getAttribute('title')]))
      .toEqual([['ds', '/Users/demo/work/ds'], ['api', 'C:\\code\\api\\']])
  })
})

describe('整份的狀態', () => {
  const INTRO = 'Workflow files are what openspec adds to each project for your AI tool. Update them after you upgrade openspec.'

  it('說明在最上面', async () => {
    await withEntries(entries)
    expect(squash(section().querySelector('p')!)).toBe(INTRO)
  })

  it('尚未讀到時顯示讀取中', async () => {
    await withEntries(null)
    expect(squash(section())).toBe(`${INTRO} Reading project workflow files…`)
  })

  it('整份讀取失敗：句子與原因', async () => {
    const store = await withEntries(null)
    store.workflowFilesError = 'EACCES'
    await nextTick()
    expect(squash(section())).toBe(`${INTRO} Can't read project workflow files EACCES`)
    expect(section().querySelector('.i-lucide-triangle-alert')!.classList).toContain('text-error')
  })

  it('沒有專案', async () => {
    await withEntries([])
    expect(squash(section())).toBe(`${INTRO} No projects added yet Add a project from the bottom of the sidebar`)
  })
})

describe('目前專案與其他專案', () => {
  it('由上到下：說明、Current project 與該專案、Other projects 與數量、落後數', async () => {
    const others = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name, index): WorkflowFilesEntry => ({
      path: `/w/${name}`,
      version: index < 3 ? '1.13.1' : '1.14.1',
      status: index < 3 ? 'behind' : 'current',
    }))
    await withEntries([{ path: '/w/project-1', version: '1.14.1', status: 'current' }, ...others], '/w/project-1')
    expect(squash(section())).toBe('Workflow files are what openspec adds to each project for your AI tool. Update them after you upgrade openspec. Current project project-1 Up to date 1.14.1 Other projects 7 projects 3 behind CLI')
  })

  it('預設只有目前專案一列，其他專案收起並寫出數量與落後數', async () => {
    await withEntries(six, '/w/project-1')
    expect(titles()).toEqual(['Current project', 'Other projects'])
    expect(rows()).toHaveLength(1)
    expect(squash(rows()[0]!)).toContain('project-1 Behind CLI')
    expect(squash(toggle())).toBe('5 projects 3 behind CLI')
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
    expect(updateButton('b')).toBeNull()
  })

  it('點開列出其餘 5 列，再點收起', async () => {
    await withEntries(six, '/w/project-1')
    await expand()
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    expect(document.getElementById(toggle().getAttribute('aria-controls')!)).not.toBeNull()
    expect(rows().slice(1).map(squash)).toEqual([
      'b Behind CLI 1.13.1 Update',
      'c Behind CLI 1.2.0 Update',
      'd Behind CLI 1.8.0 Update',
      'e Up to date 1.14.1',
      'f Not set up',
    ])
    await expand()
    expect(rows()).toHaveLength(1)
  })

  it('展開按鈕是原生 button，且有 focus ring', async () => {
    await withEntries(six, '/w/project-1')
    expect(toggle().tagName).toBe('BUTTON')
    expect(toggle().getAttribute('type')).toBe('button')
    expect(toggle().classList).toContain('kbd-focus')
  })

  it('都沒有落後時寫 None behind CLI；1 個寫 1 project', async () => {
    await withEntries([six[0]!, six[4]!], '/w/project-1')
    expect(squash(toggle())).toBe('1 project None behind CLI')
  })

  it('清單只有目前專案時沒有 Other projects', async () => {
    await withEntries([six[4]!], '/w/e')
    expect(titles()).toEqual(['Current project'])
    expect(toggle()).toBeNull()
  })

  it('沒有目前專案：No project selected，清單全部列在其他專案', async () => {
    await withEntries(six, null)
    expect(squash(noCurrent())).toBe('No project selected')
    expect(squash(toggle())).toBe('6 projects 4 behind CLI')
    await expand()
    expect(rows()).toHaveLength(6)
  })

  it('目前專案不在清單', async () => {
    await withEntries(six, '/tmp/scratch')
    expect(squash(noCurrent())).toBe('Not in your project list Add it from the sidebar to see its workflow files')
    expect(squash(toggle())).toBe('6 projects 4 behind CLI')
  })

  it('每次開啟 Settings 重新收起', async () => {
    gateway.getCliSettings.mockResolvedValue(WORKING)
    gateway.getDiagnostics.mockResolvedValue(null)
    gateway.checkCliUpdate.mockResolvedValue({ status: 'current' })
    gateway.checkAppUpdate.mockResolvedValue({ status: 'current' })
    gateway.listWorkflowFiles.mockResolvedValue({ ok: true, entries: six })
    const store = await withEntries(six, '/w/project-1')
    await expand()
    store.close()
    await store.open()
    await flushPromises()
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
    expect(rows()).toHaveLength(1)
  })
})

describe('更新流程檔', () => {
  it('按下 Update 帶入該專案路徑', async () => {
    const store = await withEntries(entries)
    const spy = vi.spyOn(store, 'updateWorkflowFile').mockResolvedValue()
    updateButton('alpha').click()
    expect(spy).toHaveBeenCalledWith('/w/alpha')
  })

  it('4 列落後就只有 4 個各自的 Update 按鈕', async () => {
    await withEntries(six, '/w/e')
    await expand()
    expect([...section().querySelectorAll('[aria-label^="Update "]')].map(b => b.getAttribute('aria-label')))
      .toEqual(['Update project-1', 'Update b', 'Update c', 'Update d'])
  })

  it('成功：列改為已是最新，按鈕消失，且不出 toast', async () => {
    await withEntries(entries)
    gateway.updateWorkflowFiles.mockResolvedValue({ ok: true })
    gateway.listWorkflowFiles.mockResolvedValue({
      ok: true,
      entries: entries.map(e => e.path === '/w/alpha' ? { ...e, version: '1.14.1', status: 'current' } : e),
    })
    updateButton('alpha').click()
    await flushPromises()
    expect(squash(rows()[0]!)).toBe('alpha Up to date 1.14.1')
    expect(document.querySelector('[data-testid*="toast"], [role="alert"]')).toBeNull()
  })

  it('更新後流程檔不再寫版本號：已是最新、沒有版本與按鈕', async () => {
    const entry: WorkflowFilesEntry = { path: '/w/ds', version: '1.14.1', status: 'behind' }
    await withEntries([entry])
    gateway.updateWorkflowFiles.mockResolvedValue({ ok: true })
    gateway.listWorkflowFiles.mockResolvedValue({ ok: true, entries: [{ ...entry, version: null, status: 'current' }] })
    updateButton('ds').click()
    await flushPromises()
    expect(rows().map(squash)).toEqual(['ds Up to date'])
  })

  it('其他專案某列更新成功：落後數減 1', async () => {
    await withEntries(six, '/w/project-1')
    await expand()
    gateway.updateWorkflowFiles.mockResolvedValue({ ok: true })
    gateway.listWorkflowFiles.mockResolvedValue({
      ok: true,
      entries: six.map(e => e.path === '/w/b' ? { ...e, version: '1.14.1', status: 'current' as const } : e),
    })
    updateButton('b').click()
    await flushPromises()
    expect(squash(toggle())).toBe('5 projects 2 behind CLI')
  })

  it('更新中：按鈕禁用且標示忙碌，收起再展開仍是更新中，其他列照常', async () => {
    const store = await withEntries(six, '/w/project-1')
    await expand()
    store.workflowOps['/w/b'] = { kind: 'updating' }
    await expand()
    await expand()
    expect(updateButton('b').disabled).toBe(true)
    expect(updateButton('b').getAttribute('aria-busy')).toBe('true')
    expect(updateButton('b').textContent).toContain('Updating')
    expect(updateButton('c').disabled).toBe(false)
  })

  it('實際點擊：更新中再點無效；另一列可同時更新，各自顯示結果', async () => {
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
    await withEntries([
      { path: '/w/alpha', version: '1.13.1', status: 'behind' },
      { path: '/w/beta', version: '1.13.1', status: 'behind' },
    ])
    await expand()
    updateButton('alpha').click()
    await nextTick()
    updateButton('alpha').click()
    expect(gateway.updateWorkflowFiles).toHaveBeenCalledTimes(1)
    updateButton('beta').click()
    await nextTick()
    expect(gateway.updateWorkflowFiles.mock.calls.map(c => c[0])).toEqual(['/w/alpha', '/w/beta'])

    finish['/w/beta']!({ ok: false, message: 'exit 2' })
    await flushPromises()
    finish['/w/alpha']!({ ok: true })
    await flushPromises()
    expect(squash(rows()[0]!)).toContain('Up to date')
    expect(updateButton('alpha')).toBeNull()
    expect(squash(rows()[1]!)).toContain('Update failed. exit 2')
    expect(updateButton('beta').disabled).toBe(false)
  })

  it('警告與失敗訊息就地顯示', async () => {
    const store = await withEntries(entries)
    store.workflowOps['/w/alpha'] = { kind: 'done', warning: 'Run with --force to clean up' }
    await nextTick()
    expect(squash(rows()[0]!)).toContain('Run with --force to clean up')

    store.workflowOps['/w/alpha'] = { kind: 'failed', message: 'exit code 1' }
    await nextTick()
    expect(squash(rows()[0]!)).toContain('Update failed. exit code 1')
    expect(updateButton('alpha').disabled).toBe(false)
  })
})
