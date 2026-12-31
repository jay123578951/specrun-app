<script setup lang="ts">
import type { SettingsTab } from '../stores/settings'
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useAppUpdateStore } from '../stores/app-update'
import { useSettingsStore } from '../stores/settings'
import SettingsAbout from './SettingsAbout.vue'
import SettingsAiTools from './SettingsAiTools.vue'
import SettingsOpenspec from './SettingsOpenspec.vue'
import SettingsProjects from './SettingsProjects.vue'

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
  { id: 'openspec', label: 'openspec', icon: 'i-lucide-terminal' },
  { id: 'projects', label: 'Projects', icon: 'i-lucide-folder' },
  { id: 'ai-tools', label: 'AI tools', icon: 'i-lucide-sparkles' },
  { id: 'about', label: 'About', icon: 'i-lucide-info' },
] as const

const current = computed(() => TABS.find(item => item.id === settings.tab)!)

const alerts = computed<Partial<Record<SettingsTab, boolean>>>(() => ({
  openspec: settings.cliBroken,
  about: settings.liveRefreshMissing,
}))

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
          class="settings-panel sr-motion relative grid grid-cols-[184px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] h-[520px] max-h-[88%] max-w-[720px] w-[90%] overflow-hidden rounded-modal bg-surface shadow-[0_0_0_1px_var(--sr-line),var(--sr-shadow-modal)] outline-none media-compact:grid-cols-[54px_minmax(0,1fr)]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-title"
          tabindex="-1"
        >
          <div class="overflow-y-auto bg-panel px-[10px] pb-[10px] pt-[22px] media-compact:pt-[14px]">
            <h2 id="settings-title" class="px-[10px] pb-[10px] text-ui-menu text-side-icon leading-[1.5] media-compact:sr-only">
              Settings
            </h2>
            <div
              ref="tablist"
              role="tablist"
              aria-label="Settings sections"
              aria-orientation="vertical"
              class="flex flex-col gap-[2px]"
              @keydown.up.exact.prevent="step(-1)"
              @keydown.down.exact.prevent="step(1)"
            >
              <button
                v-for="item in TABS"
                :id="`settings-tab-${item.id}`"
                :key="item.id"
                type="button"
                role="tab"
                class="relative h-[34px] w-full flex shrink-0 items-center gap-[10px] rounded px-[10px] text-left text-ui-count transition-[background-color,color] duration-150 ease-[var(--sr-ease-out)] kbd-focus media-compact:justify-center media-compact:px-0"
                :class="item.id === settings.tab ? 'bg-settings-selected text-text' : 'text-text-3 hover:bg-row-hover hover:text-text [&:hover>[data-tab-icon]]:text-inherit'"
                :tabindex="item.id === settings.tab ? 0 : -1"
                :title="item.label"
                :aria-selected="item.id === settings.tab"
                aria-controls="settings-tabpanel"
                @click="settings.tab = item.id"
              >
                <span
                  data-tab-icon
                  class="h-[16px] w-[16px] shrink-0"
                  :class="[item.icon, { 'text-side-icon': item.id !== settings.tab }]"
                  aria-hidden="true"
                />
                <span class="min-w-0 flex-1 truncate media-compact:sr-only">{{ item.label }}</span>
                <template v-if="alerts[item.id]">
                  <span class="i-lucide-triangle-alert h-[16px] w-[16px] shrink-0 text-error media-compact:absolute media-compact:right-[-1px] media-compact:top-0 media-compact:h-[12px] media-compact:w-[12px]" aria-hidden="true" />
                  <span class="sr-only">, needs attention</span>
                </template>
              </button>
            </div>
          </div>

          <div class="min-h-0 min-w-0 flex flex-col">
            <header class="h-[56px] flex shrink-0 items-center justify-between gap-[12px] pl-[26px] pr-[18px] pt-[16px] media-compact:pl-[20px]">
              <h3 class="text-ui-page text-text font-semibold leading-[1.5]">
                {{ settings.tab === 'openspec' && settings.editingPath ? 'Location' : current.label }}
              </h3>
              <button type="button" class="icon-btn" aria-label="Close settings" @click="settings.close()">
                <span class="i-lucide-x h-[16px] w-[16px]" aria-hidden="true" />
              </button>
            </header>

            <div
              id="settings-tabpanel"
              ref="scroller"
              role="tabpanel"
              :aria-labelledby="`settings-tab-${settings.tab}`"
              class="min-h-0 flex-1 overflow-y-auto px-[26px] pb-[26px] pt-[12px] media-compact:px-[20px] [mask-image:linear-gradient(transparent,#000_12px)] [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin]"
            >
              <SettingsOpenspec v-if="settings.tab === 'openspec'" />
              <SettingsProjects v-else-if="settings.tab === 'projects'" />
              <SettingsAiTools v-else-if="settings.tab === 'ai-tools'" />
              <SettingsAbout v-else />
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
