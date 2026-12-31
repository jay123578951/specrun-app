import type { RgbColor } from '../utils/hex-color'
import { describe, expect, it } from 'vitest'
import { parseHexColor } from '../utils/hex-color'
import { contrast, luminance, token, tokensCss } from './uno-styles'

const raised = ['panel', 'surface', 'surface-hover', 'selected']

function expectReadable(foreground: string, backgrounds: string[]): void {
  for (const background of backgrounds) {
    expect(contrast(token(foreground), token(background)), `${foreground} on ${background}`)
      .toBeGreaterThanOrEqual(4.5)
  }
}

describe('tokens.css 色票', () => {
  it('底色由深到淺：bg、panel、surface、surface-hover、selected', () => {
    const levels = ['bg', ...raised].map(name => luminance(token(name)))
    for (let i = 1; i < levels.length; i++)
      expect(levels[i]).toBeGreaterThan(levels[i - 1]!)
  })

  it('三階文字由亮到暗', () => {
    expect(luminance(token('text'))).toBeGreaterThan(luminance(token('text-2')))
    expect(luminance(token('text-2'))).toBeGreaterThan(luminance(token('text-3')))
  })

  it.each(['text', 'text-2', 'text-3', 'progress', 'done', 'attention'])('%s 在主區、卡片、移上去、選中的底色上不低於 4.5:1', (name) => {
    expectReadable(name, raised)
  })

  it.each(['text', 'text-2', 'text-3'])('%s 在清單列移上去、側欄目前的頁、詳情分頁的底色上不低於 4.5:1', (name) => {
    expectReadable(name, ['row-hover', 'side-selected', 'tab'])
  })

  it.each(['text', 'text-2', 'text-3', 'done'])('%s 在切換選單的底色、移上去、正在看的那一筆上不低於 4.5:1', (name) => {
    expectReadable(name, ['menu', 'menu-hover', 'selected'])
  })

  it.each(['text', 'text-2', 'text-3'])('%s 在右欄的底色、移上去的底色上不低於 4.5:1', (name) => {
    expectReadable(name, ['aside', 'aside-hover'])
  })

  it.each(['progress', 'done', 'attention'])('%s 在清單列移上去的底色上不低於 4.5:1', (name) => {
    expectReadable(name, ['row-hover'])
  })

  it('選中的底色比同一處滑鼠移上去的更亮，分頁由一般、移上去到目前逐階變亮', () => {
    for (const levels of [['panel', 'row-hover', 'selected'], ['bg', 'side-hover', 'side-selected'], ['tab', 'tab-hover', 'tab-active'], ['menu', 'menu-hover', 'selected']]) {
      const values = levels.map(name => luminance(token(name)))
      expect(values, levels.join('、')).toEqual([...values].sort((a, b) => a - b))
      expect(new Set(values).size).toBe(values.length)
    }
  })

  it.each([
    ['side-hover', '#141416'],
    ['side-selected', '#29292d'],
    ['row-hover', '#232327'],
    ['tab', '#242428'],
    ['tab-hover', '#303035'],
    ['tab-active', '#45454c'],
    ['ring', '#7b7b84'],
    ['ring-muted', '#8b8b95'],
    ['ring-done-old', '#4b4b52'],
    ['ring-tick', '#06170d'],
    ['ring-tick-old', '#e0e0e5'],
    ['ring-bar', '#2a0f05'],
  ])('新增的 %s 是 design D1 的 %s', (name, hex) => {
    expect(token(name)).toEqual(parseHexColor(hex))
  })

  it.each([
    ['aside', '#212125'],
    ['menu', '#29292e'],
    ['track', '#3b3b42'],
  ])('切換選單與右欄的 %s 是 %s', (name, hex) => {
    expect(token(name)).toEqual(parseHexColor(hex))
  })

  it.each([
    ['brand-tail', '#2374f5'],
    ['brand-mid', '#8f9df0'],
    ['brand-beak', '#ffa673'],
    ['brand-wing', '#a9c8f2'],
    ['bright', '#ffffff'],
  ])('品牌記號用的 %s 是 %s', (name, hex) => {
    expect(token(name)).toEqual(parseHexColor(hex))
  })

  it.each([
    ['side-quiet', '#7b7b84'],
    ['side-icon', '#8b8b95'],
    ['side-branch', '#4b4b52'],
  ])('側欄的 %s 是 %s', (name, hex) => {
    expect(token(name)).toEqual(parseHexColor(hex))
  })

  it.each([
    ['side-foot-hover', 0.1],
    ['side-foot-active', 0.14],
    ['side-plus', 0.08],
    ['side-plus-hover', 0.14],
    ['update-icon', 0.07],
    ['update-action', 0.1],
    ['update-action-hover', 0.16],
    ['update-action-active', 0.2],
    ['update-progress', 0.05],
    ['update-progress-fill', 0.1],
  ])('側欄底部與更新卡片的 %s 是不透明度 %f 的白', (name, alpha) => {
    expect(tokensCss.match(new RegExp(`--sr-${name}:\\s*([^;]+);`))?.[1]).toBe(`rgb(255 255 255 / ${alpha})`)
  })

  it('側欄最暗的一階在視窗底色上、換亮的文字在各自的底色上都不低於 4.5:1', () => {
    expectReadable('side-quiet', ['bg'])
    expectReadable('text-3', ['side-hover'])
    expectReadable('text-2', ['side-selected'])
  })

  it('側欄由亮到暗：text、text-2、text-3、side-quiet；專案圖示比名稱暗', () => {
    const levels = ['text', 'text-2', 'text-3', 'side-quiet'].map(name => luminance(token(name)))
    expect(levels).toEqual([...levels].sort((a, b) => b - a))
    expect(new Set(levels).size).toBe(levels.length)
    expect(luminance(token('side-icon'))).toBeLessThan(luminance(token('text-2')))
  })

  it('ask 頁的問題、輸入框與它的提示文字不低於 4.5:1', () => {
    expectReadable('text', ['question', 'composer'])
    expectReadable('placeholder', ['composer'])
  })

  it('看來源原文的標示上：完成任務的行內 code、一般行內 code、行號都不低於 4.5:1', () => {
    const alpha = Number(tokensCss.match(/--sr-control-row:\s*rgb\(255 255 255 \/ ([\d.]+)\)/)![1])
    const under = token('selected')
    const over = (channel: number) => 255 * alpha + channel * (1 - alpha)
    const chip = { r: over(under.r), g: over(under.g), b: over(under.b) }
    expectReadable('text-3', ['selected'])
    expect(contrast(token('code-text'), chip)).toBeGreaterThanOrEqual(4.5)
  })

  it('error 在 bg、panel、surface 上不低於 4.5:1', () => {
    expectReadable('error', ['bg', 'panel', 'surface'])
  })

  it('toast 底色上，三階文字不低於 4.5:1，error 不低於 3:1', () => {
    for (const name of ['text', 'text-2', 'text-3'])
      expectReadable(name, ['toast'])
    expect(contrast(token('error'), token('toast'))).toBeGreaterThanOrEqual(3)
  })

  it.each([
    ['settings-group', 0.038],
    ['settings-divider', 0.065],
  ])('settings 的 %s 是不透明度 %f 的白', (name, alpha) => {
    expect(tokensCss.match(new RegExp(`--sr-${name}:\\s*([^;]+);`))?.[1]).toBe(`rgb(255 255 255 / ${alpha})`)
  })

  it('settings 左邊選中的分類是 #333338，上面的 text 與滑過時的 text-3 不低於 4.5:1', () => {
    expect(token('settings-selected')).toEqual(parseHexColor('#333338'))
    expectReadable('text', ['settings-selected'])
    expectReadable('text-3', ['row-hover'])
  })

  it.each(['text-3', 'done', 'attention', 'error'])('%s 在 settings 每組的底色上不低於 4.5:1', (name) => {
    const alpha = Number(tokensCss.match(/--sr-settings-group:\s*rgb\(255 255 255 \/ ([\d.]+)\)/)![1])
    const under = token('surface')
    const over = (channel: number) => 255 * alpha + channel * (1 - alpha)
    expect(contrast(token(name), { r: over(under.r), g: over(under.g), b: over(under.b) })).toBeGreaterThanOrEqual(4.5)
  })

  it('沒有 --sr-parked', () => {
    expect(tokensCss).not.toContain('--sr-parked')
  })
})

describe('history 面板的分支名稱', () => {
  const mix = (a: RgbColor, b: RgbColor, share: number): RgbColor => ({
    r: a.r * share + b.r * (1 - share),
    g: a.g * share + b.g * (1 - share),
    b: a.b * share + b.b * (1 - share),
  })
  const lanes = [0, 1, 2, 3, 4, 5, 6, 7]

  it.each(lanes)('線色 %i 的實心、淡底與外框名稱都不低於 4.5:1', (lane) => {
    const color = token(`lane-${lane}`)
    const ink = mix(color, token('bright'), 0.55)
    expect(contrast(token('lane-ink'), color)).toBeGreaterThanOrEqual(4.5)
    for (const under of ['panel', 'row-hover', 'commit-selected']) {
      expect(contrast(ink, mix(color, token(under), 0.2)), `淡底 on ${under}`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(ink, token(under)), `外框 on ${under}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('線的顏色不直接用狀態顏色', () => {
    const states = ['progress', 'done', 'attention', 'error'].map(name => token(name))
    for (const lane of lanes)
      expect(states).not.toContainEqual(token(`lane-${lane}`))
  })
})
