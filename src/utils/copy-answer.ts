const BLOCKS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'BLOCKQUOTE', 'PRE', 'TABLE', 'HR', 'DIV'])
const KEPT_ATTRIBUTES = new Set(['colspan', 'rowspan', 'start'])

function diagramNote(text: string): string {
  return /\p{Script=Han}/u.test(text) && !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)
    ? '（這裡有一張圖）'
    : '(There is a diagram here)'
}

function textOfList(list: Element, depth: number): string {
  const start = Number(list.getAttribute('start') ?? 1)
  return [...list.children].map((item, index) => {
    const marker = list.tagName === 'OL' ? `${start + index}.` : '•'
    const own = item.cloneNode(true) as Element
    own.querySelectorAll(':scope > ul, :scope > ol').forEach(nested => nested.remove())
    const nested = [...item.querySelectorAll(':scope > ul, :scope > ol')].map(each => textOfList(each, depth + 1))
    return [`${'  '.repeat(depth)}${marker} ${textOf(own)}`, ...nested].join('\n')
  }).join('\n')
}

function textOfBlock(element: Element): string {
  if (element.tagName === 'UL' || element.tagName === 'OL')
    return textOfList(element, 0)
  if (element.tagName === 'TABLE')
    return [...element.querySelectorAll('tr')].map(row => [...row.children].map(textOf).join('\t')).join('\n')
  if (element.tagName === 'PRE')
    return element.textContent!.replace(/\n$/, '')
  return textOf(element)
}

function textOf(element: Element): string {
  const blocks: string[] = []
  let line = ''
  function endLine(): void {
    if (line.trim())
      blocks.push(line.replace(/\n /g, '\n').trim())
    line = ''
  }
  function read(node: Node): void {
    if (node.nodeType === Node.TEXT_NODE) {
      line += node.textContent!.replace(/[\t\n ]+/g, ' ')
      return
    }
    const child = node as Element
    if (child.tagName === 'BR') {
      line += '\n'
    }
    else if (BLOCKS.has(child.tagName)) {
      endLine()
      blocks.push(textOfBlock(child))
    }
    else {
      child.childNodes.forEach(read)
    }
  }
  element.childNodes.forEach(read)
  endLine()
  return blocks.filter(Boolean).join('\n\n')
}

export function answerForPeople(answer: Element): { html: string, text: string, hasDiagram: boolean } {
  const parts = [...answer.querySelectorAll(':scope > .md-body, :scope > [data-diagram]')]
  const note = diagramNote(parts.filter(part => !part.hasAttribute('data-diagram')).map(part => part.textContent).join(''))
  const content = document.createElement('div')
  for (const part of parts) {
    if (part.hasAttribute('data-diagram'))
      content.append(Object.assign(document.createElement('p'), { textContent: note }))
    else
      content.append(...[...part.childNodes].map(node => node.cloneNode(true)))
  }
  for (const box of content.querySelectorAll('input'))
    box.replaceWith(box.hasAttribute('checked') ? '☑' : '☐')
  for (const element of content.querySelectorAll('*')) {
    for (const { name } of [...element.attributes]) {
      if (!KEPT_ATTRIBUTES.has(name))
        element.removeAttribute(name)
    }
  }
  return { html: content.innerHTML, text: textOf(content), hasDiagram: parts.some(part => part.hasAttribute('data-diagram')) }
}

export async function copyRich({ html, text }: { html: string, text: string }): Promise<void> {
  await navigator.clipboard.write([new ClipboardItem({
    'text/html': new Blob([html], { type: 'text/html' }),
    'text/plain': new Blob([text], { type: 'text/plain' }),
  })])
}
