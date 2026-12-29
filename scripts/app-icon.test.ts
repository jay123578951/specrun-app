import { Buffer } from 'node:buffer'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'

interface Image { label: string, size: number, rgba: Buffer }

const ICON_DIR = join(import.meta.dirname, '../src-tauri/icons')

const PNG_FILES = [
  '128x128.png',
  '128x128@2x.png',
  '32x32.png',
  'Square107x107Logo.png',
  'Square142x142Logo.png',
  'Square150x150Logo.png',
  'Square284x284Logo.png',
  'Square30x30Logo.png',
  'Square310x310Logo.png',
  'Square44x44Logo.png',
  'Square71x71Logo.png',
  'Square89x89Logo.png',
  'StoreLogo.png',
  'icon.png',
]

/** 只解 `tauri icon` 產出的格式（8-bit RGBA、無交錯、正方形） */
function decodePng(label: string, png: Buffer): Image {
  const size = png.readUInt32BE(16)
  const height = png.readUInt32BE(20)
  const [bitDepth, colorType, , , interlace] = png.subarray(24, 29)
  if (size !== height || bitDepth !== 8 || colorType !== 6 || interlace !== 0)
    throw new Error(`${label}：只支援正方形 8-bit RGBA 無交錯 PNG`)

  const idat: Buffer[] = []
  for (let offset = 8; offset < png.length; offset += 12 + png.readUInt32BE(offset)) {
    if (png.toString('ascii', offset + 4, offset + 8) === 'IDAT')
      idat.push(png.subarray(offset + 8, offset + 8 + png.readUInt32BE(offset)))
  }

  const raw = inflateSync(Buffer.concat(idat))
  const stride = size * 4
  const rgba = Buffer.alloc(stride * size)
  for (let y = 0; y < size; y++) {
    const filter = raw[y * (stride + 1)]
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x
      const a = x >= 4 ? rgba[i - 4] : 0
      const b = y > 0 ? rgba[i - stride] : 0
      const c = x >= 4 && y > 0 ? rgba[i - stride - 4] : 0
      const predicted = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter]
      // Buffer 寫入時只留低 8 位元
      rgba[i] = raw[y * (stride + 1) + 1 + x] + predicted
    }
  }

  return { label, size, rgba }
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc)
    return a
  return pb <= pc ? b : c
}

const images: Image[] = PNG_FILES.map(name => decodePng(name, readFileSync(join(ICON_DIR, name))))

function pixelAt({ size, rgba }: Image, x: number, y: number): [number, number, number, number] {
  const i = (y * size + x) * 4
  return [rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]]
}

const min = (values: number[]) => values.reduce((a, b) => Math.min(a, b))
const max = (values: number[]) => values.reduce((a, b) => Math.max(a, b))

function sample(image: Image, x: number, y: number): [number, number, number, number] {
  return pixelAt(image, Math.floor(image.size * x), Math.floor(image.size * y))
}

function shrink({ size, rgba }: Image, to: number): number[] {
  const out: number[] = Array.from({ length: to * to * 4 }).fill(0) as number[]
  const step = size / to
  for (let ty = 0; ty < to; ty++) {
    for (let tx = 0; tx < to; tx++) {
      for (let y = Math.floor(ty * step); y < (ty + 1) * step; y++) {
        const h = Math.min(y + 1, (ty + 1) * step) - Math.max(y, ty * step)
        for (let x = Math.floor(tx * step); x < (tx + 1) * step; x++) {
          const w = Math.min(x + 1, (tx + 1) * step) - Math.max(x, tx * step)
          const i = (y * size + x) * 4
          const weight = w * h / (step * step)
          const alpha = rgba[i + 3] / 255
          for (let c = 0; c < 3; c++)
            out[(ty * to + tx) * 4 + c] += rgba[i + c] * alpha * weight
          out[(ty * to + tx) * 4 + 3] += rgba[i + 3] * weight
        }
      }
    }
  }
  return out
}

describe('src-tauri/icons', () => {
  it('維持原本的 16 個檔案', () => {
    expect(readdirSync(ICON_DIR).filter(name => name !== '.DS_Store').sort())
      .toEqual([...PNG_FILES, 'icon.icns', 'icon.ico'].sort())
  })
})

describe.each(images)('$label（$size px）', (image) => {
  const { size } = image
  const positions = Array.from({ length: size * size }, (_, i) => [i % size, Math.floor(i / size)])

  it('畫布最外圈透明', () => {
    const outer = positions.filter(([x, y]) => x === 0 || y === 0 || x === size - 1 || y === size - 1)
    expect(max(outer.map(([x, y]) => pixelAt(image, x, y)[3]))).toBeLessThanOrEqual(8)
  })

  it('底佔畫布約八成，四周留白', () => {
    const solid = positions.filter(([x, y]) => pixelAt(image, x, y)[3] >= 128)
    const xs = solid.map(([x]) => x)
    const ys = solid.map(([, y]) => y)
    for (const start of [min(xs), min(ys)])
      expect(Math.abs(start - size * 0.098)).toBeLessThanOrEqual(1)
    for (const end of [max(xs) + 1, max(ys) + 1])
      expect(Math.abs(end - size * 0.902)).toBeLessThanOrEqual(1)
  })

  it('底是圓角', () => {
    for (const [x, y] of [[0.11, 0.11], [0.89, 0.11], [0.11, 0.89], [0.89, 0.89]])
      expect(sample(image, x, y)[3]).toBeLessThan(128)
  })

  it('底的內部完全不透明', () => {
    const inside = positions.filter(([x, y]) => [x, y].every(v => v / size >= 0.16 && (v + 1) / size <= 0.84))
    expect(min(inside.map(([x, y]) => pixelAt(image, x, y)[3]))).toBe(255)
  })

  it('底色由左上的藍綠漸變到右下的深藍', () => {
    const [topRed, topGreen, topBlue] = sample(image, 0.22, 0.22)
    const [bottomRed, bottomGreen, bottomBlue] = sample(image, 0.8, 0.8)
    expect(topGreen).toBeGreaterThan(topRed + 40)
    expect(topGreen).toBeGreaterThan(topBlue - 15)
    expect(bottomBlue).toBeGreaterThan(bottomGreen + 40)
    expect(bottomBlue).toBeGreaterThan(bottomRed + 40)
  })

  it('跟 icon.png 是同一個構圖', () => {
    const to = Math.min(size, 32)
    const actual = shrink(image, to)
    const expected = shrink(images.find(other => other.label === 'icon.png')!, to)
    const meanDifference = actual.reduce((sum, value, i) => sum + Math.abs(value - expected[i]), 0) / actual.length
    expect(meanDifference).toBeLessThan(6)
  })
})
