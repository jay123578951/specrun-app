// @vitest-environment jsdom
import type { ParkedSummary } from '../api'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useChangesStore } from '../stores/changes'
import { classesIn, generate, resolve, tokensCss } from '../styles/uno-styles'
import NoActiveChanges from './NoActiveChanges.vue'

vi.mock('../api', () => ({ gateway: {} }))

enableAutoUnmount(afterEach)

const DAY = 24 * 60 * 60_000
const NOW = new Date(2026, 5, 22, 18, 0).getTime()

beforeEach(() => {
  setActivePinia(createPinia())
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => vi.useRealTimers())

function parked(name: string, extra: Partial<ParkedSummary> = {}): ParkedSummary {
  return { name, completedTasks: 1, totalTasks: 2, status: 'in-progress', parkedAt: NOW - DAY, currentSection: null, createdAt: null, summary: '', ...extra }
}

async function list(...items: ParkedSummary[]) {
  useChangesStore().parked = items
  const wrapper = mount(NoActiveChanges, { attachTo: document.body })
  await nextTick()
  return { wrapper, rows: () => wrapper.findAll('section > div') }
}

describe('parked 清單每一筆', () => {
  it('時間不加前綴：今天的寫時刻，跨日寫相對時間', async () => {
    const { wrapper } = await list(
      parked('today', { parkedAt: new Date(2026, 5, 22, 14, 22).getTime() }),
      parked('older', { parkedAt: new Date(2026, 5, 1, 12, 0).getTime() }),
    )
    expect(wrapper.findAll('time').map(time => time.text())).toEqual(['14:22', '3w ago'])
  })

  it('資料沒變、App 開著不動，一分鐘內各筆的天數自己往上跳', async () => {
    const { wrapper } = await list(
      parked('a', { parkedAt: NOW - 12 * DAY + 30_000 }),
      parked('b', { parkedAt: NOW - 3 * DAY + 30_000 }),
    )
    const times = () => wrapper.findAll('time').map(time => time.text())
    expect(times()).toEqual(['11d ago', '2d ago'])
    await vi.advanceTimersByTimeAsync(60_000)
    expect(times()).toEqual(['12d ago', '3d ago'])
  })

  it.each([
    { title: '開著不動跨過午夜，一分鐘內改寫', pass: () => vi.advanceTimersByTimeAsync(60_000), after: ['9h ago', '8h ago'] },
    {
      title: '睡眠後視窗重新可見，立即改寫',
      pass: async () => {
        vi.setSystemTime(new Date(2026, 5, 24, 9, 0))
        document.dispatchEvent(new Event('visibilitychange'))
        await nextTick()
      },
      after: ['1d ago', '1d ago'],
    },
  ])('今天 park 的時刻：$title', async ({ pass, after }) => {
    vi.setSystemTime(new Date(2026, 5, 22, 23, 59, 30))
    const { wrapper } = await list(
      parked('a', { parkedAt: new Date(2026, 5, 22, 15, 0).getTime() }),
      parked('b', { parkedAt: new Date(2026, 5, 22, 16, 0).getTime() }),
    )
    const times = () => wrapper.findAll('time').map(time => time.text())
    expect(times()).toEqual(['15:00', '16:00'])
    await pass()
    expect(times()).toEqual(after)
  })

  it('摘要只占一行、放不下以省略號截斷；沒有摘要的只有名稱那一行', async () => {
    const { rows } = await list(parked('with', { summary: '很長的摘要' }), parked('without'))
    const [full, bare] = rows().map(row => row.get('button > span.flex-1').element)
    expect(full!.children).toHaveLength(2)
    expect(bare!.children).toHaveLength(1)
    const summary = full!.children[1]!
    expect(summary.textContent).toBe('很長的摘要')
    const style = resolve(await generate(classesIn(document.body)), summary)
    expect(style).toMatchObject({ 'overflow': 'hidden', 'text-overflow': 'ellipsis', 'white-space': 'nowrap' })
  })

  it('名稱放不下時省略中間、保留最後一段，停留時看得到全名', async () => {
    const names = ['add-tauri-gateway-watch', 'add-tauri-gateway-reads']
    const { wrapper } = await list(...names.map(name => parked(name)))
    const css = await generate(classesIn(document.body))
    for (const name of names) {
      const [head, tail] = wrapper.get(`[title="${name}"]`).findAll('span')
      expect([head!.text(), tail!.text()]).toEqual(['add-tauri-gateway', name.slice(name.lastIndexOf('-'))])
      expect(resolve(css, head!.element)['text-overflow']).toBe('ellipsis')
      expect(resolve(css, tail!.element)['flex-shrink']).toBe('0')
    }
  })

  it('靜止時沒有底色與外框，滑鼠移上去才有圓角底色', async () => {
    const { rows } = await list(parked('a'), parked('b'))
    const css = `${tokensCss}\n${await generate(classesIn(document.body))}`
    expect(rows()).toHaveLength(2)
    for (const row of rows()) {
      const rest = resolve(css, row.element)
      const hover = resolve(css, row.element, ['hover'])
      expect(rest['background-color']).toBeUndefined()
      expect(rest['border-width']).toBeUndefined()
      expect(rest['border-radius']).toBe('var(--radius-row)')
      expect(hover['background-color']).toContain('--sr-row-hover)')
    }
  })
})
