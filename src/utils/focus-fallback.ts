import type { Ref, WatchSource } from 'vue'
import { nextTick, watch } from 'vue'

export function useFocusFallback(container: Readonly<Ref<HTMLElement | null>>, sources: WatchSource[]): void {
  watch(sources, async () => {
    if (!container.value?.contains(document.activeElement))
      return
    await nextTick()
    if (document.activeElement === document.body)
      container.value?.focus({ preventScroll: true })
  })
}
