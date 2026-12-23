import type { RgbColor } from '../utils/orb-color'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createGenerator } from 'unocss'
import config from '../../uno.config'
import { parseHexColor } from '../utils/orb-color'

export type State = 'hover' | 'active' | 'focus-visible'
export type Styles = Record<string, string>

export const tokensCss = readFileSync(join(import.meta.dirname, 'tokens.css'), 'utf8')

export function token(name: string): RgbColor {
  const value = tokensCss.match(new RegExp(`--sr-${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`))?.[1]
  if (!value)
    throw new Error(`tokens.css 找不到 #rrggbb 格式的 --sr-${name}`)
  return parseHexColor(value)
}

export function luminance({ r, g, b }: RgbColor): number {
  const [lr, lg, lb] = [r, g, b].map((channel) => {
    const c = channel / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * lr! + 0.7152 * lg! + 0.0722 * lb!
}

export function contrast(a: RgbColor, b: RgbColor): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light! + 0.05) / (dark! + 0.05)
}

export async function generate(classes: string[]) {
  const uno = await createGenerator(config)
  return (await uno.generate(classes.join(' '))).css
}

/** 依 specificity 與產生順序疊出元素在某狀態下實際吃到的宣告；jsdom 的 computed style 不認狀態 */
export function resolve(css: string, el: Element, states: State[] = [], pseudo?: 'before'): Styles {
  const matched: { weight: number, property: string, value: string }[] = []
  for (const [, rawSelector, body] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const selector of rawSelector!.split(/(?<!\\),(?![^()]*\))/).map(part => part.trim())) {
      if (selector.startsWith('@') || selector.includes('::before') !== (pseudo === 'before'))
        continue
      let plain = selector.replace(/::before/g, '')
      const wanted = [...plain.matchAll(/(?<!\\):(hover|active|focus-visible)(?![\w-])/g)].map(m => m[1] as State)
      if (wanted.some(state => !states.includes(state)))
        continue
      plain = plain.replace(/(?<!\\):(hover|active|focus-visible)(?![\w-])/g, '')
      try {
        if (!el.matches(plain))
          continue
      }
      catch {
        continue
      }
      const specificity = (selector.replaceAll('::', '').match(/(?<!\\)(?:[.:](?=[\w\\[-])|\[)/g) ?? []).length
      for (const declaration of body!.split(';')) {
        const colon = declaration.indexOf(':')
        if (colon < 0)
          continue
        const value = declaration.slice(colon + 1).trim()
        matched.push({
          weight: specificity + (value.endsWith('!important') ? 1000 : 0),
          property: declaration.slice(0, colon).trim(),
          value: value.replace(/\s*!important$/, ''),
        })
      }
    }
  }
  matched.sort((a, b) => a.weight - b.weight)
  return Object.fromEntries(matched.map(m => [m.property, m.value]))
}

export function element(className: string, tag = 'button'): HTMLElement {
  const el = document.createElement(tag)
  el.className = className
  document.body.append(el)
  return el
}

export function classesIn(root: Element): string[] {
  return [root, ...root.querySelectorAll('*')].flatMap(el => [...el.classList])
}
