export function fitHeight(element: HTMLTextAreaElement, maxPx: number): void {
  element.style.height = 'auto'
  element.style.height = `${Math.min(element.scrollHeight, maxPx)}px`
}
