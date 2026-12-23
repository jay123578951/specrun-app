import { describe, expect, it } from 'vitest'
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

  it('error 在 bg、panel、surface 上不低於 4.5:1', () => {
    expectReadable('error', ['bg', 'panel', 'surface'])
  })

  it('沒有 --sr-parked', () => {
    expect(tokensCss).not.toContain('--sr-parked')
  })
})
