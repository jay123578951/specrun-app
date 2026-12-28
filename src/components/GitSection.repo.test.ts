// @vitest-environment jsdom
import type { GitRunner } from '../api/git/types'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mergeBranch, previewMerge, pushBranch } from '../api/git/actions'
import { GIT_ENV } from '../api/git/args'
import { readGitState } from '../api/git/read'
import { useChangesStore } from '../stores/changes'
import { useGitStore } from '../stores/git'
import GitSection from './GitSection.vue'

const gateway = vi.hoisted(() => ({
  getGitState: vi.fn(),
  mergeBranch: vi.fn(),
  pushBranch: vi.fn(),
  previewMerge: vi.fn(),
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

let root: string
let repo: string
let env: Record<string, string>
let failDelete = false
const writeText = vi.fn()

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: repo, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function commit(file: string) {
  writeFileSync(join(repo, file), `${file}\n`)
  git('add', '-A')
  git('commit', '-q', '-m', file)
}

const runner: GitRunner = {
  async run(args) {
    if (failDelete && args.includes('-D'))
      return { kind: 'exited', status: 1, stdout: '', stderr: 'error: cannot delete' }
    const { status, stdout, stderr } = spawnSync('git', args, { cwd: repo, env: { ...env, ...GIT_ENV }, encoding: 'utf8' })
    return { kind: 'exited', status: status!, stdout, stderr }
  },
  exists: async path => existsSync(path),
  readText: async path => readFileSync(path, 'utf8'),
  stat: async () => null,
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  vi.resetAllMocks()
  failDelete = false
  writeText.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  gateway.getGitState.mockImplementation((_, options) => readGitState(runner, options))
  gateway.mergeBranch.mockImplementation((_, request) => mergeBranch(runner, request))
  gateway.pushBranch.mockImplementation((_, request) => pushBranch(runner, request))
  gateway.previewMerge.mockImplementation((_, request) => previewMerge(runner, request))

  root = realpathSync(mkdtempSync(join(tmpdir(), 'specrun-git-section-')))
  repo = join(root, 'repo')
  mkdirSync(repo)
  env = {
    PATH: process.env.PATH!,
    HOME: root,
    GIT_CONFIG_GLOBAL: join(root, 'gitconfig'),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@example.com',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@example.com',
  }
  git('init', '-q', '-b', 'dev')
  commit('base')
  execFileSync('git', ['init', '-q', '--bare', join(root, 'origin.git')], { env })
  git('remote', 'add', 'origin', join(root, 'origin.git'))
  git('push', '-q', '-u', 'origin', 'dev')
  git('remote', 'set-head', 'origin', 'dev')
  git('switch', '-q', '-c', 'feat/x')
  commit('one')
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

const body = () => new DOMWrapper(document.body)

async function open() {
  await useGitStore().refresh(repo)
  const wrapper = mount(GitSection, { props: { path: repo }, attachTo: document.body })
  await flushPromises()
  return {
    wrapper,
    title: () => wrapper.get('[data-test="branch"]').text(),
    status: () => wrapper.findAll('[data-test="status"] p').map(line => line.text()),
    buttons: () => wrapper.findAll('[data-test="actions"] button').map(button => button.text()),
    failure: () => wrapper.find('[data-test="failure"]'),
    async press(action: 'merge' | 'push' | 'failure-copy') {
      await wrapper.get(`[data-test="${action}"]`).trigger('click')
      await flushPromises()
    },
  }
}

async function confirmPush() {
  await body().get('dialog [data-test="confirm"]').trigger('click')
  await flushPromises()
}

async function confirmMerge({ keep = false } = {}) {
  if (keep)
    await body().get('dialog input[type="checkbox"]').setValue(false)
  await body().get('dialog [data-test="confirm"]').trigger('click')
  await flushPromises()
}

describe('git 區接上真的 git', () => {
  it('合併後切到目標並刪除分支，接著推送，成功都不留訊息也不發提示', async () => {
    const view = await open()
    expect(view.buttons()).toEqual(['Merge', 'Push'])
    expect(view.status()).toEqual(['1 committed'])

    await view.press('merge')
    await confirmMerge()

    expect(view.title()).toBe('dev')
    expect(view.status()).toEqual(['1 committed'])
    expect(view.buttons()).toEqual(['Push'])
    expect(document.activeElement).toBe(view.wrapper.element)
    expect(git('branch', '--format=%(refname:short)')).toBe('dev')

    await view.press('push')
    await confirmPush()

    expect(view.status()).toEqual(['Everything is committed and pushed'])
    expect(view.buttons()).toEqual([])
    expect(view.failure().exists()).toBe(false)
    expect(useChangesStore().toasts).toEqual([])
  })

  it('取消勾選就保留分支', async () => {
    const view = await open()

    await view.press('merge')
    await confirmMerge({ keep: true })

    expect(view.title()).toBe('dev')
    expect(git('branch', '--format=%(refname:short)').split('\n')).toEqual(['dev', 'feat/x'])
  })

  it('打開彈窗再取消，repo 與未 commit 的檔案都不變', async () => {
    writeFileSync(join(repo, 'one'), 'edited\n')
    utimesSync(join(repo, 'one'), new Date(2020, 0, 1), new Date(2020, 0, 1))
    const before = { refs: git('for-each-ref'), head: git('symbolic-ref', 'HEAD'), mtime: statSync(join(repo, 'one')).mtimeMs }
    const view = await open()

    await view.press('merge')
    await body().get('dialog [data-test="cancel"]').trigger('click')

    expect({ refs: git('for-each-ref'), head: git('symbolic-ref', 'HEAD'), mtime: statSync(join(repo, 'one')).mtimeMs }).toEqual(before)
    expect(gateway.mergeBranch).not.toHaveBeenCalled()
    expect(gateway.pushBranch).not.toHaveBeenCalled()
  })

  it.each([
    ['目前分支', () => commit('two'), '2 committed'],
    ['目標分支', () => git('update-ref', 'refs/heads/dev', git('commit-tree', 'dev^{tree}', '-p', 'dev', '-m', 'other')), '1 committed'],
  ])('確認前%s多了 commit：不合併，說明分支有變動並顯示最新狀態', async (_, change, status) => {
    const view = await open()
    await view.press('merge')
    change()
    const refs = git('for-each-ref')

    await confirmMerge()

    expect(git('for-each-ref')).toBe(refs)
    expect(git('symbolic-ref', 'HEAD')).toBe('refs/heads/feat/x')
    expect(view.failure().text()).toContain('Merge failed')
    expect(view.failure().text()).toContain('The branches changed.')
    expect(view.status()).toEqual([status])
  })

  it('目標在另一個資料夾打開：不合併並說明在哪裡', async () => {
    git('worktree', 'add', '-q', join(root, 'other'), 'dev')
    const tip = git('rev-parse', 'dev')
    const view = await open()

    await view.press('merge')
    await confirmMerge()

    expect(git('rev-parse', 'dev')).toBe(tip)
    expect(view.title()).toBe('feat/x')
    expect(view.failure().text()).toContain(`dev is open in another folder: ${join(root, 'other')}`)
    expect(view.buttons()).toEqual(['Merge', 'Push'])
  })

  it('刪除分支失敗：顯示目標分支與 Push，說明只有刪除沒完成', async () => {
    failDelete = true
    const view = await open()

    await view.press('merge')
    await confirmMerge()

    expect(view.title()).toBe('dev')
    expect(view.buttons()).toContain('Push')
    expect(view.failure().text()).toContain('Branch not deleted')
    expect(view.failure().text()).toContain('feat/x is merged into dev. Only deleting it failed.')

    await view.wrapper.get('[data-test="details"]').trigger('click')
    await body().get('dialog [data-test="copy"]').trigger('click')
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('could not delete the branch feat/x.'))
  })

  it('推送被拒，在別處解決並推上去後訊息消失', async () => {
    git('switch', '-q', 'dev')
    commit('mine')
    const other = join(root, 'clone')
    execFileSync('git', ['clone', '-q', '-b', 'dev', join(root, 'origin.git'), other], { env })
    execFileSync('git', ['commit', '-q', '--allow-empty', '-m', 'theirs'], { cwd: other, env })
    execFileSync('git', ['push', '-q'], { cwd: other, env })
    const view = await open()

    await view.press('push')
    await confirmPush()

    expect(view.failure().text()).toContain('Push failed')
    expect(view.failure().text()).toContain('The remote has new commits.')
    await view.wrapper.get('[data-test="details"]').trigger('click')
    expect(body().get('dialog pre').text()).toContain('fetch first')
    await body().get('dialog [data-test="close"]').trigger('click')
    expect(view.buttons()).toContain('Push')
    await view.press('failure-copy')
    expect(writeText).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('Fetch origin first, then merge origin/dev into dev.'))

    git('pull', '-q', '--rebase')
    git('push', '-q')
    await useGitStore().refresh(repo)
    await flushPromises()

    expect(view.failure().exists()).toBe(false)
    expect(view.status()).toEqual(['Everything is committed and pushed'])
  })

  it('在彈窗選別條分支推送：只推那一條，目前分支與工作區不變', async () => {
    git('switch', '-q', 'dev')
    commit('mine')
    git('switch', '-q', 'feat/x')
    writeFileSync(join(repo, 'draft'), 'x')
    const before = [git('symbolic-ref', 'HEAD'), git('rev-parse', 'HEAD'), git('status', '--porcelain')]
    const view = await open()

    await view.press('push')
    expect(body().findAll('dialog option').map(option => option.text())).toEqual(['feat/x · 1 commit', 'dev · 1 commit'])
    await body().get('dialog select').setValue('dev')
    await confirmPush()

    expect(view.failure().exists()).toBe(false)
    expect(git('ls-remote', '--heads', 'origin')).toBe(`${git('rev-parse', 'dev')}\trefs/heads/dev`)
    expect([git('symbolic-ref', 'HEAD'), git('rev-parse', 'HEAD'), git('status', '--porcelain')]).toEqual(before)
  })

  it('別條分支被拒：重讀與再開彈窗時訊息留著，在別處推上去後消失', async () => {
    git('switch', '-q', 'dev')
    commit('mine')
    git('switch', '-q', 'feat/x')
    const other = join(root, 'clone')
    execFileSync('git', ['clone', '-q', '-b', 'dev', join(root, 'origin.git'), other], { env })
    execFileSync('git', ['commit', '-q', '--allow-empty', '-m', 'theirs'], { cwd: other, env })
    execFileSync('git', ['push', '-q'], { cwd: other, env })
    const view = await open()

    await view.press('push')
    await body().get('dialog select').setValue('dev')
    await confirmPush()
    await useGitStore().refresh(repo)
    await view.press('push')
    await body().get('dialog [data-test="cancel"]').trigger('click')
    await flushPromises()

    expect(view.failure().text()).toContain('Push failed for dev')
    expect(view.failure().text()).toContain('The remote has new commits.')
    await view.press('failure-copy')
    expect(writeText).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('merge origin/dev into dev.'))
    expect(writeText.mock.calls[0]![0]).toContain('I am on feat/x now.')

    git('switch', '-q', 'dev')
    git('pull', '-q', '--rebase')
    git('push', '-q')
    git('switch', '-q', 'feat/x')
    await useGitStore().refresh(repo)
    await flushPromises()

    expect(view.failure().exists()).toBe(false)
  })

  it('彈窗開著時多了 commit 而 App 還沒讀到：按 Push 不推送，顯示最新狀態', async () => {
    const view = await open()
    await view.press('push')
    expect(body().get('dialog [data-test="note"]').text()).toContain('1 commit will be pushed.')
    commit('two')

    await confirmPush()

    expect(git('ls-remote', '--heads', 'origin', 'feat/x')).toBe('')
    expect(view.failure().text()).toContain('The branches changed. Check the latest status, then try again.')
    expect(view.status()).toEqual(['2 committed'])
  })

  it('pre-push 印出帶密碼的網址：畫面與複製的文字都看不到密碼', async () => {
    git('switch', '-q', 'dev')
    commit('mine')
    const hook = join(repo, '.git/hooks/pre-push')
    mkdirSync(join(repo, '.git/hooks'), { recursive: true })
    writeFileSync(hook, '#!/bin/sh\necho "error: no https://user:secret@example.com/x.git" >&2\nexit 1\n')
    chmodSync(hook, 0o755)
    const view = await open()

    await view.press('push')
    await confirmPush()
    await view.press('failure-copy')
    await view.wrapper.get('[data-test="details"]').trigger('click')

    expect(view.failure().text()).toContain('***@example.com')
    expect(document.body.textContent).not.toContain('secret')
    expect(writeText.mock.calls[0]![0]).toContain('***@example.com')
    expect(writeText.mock.calls[0]![0]).not.toContain('secret')
  })
  it('主線叫 trunk、沒有遠端也沒選過：彈窗是空的，選了才能合併，之後記住', async () => {
    git('remote', 'remove', 'origin')
    git('branch', '-m', 'dev', 'trunk')
    git('branch', 'aaa', 'trunk')
    const view = await open()
    expect(view.status()).toEqual(['Everything is committed'])
    expect(view.buttons()).toEqual(['Merge'])

    await view.press('merge')
    const select = body().get<HTMLSelectElement>('dialog select')
    expect(select.element.value).toBe('')
    expect(body().get<HTMLButtonElement>('dialog [data-test="confirm"]').element.disabled).toBe(true)
    await select.setValue('trunk')
    await confirmMerge()

    expect(view.title()).toBe('trunk')
    expect(view.buttons()).toEqual(['Merge'])
    expect(git('branch', '--format=%(refname:short)').split('\n')).toEqual(['aaa', 'trunk'])

    git('switch', '-q', '-c', 'feat/y')
    commit('two')
    await useGitStore().refresh(repo)
    await flushPromises()
    expect(view.status()).toEqual(['Everything is committed'])
    await view.press('merge')
    expect(body().get<HTMLSelectElement>('dialog select').element.value).toBe('trunk')
  })

  it('合併進還沒推過的 jay：接著有 Push', async () => {
    git('branch', 'jay', 'dev')
    const view = await open()

    await view.press('merge')
    await body().get('dialog select').setValue('jay')
    await confirmMerge()

    expect(view.title()).toBe('jay')
    expect(view.status()).toEqual(['1 committed'])
    expect(view.buttons()).toContain('Push')
    await view.press('push')
    expect(body().get('dialog [data-test="note"]').text()).toContain('Pushes to origin/jay.')
  })

  it('推過的分支合併：預設不刪，分支與遠端都留著', async () => {
    git('push', '-q', '-u', 'origin', 'feat/x')
    const view = await open()
    expect(view.buttons()).toEqual(['Merge'])

    await view.press('merge')
    await vi.waitFor(() => expect(body().find('dialog').exists()).toBe(true))
    await confirmMerge()

    expect(view.title()).toBe('dev')
    expect(view.status()).toEqual(['1 committed'])
    expect(git('for-each-ref', '--format=%(refname)')).toContain('refs/heads/feat/x')
  })

  function devMovesOn(file: string, content: string) {
    git('switch', '-q', 'dev')
    writeFileSync(join(repo, file), content)
    git('add', '-A')
    git('commit', '-q', '-m', 'dev moves on')
    git('switch', '-q', 'feat/x')
  }

  const dialogNote = () => body().find('dialog [data-test="note"]').text()

  it('目標有新 commit、沒有衝突：留一筆合併紀錄', async () => {
    devMovesOn('other', 'other\n')
    const view = await open()

    await view.press('merge')
    await vi.waitFor(() => expect(dialogNote()).toBe('No conflicts. This adds a merge commit to dev.'))
    await confirmMerge()

    expect(view.title()).toBe('dev')
    expect(git('log', '-1', '--format=%s')).toBe('Merge branch \'feat/x\' into dev')
    expect(view.status()).toEqual(['3 committed'])
  })

  it('目標有新 commit、有衝突：列出檔案，取消後什麼都沒變', async () => {
    devMovesOn('one', 'theirs\n')
    const refs = git('for-each-ref')
    const view = await open()

    await view.press('merge')
    await vi.waitFor(() => expect(dialogNote()).toContain('conflicts in 1 file.'))
    expect(body().findAll('dialog [data-test="conflicts"] li').map(item => item.text())).toEqual(['one'])
    await body().get('dialog [data-test="cancel"]').trigger('click')

    expect(git('for-each-ref')).toBe(refs)
    expect(git('status', '--porcelain')).toBe('')
  })

  it('未 commit 的修改跟目標重疊：不合併，訊息寫在 Git 區', async () => {
    devMovesOn('base', 'from dev\n')
    writeFileSync(join(repo, 'base'), 'mine\n')
    const tip = git('rev-parse', 'dev')
    const view = await open()

    await view.press('merge')
    await vi.waitFor(() => expect(dialogNote()).toContain('No conflicts.'))
    await confirmMerge()

    expect(git('rev-parse', 'dev')).toBe(tip)
    expect(view.title()).toBe('feat/x')
    expect(readFileSync(join(repo, 'base'), 'utf8')).toBe('mine\n')
    expect(view.failure().text()).toContain('Your uncommitted changes overlap with files from dev. Commit them first, then try again.')
  })
  it('打開 Uncommitted files：列出檔案、repo 不變，在別處 commit 完後自動關閉', async () => {
    writeFileSync(join(repo, 'one'), 'edited\n')
    rmSync(join(repo, 'base'))
    writeFileSync(join(repo, '中 文'), 'x')
    const before = [git('for-each-ref'), git('status', '--porcelain')]
    const view = await open()

    await view.wrapper.get('[data-test="uncommitted"]').trigger('click')
    await flushPromises()

    expect(body().findAll('dialog [data-test="file"]').map(row => `${row.get('[role="img"]').text()} ${row.attributes('title')}`)).toEqual(['D base', 'M one', 'A 中 文'])
    expect([git('for-each-ref'), git('status', '--porcelain')]).toEqual(before)

    git('add', '-A')
    git('commit', '-q', '-m', 'rest')
    await useGitStore().refresh(repo)
    await flushPromises()

    expect(body().find('dialog').exists()).toBe(false)
    expect(view.status()).toEqual(['2 committed'])
  })

  it('每一種記號：改名寫原本與現在的路徑，移出 git 但留著的檔案列兩個', async () => {
    git('switch', '-q', 'dev')
    mkdirSync(join(repo, 'src'))
    for (const file of ['a.ts', 'b.ts', 'src/old.ts', 'z.ts'])
      writeFileSync(join(repo, file), `${file}\n`)
    git('add', '-A')
    git('commit', '-q', '-m', 'files')
    writeFileSync(join(repo, 'a.ts'), 'edited\n')
    rmSync(join(repo, 'b.ts'))
    writeFileSync(join(repo, 'c.ts'), 'new\n')
    git('mv', 'src/old.ts', 'src/new.ts')
    git('rm', '-q', '--cached', 'z.ts')
    const view = await open()
    expect(view.status()[0]).toBe('6 uncommitted')

    await view.wrapper.get('[data-test="uncommitted"]').trigger('click')
    await flushPromises()

    const rows = body().findAll('dialog [data-test="file"]')
    expect(rows.map(row => `${row.get('[role="img"]').text()} ${row.attributes('title')}`)).toEqual([
      'M a.ts',
      'D b.ts',
      'A c.ts',
      'R src/old.ts → src/new.ts',
      'D z.ts',
      'A z.ts',
    ])
    expect(rows[3]!.text()).toContain('new.ts')
    expect(rows[3]!.text()).not.toContain('old.ts')
  })
})
