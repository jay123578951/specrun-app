<script setup lang="ts">
import { useSettingsStore } from '../stores/settings'
import { isMacDesktopApp } from '../utils/is-tauri'
import AppUpdateRow from './AppUpdateRow.vue'
import BrandMark from './BrandMark.vue'
import ProjectSwitcher from './ProjectSwitcher.vue'

const settings = useSettingsStore()
const hasWindowButtons = isMacDesktopApp()
</script>

<template>
  <aside class="min-h-0 flex flex-col overflow-hidden bg-bg">
    <div v-if="hasWindowButtons" class="h-[32px] shrink-0" data-tauri-drag-region />

    <div class="flex shrink-0 items-center gap-[6px] pb-[14px] pl-[12px] pr-[14px] pt-[6px]" data-tauri-drag-region>
      <BrandMark />
      <span class="text-ui-lg text-text font-serif font-600">specrun</span>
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
