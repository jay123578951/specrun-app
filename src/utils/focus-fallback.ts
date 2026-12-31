import type { Ref, WatchSource } from 'vue'
import { nextTick, watch } from 'vue'

const containers = new WeakSet<Element>()

export function useFocusFallback(container: Readonly<Ref<HTMLElement | null>>, sources: WatchSource[]): void {
  watch(container, element => element && containers.add(element), { immediate: true })

  watch(sources, async () => {
    if (!container.value?.contains(document.activeElement))
      return
    const around: HTMLElement[] = []
    for (let element = document.activeElement as HTMLElement | null; element; element = element.parentElement) {
      if (containers.has(element))
        around.push(element)
      if (element === container.value)
        break
    }
    await nextTick()
    if (document.activeElement === document.body)
      around.find(element => element.isConnected)?.focus({ preventScroll: true })
  })
}
