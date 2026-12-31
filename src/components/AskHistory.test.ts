// @vitest-environment jsdom
import type { AskRecord } from '../api/ask/types'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAskStore } from '../stores/ask'
import { useChangesStore } from '../stores/changes'
import { askRecord, askSteps, NOW } from './ask-fixture'
import AskPage from './AskPage.vue'

const gateway = vi.hoisted(() => ({
  listAskRecords: vi.fn(),
  deleteAskRecord: vi.fn(),
  saveAskRecord: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)

const HOUR = 3_600_000

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  setActivePinia(createPinia())
  vi.resetAllMocks()
  gateway.deleteAskRecord.mockResolvedValue({ ok: true })
})
afterEach(() => vi.useRealTimers())

async function page(...records: AskRecord[]) {
  gateway.listAskRecords.mockResolvedValue({ ok: true, records })
  await useAskStore().load()
  const wrapper = mount(AskPage, { attachTo: document.body })
  const row = (id: string) => wrapper.get(`[data-record="${id}"]`)
  const ids = () => wrapper.findAll('[data-record]').map(each => each.attributes('data-record'))
  return { wrapper, row, ids }
}

describe('問題清單', () => {
  it('左上角的頁名是 Ask AI，送出按鈕仍叫 Ask', async () => {
    const { wrapper } = await page()
    expect(wrapper.get('[aria-label="Questions"] h1').text()).toBe('Ask AI')
    expect(wrapper.get('[data-test="send"]').attributes('aria-label')).toBe('Ask')
  })

  it('還沒問過：寫明問過的會列在這裡', async () => {
    const { wrapper } = await page()
    expect(wrapper.get('[data-test="history-empty"]').text()).toBe('Questions you ask will be listed here.')
  })

  it('每一題寫出問題、專案與多久以前；多個專案寫第一個加數量', async () => {
    const answer = { projects: ['ui', 'ds', 'hydrant-desk'].map(name => ({ path: `/${name}`, name })), conclusion: 'x', body: '', sources: [] }
    const { row, ids } = await page(askRecord('a', 'done', { answer, askedAt: NOW - 2 * HOUR }), askRecord('b', 'stopped', { steps: askSteps(1), askedAt: NOW - 50 * HOUR }), askRecord('c', 'done'))
    expect(ids()).toEqual(['a', 'b', 'c'])
    const words = (id: string) => row(id).get('[data-test="question"]').text().replace(/\s+/g, ' ')
    expect(words('a')).toBe('問題 aui +22h')
    expect(words('b')).toBe('問題 bds2d')
    expect(words('c')).toBe('問題 cdsnow')
  })

  it('追問過的題目：標題是第一個問題，專案、時間與進行中照最後一次', async () => {
    const record = askRecord('a', 'done', { askedAt: NOW - 50 * HOUR })
    record.turns.push(askRecord('b', 'done', { askedAt: NOW - 2 * HOUR, answer: { projects: [{ path: '/ui', name: 'ui' }], conclusion: 'x', body: '', sources: [] } }).turns[0])
    const { row } = await page(record)
    const words = () => row('a').get('[data-test="question"]').text().replace(/\s+/g, ' ')
    expect(words()).toBe('問題 aui2h')
    expect(row('a').get('time').attributes('datetime')).toBe(new Date(NOW - 2 * HOUR).toISOString())
    expect(row('a').get('[data-test="delete"]').attributes('aria-label')).toBe('Delete 問題 a')
    await row('a').get('[data-test="delete"]').trigger('click')
    expect(row('a').get('[data-test="confirm"] p').text()).toBe('問題 a')
    await row('a').get('[data-test="cancel"]').trigger('click')
    await flushPromises()
    useAskStore().records[0]!.turns.push(askRecord('c', 'running').turns[0])
    await flushPromises()
    expect(words()).toContain('問題 a')
    expect(row('a').find('[data-test="running"]').exists()).toBe(true)
  })

  it('點一題就換到那一題並標示；進行中與還沒看過的讀得出來', async () => {
    const { wrapper, row } = await page(askRecord('a', 'running'), askRecord('b', 'done'), askRecord('c', 'done'))
    useAskStore().unseen.add('b')
    await flushPromises()
    expect(row('a').get('[data-test="running"]').text()).toBe('Looking things up')
    expect(row('b').get('[data-test="unseen"]').text()).toBe('New result')
    expect(row('c').find('[data-test="unseen"]').exists()).toBe(false)
    await row('b').get('[data-test="question"]').trigger('click')
    expect(row('b').get('[data-test="question"]').attributes('aria-current')).toBe('true')
    expect(row('b').find('[data-test="unseen"]').exists()).toBe(false)
    expect(wrapper.get('[data-test="asked"]').text()).toBe('問題 b')
  })

  it('讀不到以前的問題：寫出原因，可以再試', async () => {
    gateway.listAskRecords.mockResolvedValueOnce({ ok: false, message: 'EACCES' })
    await useAskStore().load()
    const { wrapper } = { wrapper: mount(AskPage) }
    expect(wrapper.get('[data-test="history-failed"]').text()).toContain('EACCES')
    expect(wrapper.find('[data-test="history-empty"]').exists()).toBe(false)
    expect(wrapper.get('[data-test="history-failed"] button').text()).toBe('Try again')
    gateway.listAskRecords.mockResolvedValue({ ok: true, records: [askRecord('a', 'done')] })
    await wrapper.get('[data-test="history-failed"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="history-failed"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-record]')).toHaveLength(1)
  })
})

describe('刪除', () => {
  it('就地確認，寫明不能復原；Cancel 留著，焦點回到刪除鈕', async () => {
    const { row, ids } = await page(askRecord('a', 'done'), askRecord('b', 'done'))
    await row('a').get('[data-test="delete"]').trigger('click')
    expect(row('a').get('[data-test="confirm"]').text()).toContain('all its answers? This cannot be undone')
    expect(document.activeElement).toBe(row('a').get('[data-test="cancel"]').element)
    await row('a').get('[data-test="cancel"]').trigger('click')
    await flushPromises()
    expect(ids()).toEqual(['a', 'b'])
    expect(gateway.deleteAskRecord).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(row('a').get('[data-test="delete"]').element)
  })

  it('確認後消失；刪掉正在看的那一題就回到輸入框', async () => {
    const { wrapper, row, ids } = await page(askRecord('a', 'done'), askRecord('b', 'done'))
    await row('a').get('[data-test="question"]').trigger('click')
    expect(wrapper.get('textarea').attributes('placeholder')).toBe('Ask a follow-up')
    await row('a').get('[data-test="delete"]').trigger('click')
    await row('a').get('[data-test="confirm-delete"]').trigger('click')
    await flushPromises()
    expect(ids()).toEqual(['b'])
    expect(gateway.deleteAskRecord).toHaveBeenCalledExactlyOnceWith('a')
    expect(wrapper.get('textarea').attributes('placeholder')).not.toBe('Ask a follow-up')
    expect(document.activeElement).toBe(wrapper.get('textarea').element)
  })

  it('刪除失敗：那一題留著，跳出紅色提示', async () => {
    gateway.deleteAskRecord.mockResolvedValue({ ok: false, message: 'Could not delete this question.' })
    const { row, ids } = await page(askRecord('a', 'done'))
    await row('a').get('[data-test="delete"]').trigger('click')
    await row('a').get('[data-test="confirm-delete"]').trigger('click')
    await flushPromises()
    expect(ids()).toEqual(['a'])
    expect(useChangesStore().toasts).toMatchObject([{ tone: 'error', message: 'Could not delete this question.' }])
  })
})
