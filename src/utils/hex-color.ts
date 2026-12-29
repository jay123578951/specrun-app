export interface RgbColor {
  r: number
  g: number
  b: number
}

/**
 * 解析 `#rrggbb` 形式的色票值（tokens.css 的既有寫法）。
 * 非此格式（3 碼縮寫、`rgb()` 等）解析不出來時各色版回退到 0。
 */
export function parseHexColor(hex: string): RgbColor {
  const value = hex.trim().replace('#', '')
  const r = Number.parseInt(value.slice(0, 2), 16)
  const g = Number.parseInt(value.slice(2, 4), 16)
  const b = Number.parseInt(value.slice(4, 6), 16)
  return {
    r: Number.isNaN(r) ? 0 : r,
    g: Number.isNaN(g) ? 0 : g,
    b: Number.isNaN(b) ? 0 : b,
  }
}
