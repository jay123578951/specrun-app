// @vitest-environment jsdom
import type { ArchivedSummary, ArtifactView, ChangeSummary, ParkedSummary } from '../api'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderMarkdown } from '../markdown/render'
import { useArchivedStore } from '../stores/archived'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
import { useSpecsStore } from '../stores/specs'
import ArchivedPanel from './ArchivedPanel.vue'
import ArtifactPanel from './ArtifactPanel.vue'
import SpecPanel from './SpecPanel.vue'

const gateway = vi.hoisted(() => ({
  getChangeDetail: vi.fn(),
  getParkedDetail: vi.fn(),
  getSpecContent: vi.fn(),
  getArchivedDetail: vi.fn(),
  toggleTask: vi.fn(),
}))

vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)
beforeAll(async () => {
  await renderMarkdown('warmup', {})
})
beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  vi.resetAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
})

type Wrapper = ReturnType<typeof mount>

const createdAt = new Date('2026-09-15T16:38:00').getTime()
const base = { name: 'add-thing', completedTasks: 7, totalTasks: 8, status: 'in-progress' as const, createdAt, summary: '' }
const active = (extra: Partial<ChangeSummary> = {}): ChangeSummary => ({ ...base, lastModified: 1, ...extra })
const parked = (extra: Partial<ParkedSummary> = {}): ParkedSummary => ({ ...base, parkedAt: 1, ...extra })
function artifact(id: string, content: string | null): ArtifactView {
  return { id, missing: content === null, files: content === null ? [] : [{ path: `${id}.md`, content }] }
}
const detailOf = (...artifacts: ArtifactView[]) => ({ ok: true, detail: { name: 'add-thing', artifacts } })
const status = (wrapper: Wrapper) => [...wrapper.get('[data-status]').element.children].map(el => el.textContent!.trim())
const headerButtons = (wrapper: Wrapper) => wrapper.get('header').findAll('button').map(button => button.attributes('aria-label') ?? button.text())

async function settled(component: Parameters<typeof mount>[0]) {
  const wrapper = mount(component, { attachTo: document.body })
  await flushPromises()
  await new Promise(resolve => setTimeout(resolve))
  return wrapper
}

describe('artifactPanel', () => {
  async function open(isParked = false, ...artifacts: ArtifactView[]) {
    const answer = detailOf(...(artifacts.length ? artifacts : [artifact('proposal', '# add-thing\n\n內文'), artifact('tasks', '# Tasks\n\n- [ ] one')]))
    gateway.getChangeDetail.mockResolvedValue(answer)
    gateway.getParkedDetail.mockResolvedValue(answer)
    const detail = useDetailStore()
    await detail.show('add-thing', isParked)
    return detail
  }

  it('狀態列：進度與圖示、建立時刻；建立時刻不可聚焦，停留時有年份', async () => {
    useChangesStore().changes = [active()]
    await open()
    const wrapper = await settled(ArtifactPanel)
    expect(status(wrapper)).toEqual(['7 of 8 tasks done', 'Created 09-15 16:38'])
    expect(wrapper.get('[data-status] svg').attributes('data-shape')).toBe('part')
    expect(wrapper.get('time').attributes('title')).toBe('2026-09-15 16:38')
    expect(wrapper.find('[data-status] :is(button, a, [tabindex])').exists()).toBe(false)
  })

  it('狀態列：沒有任務時為 No tasks，取不到的項目不顯示', async () => {
    const changes = useChangesStore()
    changes.changes = [active({ completedTasks: 0, totalTasks: 0, createdAt: null })]
    await open()
    const wrapper = await settled(ArtifactPanel)
    expect(status(wrapper)).toEqual(['No tasks'])
    changes.changes = []
    await flushPromises()
    expect(status(wrapper)).toEqual([])
  })

  it('狀態列：parked 另加 Parked, read-only；沒有 Check all，任務不可勾選', async () => {
    useChangesStore().parked = [parked()]
    const detail = await open(true)
    detail.selectTab('tasks')
    const wrapper = await settled(ArtifactPanel)
    expect(status(wrapper)).toEqual(['7 of 8 tasks done', 'Created 09-15 16:38', 'Parked, read-only'])
    expect(headerButtons(wrapper)).toEqual(['Collapse detail (Esc)', 'proposal', 'tasks', 'Copy change name'])
    expect(wrapper.find('input[data-line]').exists()).toBe(false)
  })

  it('狀態列的進度跟清單那一筆同時更新', async () => {
    const changes = useChangesStore()
    changes.changes = [active({ completedTasks: 3 })]
    await open()
    const wrapper = await settled(ArtifactPanel)
    changes.changes = [active({ completedTasks: 4 })]
    await flushPromises()
    expect(status(wrapper)[0]).toBe('4 of 8 tasks done')
  })

  it('重新取得失敗時內容不變，狀態列多出 Not refreshed', async () => {
    useChangesStore().changes = [active()]
    const detail = await open()
    const wrapper = await settled(ArtifactPanel)
    gateway.getChangeDetail.mockResolvedValue({ ok: false, error: { kind: 'call-failed', message: 'x' } })
    await detail.refresh()
    await flushPromises()
    expect(status(wrapper).at(-1)).toBe('Not refreshed')
    expect(wrapper.get('.md-body').text()).toBe('內文')
  })

  it('check all 只在 tasks 分頁出現，位置在複製鈕左邊；詳情沒有 refresh', async () => {
    useChangesStore().changes = [active()]
    const detail = await open()
    const wrapper = await settled(ArtifactPanel)
    expect(headerButtons(wrapper)).toEqual(['Collapse detail (Esc)', 'proposal', 'tasks', 'Copy change name'])
    detail.selectTab('tasks')
    await flushPromises()
    expect(headerButtons(wrapper)).toEqual(['Collapse detail (Esc)', 'proposal', 'tasks', 'Check all', 'Copy change name'])
  })

  it('重複的標題不顯示，勾選第一項任務送出的行號不變', async () => {
    useChangesStore().changes = [active()]
    gateway.toggleTask.mockResolvedValue({ ok: true })
    const detail = await open()
    detail.selectTab('tasks')
    const wrapper = await settled(ArtifactPanel)
    expect(wrapper.find('.md-body h1').exists()).toBe(false)
    await wrapper.get('input[data-line]').trigger('click')
    expect(gateway.toggleTask).toHaveBeenCalledWith('add-thing', { edits: [{ line: 2, expectedText: '- [ ] one' }], checked: true })
  })

  it('還沒建立的分頁：內容區說明尚未建立，不是錯誤', async () => {
    useChangesStore().changes = [active()]
    const detail = await open(false, artifact('proposal', 'x'), artifact('tasks', null))
    detail.selectTab('tasks')
    const wrapper = await settled(ArtifactPanel)
    expect(wrapper.text()).toContain('Not created yet')
    expect(wrapper.find('.text-error').exists()).toBe(false)
  })

  it('specs 分頁只有一份 delta spec 也顯示檔案路徑，兩份時各顯示自己的；其他單檔分頁不顯示', async () => {
    useChangesStore().changes = [active()]
    const specs = (...paths: string[]) => ({ id: 'specs', missing: false, files: paths.map(path => ({ path, content: '內文' })) })
    const detail = await open(false, artifact('proposal', 'x'), artifact('design', 'x'), specs('specs/a/spec.md'), artifact('tasks', '- [ ] one'))
    const wrapper = await settled(ArtifactPanel)
    const paths = () => wrapper.findAll('[role="tabpanel"] article > h3').map(el => el.text())

    for (const tab of ['proposal', 'design', 'tasks']) {
      detail.selectTab(tab)
      await flushPromises()
      expect(paths(), tab).toEqual([])
    }
    detail.selectTab('specs')
    await flushPromises()
    expect(paths()).toEqual(['specs/a/spec.md'])

    gateway.getChangeDetail.mockResolvedValue(detailOf(specs('specs/a/spec.md', 'specs/b/spec.md')))
    await detail.refresh()
    await flushPromises()
    expect(paths()).toEqual(['specs/a/spec.md', 'specs/b/spec.md'])
  })

  it('沒有內容可顯示時是佔位的文字行', async () => {
    useChangesStore().changes = [active()]
    gateway.getChangeDetail.mockReturnValue(new Promise(() => {}))
    void useDetailStore().show('add-thing')
    const wrapper = await settled(ArtifactPanel)
    expect(wrapper.findAll('.animate-pulse')).toHaveLength(5)
    expect(wrapper.get('h2').text()).toBe('add-thing')
  })
})

describe('specPanel', () => {
  async function open(requirementCount: number) {
    const specs = useSpecsStore()
    specs.specs = [{ id: 'change-list', requirementCount }]
    gateway.getSpecContent.mockResolvedValue({ ok: true, id: 'change-list', content: '# change-list Specification\n\n內文' })
    await specs.open('change-list')
    return settled(SpecPanel)
  }

  it.each([[15, '15 requirements'], [1, '1 requirement']])('狀態列：%i 個 requirement，沒有圖示；沒有分頁與 refresh', async (count, text) => {
    const wrapper = await open(count)
    expect(status(wrapper).map(item => item.replace(/\s+/g, ' '))).toEqual([text])
    expect(wrapper.find('[data-status] svg').exists()).toBe(false)
    expect(headerButtons(wrapper)).toEqual(['Collapse spec (Esc)', 'Copy spec name'])
    expect(wrapper.get('.md-body').text()).toBe('內文')
  })

  it('讀取中是佔位的文字行', async () => {
    gateway.getSpecContent.mockReturnValue(new Promise(() => {}))
    void useSpecsStore().open('change-list')
    expect((await settled(SpecPanel)).findAll('.animate-pulse')).toHaveLength(5)
  })
})

describe('archivedPanel', () => {
  async function open(extra: Partial<ArchivedSummary> = {}) {
    const archived = useArchivedStore()
    archived.items = [{ dir: '2026-08-14-add-thing', name: 'add-thing', archivedAt: '2026-08-14', completedTasks: 7, totalTasks: 8, status: 'in-progress', ...extra }]
    gateway.getArchivedDetail.mockResolvedValue(detailOf(artifact('proposal', '# Proposal: add-thing\n\n內文'), artifact('specs/change-list', 'x'), artifact('tasks', '- [ ] one')))
    await archived.open('2026-08-14-add-thing')
    return { archived, wrapper: await settled(ArchivedPanel) }
  }

  it('狀態列：橘色圖示與進度、封存日期，沒有建立時刻', async () => {
    const { wrapper } = await open()
    expect(status(wrapper).map(item => item.replace(/\s+/g, ' '))).toEqual(['7 of 8 tasks done', 'Archived 2026-08-14'])
    expect(wrapper.get('[data-status] svg').classes()).toContain('text-attention')
    expect(wrapper.get('h2').text()).toBe('add-thing')
    expect(wrapper.get('.md-body').text()).toBe('內文')
  })

  it('狀態列：沒有任務與沒有日期時不顯示', async () => {
    const { wrapper } = await open({ totalTasks: 0, completedTasks: 0, archivedAt: null })
    expect(status(wrapper)).toEqual([])
  })

  it('整份唯讀：沒有 Check all 與 refresh，點勾選框不寫入', async () => {
    const { archived, wrapper } = await open()
    archived.selectTab('tasks')
    await flushPromises()
    await new Promise(resolve => setTimeout(resolve))
    expect(headerButtons(wrapper)).toEqual(['Collapse archived change (Esc)', 'proposal', 'specs/change-list', 'tasks', 'Copy change name'])
    await wrapper.get('.md-body input').trigger('click')
    expect(gateway.toggleTask).not.toHaveBeenCalled()
  })
})
