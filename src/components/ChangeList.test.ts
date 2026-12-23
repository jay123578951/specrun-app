// @vitest-environment jsdom
import type { ChangeSummary, ParkedSummary } from '../api'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useChangesStore } from '../stores/changes'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import ChangeList from './ChangeList.vue'
import ChangeRow from './ChangeRow.vue'
import ParkedDropZone from './ParkedDropZone.vue'

const gateway = vi.hoisted(() => ({ listChanges: vi.fn(), listParked: vi.fn() }))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)
beforeEach(() => setActivePinia(createPinia()))

const active = (name: string): ChangeSummary => ({ name, completedTasks: 1, totalTasks: 2, status: 'in-progress', lastModified: 0, createdAt: null, summary: '' })
const parked = (name: string): ParkedSummary => ({ name, completedTasks: 1, totalTasks: 2, status: 'in-progress', parkedAt: 0, createdAt: null, summary: '' })

function useProject() {
  const projects = useProjectsStore()
  projects.loaded = true
  projects.currentPath = '/p'
  projects.projects = [{ path: '/p', name: 'p', current: true, temporary: false, badge: null }]
}

async function list(changes: ChangeSummary[], items: ParkedSummary[]) {
  useProject()
  gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes })
  gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items })
  await useChangesStore().load()
  return mount(ChangeList, { attachTo: document.body })
}

const headings = (wrapper: ReturnType<typeof mount>) => wrapper.findAll('h2').map(h => h.text())

describe('changeList 群組標題', () => {
  it.each([
    [3, 2, ['Active 3', 'Parked 2']],
    [1, 0, ['Active 1', 'Parked 0']],
    [0, 1, ['Active 0', 'Parked 1']],
    [0, 0, ['Active 0']],
  ])('active %i、parked %i', async (activeCount, parkedCount, expected) => {
    const wrapper = await list(
      Array.from({ length: activeCount }, (_, i) => active(`a${i}`)),
      Array.from({ length: parkedCount }, (_, i) => parked(`p${i}`)),
    )
    expect(headings(wrapper)).toEqual(expected)
    expect(wrapper.get('header').text()).toBe('Changes')
  })

  it('數字比標題淡', async () => {
    const wrapper = await list([active('a')], [parked('p')])
    const css = await generate(classesIn(document.body))
    for (const heading of wrapper.findAll('h2')) {
      expect(resolve(css, heading.element)['font-weight']).toContain('medium')
      expect(resolve(css, heading.get('span').element)['font-weight']).toContain('normal')
    }
  })

  it('標題與最後一條佔位列之前的留白同高，換成清單時第一筆不會移動', async () => {
    const wrapper = await list([active('a')], [])
    const skeleton = mount((await import('./ListSkeleton.vue')).default, { props: { grouped: true }, attachTo: document.body })
    const css = await generate(classesIn(document.body))
    const heading = resolve(css, wrapper.get('h2').element)
    const height = 13 * 1.5 + Number.parseFloat(heading['padding-bottom']!)
    expect(heading['line-height']).toBe('1.5')
    expect(resolve(css, skeleton.element.firstElementChild!).height).toBe(`${height}px`)
  })
})

describe('changeList 放手的落點', () => {
  it.each([
    ['active', 'parked', 'a', 'park'],
    ['parked', 'active', 'p', 'unpark'],
  ] as const)('%s 拖到 %s 群組的範圍內放手才搬移，範圍外放手不搬', async (from, to, name, move) => {
    const wrapper = await list([active('a')], [parked('p')])
    const store = useChangesStore()
    const action = vi.spyOn(store, move).mockResolvedValue()
    const sections = wrapper.findAll('section')
    const zones = { active: sections[0]!, parked: sections[1]! }
    zones[to].element.getBoundingClientRect = () => ({ left: 0, right: 100, top: 200, bottom: 300 }) as DOMRect
    const row = wrapper.findAllComponents(ChangeRow).find(r => r.props('change').name === name)!

    row.vm.$emit('dragStart', { name, from })
    row.vm.$emit('dragEnd', { x: 50, y: 100 })
    expect(action).not.toHaveBeenCalled()

    row.vm.$emit('dragStart', { name, from })
    row.vm.$emit('dragEnd', { x: 50, y: 250 })
    expect(action.mock.calls).toEqual([[name]])
  })
})

describe('changeList 的狀態', () => {
  it('刷新期間清單留在原地，只有 Refresh 進入進行中', async () => {
    const wrapper = await list([active('a')], [])
    gateway.listChanges.mockReturnValue(new Promise(() => {}))
    await wrapper.get('button[aria-label="Refresh"]').trigger('click')
    expect(wrapper.get('button[aria-label="Refresh"]').attributes('aria-busy')).toBe('true')
    expect(wrapper.findAll('article')).toHaveLength(1)
    expect(wrapper.find('[data-skeleton-row]').exists()).toBe(false)
  })

  it('讀取失敗：只有說明與 Try again，沒有群組標題', async () => {
    useProject()
    gateway.listChanges.mockResolvedValue({ ok: false, targetPath: '/p', error: { kind: 'call-failed', message: 'x' } })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [parked('p')] })
    await useChangesStore().load()
    const wrapper = mount(ChangeList)
    await flushPromises()
    expect(wrapper.text()).toContain('Could not load changes')
    expect(headings(wrapper)).toEqual([])
  })

  it('openspec 跑不動：Open settings 指定停在 Connection', async () => {
    useProject()
    gateway.listChanges.mockResolvedValue({ ok: false, targetPath: '/p', error: { kind: 'cli-unavailable', message: 'x' } })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [] })
    await useChangesStore().load()
    const open = vi.spyOn(useSettingsStore(), 'open').mockResolvedValue()
    const wrapper = mount(ChangeList)
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text() === 'Open settings')!.trigger('click')
    expect(open).toHaveBeenCalledExactlyOnceWith('connection')
  })
})

describe('空的 Parked 落點', () => {
  it('虛線框，內距 13，圓角 8', async () => {
    useChangesStore().parkAvailable = true
    const wrapper = mount(ParkedDropZone, { props: { target: false }, attachTo: document.body })
    const own = resolve(await generate(classesIn(wrapper.element)), wrapper.element)
    expect(own.padding).toBe('13px')
    expect(own['--un-border-style']).toBe('dashed')
    expect(own['border-radius']).toBe('var(--radius-DEFAULT)')
  })
})
