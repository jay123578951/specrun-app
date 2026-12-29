// @vitest-environment jsdom
import type { ArchivedListResult } from '../api'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useArchivedStore } from '../stores/archived'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { useViewStore } from '../stores/view'
import ArchivedView from './ArchivedView.vue'

const gateway = vi.hoisted(() => ({
  listArchived: vi.fn(),
}))

vi.mock('../api', () => ({ gateway }))

function fail(kind: 'cli-unavailable' | 'cli-outdated' | 'call-failed'): ArchivedListResult {
  return { ok: false, targetPath: '/p', error: { kind, message: 'x', detail: 'some detail' } } as ArchivedListResult
}

async function mountWith(result: ArchivedListResult) {
  gateway.listArchived.mockResolvedValue(result)
  const projects = useProjectsStore()
  projects.loaded = true
  projects.currentPath = '/p'
  projects.projects = [{ path: '/p', name: 'specrun-app', current: true, temporary: false, badge: null }]
  useViewStore().currentView = 'archived'
  const settings = useSettingsStore()
  const open = vi.spyOn(settings, 'open').mockResolvedValue()
  const wrapper = mount(ArchivedView)
  await flushPromises()
  return { wrapper, open }
}

function buttonTexts(wrapper: ReturnType<typeof mount>): string[] {
  return wrapper.findAll('button').map(b => b.text())
}

describe('archivedView CLI 錯誤呈現', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    gateway.listArchived.mockReset()
  })

  it('cli 不可用：顯示不可用說明與 Open settings，沒有 Try again，按下會開 Settings', async () => {
    const { wrapper, open } = await mountWith(fail('cli-unavailable'))

    expect(wrapper.text()).toContain('openspec CLI not available')
    expect(wrapper.text()).toContain('Specrun could not run the openspec command.')
    expect(wrapper.text()).not.toContain('too old')
    expect(buttonTexts(wrapper)).toContain('Open settings')
    expect(buttonTexts(wrapper)).not.toContain('Try again')

    await wrapper.findAll('button').find(b => b.text() === 'Open settings')!.trigger('click')
    expect(open).toHaveBeenCalledExactlyOnceWith('connection')
  })

  it('版本過舊：說明需要 openspec 1.14 以上並附 Open settings，沒有 Try again，不出現卡片，按下會開 Settings', async () => {
    const { wrapper, open } = await mountWith(fail('cli-outdated'))

    expect(wrapper.text()).toContain('1.14')
    expect(wrapper.text()).toContain('openspec CLI is too old')
    expect(wrapper.text()).toContain('point Specrun at a newer executable in settings.')
    expect(wrapper.find('span[aria-hidden="true"].text-error').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('not available')
    expect(buttonTexts(wrapper)).toContain('Open settings')
    expect(buttonTexts(wrapper)).not.toContain('Try again')
    expect(wrapper.findAll('[role="button"][aria-label^="Open "]')).toHaveLength(0)

    await wrapper.findAll('button').find(b => b.text() === 'Open settings')!.trigger('click')
    expect(open).toHaveBeenCalledExactlyOnceWith('updates')
  })

  it('不是 openspec 專案：說明以 Specrun 開頭', async () => {
    const { wrapper } = await mountWith({ ok: false, targetPath: '/p', error: { kind: 'not-openspec-project', message: 'x' } } as ArchivedListResult)

    expect(wrapper.text()).toContain('Specrun found no openspec/ directory at this path.')
  })

  it('呼叫或解析失敗仍是可重試的一般錯誤：有 Try again，沒有 Open settings', async () => {
    const { wrapper } = await mountWith(fail('call-failed'))

    expect(buttonTexts(wrapper)).toContain('Try again')
    expect(buttonTexts(wrapper)).not.toContain('Open settings')
  })

  it('升級後重新載入：版本過舊的說明消失，清單出現', async () => {
    const { wrapper } = await mountWith(fail('cli-outdated'))
    expect(wrapper.text()).toContain('too old')

    gateway.listArchived.mockResolvedValue({
      ok: true,
      targetPath: '/p',
      items: [{ dir: '2026-08-14-add-x', name: 'add-x', archivedAt: '2026-08-14', completedTasks: 2, totalTasks: 2, status: 'complete' }],
    })
    await wrapper.get('button[aria-label="Refresh"]').trigger('click')
    await flushPromises()

    expect(wrapper.text()).not.toContain('too old')
    expect(wrapper.text()).toContain('add-x')
  })
})

describe('archivedView 清單', () => {
  beforeEach(() => setActivePinia(createPinia()))

  const item = (dir: string, completedTasks: number, totalTasks: number, archivedAt: string | null = '2026-08-14') =>
    ({ dir, name: dir.replace(/^\d{4}-\d\d-\d\d-/, ''), archivedAt, completedTasks, totalTasks, status: completedTasks === totalTasks ? 'complete' : 'in-progress' })

  async function rows(...items: ReturnType<typeof item>[]) {
    const { wrapper } = await mountWith({ ok: true, targetPath: '/p', items } as ArchivedListResult)
    return { wrapper, rows: wrapper.findAll('[role="button"]') }
  }

  it('7/8 是橘色的圓圈加扇形，8/8 是灰色實心圓打勾；兩筆的數字都是灰色', async () => {
    const { rows: [short, full] } = await rows(item('2026-08-14-short', 7, 8), item('2026-08-13-full', 8, 8))
    expect(short!.get('svg').attributes('data-shape')).toBe('part')
    expect(short!.get('svg').classes()).toContain('text-attention')
    expect(full!.get('svg').attributes('data-shape')).toBe('done')
    expect(full!.get('svg').classes()).toContain('text-ring-done-old')
    for (const [row, count] of [[short!, '7/8'], [full!, '8/8']] as const)
      expect(row.findAll('span').filter(el => el.text() === count).at(-1)!.classes()).toContain('text-text-2')
  })

  it('沒有任務不顯示進度；目錄名沒有日期不顯示日期', async () => {
    const { rows: [row] } = await rows(item('no-date', 0, 0, null))
    expect(row!.text()).toBe('no-date')
    expect(row!.find('time').exists()).toBe(false)
  })

  it('每一筆顯示去前綴的名稱與歸檔日期', async () => {
    const { rows: list } = await rows(item('2026-08-14-add-x', 1, 1), item('2026-07-01-add-y', 1, 2, '2026-07-01'))
    expect(list.map(row => row.get('h3').text())).toEqual(['add-x', 'add-y'])
    expect(list.map(row => row.get('time').text())).toEqual(['2026-08-14', '2026-07-01'])
  })

  it.each(['call-failed', 'cli-outdated'] as const)('%s 時頁名後面不報總數', async (kind) => {
    const { wrapper } = await mountWith(fail(kind))
    expect(wrapper.get('header').text()).toBe('Archived')
  })

  it('刷新期間清單留在原地，只有 Refresh 在轉', async () => {
    const { wrapper } = await rows(item('2026-08-14-a', 1, 1))
    gateway.listArchived.mockReturnValue(new Promise(() => {}))
    await wrapper.get('button[aria-label="Refresh"]').trigger('click')
    expect(wrapper.get('button[aria-label="Refresh"]').attributes('aria-busy')).toBe('true')
    expect(wrapper.findAll('article')).toHaveLength(1)
    expect(wrapper.find('[data-skeleton-row]').exists()).toBe(false)
  })

  it('頁名後面是總數；點一筆打開，再點一次收合', async () => {
    const { wrapper, rows: [row] } = await rows(item('2026-08-14-a', 1, 1), item('2026-08-13-b', 1, 1))
    expect(wrapper.get('header').text()).toMatch(/^Archived\s*2$/)

    const store = useArchivedStore()
    const open = vi.spyOn(store, 'open').mockImplementation(async (dir) => {
      store.openDir = dir
    })
    await row!.trigger('click')
    expect(open).toHaveBeenCalledWith('2026-08-14-a')
    expect(row!.attributes('aria-current')).toBe('true')
    await row!.trigger('click')
    expect(store.openDir).toBeNull()
  })
})
