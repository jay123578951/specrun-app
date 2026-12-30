// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const loaded = vi.hoisted(() => vi.fn())
const initialize = vi.hoisted(() => vi.fn())
const render = vi.hoisted(() => vi.fn())
vi.mock('mermaid', () => {
  loaded()
  return { default: { initialize, render } }
})

beforeEach(() => {
  render.mockReset()
  render.mockResolvedValue({ svg: '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://e.com/a.png"/><a href="https://e.com"><text>節點</text></a></svg>' })
})

describe('畫圖', () => {
  it('遇到圖才載入 mermaid，只載入一次，每張圖的 id 不同，輸出清理過', async () => {
    const { drawDiagram } = await import('./diagram')
    expect(loaded).not.toHaveBeenCalled()

    const [first, second] = await Promise.all([drawDiagram('flowchart TD'), drawDiagram('flowchart TD')])

    expect(loaded).toHaveBeenCalledOnce()
    expect(initialize).toHaveBeenCalledOnce()
    expect(initialize.mock.calls[0]![0]).toMatchObject({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true })
    expect(new Set(render.mock.calls.map(([id]) => id)).size).toBe(2)
    for (const each of [first, second])
      expect(each.outerHTML).not.toMatch(/e\.com|<image|<a[\s>]/)
  })

  it('圖裡的文字顏色有指定', async () => {
    const { drawDiagram } = await import('./diagram')
    await drawDiagram('flowchart TD')
    expect(initialize.mock.calls[0]![0].themeVariables.primaryTextColor).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it.each([
    ['init 指令', (overrides: object) => `%%{init: ${JSON.stringify(overrides)}}%%\nflowchart TD\n  A-->B`],
    ['front matter', (overrides: object) => `---\nconfig: ${JSON.stringify(overrides)}\n---\nflowchart TD\n  A-->B`],
  ])('圖裡的 %s 改不了配色與原本鎖住的設定', async (_, source) => {
    const { drawDiagram } = await import('./diagram')
    await drawDiagram('flowchart TD')
    const config = initialize.mock.calls[0]![0]
    const { createMermaid } = await vi.importActual<typeof import('mermaid')>('mermaid')
    async function resolved(text: string, site?: object) {
      const instance = createMermaid()
      if (site)
        instance.initialize(site)
      return (await instance.prepare(text)).config as Record<string, any>
    }

    const locked = (await resolved('flowchart TD\n  A-->B')).secure as string[]
    expect(locked.length).toBeGreaterThan(0)
    expect(config.secure).toEqual(expect.arrayContaining(locked))

    const overrides = {
      theme: 'forest',
      themeVariables: { primaryTextColor: '#ff0000', darkMode: false },
      securityLevel: 'loose',
      startOnLoad: true,
      maxTextSize: 1,
      maxEdges: 1,
      suppressErrorRendering: false,
      secure: [],
    }
    const plain = await resolved('flowchart TD\n  A-->B', config)
    const overridden = await resolved(source(overrides), config)
    for (const key of [...locked, 'theme', 'themeVariables'])
      expect(overridden[key], key).toEqual(plain[key])
    expect(overridden.theme).toBe('base')
    expect(overridden.themeVariables.primaryTextColor).toBe(config.themeVariables.primaryTextColor)
  })

  it('畫不出來時丟出錯誤', async () => {
    const { drawDiagram } = await import('./diagram')
    render.mockRejectedValue(new Error('Parse error'))
    await expect(drawDiagram('nope')).rejects.toThrow('Parse error')
  })
})
