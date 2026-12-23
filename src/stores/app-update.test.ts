// @vitest-environment jsdom
import type { AppUpdateCheck, AppUpdateInstallResult, AppUpdateProgress } from '../api'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppUpdateStore } from './app-update'

const gateway = vi.hoisted(() => ({
  checkAppUpdate: vi.fn(),
  installAppUpdate: vi.fn(),
  restartApp: vi.fn(),
}))

vi.mock('../api', () => ({ gateway }))

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const found = (version: string): AppUpdateCheck => ({ status: 'available', version })

function serve(result: AppUpdateCheck): void {
  gateway.checkAppUpdate.mockResolvedValue(result)
}

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)

async function started() {
  const store = useAppUpdateStore()
  store.start()
  await pass(0)
  return store
}

function holdInstall() {
  let finish!: (result: AppUpdateInstallResult) => void
  let report!: (progress: AppUpdateProgress) => void
  gateway.installAppUpdate.mockImplementation((onProgress) => {
    report = onProgress
    return new Promise(resolve => finish = resolve)
  })
  return {
    finish: (result: AppUpdateInstallResult) => finish(result),
    report: (progress: AppUpdateProgress) => report(progress),
  }
}

describe('app-update store', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    serve({ status: 'current' })
  })

  afterEach(() => {
    useAppUpdateStore().stop()
    vi.useRealTimers()
  })

  it('打開時查一次，滿 6 小時再查', async () => {
    await started()
    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(1)

    await pass(6 * HOUR - MINUTE)
    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(1)

    await pass(MINUTE)
    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(2)
  })

  it('睡眠 8 小時後視窗可見即查', async () => {
    await started()

    vi.setSystemTime(Date.now() + 8 * HOUR)
    document.dispatchEvent(new Event('visibilitychange'))
    await pass(0)

    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(2)
  })

  it('睡眠期間沒有可見狀態事件，醒來後的下一次計時也會補查', async () => {
    await started()

    vi.setSystemTime(Date.now() + 8 * HOUR)
    await pass(MINUTE)

    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(2)
  })

  it('未滿 6 小時時視窗重新可見不查', async () => {
    await started()

    vi.setSystemTime(Date.now() + 5 * HOUR)
    document.dispatchEvent(new Event('visibilitychange'))
    await pass(0)

    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(1)
  })

  it('6 小時從上次查到結果起算，打開 Settings 觸發的檢查也算', async () => {
    const store = await started()
    await pass(3 * HOUR)
    await store.check()

    await pass(6 * HOUR - MINUTE)
    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(2)

    await pass(MINUTE)
    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(3)
  })

  it('已知有新版時定時檢查失敗，保留新版並在 30 分鐘後再查', async () => {
    serve(found('0.8.0'))
    const store = await started()

    serve({ status: 'unavailable' })
    await pass(6 * HOUR)
    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(2)
    expect(store.state).toEqual({ kind: 'available', version: '0.8.0' })

    await pass(30 * MINUTE - MINUTE)
    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(2)
    await pass(MINUTE)
    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(3)
  })

  it.each([
    ['已知有新版', found('0.8.0'), { kind: 'available', version: '0.8.0' }],
    ['已是最新版', { status: 'current' } as const, { kind: 'current' }],
  ])('%s時再次檢查，結果回來前只標示檢查中、不改狀態', async (_, result, expected) => {
    serve(result)
    const store = await started()
    expect(store.checking).toBe(false)

    let answer!: (value: AppUpdateCheck) => void
    gateway.checkAppUpdate.mockReturnValueOnce(new Promise(resolve => answer = resolve))
    const pending = store.check()
    expect(store.checking).toBe(true)
    expect(store.state).toEqual(expected)

    answer(result)
    await pending
    expect(store.checking).toBe(false)
  })

  it('使用者沒按更新就不下載，也不自行重新開啟', async () => {
    serve(found('0.8.0'))
    const store = await started()
    await store.check()
    await pass(24 * HOUR)
    await store.restart()

    expect(gateway.installAppUpdate).not.toHaveBeenCalled()
    expect(gateway.restartApp).not.toHaveBeenCalled()
  })

  it('換好之後沒按重新開啟就一直等著', async () => {
    serve(found('0.8.0'))
    const store = await started()
    gateway.installAppUpdate.mockResolvedValueOnce({ ok: true })
    await store.update()

    serve(found('0.8.1'))
    document.dispatchEvent(new Event('visibilitychange'))
    await pass(24 * HOUR)

    expect(store.state).toEqual({ kind: 'ready', version: '0.8.0' })
    expect(gateway.restartApp).not.toHaveBeenCalled()
  })

  it('失敗狀態不被之後的定時檢查清掉', async () => {
    serve(found('0.8.0'))
    const store = await started()
    gateway.installAppUpdate.mockResolvedValueOnce({ ok: false, message: 'offline' })
    await store.update()

    serve({ status: 'current' })
    await pass(7 * HOUR)

    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(2)
    expect(store.state).toEqual({ kind: 'failed', version: '0.8.0', message: 'offline' })
  })

  it('沒查成時 30 分鐘後再查', async () => {
    serve({ status: 'unavailable' })
    const store = await started()
    expect(store.state).toEqual({ kind: 'unavailable' })

    await pass(30 * MINUTE - MINUTE)
    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(1)

    serve(found('0.8.0'))
    await pass(MINUTE)
    expect(store.state).toEqual({ kind: 'available', version: '0.8.0' })
  })

  it('沒查成時保留已知的新版', async () => {
    serve(found('0.8.0'))
    const store = await started()

    serve({ status: 'unavailable' })
    await store.check()

    expect(store.state).toEqual({ kind: 'available', version: '0.8.0' })
  })

  it('不支援時之後不再定時查', async () => {
    serve({ status: 'unsupported' })
    await started()
    await pass(24 * HOUR)

    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(1)
  })

  it('下載中與等待重新開啟時不查，重複觸發只下載一次', async () => {
    serve(found('0.8.0'))
    const store = await started()
    const download = holdInstall()

    void store.update()
    void store.update()
    download.report({ downloadedBytes: 40, totalBytes: 100 })
    expect(store.state).toEqual({ kind: 'downloading', version: '0.8.0', downloadedBytes: 40, totalBytes: 100 })
    await store.check()
    await pass(7 * HOUR)
    expect(gateway.installAppUpdate).toHaveBeenCalledTimes(1)
    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(1)

    download.finish({ ok: true })
    await pass(7 * HOUR)
    await store.check()
    expect(store.state).toEqual({ kind: 'ready', version: '0.8.0' })
    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(1)
    expect(gateway.restartApp).not.toHaveBeenCalled()

    await store.restart()
    expect(gateway.restartApp).toHaveBeenCalledTimes(1)
  })

  it('查詢途中按下更新，晚到的結果不蓋掉下載中', async () => {
    serve(found('0.8.0'))
    const store = await started()
    holdInstall()

    const checking = store.check()
    void store.update()
    await checking

    expect(store.state.kind).toBe('downloading')
  })

  it('失敗狀態留著，Retry 重查並下載較新的版本', async () => {
    serve(found('0.8.0'))
    const store = await started()
    gateway.installAppUpdate.mockResolvedValueOnce({ ok: false, message: 'offline' })
    await store.update()
    await store.check()
    expect(store.state).toEqual({ kind: 'failed', version: '0.8.0', message: 'offline' })

    serve(found('0.8.1'))
    gateway.installAppUpdate.mockResolvedValueOnce({ ok: true })
    const checks = gateway.checkAppUpdate.mock.calls.length
    await Promise.all([store.retry(), store.retry()])

    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(checks + 1)
    expect(gateway.installAppUpdate).toHaveBeenCalledTimes(2)
    expect(store.state).toEqual({ kind: 'ready', version: '0.8.1' })
  })

  it('按 Retry 時查不到就維持失敗，不下載', async () => {
    serve(found('0.8.0'))
    const store = await started()
    gateway.installAppUpdate.mockResolvedValueOnce({ ok: false, message: 'offline' })
    await store.update()

    serve({ status: 'unavailable' })
    await store.retry()

    expect(store.state).toMatchObject({ kind: 'failed', version: '0.8.0' })
    expect(gateway.installAppUpdate).toHaveBeenCalledTimes(1)
  })

  it('stop 之後計時器清除', async () => {
    const store = await started()
    store.stop()

    expect(vi.getTimerCount()).toBe(0)
    vi.setSystemTime(Date.now() + 8 * HOUR)
    document.dispatchEvent(new Event('visibilitychange'))
    await pass(0)
    expect(gateway.checkAppUpdate).toHaveBeenCalledTimes(1)
  })
})
