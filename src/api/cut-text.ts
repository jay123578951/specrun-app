/** `slice` 可能把 emoji 這類由兩個單位組成的字切成一半，桌面版的 IPC 解不開半個字 */
export function cutText(text: string, maxLength: number): string {
  const cut = text.slice(0, maxLength)
  return cut.length < text.length && /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut
}
