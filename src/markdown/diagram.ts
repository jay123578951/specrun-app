import type { Mermaid } from 'mermaid'
import { cleanSvg } from './clean-svg'

const FONT_FAMILY = '"IBM Plex Sans TC", Manrope, sans-serif'

let loading: Promise<Mermaid> | undefined
let drawn = 0

async function load(): Promise<Mermaid> {
  const { default: mermaid } = await import('mermaid')
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    secure: ['secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'suppressErrorRendering', 'maxEdges', 'theme', 'themeVariables'],
    theme: 'base',
    fontFamily: FONT_FAMILY,
    themeVariables: { darkMode: true, primaryTextColor: '#f4f4f6', fontSize: '14px' },
    flowchart: { padding: 14, nodeSpacing: 36, rankSpacing: 34 },
  })
  return mermaid
}

/** mermaid 用 canvas 量文字寬度，網頁字型沒載完時量到的是替代字型 */
async function loadFonts(text: string): Promise<void> {
  // jsdom 沒有 `document.fonts`
  if (!document.fonts)
    return
  await Promise.allSettled([400, 500, 600].map(weight => document.fonts.load(`${weight} 14px "IBM Plex Sans TC"`, text)))
}

export async function drawDiagram(source: string): Promise<SVGSVGElement> {
  loading ??= load().catch((error) => {
    loading = undefined
    throw error
  })
  const [mermaid] = await Promise.all([loading, loadFonts(source)])
  const { svg } = await mermaid.render(`ask-diagram-${++drawn}`, source)
  return cleanSvg(svg)
}
