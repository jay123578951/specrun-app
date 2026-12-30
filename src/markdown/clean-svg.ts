const SVG_NS = 'http://www.w3.org/2000/svg'

const ELEMENTS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'title', 'desc', 'defs', 'marker', 'linearGradient', 'stop'])

const ATTRIBUTES = new Set([
  'xmlns',
  'xml:space',
  'id',
  'class',
  'style',
  'role',
  'aria-roledescription',
  'aria-labelledby',
  'aria-describedby',
  'data-id',
  'data-ast',
  'data-color-id',
  'data-mermaid-version',
  'viewBox',
  'preserveAspectRatio',
  'width',
  'height',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'dx',
  'dy',
  'd',
  'points',
  'transform',
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'opacity',
  'filter',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'text-anchor',
  'dominant-baseline',
  'marker-start',
  'marker-mid',
  'marker-end',
  'markerWidth',
  'markerHeight',
  'markerUnits',
  'refX',
  'refY',
  'orient',
  'gradientUnits',
  'offset',
  'stop-color',
  'stop-opacity',
  'href',
])

const CSS_FUNCTIONS = new Set(['', 'var', 'calc', 'clamp', 'min', 'max', 'color', 'color-mix', 'rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'translate', 'translatex', 'translatey', 'rotate', 'scale', 'matrix', 'skewx', 'skewy', 'drop-shadow'])

const LOCAL_URL = /url\(\s*(["']?)#[^\s"'()\\]*\1\s*\)/gi

/** 只放行認得的寫法：CSS 另有 `image-set("…")` 與 `\75rl(…)` 這類不寫 `url(` 也會連線的寫法 */
function staysLocal(value: string): boolean {
  if (value.includes('\\') || /@import/i.test(value))
    return false
  return [...value.replace(LOCAL_URL, '').matchAll(/([\w-]*)\(/g)].every(([, name]) => CSS_FUNCTIONS.has(name!.toLowerCase()))
}

function cleanAttributes(element: Element): void {
  for (const { name, value } of [...element.attributes]) {
    if (!ATTRIBUTES.has(name) || (name === 'href' && !value.startsWith('#')))
      element.removeAttribute(name)
    else if (name === 'style')
      element.setAttribute(name, value.split(';').filter(staysLocal).join(';'))
    else if (!staysLocal(value))
      element.removeAttribute(name)
  }
}

function cleanChildren(parent: Element): void {
  for (const node of [...parent.childNodes]) {
    if (node.nodeType === Node.TEXT_NODE)
      continue
    if (!(node instanceof Element) || node.namespaceURI !== SVG_NS) {
      node.remove()
      continue
    }
    cleanChildren(node)
    if (node.localName === 'a') {
      node.replaceWith(...node.childNodes)
      continue
    }
    if (!ELEMENTS.has(node.localName)) {
      node.remove()
      continue
    }
    cleanAttributes(node)
  }
}

/** `DOMParser` 解析出來的文件不載入任何資源，清完才匯入畫面的文件 */
export function cleanSvg(source: string): SVGSVGElement {
  const parsed = new DOMParser().parseFromString(source, 'image/svg+xml')
  const root = parsed.documentElement
  if (root.namespaceURI !== SVG_NS || root.localName !== 'svg' || parsed.getElementsByTagName('parsererror').length > 0)
    throw new Error('Not an SVG document')
  cleanChildren(root)
  cleanAttributes(root)
  return document.importNode(root, true) as unknown as SVGSVGElement
}
