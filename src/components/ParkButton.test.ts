// @vitest-environment jsdom
import type { ChangeSummary, ParkedSummary } from '../api'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useChangesStore } from '../stores/changes'
import ParkButton from './ParkButton.vue'

const gateway = vi.hoisted(() => ({
  parkChange: vi.fn(),
  unparkChange: vi.fn(),
  listChanges: vi.fn(),
  listParked: vi.fn(),
  getChangeDetail: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
})

function active(name: string): ChangeSummary {
  return { name, completedTasks: 1, totalTasks: 2, status: 'in-progress', lastModified: 0, createdAt: null, summary: '' }
}

function parked(name: string): ParkedSummary {
  const { lastModified, ...rest } = active(name)
  return { ...rest, parkedAt: lastModified, currentSection: null }
}

const button = (change: ChangeSummary | ParkedSummary) => mount(ParkButton, { props: { change } }).get('button')

describe('按下與停用', () => {
  it('進行中的是 Park，Parked 的是 Restore，按下各自搬移', async () => {
    const store = useChangesStore()
    store.parkAvailable = true
    const park = vi.spyOn(store, 'park').mockResolvedValue()
    const unpark = vi.spyOn(store, 'unpark').mockResolvedValue()

    const parkButton = button(active('a'))
    expect(parkButton.attributes('title')).toBe('Park this change')
    expect(parkButton.find('.i-lucide-pause').exists()).toBe(true)
    await parkButton.trigger('click')
    expect(park).toHaveBeenCalledExactlyOnceWith('a')

    const restoreButton = button(parked('p'))
    expect(restoreButton.attributes('title')).toBe('Restore to openspec/changes')
    expect(restoreButton.find('.i-lucide-play').exists()).toBe(true)
    await restoreButton.trigger('click')
    expect(unpark).toHaveBeenCalledExactlyOnceWith('p')
  })

  it.each([
    ['not-git-repo', 'Parking needs a git repository — this project has no .git directory'],
    ['git-worktree', 'Parking is not supported in a git worktree'],
  ] as const)('專案不能 Park（%s）：Park 停用並說明原因，Restore 仍可按', async (reason, title) => {
    const store = useChangesStore()
    store.parkAvailable = false
    store.parkReason = reason
    const park = vi.spyOn(store, 'park').mockResolvedValue()

    const parkButton = button(active('a'))
    expect(parkButton.attributes('aria-disabled')).toBe('true')
    expect(parkButton.attributes('disabled')).toBeUndefined()
    expect(parkButton.attributes('title')).toBe(title)
    expect(parkButton.attributes('aria-label')).toBe(title)
    await parkButton.trigger('click')
    expect(park).not.toHaveBeenCalled()

    expect(button(parked('p')).attributes('aria-disabled')).toBe('false')
  })
})

describe('搬移進行中不能再搬另一筆', () => {
  async function movingA() {
    const store = useChangesStore()
    const [a, b, c] = [active('a'), active('b'), parked('c')]
    store.changes = [a, b]
    store.parked = [c]
    store.parkAvailable = true
    let finish!: (result: unknown) => void
    gateway.parkChange.mockReturnValue(new Promise(resolve => (finish = resolve)))
    gateway.listChanges.mockResolvedValue({ ok: true, targetPath: '/p', changes: [b] })
    gateway.listParked.mockResolvedValue({ ok: true, parkAvailable: true, items: [parked('a'), c] })

    const others = [button(b), button(c)]
    const self = button(parked('a'))
    const moving = store.park('a')
    await nextTick()
    return { others, self, finish: async (result: unknown) => {
      finish(result)
      await moving
      await flushPromises()
    } }
  }

  it('其他各筆的按鈕停用並寫出正在搬移哪一筆，按下沒有作用；搬移中的那一筆顯示轉圈', async () => {
    const { others, self } = await movingA()
    for (const other of others) {
      expect(other.attributes('aria-disabled')).toBe('true')
      expect(other.attributes('title')).toBe('Wait until a has finished moving')
      expect(other.classes()).toContain('cursor-not-allowed')
      await other.trigger('click')
    }
    expect(gateway.parkChange).toHaveBeenCalledTimes(1)
    expect(gateway.unparkChange).not.toHaveBeenCalled()
    expect(self.find('.animate-spin').exists()).toBe(true)
    expect(self.attributes('title')).not.toContain('Wait')
  })

  it('專案不能 Park 與正在搬移同時成立時，先寫正在搬移哪一筆', async () => {
    const { others } = await movingA()
    useChangesStore().parkAvailable = false
    await nextTick()
    expect(others[0]!.attributes('title')).toBe('Wait until a has finished moving')
  })

  it.each([
    ['完成', { ok: true }],
    ['失敗', { ok: false, message: 'nope' }],
  ])('%s後恢復可按', async (_, result) => {
    const { others, finish } = await movingA()
    await finish(result)
    expect(others.map(other => other.attributes('aria-disabled'))).toEqual(['false', 'false'])
    expect(others.map(other => other.attributes('title'))).toEqual(['Park this change', 'Restore to openspec/changes'])
  })
})
