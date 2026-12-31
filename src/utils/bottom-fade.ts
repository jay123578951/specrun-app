// @unocss-include
import type { Ref } from 'vue'
import { onBeforeUnmount, ref, watch } from 'vue'

export const BOTTOM_FADE = '[-webkit-mask:linear-gradient(#000_calc(100%_-_40px),transparent)] [mask:linear-gradient(#000_calc(100%_-_40px),transparent)]'

export function useBottomFade(
  scroller: Readonly<Ref<HTMLElement | null>>,
  content: Readonly<Ref<HTMLElement | null>>,
) {
  const overflows = ref(false)
  const moreBelow = ref(false)
  let observer: ResizeObserver | undefined

  function measure(): void {
    const el = scroller.value
    overflows.value = !!el && el.scrollHeight - el.clientHeight > 1
    moreBelow.value = !!el && el.scrollHeight - el.clientHeight - el.scrollTop > 1
  }

  watch(() => [scroller.value, content.value] as const, ([el, inner]) => {
    observer?.disconnect()
    measure()
    // jsdom 沒有 ResizeObserver
    if (!el || !inner || typeof ResizeObserver === 'undefined')
      return
    observer = new ResizeObserver(measure)
    observer.observe(el)
    observer.observe(inner)
  }, { flush: 'sync' })

  onBeforeUnmount(() => observer?.disconnect())

  return { overflows, moreBelow, measure }
}
