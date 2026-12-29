import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readPersonalRules, spawnBin } from './shell'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('@tauri-apps/api/core', () => ({ invoke, Channel: class { onmessage = () => {} } }))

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

  it('沒有要逐行收時交出 null', async () => {
    await spawnBin('git', [], '/', LIMITS)

    expect(invoke.mock.calls[0]![1].onLine).toBeNull()
  })

  it('指令的結果比最後一行先到時，等到全部收完才回傳', async () => {
    const received: string[] = []
    let ended = false
    const outcome = spawnBin('git', [], '/', LIMITS, undefined, undefined, undefined, line => received.push(line)).finally(() => ended = true)
    const { onLine } = invoke.mock.calls[0]![1]
    onLine.onmessage('one')
    await new Promise(resolve => setTimeout(resolve))
    expect(ended).toBe(false)

    onLine.onmessage('')
    onLine.onmessage(null)
    expect(await outcome).toMatchObject({ ok: true })
    expect(received).toEqual(['one', ''])
  })

  it('啟動不了時不等任何一行', async () => {
    invoke.mockRejectedValue('failed to spawn')
    expect(await spawnBin('git', [], '/', LIMITS, undefined, undefined, undefined, () => {})).toEqual({ ok: false, message: 'failed to spawn' })
  })
})

it('讀個人的規則文件只交出工具代號', async () => {
  invoke.mockReset()
  invoke.mockResolvedValue(null)
  expect(await readPersonalRules('codex')).toBeNull()
  expect(invoke.mock.calls).toEqual([['read_personal_rules', { tool: 'codex' }]])
})
