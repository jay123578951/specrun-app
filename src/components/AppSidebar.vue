<script setup lang="ts">
import { useAskStore } from '../stores/ask'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { useViewStore } from '../stores/view'
import { isMacDesktopApp } from '../utils/is-tauri'
import AppUpdateRow from './AppUpdateRow.vue'
import BrandMark from './BrandMark.vue'
import ProjectSwitcher from './ProjectSwitcher.vue'

const settings = useSettingsStore()
const ask = useAskStore()
const projects = useProjectsStore()
const view = useViewStore()
const hasWindowButtons = isMacDesktopApp()
</script>

<template>
  <aside class="min-h-0 flex flex-col overflow-hidden bg-bg">
    <div v-if="hasWindowButtons" class="h-[32px] shrink-0" data-tauri-drag-region />

    <div class="flex shrink-0 items-center gap-[8px] pb-[14px] pl-[14px] pr-[14px] pt-[6px]" data-tauri-drag-region>
      <BrandMark />
      <span class="text-ui-lg text-text font-serif font-600">Specrun</span>
    </div>

    <div v-if="projects.hasProject" class="shrink-0 px-[10px] pb-[12px]">
      <button
        type="button"
        class="side-action"
        :class="view.currentView === 'ask' ? '!bg-side-selected !text-text' : ''"
        :aria-current="view.currentView === 'ask' ? 'page' : undefined"
        data-test="ask"
        @click="view.show('ask')"
      >
        <span class="i-lucide-message-circle-question-mark h-[16px] w-[16px] shrink-0" aria-hidden="true" />
        <span class="flex-1">Ask</span>
        <span v-if="ask.sidebarStatus === 'running'" class="flex shrink-0" title="Looking things up" data-test="ask-running">
          <span class="i-lucide-loader-circle h-[14px] w-[14px] animate-spin" aria-hidden="true" />
          <span class="sr-only">Looking things up</span>
        </span>
        <span v-else-if="ask.sidebarStatus === 'unseen'" class="flex shrink-0" title="New result" data-test="ask-unseen">
          <span class="m-[3px] h-[8px] w-[8px] rounded-full bg-text-2" aria-hidden="true" />
          <span class="sr-only">New result</span>
        </span>
      </button>
    </div>

    <ProjectSwitcher />

    <div class="shrink-0 px-[10px] pb-[12px] pt-[2px]">
      <div role="status">
        <AppUpdateRow />
      </div>
      <!-- 覆蓋層而非頁：MUST NOT 掛當前頁高亮，開啟它也不改變主區當前頁 -->
      <button type="button" class="side-action" @click="settings.open()">
        <span class="i-lucide-settings h-[16px] w-[16px] shrink-0" aria-hidden="true" />
        Settings
      </button>
    </div>
  </aside>
</template>
