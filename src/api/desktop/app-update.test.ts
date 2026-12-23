import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const invoke = vi.hoisted(() => vi.fn())

vi.mock('@tauri-apps/api/core', () => ({
  invoke,
  Channel: class {
    onmessage: (message: unknown) => void = () => {}
  },
}))

const FOUND = { rid: 7, currentVersion: '0.7.1', version: '0.8.0' }

type Emit = (event: unknown) => void

function serve(download: (emit: Emit) => Promise<void>): void {
  invoke.mockImplementation(async (command: string, args: { onEvent: { onmessage: Emit } }) => {
    if (command === 'plugin:updater|check')
      return FOUND
    if (command === 'plugin:updater|download_and_install')
      await download(args.onEvent.onmessage)
  })
}

async function load() {
  return await import('./app-update')
}

describe('api/desktop/app-update', () => {
  beforeEach(() => {
    vi.resetModules()
    invoke.mockReset()
    vi.stubEnv('DEV', false)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('有新版回版號', async () => {
    invoke.mockResolvedValue(FOUND)
    const { checkAppUpdate } = await load()

    await expect(checkAppUpdate()).resolves.toEqual({ status: 'available', version: '0.8.0' })
    expect(invoke).toHaveBeenCalledWith('plugin:updater|check', { timeout: 15_000 })
  })

  it('沒有新版回 current', async () => {
    invoke.mockResolvedValue(null)
    const { checkAppUpdate } = await load()

    await expect(checkAppUpdate()).resolves.toEqual({ status: 'current' })
  })

  it('逾時或錯誤回 unavailable', async () => {
    invoke.mockRejectedValue('operation timed out')
    const { checkAppUpdate } = await load()

    await expect(checkAppUpdate()).resolves.toEqual({ status: 'unavailable' })
  })

  it('回應看不懂時回 unavailable', async () => {
    invoke.mockResolvedValue({ version: 8 })
    const { checkAppUpdate } = await load()

    await expect(checkAppUpdate()).resolves.toEqual({ status: 'unavailable' })
  })

  it('下載進度逐塊累加', async () => {
    serve(async (emit) => {
      emit({ event: 'Started', data: { contentLength: 100 } })
      emit({ event: 'Progress', data: { chunkLength: 40 } })
      emit({ event: 'Progress', data: { chunkLength: 60 } })
      emit({ event: 'Finished' })
    })
    const { checkAppUpdate, installAppUpdate } = await load()
    await checkAppUpdate()
    const onProgress = vi.fn()

    await expect(installAppUpdate(onProgress)).resolves.toEqual({ ok: true })
    expect(onProgress.mock.calls).toEqual([
      [{ downloadedBytes: 40, totalBytes: 100 }],
      [{ downloadedBytes: 100, totalBytes: 100 }],
    ])
    expect(invoke).toHaveBeenCalledWith('plugin:updater|download_and_install', expect.objectContaining({ rid: 7 }))
  })

  it('沒有總大小時 totalBytes 為 null', async () => {
    serve(async (emit) => {
      emit({ event: 'Started', data: { contentLength: null } })
      emit({ event: 'Progress', data: { chunkLength: 40 } })
    })
    const { checkAppUpdate, installAppUpdate } = await load()
    await checkAppUpdate()
    const onProgress = vi.fn()
    await installAppUpdate(onProgress)

    expect(onProgress).toHaveBeenCalledWith({ downloadedBytes: 40, totalBytes: null })
  })

  it.each([
    ['下載失敗', 'error sending request'],
    ['安裝失敗', 'Failed to move the new app into place'],
  ])('%s回失敗與原因', async (_, reason) => {
    serve(() => Promise.reject(reason))
    const { checkAppUpdate, installAppUpdate } = await load()
    await checkAppUpdate()

    await expect(installAppUpdate(() => {})).resolves.toEqual({ ok: false, message: reason })
  })

  it('再查一次時釋放上一個 rid', async () => {
    invoke.mockImplementation(async (command: string) => command === 'plugin:updater|check' ? FOUND : undefined)
    const { checkAppUpdate } = await load()
    await checkAppUpdate()
    await checkAppUpdate()

    expect(invoke).toHaveBeenCalledWith('plugin:resources|close', { rid: 7 })
  })

  describe('安裝途中又查到結果', () => {
    const closed = () => invoke.mock.calls
      .filter(([command]) => command === 'plugin:resources|close')
      .map(([, args]) => (args as { rid: number }).rid)

    async function installing(...laterChecks: unknown[]) {
      const download = Promise.withResolvers<void>()
      const checks = [FOUND, ...laterChecks]
      invoke.mockImplementation(async (command: string) => {
        if (command === 'plugin:updater|check')
          return checks.shift()
        if (command === 'plugin:updater|download_and_install')
          await download.promise
      })
      const { checkAppUpdate, installAppUpdate } = await load()
      await checkAppUpdate()
      const result = installAppUpdate(() => {})
      for (const _ of laterChecks)
        await checkAppUpdate()
      return { download, result }
    }

    const outcomes = [
      ['成功', (d: PromiseWithResolvers<void>) => d.resolve(), { ok: true }],
      ['失敗', (d: PromiseWithResolvers<void>) => d.reject('broken'), { ok: false, message: 'broken' }],
    ] as const

    describe.each(outcomes)('安裝%s', (_, finish, expected) => {
      it.each([
        ['更新的版本', { ...FOUND, rid: 9, version: '0.8.1' }],
        ['沒有新版', null],
      ])('查到%s：安裝中的那個等安裝結束才釋放', async (_, later) => {
        const { download, result } = await installing(later)
        expect(closed()).toEqual([])

        finish(download)
        await expect(result).resolves.toEqual(expected)
        expect(closed()).toEqual([7])
      })

      it('沒有再查：不釋放', async () => {
        const { download, result } = await installing()

        finish(download)
        await expect(result).resolves.toEqual(expected)
        expect(closed()).toEqual([])
      })
    })

    it('查到兩次：中間那個沒在安裝，立刻釋放', async () => {
      const { download, result } = await installing({ ...FOUND, rid: 9 }, { ...FOUND, rid: 11 })
      expect(closed()).toEqual([9])

      download.resolve()
      await result
      expect(closed()).toEqual([9, 7])
    })
  })

  it('查新版只發查詢，不下載', async () => {
    invoke.mockResolvedValue(FOUND)
    const { checkAppUpdate } = await load()
    await checkAppUpdate()

    expect(invoke.mock.calls.map(([command]) => command)).toEqual(['plugin:updater|check'])
  })

  it('又查到更新的版本時，安裝的是後查到的那一版', async () => {
    invoke
      .mockResolvedValueOnce(FOUND)
      .mockResolvedValueOnce({ ...FOUND, rid: 9, version: '0.8.1' })
      .mockResolvedValue(undefined)
    const { checkAppUpdate, installAppUpdate } = await load()
    await checkAppUpdate()
    await expect(checkAppUpdate()).resolves.toEqual({ status: 'available', version: '0.8.1' })
    await installAppUpdate(() => {})

    expect(invoke).toHaveBeenCalledWith('plugin:updater|download_and_install', expect.objectContaining({ rid: 9 }))
  })

  it.each([
    ['逾時或錯誤', () => Promise.reject(new Error('offline'))],
    ['回應看不懂', () => Promise.resolve({ version: 8 })],
  ])('下一次檢查%s時，先前查到的新版仍裝得下去', async (_, answer) => {
    invoke.mockResolvedValueOnce(FOUND).mockImplementationOnce(answer).mockResolvedValue(undefined)
    const { checkAppUpdate, installAppUpdate } = await load()
    await checkAppUpdate()
    await checkAppUpdate()

    await expect(installAppUpdate(() => {})).resolves.toEqual({ ok: true })
    expect(invoke).toHaveBeenLastCalledWith('plugin:updater|download_and_install', expect.objectContaining({ rid: 7 }))
  })

  it('重新開啟呼叫外殼的 restart_app', async () => {
    const { restartApp } = await load()
    await restartApp()

    expect(invoke.mock.calls.map(([command]) => command)).toEqual(['restart_app'])
  })

  it('開發模式回 unsupported，查詢與安裝都不發請求', async () => {
    vi.stubEnv('DEV', true)
    const { checkAppUpdate, installAppUpdate } = await load()

    await expect(checkAppUpdate()).resolves.toEqual({ status: 'unsupported' })
    await expect(installAppUpdate(() => {})).resolves.toMatchObject({ ok: false })
    expect(invoke).not.toHaveBeenCalled()
  })

  it('瀏覽器形態回 unsupported，不發請求', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const { webGateway } = await import('../web-gateway')

    await expect(webGateway.checkAppUpdate()).resolves.toEqual({ status: 'unsupported' })
    expect(fetch).not.toHaveBeenCalled()
    expect(invoke).not.toHaveBeenCalled()
  })
})
