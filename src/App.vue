<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { gateway } from './api'
import AppSidebar from './components/AppSidebar.vue'
import ArchivedPanel from './components/ArchivedPanel.vue'
import ArchivedView from './components/ArchivedView.vue'
import AskPage from './components/AskPage.vue'
import ChangesPage from './components/ChangesPage.vue'
import RoadmapPanel from './components/RoadmapPanel.vue'
import RoadmapView from './components/RoadmapView.vue'
import SettingsModal from './components/SettingsModal.vue'
import SpecPanel from './components/SpecPanel.vue'
import SpecsView from './components/SpecsView.vue'
import ToastStack from './components/ToastStack.vue'
import { useAiToolsStore } from './stores/ai-tools'
import { useAppUpdateStore } from './stores/app-update'
import { useArchivedStore } from './stores/archived'
import { useAskStore } from './stores/ask'
import { useChangesStore } from './stores/changes'
import { useDetailStore } from './stores/detail'
import { useGitStore } from './stores/git'
import { useProjectsStore } from './stores/projects'
import { useRoadmapStore } from './stores/roadmap'
import { useSettingsStore } from './stores/settings'
import { useSpecsStore } from './stores/specs'
import { useViewStore } from './stores/view'

const store = useChangesStore()
const detail = useDetailStore()
const projects = useProjectsStore()
const specs = useSpecsStore()
const archived = useArchivedStore()
const roadmap = useRoadmapStore()
const view = useViewStore()
const settings = useSettingsStore()
const appUpdate = useAppUpdateStore()
const aiTools = useAiToolsStore()
const git = useGitStore()
const ask = useAskStore()

const DETAIL_MOTION = {
  'enter-active-class': 'detail-enter sr-motion',
  'enter-from-class': 'translate-x-[24px] opacity-0',
} as const

const DETAIL = 'w-[calc(100%-min(320px,40%)-8px)] shrink-0'

const REREAD_GAP_MS = 3000

const main = ref<HTMLElement>()
const changesPage = useTemplateRef('changesPage')

const onChanges = computed(() => view.currentView === 'changes')
const onSpecs = computed(() => view.currentView === 'specs')
const onArchived = computed(() => view.currentView === 'archived')
const onRoadmap = computed(() => view.currentView === 'roadmap')
const onAsk = computed(() => view.currentView === 'ask')

const panelOpen = computed(() => {
  if (onSpecs.value)
    return specs.isOpen
  if (onArchived.value)
    return archived.isOpen
  return roadmap.isOpen
})

let unsubscribe: (() => void) | null = null
let unsubscribeGit: (() => void) | null = null

watch(
  [() => git.stateOf(projects.currentPath), () => store.generation],
  ([state]) => void store.loadArchived(state),
)

onMounted(async () => {
  // 檔案變動的自動重載從這裡起訂閱；通知已在 server 端 debounce 過。
  unsubscribe = gateway.subscribeToChanges(() => syncFromWatcher())
  unsubscribeGit = gateway.subscribeToGitChanges(() => void git.refresh(projects.currentPath))

  window.addEventListener('keydown', onKeydown)
  window.addEventListener('focus', onFocus)

  appUpdate.start()
  void ask.load()

  // 專案清單先到位：主區才知道現在是「無目標專案」還是「這個專案讀不到」
  await projects.load()
  store.loadGitForOpening(projects.currentPath)
  await store.load()
  detail.reselect()
  void store.checkLive()
  // 清單抓齊後把各 change 的詳情依序預載進快取，之後點開零等待
  detail.prefetch(store.changes.map(change => change.name))
})

onUnmounted(() => {
  unsubscribe?.()
  unsubscribe = null
  unsubscribeGit?.()
  unsubscribeGit = null
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('focus', onFocus)
  appUpdate.stop()
})

/**
 * 通知只說「有變動」，所以清單一律重載；詳情只重取當前開啟的那個
 * ——未開啟 change 的快取過期交給點開時的既有重取，這裡不重跑預載。
 */
async function syncFromWatcher(options?: Parameters<typeof detail.syncWithChanges>[0]): Promise<void> {
  void git.refresh(projects.currentPath)
  await store.loadSilently()
  await detail.syncWithChanges(options)
  if (onRoadmap.value)
    await roadmap.loadSilently()
}

let rereadAt = -Infinity

async function onFocus(): Promise<void> {
  if (settings.isOpen && settings.tab === 'ai-tools')
    void aiTools.check()
  if (store.firstLoadPending)
    return
  if (Date.now() - rereadAt < REREAD_GAP_MS) {
    void git.refresh(projects.currentPath)
    return
  }
  rereadAt = Date.now()
  void projects.refreshBadgesInPlace()
  void store.checkLive()
  await store.loadParked()
  await syncFromWatcher({ parkedToo: true })
}

function move(step: number): void {
  if (onSpecs.value) {
    specs.move(step)
    return
  }
  if (onArchived.value) {
    archived.move(step)
    return
  }
  roadmap.move(step)
}

function onKeydown(event: KeyboardEvent): void {
  // Settings 開啟時整個讓位：Esc 只由 modal 自己處理，
  // 否則背後剛好開著詳情時 Esc 會穿透把它關掉。不做堆疊式依序關閉——只有這一層 modal
  if (settings.isOpen)
    return
  if (event.metaKey || event.ctrlKey || event.altKey)
    return
  const target = event.target as HTMLElement | null
  if (target?.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(target?.tagName ?? ''))
    return

  if (onChanges.value) {
    changesPage.value?.handleKey(event)
    return
  }
  if (onAsk.value || !panelOpen.value)
    return

  if (event.key === 'Escape') {
    event.preventDefault()
    if (onSpecs.value)
      specs.close()
    else if (onArchived.value)
      archived.close()
    else
      roadmap.close()
    return
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')
    return

  event.preventDefault()
  move(event.key === 'ArrowDown' ? 1 : -1)
}

function removeAtOnce(_: Element, done: () => void): void {
  done()
}

function isPartlyVisible(row: Element): boolean {
  const pane = row.closest('main')!.lastElementChild!.getBoundingClientRect()
  const box = row.getBoundingClientRect()
  return box.bottom > pane.top && box.top < pane.bottom
}

watch(() => [specs.openId, archived.openDir, roadmap.openFileName], async (_, previous) => {
  await nextTick()
  if (onAsk.value)
    return
  const row = main.value?.querySelector('[aria-current="true"]')
  const justOpened = previous.every(key => key === null)
  if (row && !(justOpened && isPartlyVisible(row)))
    row.scrollIntoView({ block: 'nearest' })
})
</script>

<template>
  <!-- 側欄寬 224px 與右邊距 8px 在 ToastStack.vue 也寫了一份，改的時候一起改 -->
  <div class="grid grid-cols-[224px_1fr] h-screen" data-tauri-drag-region>
    <AppSidebar />

    <div ref="main" class="my-[8px] mr-[8px] min-h-0 min-w-0 flex gap-[8px] overflow-clip" data-tauri-drag-region>
      <ChangesPage v-if="onChanges" ref="changesPage" class="min-w-0 flex-1" />
      <AskPage v-else-if="onAsk" class="min-w-0 flex-1" />

      <template v-else>
        <div
          class="min-w-0 shrink-0 transition-[width] duration-280 ease-[var(--sr-ease-drawer)] motion-reduce:transition-none"
          :class="panelOpen ? 'w-[min(320px,40%)]' : 'w-full'"
        >
          <SpecsView v-if="onSpecs" />
          <ArchivedView v-else-if="onArchived" />
          <RoadmapView v-else />
        </div>

        <Transition v-bind="DETAIL_MOTION" @leave="removeAtOnce">
          <SpecPanel v-if="onSpecs && specs.isOpen" :class="DETAIL" />
          <ArchivedPanel v-else-if="onArchived && archived.isOpen" :class="DETAIL" />
          <RoadmapPanel v-else-if="onRoadmap && roadmap.isOpen" :class="DETAIL" />
        </Transition>
      </template>
    </div>
  </div>
  <!-- Settings 疊在任何頁之上、與下面的詳情零耦合：不進上面的 v-if chain -->
  <SettingsModal />
  <ToastStack />
</template>
