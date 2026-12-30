import type { Ref } from 'vue'
import { nextTick, watch } from 'vue'

export function useKeptScroll(region: Readonly<Ref<HTMLElement | null>>, isHidden: () => boolean): void {
  let top = 0
  let left = 0
  // `sync`：要在元素變成 `display: none` 之前讀，之後瀏覽器讀出來是 0
  watch(isHidden, (hidden) => {
    const element = region.value
    if (!hidden || !element)
      return
    top = element.scrollTop
    left = element.scrollLeft
  }, { flush: 'sync' })

  watch(isHidden, async (hidden) => {
    if (hidden)
      return
    // Vue 的 `nextTick` 在沒有排定更新時不等畫面，`sync` 的 watch 裡呼叫就是這種時候
    await nextTick()
    const element = region.value
    if (!element)
      return
    element.scrollTop = top
    element.scrollLeft = left
  })
}
