// @vitest-environment jsdom
import type { AiToolId, AiToolLoginResult, AiToolStatus, AiToolStatuses } from '../api/ai-tools'
import type { AiToolsCheckResult } from '../api/types'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAiToolsStore } from './ai-tools'
import { useChangesStore } from './changes'

const gateway = vi.hoisted(() => ({
  checkAiTools: vi.fn(),
  getSelectedAiTool: vi.fn(),
  selectAiTool: vi.fn(),
  loginAiTool: vi.fn(),
  cancelAiToolLogin: vi.fn(),
}))

vi.mock('../api', () => ({ gateway }))

function both(claude: AiToolStatus['state'], codex: AiToolStatus['state']): AiToolStatuses {
  const status = (state: AiToolStatus['state']): AiToolStatus => state === 'unknown' ? { state, reason: 'broken' } : { state }
  return { claude: status(claude), codex: status(codex) }
}
const checked = (statuses: AiToolStatuses, selected: AiToolId | null = null): AiToolsCheckResult => ({ ok: true, statuses, selected })

function hold<T>(mock: ReturnType<typeof vi.fn>): (value: T) => Promise<void> {
  let finish!: (value: T) => void
  mock.mockReturnValueOnce(new Promise<T>(resolve => finish = resolve))
  return async (value) => {
    finish(value)
    await flushPromises()
  }
}

async function ready(statuses: AiToolStatuses, selected: AiToolId | null = null) {
  gateway.checkAiTools.mockResolvedValue(checked(statuses, selected))
  const store = useAiToolsStore()
  await store.check()
  gateway.checkAiTools.mockClear()
  return store
}

describe('ai-tools store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.selectAiTool.mockResolvedValue({ ok: true })
    gateway.cancelAiToolLogin.mockResolvedValue(undefined)
  })

  describe('檢查', () => {
    it('還沒檢查過：沒有狀態，也沒有使用中的工具', () => {
      const store = useAiToolsStore()
      expect([store.statuses, store.active, store.checking]).toEqual([null, null, false])
    })

    it('檢查進行中再按一次只檢查一次，期間保留原本的狀態', async () => {
      const store = await ready(both('logged-in', 'logged-out'))
      const finish = hold<AiToolsCheckResult>(gateway.checkAiTools)

      void store.check()
      void store.check()
      expect(gateway.checkAiTools).toHaveBeenCalledTimes(1)
      expect(store.checking).toBe(true)
      expect(store.statuses).toEqual(both('logged-in', 'logged-out'))

      await finish(checked(both('logged-in', 'logged-in')))
      expect(store.checking).toBe(false)
      expect(store.statuses).toEqual(both('logged-in', 'logged-in'))
    })

    it('整次檢查失敗：兩家都是 unknown 並附上訊息，保留原本的選擇', async () => {
      const store = await ready(both('logged-in', 'logged-in'), 'codex')
      gateway.checkAiTools.mockResolvedValue({ ok: false, message: 'server is gone' })
      await store.check()

      const status = { state: 'unknown', reason: 'server is gone' }
      expect(store.statuses).toEqual({ claude: status, codex: status })
      expect([store.selected, store.active]).toEqual(['codex', 'codex'])
    })

    it('登入成功後才回來的舊檢查結果被丟掉', async () => {
      const store = await ready(both('logged-in', 'logged-out'), 'claude')
      const finishLogin = hold<AiToolLoginResult>(gateway.loginAiTool)
      const finishCheck = hold<AiToolsCheckResult>(gateway.checkAiTools)
      void store.logIn('codex')
      void store.check()

      await finishLogin({ kind: 'logged-in', statuses: both('logged-in', 'logged-in') })
      expect(store.checking).toBe(false)
      await finishCheck(checked(both('logged-in', 'logged-out'), 'claude'))

      expect(store.statuses).toEqual(both('logged-in', 'logged-in'))
      expect(store.selected).toBe('codex')
    })

    it('檢查期間改選：採用新的狀態，不蓋掉剛才的選擇', async () => {
      const store = await ready(both('logged-in', 'logged-in'), 'claude')
      const finish = hold<AiToolsCheckResult>(gateway.checkAiTools)
      void store.check()
      await store.select('codex')
      await finish(checked(both('logged-out', 'logged-in'), 'claude'))

      expect(store.statuses).toEqual(both('logged-out', 'logged-in'))
      expect(store.selected).toBe('codex')
    })
  })

  describe('要用哪一家', () => {
    it('選過：直接用，不檢查；別的 App 改選過時用最新的', async () => {
      gateway.getSelectedAiTool.mockResolvedValueOnce('claude').mockResolvedValueOnce('codex')
      const store = useAiToolsStore()

      expect(await store.resolveActive()).toBe('claude')
      expect(await store.resolveActive()).toBe('codex')
      expect(gateway.checkAiTools).not.toHaveBeenCalled()
    })

    it('沒選過：先檢查，只有一家登入就用那一家', async () => {
      gateway.getSelectedAiTool.mockResolvedValue(null)
      gateway.checkAiTools.mockResolvedValue(checked(both('logged-out', 'logged-in')))
      expect(await useAiToolsStore().resolveActive()).toBe('codex')
    })

    it('沒選過而檢查已經在進行：等同一次檢查結束，不多檢查一次', async () => {
      gateway.getSelectedAiTool.mockResolvedValue(null)
      const store = useAiToolsStore()
      const finish = hold<AiToolsCheckResult>(gateway.checkAiTools)
      void store.check()
      const active = store.resolveActive()
      await finish(checked(both('logged-in', 'logged-out')))

      expect(await active).toBe('claude')
      expect(gateway.checkAiTools).toHaveBeenCalledTimes(1)
    })
  })

  describe('選擇', () => {
    it('馬上生效並請 gateway 記住', async () => {
      const store = await ready(both('logged-in', 'logged-in'), 'claude')
      const finish = hold<{ ok: true }>(gateway.selectAiTool)
      void store.select('codex')
      expect(store.active).toBe('codex')
      expect(gateway.selectAiTool).toHaveBeenCalledWith('codex')
      await finish({ ok: true })
      expect(store.active).toBe('codex')
    })

    it('選擇寫不進設定檔（gateway 仍回 ok）：之後檢查仍是這一家，沒有錯誤提示', async () => {
      const store = await ready(both('logged-in', 'logged-in'), 'claude')
      gateway.selectAiTool.mockImplementation(async (id: AiToolId) => {
        gateway.checkAiTools.mockResolvedValue(checked(both('logged-in', 'logged-in'), id))
        return { ok: true }
      })
      await store.select('codex')
      await store.check()

      expect(store.active).toBe('codex')
      expect(useChangesStore().toasts).toEqual([])
    })

    it('沒有換成功：回到原本的選擇並跳出提示', async () => {
      const store = await ready(both('logged-in', 'logged-in'), 'claude')
      gateway.selectAiTool.mockResolvedValue({ ok: false, message: 'Could not switch the AI tool: offline' })
      await store.select('codex')

      expect(store.selected).toBe('claude')
      expect(useChangesStore().toasts.map(toast => [toast.message, toast.tone])).toEqual([['Could not switch the AI tool: offline', 'error']])
    })
  })

  describe('登入', () => {
    it('成功後改用那一家並採用回傳的狀態，不再多檢查一次', async () => {
      const store = await ready(both('logged-in', 'logged-out'), 'claude')
      const finish = hold<AiToolLoginResult>(gateway.loginAiTool)
      void store.logIn('codex')
      expect(store.login).toEqual({ id: 'codex', cancelling: false })
      expect(store.selected).toBe('claude')

      await finish({ kind: 'logged-in', statuses: both('logged-in', 'logged-in') })
      expect(store.login).toBeNull()
      expect(store.active).toBe('codex')
      expect(store.statuses).toEqual(both('logged-in', 'logged-in'))
      expect(gateway.checkAiTools).not.toHaveBeenCalled()
    })

    it('等待時不能再登入一次，也不能登入另一家', async () => {
      const store = await ready(both('logged-out', 'logged-out'))
      hold(gateway.loginAiTool)
      void store.logIn('codex')
      void store.logIn('codex')
      void store.logIn('claude')
      expect(gateway.loginAiTool.mock.calls).toEqual([['codex']])
    })

    it.each([
      ['失敗', 'network is unreachable'],
      ['逾時', 'Stopped after waiting 10 minutes for the login to finish.'],
    ])('%s：留下原因、重新檢查一次、選擇不變', async (_, reason) => {
      const store = await ready(both('logged-in', 'logged-out'), 'claude')
      gateway.loginAiTool.mockResolvedValue({ kind: 'failed', reason })
      await store.logIn('codex')

      expect(store.loginFailures).toEqual({ codex: reason })
      expect(store.login).toBeNull()
      expect(store.selected).toBe('claude')
      expect(gateway.checkAiTools).toHaveBeenCalledTimes(1)
    })

    it('登入結束時正好在檢查：另外檢查一次，登入結束前的結果被丟掉', async () => {
      const store = await ready(both('logged-in', 'logged-out'))
      const finishOld = hold<AiToolsCheckResult>(gateway.checkAiTools)
      const finishNew = hold<AiToolsCheckResult>(gateway.checkAiTools)
      void store.check()
      gateway.loginAiTool.mockResolvedValue({ kind: 'failed', reason: 'no' })
      void store.logIn('codex')
      await flushPromises()
      expect(gateway.checkAiTools).toHaveBeenCalledTimes(2)

      await finishNew(checked(both('logged-in', 'not-installed')))
      await finishOld(checked(both('logged-out', 'logged-out')))
      expect(store.statuses).toEqual(both('logged-in', 'not-installed'))
    })

    it('再按一次 Log in 時，前一次的原因消失', async () => {
      const store = await ready(both('logged-in', 'logged-out'))
      gateway.loginAiTool.mockResolvedValueOnce({ kind: 'failed', reason: 'no' })
      await store.logIn('codex')
      hold(gateway.loginAiTool)
      void store.logIn('codex')
      expect(store.loginFailures).toEqual({})
    })

    it('重新檢查後已登入，原因才消失', async () => {
      const store = await ready(both('logged-in', 'logged-out'))
      gateway.loginAiTool.mockResolvedValue({ kind: 'failed', reason: 'no' })
      await store.logIn('codex')
      await store.check()
      expect(store.loginFailures).toEqual({ codex: 'no' })

      gateway.checkAiTools.mockResolvedValue(checked(both('logged-in', 'logged-in')))
      await store.check()
      expect(store.loginFailures).toEqual({})
    })
  })

  describe('取消登入', () => {
    it('停完之前是取消中，停完後不留錯誤、選擇不變、重新檢查一次', async () => {
      const store = await ready(both('logged-in', 'logged-out'), 'claude')
      const finishLogin = hold<AiToolLoginResult>(gateway.loginAiTool)
      const finishCancel = hold<void>(gateway.cancelAiToolLogin)
      void store.logIn('codex')
      void store.cancelLogin()
      void store.cancelLogin()
      expect(store.login).toEqual({ id: 'codex', cancelling: true })
      expect(gateway.cancelAiToolLogin).toHaveBeenCalledTimes(1)

      await finishLogin({ kind: 'cancelled' })
      await finishCancel()
      expect(store.login).toBeNull()
      expect(store.loginFailures).toEqual({})
      expect(store.selected).toBe('claude')
      expect(gateway.checkAiTools).toHaveBeenCalledTimes(1)
    })

    it('取消沒有停掉登入：可以再按一次 Cancel', async () => {
      const store = await ready(both('logged-in', 'logged-out'))
      hold(gateway.loginAiTool)
      void store.logIn('codex')
      await store.cancelLogin()
      expect(store.login).toEqual({ id: 'codex', cancelling: false })
      await store.cancelLogin()
      expect(gateway.cancelAiToolLogin).toHaveBeenCalledTimes(2)
    })

    it('取消時出錯：跳出紅色提示，可以再按一次 Cancel', async () => {
      const store = await ready(both('logged-in', 'logged-out'))
      hold(gateway.loginAiTool)
      void store.logIn('codex')
      gateway.cancelAiToolLogin.mockRejectedValue(new Error('server is gone'))
      await store.cancelLogin()

      expect(store.login).toEqual({ id: 'codex', cancelling: false })
      expect(useChangesStore().toasts.map(toast => [toast.message, toast.tone])).toEqual([['Could not cancel the login: server is gone', 'error']])
      await store.cancelLogin()
      expect(gateway.cancelAiToolLogin).toHaveBeenCalledTimes(2)
    })

    it('沒有在登入時不做事', async () => {
      await useAiToolsStore().cancelLogin()
      expect(gateway.cancelAiToolLogin).not.toHaveBeenCalled()
    })
  })
})
