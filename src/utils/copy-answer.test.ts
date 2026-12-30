// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { renderMarkdown } from '../markdown/render'
import { answerForPeople } from './copy-answer'

async function answer(...parts: (string | null)[]) {
  const root = document.createElement('div')
  root.innerHTML = '<ul aria-label="Projects"><li>ds</li></ul>'
  for (const part of parts) {
    const element = document.createElement(part === null ? 'figure' : 'div')
    if (part === null) {
      element.setAttribute('data-diagram', '')
      element.innerHTML = '<button>Copy image</button><svg><text>節點</text></svg>'
    }
    else {
      element.className = 'md-body'
      element.innerHTML = await renderMarkdown(part, { offline: true })
    }
    root.append(element)
  }
  root.insertAdjacentHTML('beforeend', '<section>Sources</section><button>Copy answer</button>')
  return answerForPeople(root)
}

describe('複製給人看的版本', () => {
  it('標題、清單、表格保留，沒有 Markdown 符號，專案與來源不含', async () => {
    const result = await answer('結論 **重點** 與 `code`', '## 步驟\n\n1. 甲\n2. 乙\n   - 丙\n\n| 欄 | 值 |\n| - | - |\n| a | 1 |')
    expect(result.text).toBe('結論 重點 與 code\n\n步驟\n\n• 甲\n• 乙\n  • 丙\n\n欄\t值\na\t1')
    expect(result.html).toContain('<h2>步驟</h2>')
    expect(result.html).toContain('<table>')
    expect(result.html).not.toMatch(/class=|style=|Sources|<button/)
    expect(result.hasDiagram).toBe(false)
  })

  it('程式碼原樣', async () => {
    const result = await answer('```ts\nconst a = 1\n  b()\n```')
    expect(result.text).toBe('const a = 1\n  b()')
  })

  it.each([
    ['中文', '結論', '（這裡有一張圖）'],
    ['英文', 'Done', '(There is a diagram here)'],
    ['日文', '結論です', '(There is a diagram here)'],
  ])('%s回答的圖換成一行說明', async (_, words, note) => {
    const result = await answer(words, null)
    expect(result.text).toBe(`${words}\n\n${note}`)
    expect(result.html).toContain(`<p>${note}</p>`)
    expect(result.html).not.toMatch(/svg|節點|Copy image/)
    expect(result.hasDiagram).toBe(true)
  })
})

describe('其他 Markdown 寫法也不留符號', () => {
  it('引言、連結、圖片、刪除線、斜體、分隔線、待辦清單', async () => {
    const result = await answer('> 引言 *斜* ~~刪~~\n\n[文件](https://e.com) ![示意](https://e.com/a.png)\n\n---\n\n- [x] 好了\n- [ ] 還沒')
    expect(result.text).toBe('引言 斜 刪\n\n文件 示意\n\n• ☑ 好了\n• ☐ 還沒')
    expect(result.html).not.toMatch(/e\.com|<img|<a[\s>]|<input/)
  })
})
