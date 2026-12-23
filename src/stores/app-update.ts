import type { AppUpdateCheck } from '../api'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { gateway } from '../api'

export type AppUpdateState
  = { kind: 'unchecked' }
    | { kind: 'current' }
    | { kind: 'unavailable' }
    | { kind: 'unsupported' }
    | { kind: 'available', version: string }
    | { kind: 'downloading', version: string, downloadedBytes: number, totalBytes: number | null }
    | { kind: 'ready', version: string }
    | { kind: 'failed', version: string, message: string }

const RECHECK_MS = 6 * 60 * 60_000
const RETRY_CHECK_MS = 30 * 60_000
const TICK_MS = 60_000

export const useAppUpdateStore = defineStore('app-update', () => {
  const state = ref<AppUpdateState>({ kind: 'unchecked' })
  const checking = ref(false)

  const downloadPercent = computed(() => {
    const current = state.value
    if (current.kind !== 'downloading' || !current.totalBytes)
      return null
    return Math.min(100, Math.floor(current.downloadedBytes / current.totalBytes * 100))
  })

  let nextCheckAt = Number.POSITIVE_INFINITY
  let inFlight: Promise<AppUpdateCheck> | null = null
  let timer: ReturnType<typeof setInterval> | undefined

  function request(): Promise<AppUpdateCheck> {
    checking.value = true
    inFlight ??= gateway.checkAppUpdate().then((result) => {
      inFlight = null
      checking.value = false
      if (result.status === 'unsupported')
        nextCheckAt = Number.POSITIVE_INFINITY
      else
        nextCheckAt = Date.now() + (result.status === 'unavailable' ? RETRY_CHECK_MS : RECHECK_MS)
      return result
    })
    return inFlight
  }

  function isLocked(): boolean {
    return state.value.kind === 'downloading' || state.value.kind === 'ready'
  }

  async function check(): Promise<void> {
    if (isLocked())
      return

    const result = await request()
    if (isLocked() || state.value.kind === 'failed')
      return
    if (result.status === 'unavailable' && state.value.kind === 'available')
      return

    state.value = result.status === 'available'
      ? { kind: 'available', version: result.version }
      : { kind: result.status }
  }

  function checkIfDue(): void {
    if (Date.now() >= nextCheckAt)
      void check()
  }

  function onVisibilityChange(): void {
    if (document.visibilityState === 'visible')
      checkIfDue()
  }

  function start(): void {
    stop()
    timer = setInterval(checkIfDue, TICK_MS)
    document.addEventListener('visibilitychange', onVisibilityChange)
    void check()
  }

  function stop(): void {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }

  function startDownloading(version: string): void {
    state.value = { kind: 'downloading', version, downloadedBytes: 0, totalBytes: null }
  }

  async function install(version: string): Promise<void> {
    startDownloading(version)
    const result = await gateway.installAppUpdate((progress) => {
      if (state.value.kind === 'downloading')
        state.value = { ...state.value, ...progress }
    })
    state.value = result.ok
      ? { kind: 'ready', version }
      : { kind: 'failed', version, message: result.message }
  }

  async function update(): Promise<void> {
    if (state.value.kind === 'available')
      await install(state.value.version)
  }

  async function retry(): Promise<void> {
    if (state.value.kind !== 'failed')
      return

    const { version } = state.value
    startDownloading(version)
    const result = await request()
    if (result.status === 'available')
      await install(result.version)
    else if (result.status === 'unavailable')
      state.value = { kind: 'failed', version, message: 'Can\'t check for updates right now.' }
    else
      state.value = { kind: result.status }
  }

  async function restart(): Promise<void> {
    if (state.value.kind === 'ready')
      await gateway.restartApp()
  }

  return { state, checking, downloadPercent, check, start, stop, update, retry, restart }
})
