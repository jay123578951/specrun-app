<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef, useTemplateRef, watch } from 'vue'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
import { FAILURE_TITLES, useGitStore } from '../stores/git'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { useViewStore } from '../stores/view'
import { useContentFade } from '../utils/content-fade'
import { useFocusFallback } from '../utils/focus-fallback'
import ArtifactBody from './ArtifactBody.vue'
import ArtifactSkeleton from './ArtifactSkeleton.vue'
import ArtifactTabs from './ArtifactTabs.vue'
import ChangeDetails from './ChangeDetails.vue'
import ChangeSwitcher from './ChangeSwitcher.vue'
import CheckAllButton from './CheckAllButton.vue'
import CopyNameButton from './CopyNameButton.vue'
import HistoryPanel from './HistoryPanel.vue'
import NoActiveChanges from './NoActiveChanges.vue'
import ParkButton from './ParkButton.vue'
import RefreshNotice from './RefreshNotice.vue'
import StateNotice from './StateNotice.vue'

const SCROLL_STEP_PX = 80
const COLUMN = 'mx-auto max-w-[744px] px-[32px]'
const ICON = '[&>span]:h-[16px] [&>span]:w-[16px]'
const PANEL_MOTION = {
  'enter-active-class': 'transition-[opacity,translate] duration-220 ease-[var(--sr-ease-out)] sr-motion',
  'enter-from-class': 'translate-x-[24px] opacity-0',
  'leave-active-class': 'transition-[opacity,translate] duration-150 ease-[var(--sr-ease-out)] sr-motion',
  'leave-to-class': 'translate-x-[24px] opacity-0',
} as const

const changes = useChangesStore()
const detail = useDetailStore()
const git = useGitStore()
const projects = useProjectsStore()
const settings = useSettingsStore()
const view = useViewStore()

const page = useTemplateRef<HTMLElement>('page')
const scroller = useTemplateRef<HTMLElement>('scroller')
const body = useTemplateRef<HTMLElement>('body')

const screen = computed(() => view.changesScreen)

watch(screen, () => {
  if (body.value)
    body.value.scrollTop = 0
})

const hiddenFailure = computed(() => view.detailsCollapsed ? git.shownFailureOf(projects.currentPath) : null)
const detailsTitle = computed(() => {
  if (!view.detailsCollapsed)
    return 'Hide details'
  return hiddenFailure.value ? `Show details (${FAILURE_TITLES[hiddenFailure.value.action]})` : 'Show details'
})

const closable = computed(() => detail.isParked && changes.activeCount === 0 && changes.archived.length === 0)

const outdated = computed(() => {
  if (detail.staleWarning) {
    return {
      label: 'Not refreshed',
      reason: 'The last refresh did not complete. Showing the content loaded earlier.',
    }
  }
  if (!changes.live) {
    return {
      label: 'Not live',
      reason: 'Specrun is not receiving file changes for this project, so this page does not update on its own.',
    }
  }
  return null
})
const refreshingFor = shallowRef<typeof outdated.value>(null)
const notice = computed(() => refreshingFor.value ?? outdated.value)

async function refresh(): Promise<void> {
  refreshingFor.value = outdated.value
  void changes.checkLive()
  try {
    await changes.load()
    await detail.refresh()
  }
  finally {
    refreshingFor.value = null
  }
}

const fade = useContentFade(scroller, () => ({ identity: detail.openCount, content: detail.currentTab ?? '' }))

let rendersLeft = detail.rememberedScroll() ? detail.currentArtifact?.files.length ?? 0 : 0

function onRendered(): void {
  if (rendersLeft === 0)
    return
  rendersLeft--
  const top = detail.rememberedScroll()
  if (top && scroller.value)
    scroller.value.scrollTop = top
}

onBeforeUnmount(() => {
  if (scroller.value)
    detail.rememberScroll(scroller.value.scrollTop)
})

useFocusFallback(page, [screen, closable, () => notice.value === null, () => detail.error, () => detail.currentChange === null, () => detail.entryCount > 1])

watch(() => projects.currentPath, () => {
  view.historyPath = null
})

function closeHistory(): void {
  view.historyPath = null
  const target = page.value?.querySelector<HTMLElement>('[data-history-button]')
    ?? page.value?.querySelector<HTMLElement>('[data-details-button]')
    ?? page.value
  target?.focus({ preventScroll: true })
}

function scrollsItself(target: EventTarget | null): boolean {
  if (!(target instanceof Element) || !page.value?.contains(target))
    return false
  for (let el: Element | null = target; el && el !== page.value && el !== scroller.value && el !== body.value; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el)
    if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight && !el.matches('[role="tablist"]'))
      return true
  }
  return false
}

function handleKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    if (screen.value !== 'change' || !closable.value)
      return
    event.preventDefault()
    detail.close()
    return
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')
    return
  const target = scroller.value ?? body.value
  if (!target || scrollsItself(event.target))
    return
  event.preventDefault()
  target.scrollTop += event.key === 'ArrowDown' ? SCROLL_STEP_PX : -SCROLL_STEP_PX
}

defineExpose({ handleKey })
</script>

<template>
  <main ref="page" class="relative h-full flex flex-col rounded-lg bg-panel outline-none" tabindex="-1">
    <div
      v-if="changes.cliUnavailable && screen !== 'no-project'"
      class="mx-[16px] mt-[14px] flex shrink-0 items-start gap-[12px] border border-error/40 rounded bg-error/10 px-[16px] py-[12px]"
    >
      <span class="i-lucide-unplug mt-[4px] h-[16px] w-[16px] shrink-0 text-error" aria-hidden="true" />
      <div class="min-w-0">
        <p class="text-ui-base text-text">
          openspec CLI not available
        </p>
        <p class="mt-[2px] text-pretty text-ui-sm text-text-2">
          Specrun could not run the openspec command. Point it at the executable in settings, or install
          openspec if it is missing.
        </p>
        <p
          v-if="changes.blockingError?.detail"
          class="mt-[6px] truncate text-ui-sm text-text-3 font-mono"
          :title="changes.blockingError.detail"
        >
          {{ changes.blockingError.detail }}
        </p>
        <button type="button" class="btn-sm mt-[12px]" @click="settings.open('connection')">
          <span class="i-lucide-settings h-[16px] w-[16px]" aria-hidden="true" />
          Open settings
        </button>
      </div>
    </div>

    <template v-if="screen === 'change' || screen === 'no-active'">
      <header v-if="screen === 'change'" class="flex shrink-0 items-center gap-[12px] px-[16px] py-[14px]" data-tauri-drag-region>
        <button v-if="closable" type="button" class="icon-btn" aria-label="Close" title="Close (Esc)" @click="detail.close()">
          <span class="i-lucide-x h-[16px] w-[16px]" aria-hidden="true" />
        </button>
        <ChangeSwitcher class="shrink-[999]" />
        <ArtifactTabs
          v-if="detail.artifacts.length"
          class="ml-[4px] !flex-initial"
          :items="detail.artifacts"
          :current="detail.currentTab"
          id-prefix=""
          @select="detail.selectTab($event)"
        />
        <div class="flex-1 self-stretch" data-tauri-drag-region />

        <RefreshNotice v-if="notice" :label="notice.label" :reason="notice.reason" :busy="refreshingFor !== null" @refresh="refresh()" />
        <CheckAllButton v-if="detail.tasksEditable" />
        <CopyNameButton :key="detail.openCount" :name="detail.changeName ?? ''" :class="ICON" />
        <ParkButton v-if="detail.currentChange" :change="detail.currentChange" :class="ICON" />
        <button
          type="button"
          class="icon-btn"
          :class="view.detailsCollapsed
            ? 'w-auto gap-[7px] px-[14px] text-ui-sm font-medium max-[960px]:w-[32px] max-[960px]:px-0'
            : 'bg-control-hover text-bright'"
          aria-label="Details"
          data-details-button
          :aria-expanded="!view.detailsCollapsed"
          :title="detailsTitle"
          @click="view.toggleDetails()"
        >
          <span
            class="h-[16px] w-[16px]"
            :class="view.detailsCollapsed ? 'i-lucide-panel-right-open' : 'i-lucide-panel-right-close'"
            aria-hidden="true"
          />
          <span v-if="view.detailsCollapsed" class="max-[960px]:hidden">Details</span>
          <span v-if="hiddenFailure" class="absolute right-[4px] top-[4px] h-[7px] w-[7px] rounded-full bg-error" aria-hidden="true" data-test="git-dot" />
        </button>
      </header>

      <div
        ref="body"
        class="min-h-0 flex flex-1"
        :class="screen === 'change'
          ? 'overflow-hidden rounded-b-lg'
          : ['flex-col overflow-y-auto rounded-lg pb-[44px] [scrollbar-gutter:stable_both-edges] [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin]', view.gitCentered ? 'pt-[max(44px,26vh)]' : 'pt-[44px]']"
      >
        <div
          v-if="screen === 'change'"
          ref="scroller"
          class="min-w-0 flex-1 overflow-y-auto [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin]"
          :class="fade"
        >
          <div class="pb-[30vh] pt-[20px]" :class="COLUMN">
            <ArtifactBody @rendered="onRendered()" />
          </div>
        </div>
        <div v-else :class="view.gitCentered ? '' : 'mt-auto'">
          <StateNotice
            class="!py-0"
            :class="view.gitCentered ? '' : 'mt-[-30px]'"
            :icon="view.gitCentered ? undefined : 'i-lucide-inbox'"
            title="No active changes"
            body="Create one with the openspec CLI and it shows up here."
          />
        </div>
        <ChangeDetails v-if="view.asideVisible || view.gitCentered" />
        <NoActiveChanges v-if="screen === 'no-active'" :class="view.gitCentered ? '' : 'mb-auto'" />
      </div>
      <RefreshNotice
        v-if="screen === 'no-active' && notice"
        class="absolute right-[16px] top-[14px] rounded-lg bg-panel pl-[8px]"
        :label="notice.label"
        :reason="notice.reason"
        :busy="refreshingFor !== null"
        @refresh="refresh()"
      />
    </template>

    <div v-else-if="screen === 'loading'" class="pt-[84px]" :class="view.detailsCollapsed ? '' : 'pr-[332px] max-[1180px]:pr-[282px]'">
      <div :class="COLUMN">
        <ArtifactSkeleton />
      </div>
    </div>

    <div v-else-if="screen !== 'cli-unavailable'" class="min-h-0 flex flex-1 overflow-y-auto py-[44px] [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin]">
      <StateNotice
        v-if="screen === 'no-project'"
        class="m-auto"
        icon="i-lucide-folder-plus"
        title="No project yet"
        body="Add a folder that contains an openspec/ directory and its changes show up here."
      >
        <button type="button" class="btn" :disabled="projects.picking" @click="projects.startAdd()">
          <span class="i-lucide-plus h-[16px] w-[16px]" aria-hidden="true" />
          Add project
        </button>
      </StateNotice>

      <StateNotice
        v-else-if="screen === 'not-openspec'"
        class="m-auto"
        icon="i-lucide-folder-x"
        title="Not an OpenSpec project"
        body="Specrun found no openspec/ directory at this path. The folder may have moved — switch to another project, or remove this one from the list."
        :detail="changes.targetPath"
      />

      <StateNotice
        v-else
        class="m-auto"
        icon="i-lucide-file-warning"
        tone="error"
        title="Could not load changes"
        body="The request did not complete, so this list may be missing. This is usually temporary."
        :detail="changes.blockingError?.detail"
      >
        <button type="button" class="btn" :aria-disabled="changes.busy" @click="changes.busy || changes.load()">
          Try again
        </button>
      </StateNotice>
    </div>

    <Teleport to="body">
      <Transition v-bind="PANEL_MOTION">
        <HistoryPanel v-if="view.historyPath" :key="view.historyPath" :path="view.historyPath" @close="closeHistory" />
      </Transition>
    </Teleport>
  </main>
</template>
