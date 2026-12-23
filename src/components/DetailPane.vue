<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import CopyNameButton from './CopyNameButton.vue'

const props = defineProps<{
  collapseLabel: string
  identityKey: string
  contentKey: string
  name: string
  copyLabel: string
  stale?: boolean
}>()

defineEmits<{ collapse: [] }>()

defineSlots<{
  tabs?: () => unknown
  batch?: () => unknown
  name?: () => unknown
  status?: () => unknown
  default?: () => unknown
}>()

const scroller = ref<HTMLElement>()

/**
 * 快速連按閘門：距上次切換小於這個間隔就只換內容、不播淡入。
 * 擋的是鍵盤 ↑↓ 連按（重複間隔 ~30–50ms）——不設閘，內容區會一直被壓回
 * opacity 0，讀起來是閃爍；單次點擊或單次按鍵照樣有淡入。
 * 值只需大於鍵盤重複間隔、小於刻意的兩次操作，不必精確。
 */
const FADE_SUPPRESS_MS = 200

/**
 * 淡入時長兩檔：換 change 是身分變更、換 tab 是同一份 change 換頁，
 * 幅度差一階。兩檔都寫成完整字面值，class 才進得了 UnoCSS 的靜態掃描。
 */
const FADE_IDENTITY = 'transition-opacity duration-180 ease-[var(--sr-ease-out)]'
const FADE_CONTENT = 'transition-opacity duration-160 ease-[var(--sr-ease-out)]'

/** true = 淡入起點：內容區壓在 opacity 0 且無過場；false 才掛回 transition（兩分支互斥） */
const fadeStart = ref(false)
/** 這一輪淡入要用的時長檔，由觸發來源決定 */
const fadeClass = ref(FADE_CONTENT)

let lastSwitchAt = 0
let rafId = 0
let disposed = false

watch(
  () => [props.identityKey, props.contentKey] as const,
  async ([identityKey], [prevIdentityKey]) => {
    if (scroller.value)
      scroller.value.scrollTop = 0

    fadeClass.value = identityKey === prevIdentityKey ? FADE_CONTENT : FADE_IDENTITY

    const now = performance.now()
    const suppressed = now - lastSwitchAt < FADE_SUPPRESS_MS
    lastSwitchAt = now
    if (suppressed) {
      // 連按中把上一輪排程一併取消，免得它在壓 0 之後才把 opacity 放回、播出半截淡入
      cancelAnimationFrame(rafId)
      fadeStart.value = false
      return
    }

    // watcher 是 pre-flush，壓 0 先於新內容 patch；等 patch 完再過雙 rAF，
    // 讓 opacity: 0 先被瀏覽器算過一次，放回 1 的過場才會真的播
    fadeStart.value = true
    await nextTick()
    if (disposed)
      return
    cancelAnimationFrame(rafId)
    rafId = requestAnimationFrame(() => {
      rafId = requestAnimationFrame(() => {
        fadeStart.value = false
      })
    })
  },
)

// 面板收合瞬間若剛好在切換，別讓在飛的回呼落在已卸載的元件上
onBeforeUnmount(() => {
  disposed = true
  cancelAnimationFrame(rafId)
})
</script>

<template>
  <section class="flex flex-col overflow-hidden rounded-lg bg-panel" aria-label="Detail">
    <header class="flex shrink-0 items-center gap-[12px] px-[36px] pb-[10px] pt-[23px] max-[960px]:gap-[9px] max-[960px]:px-[20px]" data-tauri-drag-region>
      <button
        type="button"
        class="icon-btn"
        :aria-label="`Collapse ${collapseLabel} (Esc)`"
        title="Collapse (Esc)"
        @click="$emit('collapse')"
      >
        <span class="i-lucide-chevrons-right h-[16px] w-[16px]" aria-hidden="true" />
      </button>

      <slot name="tabs" />

      <div class="ml-auto flex shrink-0 items-center gap-[12px] max-[960px]:gap-[9px]" data-tauri-drag-region>
        <slot name="batch" />
        <CopyNameButton :key="identityKey" :name="name" :label="copyLabel" class="[&>span]:h-[16px] [&>span]:w-[16px]" />
      </div>
    </header>

    <div
      ref="scroller"
      class="min-h-0 flex-1 overflow-y-auto px-[36px] pb-[72px] pt-[26px] [mask-image:linear-gradient(transparent,#000_18px)] [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin] max-[960px]:px-[24px] max-[960px]:pt-[20px]"
      :class="fadeStart ? 'opacity-0 transition-none' : fadeClass"
    >
      <div class="mx-auto max-w-[680px]">
        <h2 class="text-pretty text-ui-detail text-text font-semibold leading-[1.28] tracking-[-0.018em] [overflow-wrap:anywhere] max-[960px]:text-ui-detail-sm">
          <slot name="name">
            {{ name }}
          </slot>
        </h2>

        <div class="mb-[32px] mt-[11px] flex flex-wrap items-center gap-x-[18px] gap-y-[6px] text-ui-sm text-text-3 leading-[1.5] tabular-nums max-[960px]:mb-[24px]" data-status>
          <slot name="status" />
          <span v-if="stale" title="The last refresh did not complete. Showing the content loaded earlier.">Not refreshed</span>
        </div>

        <slot />
      </div>
    </div>
  </section>
</template>
