import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readPersonalRules, spawnBin } from './shell'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('@tauri-apps/api/core', () => ({ invoke, Channel: class {} }))

const LIMITS = { timeoutMs: 5000, maxOutputBytes: 1024 }

describe('desktop/shell: spawnBin 交給 spawn_bin 的參數', () => {
  beforeEach(() => {
    invoke.mockReset()
    invoke.mockResolvedValue({ status: 0, stdout: '', stderr: '', timedOut: false, cancelled: false, truncated: false })
  })

  it('要傳的內容原樣交出去，空字串不會變成沒有內容', async () => {
    for (const input of ['中文\n「內容」', ''])
      await spawnBin('git', [], '/', LIMITS, undefined, undefined, input)

    expect(invoke.mock.calls.map(([command, args]) => [command, args.input])).toEqual([
      ['spawn_bin', '中文\n「內容」'],
      ['spawn_bin', ''],
    ])
  })

  it('沒有內容時交出 null', async () => {
    await spawnBin('git', [], '/', LIMITS)

    expect(invoke.mock.calls[0]![1]).toMatchObject({ input: null, env: null })
  })

  it('要拿掉的環境變數以 null 交出去', async () => {
    await spawnBin('git', [], '/', LIMITS, { LC_ALL: null, GIT_INDEX_FILE: '/x' })

    expect(invoke.mock.calls[0]![1].env).toEqual({ LC_ALL: null, GIT_INDEX_FILE: '/x' })
  })
})

it('讀個人的規則文件只交出工具代號', async () => {
  invoke.mockReset()
  invoke.mockResolvedValue(null)
  expect(await readPersonalRules('codex')).toBeNull()
  expect(invoke.mock.calls).toEqual([['read_personal_rules', { tool: 'codex' }]])
})
