const SVG_NS = 'http://www.w3.org/2000/svg'
const PADDING = 28
const SCALE = 2
const MAX_SIDE = 4096
const FONT_RETRY_MS = 120

const STYLES = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'stroke-opacity', 'filter', 'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-anchor', 'dominant-baseline', 'rx', 'ry', 'display', 'visibility', 'marker-start', 'marker-mid', 'marker-end', 'paint-order', 'stop-color', 'stop-opacity']

export function pngSize(width: number, height: number): { width: number, height: number, scale: number } {
  const outer = { width: width + PADDING * 2, height: height + PADDING * 2 }
  const scale = Math.min(SCALE, MAX_SIDE / outer.width, MAX_SIDE / outer.height)
  return { width: Math.round(outer.width * scale), height: Math.round(outer.height * scale), scale }
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

function coversAny(range: string, codePoints: number[]): boolean {
  if (!range)
    return true
  return range.split(',').some((part) => {
    const match = /U\+([0-9a-f?]+)(?:-(?:U\+)?([0-9a-f]+))?/i.exec(part)
    if (!match)
      return false
    const from = Number.parseInt(match[1]!.replace(/\?/g, '0'), 16)
    const to = Number.parseInt(match[2] ?? match[1]!.replace(/\?/g, 'F'), 16)
    return codePoints.some(point => point >= from && point <= to)
  })
}

interface FontFace { family: string, weight: number, range: string, url: string }

function unquoted(value: string): string {
  return value.trim().replace(/["']/g, '')
}

function weightOf(value: string): number {
  if (value === 'bold')
    return 700
  return Number.parseInt(value, 10) || 400
}

function fontFaces(): FontFace[] {
  return [...document.styleSheets].flatMap(sheet => [...sheet.cssRules].flatMap((rule) => {
    if (!(rule instanceof CSSFontFaceRule))
      return []
    const value = (name: string) => rule.style.getPropertyValue(name)
    const url = /url\("?(data:[^")]+|[^")]+\.woff2)"?\)/.exec(value('src'))?.[1]
    if (!url)
      return []
    return [{
      family: unquoted(value('font-family')),
      weight: weightOf(value('font-weight')),
      range: value('unicode-range'),
      url: new URL(url, sheet.href ?? document.baseURI).href,
    }]
  }))
}

async function fontCss(svg: SVGSVGElement): Promise<string> {
  const codePoints = [...new Set(svg.textContent)].map(char => char.codePointAt(0)!)
  const faces = fontFaces()
  const wanted = new Set<FontFace>()
  for (const text of svg.querySelectorAll('text, tspan')) {
    const style = getComputedStyle(text)
    const weight = weightOf(style.fontWeight)
    for (const family of style.fontFamily.split(',').map(unquoted)) {
      const ofFamily = faces.filter(face => face.family === family)
      const nearest = ofFamily.map(face => face.weight).sort((a, b) => Math.abs(a - weight) - Math.abs(b - weight))[0]
      for (const face of ofFamily) {
        if (face.weight === nearest && coversAny(face.range, codePoints))
          wanted.add(face)
      }
    }
  }
  const rules = await Promise.all([...wanted].map(async ({ family, weight, range, url }) => {
    const data = await toDataUrl(await (await fetch(url)).blob())
    return `@font-face{font-family:"${family}";font-weight:${weight};src:url(${data}) format("woff2");${range ? `unicode-range:${range};` : ''}}`
  }))
  return rules.join('')
}

function inlineStyles(svg: SVGSVGElement): SVGSVGElement {
  const copy = svg.cloneNode(true) as SVGSVGElement
  const targets = [copy, ...copy.querySelectorAll('*')]
  for (const [index, element] of [svg, ...svg.querySelectorAll('*')].entries()) {
    const style = getComputedStyle(element)
    targets[index]!.setAttribute('style', STYLES.map(name => `${name}:${style.getPropertyValue(name)}`).join(';'))
  }
  return copy
}

export async function diagramPng(svg: SVGSVGElement, background: string): Promise<Blob> {
  const [x, y, boxWidth, boxHeight] = svg.getAttribute('viewBox')!.split(/[\s,]+/).map(Number) as [number, number, number, number]
  const { width, height } = pngSize(boxWidth, boxHeight)

  const copy = inlineStyles(svg)
  copy.setAttribute('viewBox', `${x - PADDING} ${y - PADDING} ${boxWidth + PADDING * 2} ${boxHeight + PADDING * 2}`)
  copy.setAttribute('width', String(width))
  copy.setAttribute('height', String(height))
  const fonts = document.createElementNS(SVG_NS, 'style')
  fonts.textContent = await fontCss(svg)
  copy.prepend(fonts)

  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`
  await image.decode()

  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const context = canvas.getContext('2d')!
  // WebKit 第一次畫的時候，SVG 圖片裡的字型可能還沒準備好
  for (const wait of [0, FONT_RETRY_MS]) {
    await new Promise(resolve => setTimeout(resolve, wait))
    context.fillStyle = background
    context.fillRect(0, 0, width, height)
    context.drawImage(image, 0, 0, width, height)
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The diagram could not be turned into an image.')), 'image/png')
  })
}

/** WebKit 只接受在按下的當下呼叫 `write`，所以圖片用 Promise 交進去 */
export async function copyDiagramImage(svg: SVGSVGElement, background: string): Promise<void> {
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': diagramPng(svg, background) })])
}
