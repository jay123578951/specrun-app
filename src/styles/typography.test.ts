// @vitest-environment jsdom
import type { ChangeSummary, RoadmapSummary } from '../api'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import ArchivedPanel from '../components/ArchivedPanel.vue'
import ArchivedView from '../components/ArchivedView.vue'
import ArtifactBody from '../components/ArtifactBody.vue'
import ChangeDetails from '../components/ChangeDetails.vue'
import ChangeSwitcher from '../components/ChangeSwitcher.vue'
import ErrorDetails from '../components/ErrorDetails.vue'
import { branch, ready } from '../components/git-fixture'
import GitMergeDialog from '../components/GitMergeDialog.vue'
import ListPane from '../components/ListPane.vue'
import ProjectSwitcher from '../components/ProjectSwitcher.vue'
import RoadmapPanel from '../components/RoadmapPanel.vue'
import SettingsAbout from '../components/SettingsAbout.vue'
import SettingsModal from '../components/SettingsModal.vue'
import SpecPanel from '../components/SpecPanel.vue'
import SpecsView from '../components/SpecsView.vue'
import StateNotice from '../components/StateNotice.vue'
import WorkflowFileRow from '../components/WorkflowFileRow.vue'
import { useAppUpdateStore } from '../stores/app-update'
import { useArchivedStore } from '../stores/archived'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
import { useGitStore } from '../stores/git'
import { useProjectsStore } from '../stores/projects'
import { useRoadmapStore } from '../stores/roadmap'
import { useSettingsStore } from '../stores/settings'
import { useSpecsStore } from '../stores/specs'
import { classesIn, generate, resolve } from './uno-styles'

const gateway = vi.hoisted(() => ({
  listSpecs: vi.fn(),
  listArchived: vi.fn(),
  getChangeDetail: vi.fn(),
  getSpecContent: vi.fn(),
  getArchivedDetail: vi.fn(),
  getGitState: vi.fn(),
  previewMerge: vi.fn(),
}))
vi.mock('../api', () => ({ gateway }))

enableAutoUnmount(afterEach)

const never = () => new Promise<never>(() => {})

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
  for (const content of [gateway.getChangeDetail, gateway.getSpecContent, gateway.getArchivedDetail])
    content.mockImplementation(never)
})

afterEach(() => {
  document.body.replaceChildren()
})

async function mounted(component: Parameters<typeof mount>[0], props: Record<string, unknown> = {}) {
  const wrapper = mount(component, { props, attachTo: document.body })
  await flushPromises()
  return wrapper
}

function holding(text: string): Element {
  const found = [...document.body.querySelectorAll('*')].filter(el => el.textContent?.replace(/\s+/g, ' ').trim() === text).at(-1)
  if (!found)
    throw new Error(`找不到文字：${text}`)
  return found
}

async function typography() {
  const css = await generate(classesIn(document.body))
  const inherited = (el: Element, property: string) => {
    for (let node: Element | null = el; node; node = node.parentElement) {
      const value = resolve(css, node)[property]
      if (value && value !== 'inherit')
        return value
    }
    return ''
  }
  return {
    mono: (el: Element) => inherited(el, 'font-family').includes('mono'),
    weight: (el: Element) => inherited(el, 'font-weight'),
    tabular: (el: Element) => inherited(el, '--un-numeric-spacing') === 'tabular-nums',
  }
}

async function expectNames(...texts: string[]) {
  const type = await typography()
  for (const text of texts) {
    expect(type.mono(holding(text)), text).toBe(false)
    expect(type.weight(holding(text)), text).toContain('medium')
  }
}

async function expectTitle(text: string) {
  const type = await typography()
  const title = document.body.querySelector('h2')!
  expect(title.textContent!.replace(/\s+/g, ' ').trim()).toBe(text)
  expect(type.mono(title)).toBe(false)
  expect(type.weight(title)).toContain('semibold')
}

async function expectAlignedNumbers(...texts: string[]) {
  const type = await typography()
  for (const text of texts) {
    expect(type.mono(holding(text)), text).toBe(false)
    expect(type.tabular(holding(text)), text).toBe(true)
  }
}

async function expectUiFont(...fragments: string[]) {
  const type = await typography()
  const holds = (el: Element, fragment: string) => el.textContent!.includes(fragment)
  for (const fragment of fragments) {
    const innermost = [...document.body.querySelectorAll('*')].filter(el => holds(el, fragment) && ![...el.children].some(child => holds(child, fragment)))
    expect(innermost.length, fragment).toBeGreaterThan(0)
    for (const el of innermost)
      expect(type.mono(el), fragment).toBe(false)
  }
}

async function expectMono(...texts: string[]) {
  const type = await typography()
  for (const text of texts)
    expect(type.mono(holding(text)), text).toBe(true)
}

function useProjects(...names: string[]) {
  const projects = useProjectsStore()
  projects.loaded = true
  projects.currentPath = `/${names[0]}`
  projects.projects = names.map((name, index) => ({ path: `/${name}`, name, current: index === 0, temporary: false, badge: Array.from({ length: 3 }, () => ({ completedTasks: 1, totalTasks: 2 })) }))
}

function change(name: string): ChangeSummary {
  return { name, completedTasks: 1, totalTasks: 2, status: 'in-progress', lastModified: Date.now(), createdAt: null, summary: '' }
}

describe('名稱與數量用一般介面字體', () => {
  it('changes 的標題列與切換選單：名稱與 n/m', async () => {
    useChangesStore().changes = [change('current'), change('other')]
    void useDetailStore().show('current')
    const wrapper = await mounted(ChangeSwitcher)
    await expectNames('current')
    await wrapper.get('[aria-expanded]').trigger('click')
    await expectNames('current', 'other')
    await expectAlignedNumbers('1/2')
  })

  it('changes 的右欄：更新時刻', async () => {
    useChangesStore().changes = [change('current')]
    void useDetailStore().show('current')
    await mounted(ChangeDetails)
    expect((await typography()).mono(document.body.querySelector('time')!)).toBe(false)
  })

  it('側欄：每個專案的名稱、四頁的數量、移除確認句裡的名稱', async () => {
    useProjects('alpha', 'beta')
    const changes = useChangesStore()
    changes.changes = [change('one'), change('two')]
    changes.firstLoadPending = false
    gateway.listSpecs.mockImplementation(never)
    await mounted(ProjectSwitcher)

    const type = await typography()
    for (const name of ['alpha', 'beta', 'Changes', 'Roadmap'])
      expect(type.mono(holding(name)), name).toBe(false)
    expect(type.weight(holding('alpha'))).toContain('semibold')
    await expectAlignedNumbers('2')

    document.body.querySelector<HTMLButtonElement>('button[aria-label^="Remove beta"]')!.click()
    await nextTick()
    await expectNames('beta')
  })

  it('頁首：頁名與總數', async () => {
    useProjects('alpha')
    await mounted(ListPane, { title: 'Specs', count: 4, busy: false, narrow: false })

    expect((await typography()).mono(holding('Specs'))).toBe(false)
    await expectAlignedNumbers('4')
  })

  it('specs 清單：每一筆的 id 與需求數', async () => {
    useProjects('alpha')
    gateway.listSpecs.mockResolvedValue({ ok: true, targetPath: '/alpha', specs: [{ id: 'one-spec', requirementCount: 2 }, { id: 'two-spec', requirementCount: 5 }] })
    await mounted(SpecsView)

    await expectNames('one-spec', 'two-spec')
    await expectAlignedNumbers('2 requirements', '5 requirements')
  })

  it('archived 清單：每一筆的名稱、n/m 與日期', async () => {
    useProjects('alpha')
    gateway.listArchived.mockResolvedValue({
      ok: true,
      targetPath: '/alpha',
      items: [
        { dir: '2026-01-01-short', name: 'short', archivedAt: '2026-01-01', completedTasks: 7, totalTasks: 8, status: 'incomplete' },
        { dir: '2026-01-02-full', name: 'full', archivedAt: '2026-01-02', completedTasks: 3, totalTasks: 3, status: 'complete' },
      ],
    })
    await mounted(ArchivedView)

    await expectNames('short', 'full')
    await expectAlignedNumbers('7/8', '3/3', '2026-01-01', '2026-01-02')
  })

  it('spec 詳情的標題', async () => {
    void useSpecsStore().open('one-spec')
    await mounted(SpecPanel)
    await expectTitle('one-spec')
  })

  it('archived 詳情的標題', async () => {
    void useArchivedStore().open('2026-01-01-short')
    await mounted(ArchivedPanel)
    await expectTitle(useArchivedStore().openName)
  })

  it('roadmap 詳情：標題、更新時刻與 n/m；標題裡的行內 code 仍是等寬', async () => {
    const item: RoadmapSummary = { name: 'a', file: 'a.md', title: 'Ship `gateway` now', statusText: '', group: 'in-progress', progress: { completed: 1, total: 4 }, next: null, needs: null, partOf: null, updatedAt: Date.UTC(2026, 0, 2), readFailed: false, body: '' }
    const store = useRoadmapStore()
    store.items = [item]
    store.firstLoadPending = false
    store.openFile('a.md')
    await mounted(RoadmapPanel)

    const type = await typography()
    await expectTitle('Ship gateway now')
    await expectMono('gateway')
    await expectAlignedNumbers('1 of 4 done')
    const updated = document.body.querySelector('time')!
    expect(type.mono(updated)).toBe(false)
    expect(type.tabular(updated)).toBe(true)
  })
})

describe('指認一樣東西的名字用一般介面字體', () => {
  it('文件上方的檔案路徑：每一個', async () => {
    gateway.getChangeDetail.mockResolvedValue({
      ok: true,
      detail: { name: 'current', artifacts: [{ id: 'specs', missing: false, files: [{ path: 'specs/one/spec.md', content: '' }, { path: 'specs/two/spec.md', content: '' }] }] },
    })
    void useDetailStore().show('current')
    await mounted(ArtifactBody)

    await expectUiFont('specs/one/spec.md', 'specs/two/spec.md')
  })

  it('合併彈窗的衝突檔案清單：每一個', async () => {
    gateway.getGitState.mockResolvedValue(ready({ branches: [branch('feat/x'), branch('dev', { comparison: { onlyBranch: 1, onlyHead: 2 } })] }))
    gateway.previewMerge.mockResolvedValue({ kind: 'conflicts', files: ['src/a.ts', 'docs/b.md'] })
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true
    }
    await useGitStore().refresh('/p')
    await mounted(GitMergeDialog, { path: '/p', branch: 'feat/x' })

    await expectUiFont('src/a.ts', 'docs/b.md')
  })

  it('輸入 openspec 路徑的格子', async () => {
    const settings = useSettingsStore()
    settings.isOpen = true
    settings.tab = 'openspec'
    settings.editingPath = true
    await mounted(SettingsModal)

    const input = document.body.querySelector('input[aria-label="Path to the openspec executable"]')!
    expect((await typography()).mono(input)).toBe(false)
  })

  it('settings 的三個路徑與版本號；更新指令是等寬', async () => {
    const settings = useSettingsStore()
    settings.isOpen = true
    settings.tab = 'openspec'
    settings.settings = { bin: '/usr/local/bin/openspec', version: '1.6.0' } as never
    settings.updateCheck = { status: 'available', latest: '9.9.9', command: 'npm i -g openspec' } as never
    settings.diagnostics = { configPath: '/Users/x/config.json', projectPath: '/Users/x/repo', appVersion: '0.7.1', watching: true, canReveal: true } as never
    await mounted(SettingsModal)

    await expectUiFont('1.6.0', '9.9.9', '/usr/local/bin/openspec')
    await expectMono('npm i -g openspec')
    settings.tab = 'about'
    await nextTick()
    await expectUiFont('0.7.1', '/Users/x/config.json', '/Users/x/repo')
  })

  it('settings 自動模式沒偵測到執行檔時的字', async () => {
    const settings = useSettingsStore()
    settings.isOpen = true
    settings.tab = 'openspec'
    settings.settings = { bin: null, version: null } as never
    await mounted(SettingsModal)

    await expectUiFont('Not found')
  })

  it('app 更新每一種狀態的版本號；更新失敗的原因是一般介面字體', async () => {
    useSettingsStore().diagnostics = { appVersion: '0.7.1' } as never
    const update = useAppUpdateStore()
    await mounted(SettingsAbout)

    for (const state of [
      { kind: 'available', version: '9.8.7' },
      { kind: 'downloading', version: '9.8.7', downloadedBytes: 0, totalBytes: null },
      { kind: 'ready', version: '9.8.7' },
    ]) {
      update.state = state as never
      await nextTick()
      await expectUiFont('0.7.1', '9.8.7')
    }
    update.state = { kind: 'failed', version: '9.8.7', message: 'signature mismatch' } as never
    await nextTick()
    await expectUiFont('0.7.1', 'signature mismatch')
  })

  it('流程檔的版本號與更新失敗訊息', async () => {
    useSettingsStore().workflowOps = { '/w/repo': { kind: 'failed', message: 'EACCES' } }
    await mounted(WorkflowFileRow, { entry: { path: '/w/repo', version: '1.2.3', status: 'behind' } })

    await expectUiFont('1.2.3', 'repo', 'Update failed.', 'EACCES')
  })
})

describe('要照抄的文字維持等寬字體', () => {
  it('settings 的指令是等寬；讀不到流程檔的原因與 openspec 跑不動的原因不是', async () => {
    const settings = useSettingsStore()
    settings.isOpen = true
    settings.tab = 'projects'
    settings.workflowFilesError = 'EACCES: permission denied'
    await mounted(SettingsModal)

    await expectUiFont('Can\'t read project workflow files', 'EACCES: permission denied')
    settings.tab = 'openspec'
    settings.settings = { bin: null, version: null, message: 'spawn openspec ENOENT' } as never
    await nextTick()
    await expectUiFont('spawn openspec ENOENT')
    settings.editingPath = true
    await nextTick()
    await expectMono('which openspec')
  })

  it('狀態提示與 toast 彈窗的錯誤原文', async () => {
    await mounted(StateNotice, { icon: 'i-lucide-inbox', title: 'Title', body: 'Body', detail: 'ENOENT: /tmp/x' })
    // jsdom 沒有實作 showModal()
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true
    }
    await mounted(ErrorDetails, { title: 'Failed', detail: 'exit code 1', copyText: '' })

    await expectMono('ENOENT: /tmp/x', 'exit code 1')
  })
})
