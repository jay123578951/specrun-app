// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyDiagramImage, diagramPng, pngSize } from './diagram-png'

describe('圖片的大小', () => {
  it.each([
    ['一般', 200, 100, { width: 512, height: 312, scale: 2 }],
    ['很寬', 3944, 144, { width: 4096, height: 205, scale: 1.024 }],
    ['很長', 144, 7944, { width: 102, height: 4096, scale: 0.512 }],
  ])('%s', (_, width, height, expected) => {
    expect(pngSize(width, height)).toEqual(expected)
  })
})

describe('轉成圖片再放進剪貼簿', () => {
  const calls: unknown[][] = []
  let toBlob: (callback: BlobCallback) => void

  function diagram(): SVGSVGElement {
    const host = document.createElement('div')
    host.innerHTML = '<svg viewBox="0 0 200 100"><text>中</text></svg>'
    document.body.replaceChildren(host)
    return host.querySelector('svg')!
  }

  beforeEach(() => {
    calls.length = 0
    toBlob = callback => callback(new Blob(['png'], { type: 'image/png' }))
    vi.stubGlobal('Image', class {
      src = ''
      async decode() {
        calls.push(['image', decodeURIComponent(this.src)])
      }
    })
    const context = {
      get fillStyle() { return '' },
      set fillStyle(value: string) { calls.push(['fillStyle', value]) },
      fillRect: (...args: number[]) => calls.push(['fillRect', ...args]),
      drawImage: (_: unknown, ...args: number[]) => calls.push(['drawImage', ...args]),
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, callback) {
      calls.push(['canvas', this.width, this.height])
      toBlob(callback)
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('兩倍大小、先鋪底色再畫、四周留白', async () => {
    const blob = await diagramPng(diagram(), 'rgb(1, 2, 3)')
    expect(blob.type).toBe('image/png')
    expect(calls.at(-1)).toEqual(['canvas', 512, 312])
    expect(calls.slice(-4, -1)).toEqual([['fillStyle', 'rgb(1, 2, 3)'], ['fillRect', 0, 0, 512, 312], ['drawImage', 0, 0, 512, 312]])
    expect(calls[0]![1]).toContain('viewBox="-28 -28 256 156"')
    expect(calls[0]![1]).toContain('中')
  })

  it('畫面上的圖不被改到', async () => {
    const svg = diagram()
    const before = svg.outerHTML
    await diagramPng(svg, '#000')
    expect(svg.outerHTML).toBe(before)
  })

  it('按下的當下就呼叫 write，圖片之後才好', async () => {
    const write = vi.fn(async (_items: { items: Record<string, Promise<Blob>> }[]) => {})
    vi.stubGlobal('ClipboardItem', class {
      constructor(public items: Record<string, Promise<Blob>>) {}
    })
    Object.defineProperty(navigator, 'clipboard', { value: { write }, configurable: true })
    const copying = copyDiagramImage(diagram(), '#000')
    expect(write).toHaveBeenCalledOnce()
    await copying
    expect((await write.mock.calls[0]![0][0]!.items['image/png']!).type).toBe('image/png')
  })

  it('轉不出圖片時失敗並帶原因', async () => {
    toBlob = callback => callback(null)
    await expect(diagramPng(diagram(), '#000')).rejects.toThrow('could not be turned into an image')
  })
})
