import { describe, expect, it } from 'vitest'
import { BRAND_STOPS, brandColor, brandColorPosition } from './brand-gradient'

const times = Array.from({ length: 1001 }, (_, i) => i / 100)
const positions = (seconds: number) => BRAND_STOPS.map(x => brandColorPosition(x, seconds))

describe('brandColorPosition', () => {
  it('t = 0 是定案的漸層：尾、中、嘴三色依序線性過渡', () => {
    positions(0).forEach((u, i) => expect(u).toBeCloseTo(BRAND_STOPS[i]!, 12))
    expect(brandColor(0)).toBe('color-mix(in srgb, var(--sr-brand-mid) 0%, var(--sr-brand-tail))')
    expect(brandColor(0.25)).toBe('color-mix(in srgb, var(--sr-brand-mid) 50%, var(--sr-brand-tail))')
    expect(brandColor(0.5)).toBe('color-mix(in srgb, var(--sr-brand-beak) 0%, var(--sr-brand-mid))')
    expect(brandColor(1)).toBe('color-mix(in srgb, var(--sr-brand-beak) 100%, var(--sr-brand-mid))')
  })

  it('任何時間兩端的顏色都不變', () => {
    for (const t of times) {
      expect(brandColor(brandColorPosition(0, t))).toBe(brandColor(0))
      expect(brandColor(brandColorPosition(1, t))).toBe(brandColor(1))
    }
  })

  it('t 與 t + 10 相同', () => {
    for (const t of [0, 1.3, 2.5, 7.77])
      positions(t + 10).forEach((u, i) => expect(u).toBeCloseTo(positions(t)[i]!, 12))
  })

  it('一輪之內顏色位置由尾到嘴不會倒退', () => {
    for (const t of times) {
      const values = positions(t)
      expect(values, `t = ${t}`).toEqual([...values].sort((a, b) => a - b))
    }
  })

  it('顏色位置照 design D3 的式子移動', () => {
    expect(brandColorPosition(0.5, 2.5)).toBeCloseTo(0.73, 12)
    expect(brandColorPosition(0.5, 7.5)).toBeCloseTo(0.27, 12)
    expect(brandColorPosition(0.25, 1.25)).toBeCloseTo(0.434, 12)
    expect(brandColorPosition(0.75, 1.25)).toBeCloseTo(0.75 + 0.23 * (0.5 - 0.3), 12)
  })

  it('藍橘交界一輪往尾巴、往嘴各移動一次，再回到原位', () => {
    const junction = (seconds: number) => {
      let low = 0
      let high = 1
      for (let i = 0; i < 40; i++) {
        const x = (low + high) / 2
        if (brandColorPosition(x, seconds) < 0.5)
          low = x
        else
          high = x
      }
      return low
    }
    const path = times.map(junction)
    const directions = path.slice(1).map((x, i) => Math.sign(x - path[i]!)).filter(Boolean)
    const turns = directions.filter((direction, i) => i > 0 && direction !== directions[i - 1])

    expect(directions[0]).toBe(-1)
    expect(turns).toEqual([1, -1])
    expect(Math.min(...path)).toBeLessThan(0.3)
    expect(Math.max(...path)).toBeGreaterThan(0.7)
    expect(path.at(-1)).toBeCloseTo(path[0]!, 9)
  })

  it('每一格更新之間沒有跳動，跨過一輪的接縫也一樣', () => {
    for (let frame = 0; frame < 400; frame++) {
      const before = positions(frame * 0.05)
      positions((frame + 1) * 0.05).forEach((u, i) => expect(Math.abs(u - before[i]!), `frame ${frame}, stop ${i}`).toBeLessThan(0.02))
    }
  })

  it('brandColor 在中段與嘴之間依比例混色', () => {
    expect(brandColor(0.75)).toBe('color-mix(in srgb, var(--sr-brand-beak) 50%, var(--sr-brand-mid))')
  })
})
