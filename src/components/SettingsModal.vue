<script setup lang="ts">
import type { SettingsTab } from '../stores/settings'
import { nextTick, onUnmounted, ref, watch } from 'vue'
import { useAppUpdateStore } from '../stores/app-update'
import { useSettingsStore } from '../stores/settings'
import SettingsAiTools from './SettingsAiTools.vue'
import SettingsConnection from './SettingsConnection.vue'
import SettingsUpdates from './SettingsUpdates.vue'

/**
 * App 的第一個 modal：疊在任何頁之上、不佔 App.vue 並排的兩塊面板——
 * 詳情開著也能疊上來，關掉就回到原狀。高度固定，內容放不下時只有內容區捲動。
 */

const settings = useSettingsStore()
const appUpdate = useAppUpdateStore()

/** 進出場的時值與曲線住在 interactions.css 的 .settings-*（後代選擇器與個別屬性 utility 組不出） */
const MODAL_MOTION = {
  'enter-active-class': 'settings-enter',
  'enter-from-class': 'settings-from opacity-0',
  'leave-active-class': 'settings-leave',
  'leave-to-class': 'settings-from opacity-0',
} as const

const panel = ref<HTMLElement>()
/** 開啟它的那個元素；關閉後焦點歸還於此（側欄 Settings 項或 banner 的入口） */
let opener: HTMLElement | null = null

const TABS = [
  { id: 'updates', label: 'Updates' },
  { id: 'connection', label: 'Connection' },
  { id: 'ai-tools', label: 'AI tools' },
] as const

const tablist = ref<HTMLElement>()
const scroller = ref<HTMLElement>()

watch(() => settings.tab, () => {
  if (scroller.value)
    scroller.value.scrollTop = 0
}, { flush: 'post' })

async function switchTab(id: SettingsTab): Promise<void> {
  settings.tab = id
  await nextTick()
  tablist.value?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus()
}

function step(offset: number): void {
  const next = TABS[TABS.findIndex(item => item.id === settings.tab) + offset]
  if (next)
    void switchTab(next.id)
}

watch(() => appUpdate.state.kind, async () => {
  if (!settings.isOpen)
    return
  await nextTick()
  if (!panel.value?.contains(document.activeElement))
    panel.value?.focus()
})

watch(() => settings.isOpen, async (open) => {
  if (open) {
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    window.addEventListener('keydown', onKeydown)
    await nextTick()
    // 初始焦點給盒子本身而不是關閉鈕——第一個 Tab 才落在真正的控制項上
    panel.value?.focus()
    return
  }

  window.removeEventListener('keydown', onKeydown)
  opener?.focus()
  opener = null
})

onUnmounted(() => window.removeEventListener('keydown', onKeydown))

/**
 * Esc 由 Settings 自己處理：全域 handler 在 modal 開啟時整個讓位，
 * 所以 Esc 絕不會穿透關掉背後的詳情面板。Tab 的環繞也在這裡——modal 開啟期間
 * 焦點不得離開盒子（ui-interaction-states 的 modal 規範）。
 */
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    settings.close()
    return
  }
  if (event.key !== 'Tab')
    return

  const targets = focusable()
  if (!targets.length) {
    event.preventDefault()
    return
  }

  const first = targets[0]!
  const last = targets[targets.length - 1]!
  const active = document.activeElement

  if (!panel.value?.contains(active)) {
    event.preventDefault()
    ;(event.shiftKey ? last : first).focus()
    return
  }

  // 焦點在盒子本身（tabindex -1）時交給瀏覽器：正向自然落在第一項，反向才要接手
  if (event.shiftKey && (active === first || active === panel.value)) {
    event.preventDefault()
    last.focus()
  }
  else if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}

function focusable(): HTMLElement[] {
  const found = panel.value?.querySelectorAll<HTMLElement>(
    'button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
  )
  return [...found ?? []].filter(el => el.getAttribute('tabindex') !== '-1')
}
</script>

<template>
  <Teleport to="body">
    <Transition v-bind="MODAL_MOTION">
      <div v-if="settings.isOpen" class="z-modal fixed inset-0 flex items-center justify-center">
        <!-- 壓暗背後＋攔截點擊；點遮罩即關（驗證即套用，沒有未儲存狀態可弄丟） -->
        <div class="absolute inset-0 bg-overlay" @click="settings.close()" />

        <div
          ref="panel"
          class="settings-panel sr-motion relative h-[520px] max-h-[88%] max-w-[560px] w-[90%] flex flex-col overflow-hidden rounded-modal bg-surface shadow-[0_0_0_1px_var(--sr-line),var(--sr-shadow-modal)] outline-none"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-title"
          tabindex="-1"
        >
          <header class="flex shrink-0 items-center justify-between gap-[12px] px-[24px] pt-[20px]">
            <h2 id="settings-title" class="text-ui-page text-text font-semibold leading-[1.5]">
              Settings
            </h2>
            <button type="button" class="icon-btn" aria-label="Close settings" @click="settings.close()">
              <span class="i-lucide-x h-[16px] w-[16px]" aria-hidden="true" />
            </button>
          </header>

          <div
            ref="tablist"
            role="tablist"
            aria-label="Settings sections"
            class="flex shrink-0 gap-[6px] px-[24px] pt-[12px]"
            @keydown.left.exact.prevent="step(-1)"
            @keydown.right.exact.prevent="step(1)"
          >
            <button
              v-for="item in TABS"
              :id="`settings-tab-${item.id}`"
              :key="item.id"
              type="button"
              role="tab"
              class="tab-item inline-flex items-center gap-[6px]"
              :class="item.id === settings.tab ? 'tab-current' : 'tab-existing'"
              :tabindex="item.id === settings.tab ? 0 : -1"
              :aria-selected="item.id === settings.tab"
              aria-controls="settings-tabpanel"
              @click="settings.tab = item.id"
            >
              {{ item.label }}
              <template v-if="item.id === 'connection' && settings.connectionAlert">
                <span class="i-lucide-triangle-alert h-[14px] w-[14px] shrink-0 text-error" aria-hidden="true" />
                <span class="sr-only">, needs attention</span>
              </template>
            </button>
          </div>

          <div
            id="settings-tabpanel"
            ref="scroller"
            role="tabpanel"
            :aria-labelledby="`settings-tab-${settings.tab}`"
            class="min-h-0 flex-1 overflow-y-auto px-[24px] pb-[24px] [mask-image:linear-gradient(transparent,#000_18px)] [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin]"
          >
            <SettingsUpdates v-if="settings.tab === 'updates'" @fix-connection="switchTab('connection')" />
            <SettingsConnection v-else-if="settings.tab === 'connection'" />
            <SettingsAiTools v-else />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
