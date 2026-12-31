<script setup lang="ts">
import { useAskStore } from '../stores/ask'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { useViewStore } from '../stores/view'
import { isMacDesktopApp } from '../utils/is-tauri'
import AppUpdateCard from './AppUpdateCard.vue'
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

    <div class="flex shrink-0 items-center gap-[8px] pb-[12px] pl-[14px] pr-[14px] pt-[6px]" data-tauri-drag-region>
      <BrandMark />
      <span class="text-ui-lg text-text font-serif font-600">Specrun</span>
    </div>

    <div v-if="projects.hasProject" class="shrink-0 px-[10px]">
      <button
        type="button"
        class="ask-ai h-[42px] w-full flex items-center gap-[5px] rounded-row pl-[3px] pr-[10px] text-left text-text-2 leading-[1.5] transition-colors duration-150 ease-[var(--sr-ease-out)] kbd-focus hover:bg-side-hover active:bg-panel"
        :class="view.currentView === 'ask' ? '!bg-side-selected' : ''"
        :aria-current="view.currentView === 'ask' ? 'page' : undefined"
        data-test="ask"
        @click="view.show('ask')"
      >
        <span class="h-[30px] w-[30px] flex shrink-0 items-center justify-center rounded-[9px] bg-side-plus text-text transition-colors duration-150 ease-[var(--sr-ease-out)] [.ask-ai:hover_&]:bg-transparent [.ask-ai[aria-current]_&]:bg-transparent" data-test="ask-icon">
          <span class="i-lucide-sparkles h-[16px] w-[16px]" aria-hidden="true" />
        </span>
        <span class="min-w-0 flex-1 whitespace-nowrap">
          <span class="ask-ai-name block text-ui-side text-text font-medium leading-[20px]">Ask AI</span>
          <span class="ask-ai-about block text-ui-tag text-text-3 leading-[16px]">About your projects</span>
        </span>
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

    <ProjectSwitcher>
      <template #above-add>
        <div role="status">
          <AppUpdateCard />
        </div>
      </template>
      <template #beside-add>
        <!-- 覆蓋層而非頁：MUST NOT 掛當前頁高亮，開啟它也不改變主區當前頁 -->
        <button type="button" class="side-foot w-[32px] shrink-0 justify-center text-side-icon" aria-label="Settings" title="Settings" @click="settings.open()">
          <span class="i-lucide-settings h-[16px] w-[16px] shrink-0" aria-hidden="true" />
        </button>
      </template>
    </ProjectSwitcher>
  </aside>
</template>
