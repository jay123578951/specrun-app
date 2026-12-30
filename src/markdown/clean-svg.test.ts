// @vitest-environment jsdom
import mermaid from 'mermaid'
import { describe, expect, it } from 'vitest'
import { cleanSvg } from './clean-svg'

const svg = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${inner}</svg>`
const cleaned = (inner: string) => cleanSvg(svg(inner)).innerHTML

describe('拿掉會連網或會執行的內容', () => {
  it.each([
    ['外部圖片', '<image href="https://e.com/a.png"/>'],
    ['data: 圖片', '<image href="data:image/png;base64,AAAA"/>'],
    ['foreignObject', '<foreignObject><img xmlns="http://www.w3.org/1999/xhtml" src="https://e.com/a.png"/></foreignObject>'],
    ['script', '<script>alert(1)</script>'],
    ['含 @import 的 style', '<style>@import url(https://e.com/a.css);</style>'],
    ['use', '<use href="https://e.com/a.svg#b"/>'],
  ])('%s', (_, inner) => {
    expect(cleaned(inner)).toBe('')
  })

  it('連結換成它的內容', () => {
    const result = cleanSvg(svg('<a href="https://e.com"><g><a href="#x"><text>點我</text></a></g></a>'))
    expect(result.querySelector('a')).toBeNull()
    expect(result.querySelector('g > text')!.textContent).toBe('點我')
  })

  it.each([
    ['事件屬性', '<rect onload="alert(1)" onclick="alert(1)"/>'],
    ['外部 href', '<g href="https://e.com"/>'],
    ['fill 的 url', '<rect fill="url(https://e.com/a)"/>'],
    ['跳脫寫法的 url', '<rect fill="\\75rl(https://e.com/a)"/>'],
    ['style 裡的 url', '<rect style="background-image:url(\'https://e.com/a\')"/>'],
    ['image-set', '<rect style="background-image:image-set(&quot;https://e.com/a.png&quot; 1x)"/>'],
    ['@import', '<rect style="@import \'https://e.com/a.css\'"/>'],
  ])('%s', (_, inner) => {
    expect(cleaned(inner)).not.toMatch(/e\.com|alert/)
  })

  it('指向圖裡元素的 url 與推導顏色的函式留著', () => {
    const style = '--a:var(--b,color(from var(--c) srgb calc(1 + r) 0 0));marker-end:url(#tip)'
    const rect = cleanSvg(svg(`<rect fill="url(#g)" style="${style}"/>`)).querySelector('rect')!
    expect(rect.getAttribute('fill')).toBe('url(#g)')
    expect(rect.getAttribute('style')).toBe(style)
  })

  it('解析不了時丟出錯誤', () => {
    expect(() => cleanSvg('<svg xmlns="http://www.w3.org/2000/svg"><g></svg>')).toThrow()
  })
})

async function rendered(source: string): Promise<string> {
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' })
  return (await mermaid.render('kind', source)).svg
}

const parsed = (raw: string) => new DOMParser().parseFromString(raw, 'image/svg+xml').documentElement
const contents = (root: Element) => [root, ...root.querySelectorAll('*')].map(each => [each.localName, Object.fromEntries([...each.attributes].map(({ name, value }) => [name, value]))])
// sankey 的文字只收可列印的 ASCII
const SANKEY = 'sankey\nCoal,Power,10\nCoal,Heat,5\nPower,Home,3'

describe('各種圖清理後內容都還在', () => {
  it.each([
    ['流程圖', 'flowchart TD\n  A["送出"] -->|通過| B{"審核"}'],
    ['狀態圖', 'stateDiagram-v2\n  state "待審" as s1\n  [*] --> s1: 通過'],
    ['順序圖', 'sequenceDiagram\n  participant A as 使用者\n  participant B as 系統\n  A->>B: 送出\n  B-->>A: 完成'],
    ['資料關係圖', 'erDiagram\n  CASE ||--o{ DOC : "附上"\n  CASE { string id PK "編號" }'],
    ['心智圖', 'mindmap\n  root((中心))\n    甲\n    乙'],
    ['時間軸', 'timeline\n  title 時程\n  2025 : 送審\n  2026 : 核可'],
    ['類別圖', 'classDiagram\n  class Case { +String id }\n  Case <|-- Sub'],
    ['圓餅圖', 'pie title 比例\n  "甲" : 3\n  "乙" : 7'],
    ['sankey', SANKEY],
  ])('%s', async (_, source) => {
    const raw = await rendered(source)
    const before = parsed(raw)
    const after = cleanSvg(raw)
    expect(contents(after)).toEqual(contents(before))
    expect(after.textContent).toBe(before.textContent)
  })

  it('sankey 的漸層留著，每一條連線的 url(#…) 都指得到漸層', async () => {
    const raw = await rendered(SANKEY)
    const after = cleanSvg(raw)
    const references = [...after.querySelectorAll('*')].flatMap(each => [...each.attributes].flatMap(({ value }) => [...value.matchAll(/url\(#([^)]+)\)/g)].map(match => match[1]!)))
    expect(references).toHaveLength(3)
    for (const id of references) {
      const gradient = after.querySelector(`[id="${id}"]`)!
      expect(gradient.localName).toBe('linearGradient')
      expect(gradient.getAttribute('gradientUnits')).toBe('userSpaceOnUse')
      for (const name of ['x1', 'y1', 'x2', 'y2'])
        expect(gradient.hasAttribute(name)).toBe(true)
      const stops = [...gradient.querySelectorAll('stop')]
      expect(stops.map(each => each.getAttribute('offset'))).toEqual(['0', '1'])
      for (const stop of stops)
        expect(stop.getAttribute('stop-color')).toMatch(/^#/)
    }
  })

  it('accTitle 與 accDescr 的指向留著，指得到那段文字', async () => {
    const after = cleanSvg(await rendered('flowchart TD\n  accTitle: 送審流程\n  accDescr: 從送出到核可\n  A-->B'))
    const described = (name: string) => after.querySelector(`[id="${after.getAttribute(name)}"]`)?.textContent
    expect(described('aria-labelledby')).toBe('送審流程')
    expect(described('aria-describedby')).toBe('從送出到核可')
  })
})

describe('換一種寫法一樣連不出去', () => {
  const inside = [
    ['xlink:href', '<g xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="https://e.com/a"/>'],
    ['帶前綴的 href', '<g xmlns:p="urn:p" p:href="https://e.com/a"/>'],
    ['動畫改寫屬性', '<rect><animate attributeName="fill" values="url(https://e.com/a#b)"/><set attributeName="style" to="background:url(https://e.com/a)"/></rect>'],
    ['HTML 命名空間的元素', '<h:img xmlns:h="http://www.w3.org/1999/xhtml" src="https://e.com/a.png"/><h:script xmlns:h="http://www.w3.org/1999/xhtml">alert(1)</h:script>'],
    ['feImage', '<defs><filter id="f"><feImage href="https://e.com/a.png"/></filter></defs>'],
    ['大寫的 URL', '<rect fill="URL( \'//e.com/a.svg#b\' )"/>'],
    ['cursor 與 mask', '<rect cursor="url(https://e.com/a), auto" mask="url(https://e.com/a#b)"/>'],
    ['CSS 跳脫的 image-set', '<rect style="background-image:\\69mage-set(&quot;https://e.com/a&quot; 1x)"/>'],
    ['-webkit-image-set', '<rect style="background-image:-webkit-image-set(&quot;https://e.com/a&quot; 1x)"/>'],
    ['var 的備用值', '<rect style="background-image:var(--x, url(https://e.com/a))"/>'],
    ['本地 url 後面接外部 url', '<rect style="list-style-image:url(#a), url(https://e.com/a)"/>'],
  ] as const

  it.each(inside)('%s', (_, inner) => {
    const result = cleanSvg(svg(inner))
    expect(result.outerHTML).not.toMatch(/e\.com|alert/)
  })

  it.each([
    ['漸層的 href', '<linearGradient href="https://e.com/a.svg#g"/>'],
    ['漸層的 xlink:href', '<linearGradient xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="https://e.com/a.svg#g"/>'],
    ['stop-color 的 url', '<linearGradient><stop offset="0" stop-color="url(https://e.com/a#b)"/></linearGradient>'],
    ['stop 的 style', '<linearGradient><stop style="stop-color:red;background-image:url(https://e.com/a)"/></linearGradient>'],
    ['stop 的事件與 href', '<linearGradient><stop onload="alert(1)" href="https://e.com/a"/></linearGradient>'],
    ['漸層裡的圖片與程式', '<linearGradient><image href="https://e.com/a.png"/><script>alert(1)</script><stop><set attributeName="stop-color" to="url(https://e.com/a)"/></stop></linearGradient>'],
  ])('%s', (_, inner) => {
    const result = cleanSvg(svg(inner))
    expect(result.querySelector('linearGradient')).not.toBeNull()
    expect(result.outerHTML).not.toMatch(/e\.com|alert/)
  })

  it('最外層元素的屬性與檔頭的指令', () => {
    const result = cleanSvg('<?xml-stylesheet href="https://e.com/a.css"?><svg xmlns="http://www.w3.org/2000/svg" xml:base="https://e.com/" onload="alert(1)" style="background-image:url(https://e.com/a)"/>')
    expect(result.outerHTML).not.toMatch(/e\.com|alert/)
  })
})
