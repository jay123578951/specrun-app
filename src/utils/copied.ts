import { computed, onUnmounted, ref } from 'vue'

const COPIED_MS = 2500

export function useCopied() {
  const copiedText = ref<string | null>(null)
  const copied = computed(() => copiedText.value !== null)
  let timer: ReturnType<typeof setTimeout> | undefined

  async function copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text)
    }
    catch {
      return
    }
    copiedText.value = text
    clearTimeout(timer)
    timer = setTimeout(() => {
      copiedText.value = null
    }, COPIED_MS)
  }

  onUnmounted(() => clearTimeout(timer))

  return { copied, copiedText, copy }
}
