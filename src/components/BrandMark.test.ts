// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { token } from '../styles/uno-styles'
import { BRAND_STOPS, brandColor, brandColorPosition } from '../utils/brand-gradient'
import BrandMark from './BrandMark.vue'

let frames: Map<number, FrameRequestCallback>
let nextId: number
let now: number
let visibility: DocumentVisibilityState
const query = {
  matches: false,
  listeners: new Set<() => void>(),
  addEventListener: (_: string, listener: () => void) => query.listeners.add(listener),
  removeEventListener: (_: string, listener: () => void) => query.listeners.delete(listener),
}

function frame(ms: number): void {
  now += ms
  const due = [...frames.values()]
  frames.clear()
  for (const callback of due) callback(now)
}

function setVisibility(value: DocumentVisibilityState): void {
  visibility = value
  document.dispatchEvent(new Event('visibilitychange'))
}

function setReducedMotion(value: boolean): void {
  query.matches = value
  for (const listener of query.listeners) listener()
}

const stopColor = (root: Element) => (root.querySelectorAll('#mark-body stop')[3] as SVGStopElement).style.stopColor
const colorAt = (seconds: number) => brandColor(brandColorPosition(0.25, seconds))

beforeEach(() => {
  frames = new Map()
  nextId = 0
  now = 2500
  visibility = 'visible'
  query.matches = false
  query.listeners.clear()
  vi.stubGlobal('matchMedia', () => query)
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++nextId, callback)
    return nextId
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

enableAutoUnmount(afterEach)

describe('brandMark', () => {
  it('掛上時就有完整的顏色，且對輔助技術隱藏', () => {
    const wrapper = mount(BrandMark)
    const { element } = wrapper
    const stops = [...element.querySelectorAll('#mark-body stop')] as SVGStopElement[]

    expect(stops).toHaveLength(13)
    for (const stop of stops)
      expect(stop.style.stopColor).toContain('--sr-brand-')
    expect(stopColor(element)).toBe(colorAt(0))
    expect(wrapper.find('[aria-hidden="true"] svg').exists()).toBe(true)
  })

  it('每秒最多更新 20 次', () => {
    const { element } = mount(BrandMark)
    frame(0)
    expect(stopColor(element)).toBe(colorAt(2.5))
    frame(49)
    expect(stopColor(element)).toBe(colorAt(2.5))
    frame(1)
    expect(stopColor(element)).toBe(colorAt(2.55))
  })

  it('減少動態時不啟動', () => {
    query.matches = true
    const { element } = mount(BrandMark)

    expect(frames.size).toBe(0)
    expect(stopColor(element)).toBe(colorAt(0))
  })

  it('執行中切換減少動態：開啟時回到起始那一幀，關閉後繼續', () => {
    const { element } = mount(BrandMark)
    frame(0)
    setReducedMotion(true)
    expect(frames.size).toBe(0)
    expect(stopColor(element)).toBe(colorAt(0))

    setReducedMotion(false)
    frame(100)
    expect(stopColor(element)).toBe(colorAt(2.6))
  })

  it('看不見時停止，恢復時接上當下時刻', () => {
    const { element } = mount(BrandMark)
    frame(0)
    setVisibility('hidden')
    expect(frames.size).toBe(0)

    now += 33_000
    setVisibility('visible')
    frame(0)
    expect(stopColor(element)).toBe(colorAt(35.5))
  })

  it('卸下時停止並移除監聽', () => {
    const wrapper = mount(BrandMark)
    wrapper.unmount()

    expect(query.listeners.size).toBe(0)
    expect(frames.size).toBe(0)
    setVisibility('visible')
    expect(frames.size).toBe(0)
  })

  it('每一個色停點都照自己在身體上的位置換色', () => {
    const { element } = mount(BrandMark)
    frame(0)
    const stops = [...element.querySelectorAll('#mark-body stop')] as SVGStopElement[]

    expect(stops.map(stop => Number(stop.getAttribute('offset')))).toEqual(BRAND_STOPS)
    expect(stops.map(stop => stop.style.stopColor)).toEqual(BRAND_STOPS.map(x => brandColor(brandColorPosition(x, 2.5))))
    expect(stops[6]!.style.stopColor).not.toBe(brandColor(brandColorPosition(0.5, 0)))
  })

  it('流動時只有身體的顏色變，外形、肚子與翅膀都不變', () => {
    const { element } = mount(BrandMark)
    const rest = () => {
      const copy = element.cloneNode(true) as Element
      for (const stop of copy.querySelectorAll('#mark-body stop'))
        stop.removeAttribute('style')
      return copy.outerHTML
    }
    const before = rest()
    for (const ms of [0, 1300, 2500, 4000]) {
      frame(ms)
      expect(rest()).toBe(before)
    }
    expect(element.querySelector('animate, animateTransform, animateMotion, canvas')).toBeNull()
  })

  it('開啟時分頁看不見：顏色完整但不啟動，切回前景才開始', () => {
    visibility = 'hidden'
    const { element } = mount(BrandMark)

    expect(frames.size).toBe(0)
    expect([...element.querySelectorAll('#mark-body stop')].every(stop => (stop as SVGStopElement).style.stopColor.includes('--sr-brand-'))).toBe(true)

    setVisibility('visible')
    frame(0)
    expect(stopColor(element)).toBe(colorAt(2.5))
  })

  it('視窗沒有焦點但看得見：繼續動', () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false)
    const { element } = mount(BrandMark)
    frame(0)
    window.dispatchEvent(new Event('blur'))
    frame(1000)

    expect(stopColor(element)).toBe(colorAt(3.5))
    expect(frames.size).toBe(1)
  })

  it('減少動態開著時，切回前景也不啟動', () => {
    query.matches = true
    const { element } = mount(BrandMark)
    setVisibility('hidden')
    setVisibility('visible')

    expect(frames.size).toBe(0)
    expect(stopColor(element)).toBe(colorAt(0))
  })

  it('看不見的時候關閉減少動態：不啟動', () => {
    query.matches = true
    mount(BrandMark)
    setVisibility('hidden')
    setReducedMotion(false)

    expect(frames.size).toBe(0)
  })

  it('已經在動時再收到可見事件，不會多開一個迴圈', () => {
    mount(BrandMark)
    setVisibility('visible')
    setVisibility('visible')

    expect(frames.size).toBe(1)
  })

  it('不能點也不能聚焦，點了沒有任何變化', async () => {
    const wrapper = mount(BrandMark, { attachTo: document.body })
    const before = wrapper.html()

    expect(wrapper.element.matches('[tabindex], button, a, [role]')).toBe(false)
    expect(wrapper.element.querySelector('[tabindex], button, a, [role], title')).toBeNull()
    expect(wrapper.element.outerHTML).not.toMatch(/hover:|active:|focus|cursor-pointer/)
    await wrapper.trigger('click')
    expect(wrapper.html()).toBe(before)
  })

  it('跟 App 圖示是同一隻：外形、角度、翅膀位置與身體配色相同', () => {
    const icon = new DOMParser().parseFromString(readFileSync(join(process.cwd(), 'src-tauri/app-icon.svg'), 'utf8'), 'image/svg+xml')
    const { element } = mount(BrandMark)
    const shape = (d: string) => d.match(/[a-z]|-?(?:\d*\.)?\d+/gi)!.map(part => Number.isNaN(Number(part)) ? part : Number(part))
    const shapes = (root: ParentNode) => [...root.querySelectorAll('path')].map(path => JSON.stringify(shape(path.getAttribute('d')!)))

    const mine = shapes(element)
    expect(mine).toHaveLength(3)
    for (const path of mine)
      expect(shapes(icon)).toContain(path)

    const transform = element.querySelector('svg > g')!.getAttribute('transform')
    expect(icon.querySelector(`g[transform="${transform}"]`)).not.toBeNull()

    const line = (gradient: Element) => ['x1', 'y1', 'x2', 'y2'].map(name => gradient.getAttribute(name))
    const body = icon.querySelector('#icon-b')!
    expect(line(element.querySelector('#mark-body')!)).toEqual(line(body))
    expect([...body.querySelectorAll('stop')].map(stop => stop.getAttribute('stop-color'))).toEqual(['tail', 'mid', 'beak'].map(name => `#${Object.values(token(`brand-${name}`)).map(v => v.toString(16).padStart(2, '0')).join('')}`))
  })
})
