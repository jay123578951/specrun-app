<script setup lang="ts">
import { computed } from 'vue'
import { gateway } from '../api'
import { useAppUpdateStore } from '../stores/app-update'
import { useChangesStore } from '../stores/changes'
import { useSettingsStore } from '../stores/settings'
import { isTauri } from '../utils/is-tauri'
import { homeFromConfigPath, shortPath } from '../utils/short-path'
import SettingsGroup from './SettingsGroup.vue'
import SettingsRow from './SettingsRow.vue'

const RELEASES_URL = 'https://github.com/jay123578951/specrun-app/releases'
const PATH_MAX = 35

const settings = useSettingsStore()
const appUpdate = useAppUpdateStore()

const appVersion = computed(() => settings.diagnostics?.appVersion ?? '—')

const checkingApp = computed(() => {
  if (!appUpdate.checking)
    return false
  const { kind } = appUpdate.state
  return kind === 'current' || kind === 'unavailable' || (kind === 'unchecked' && isTauri())
})

const downloadProgress = computed(() => {
  if (appUpdate.state.kind !== 'downloading')
    return ''
  const size = `${(appUpdate.state.downloadedBytes / 1_000_000).toFixed(1)} MB`
  return appUpdate.downloadPercent === null ? size : `${appUpdate.downloadPercent}% · ${size}`
})

const appStatusIcon = computed(() => {
  if (checkingApp.value)
    return 'i-lucide-loader-circle animate-spin'
  switch (appUpdate.state.kind) {
    case 'current': return 'i-lucide-circle-check text-done'
    case 'unavailable': return 'i-lucide-circle-question-mark'
    case 'available': return 'i-lucide-circle-arrow-up text-accent-bright'
    case 'downloading': return 'i-lucide-loader-circle animate-spin'
    case 'ready': return 'i-lucide-rotate-cw text-done'
    case 'failed': return 'i-lucide-triangle-alert text-error'
    default: return null
  }
})

async function openReleasePage(path: string): Promise<void> {
  const outcome = await gateway.openUrl(`${RELEASES_URL}/${path}`)
  if (outcome.status === 'failed')
    useChangesStore().notify('Could not open this link.')
}

const liveRefresh = computed(() => {
  const watching = settings.diagnostics?.watching
  if (watching === undefined)
    return '—'
  return watching ? 'Connected' : 'Not connected'
})

interface PathRow {
  key: 'project' | 'config'
  label: string
  empty: string
  path: string | null
  short: string
  kind: 'file' | 'folder'
  ariaLabel: string
}

const pathRows = computed<PathRow[]>(() => {
  const env = settings.diagnostics
  const home = homeFromConfigPath(env?.configPath)
  const short = (path: string | null): string => path ? shortPath(path, home, PATH_MAX) : ''
  const project = env?.projectPath ?? null
  const config = env?.configPath ?? null
  return [
    { key: 'project', label: 'Current project', empty: env ? 'No project selected' : '—', path: project, short: short(project), kind: 'folder', ariaLabel: 'Open current project folder' },
    { key: 'config', label: 'Config file', empty: '—', path: config, short: short(config), kind: 'file', ariaLabel: 'Show config file in its folder' },
  ]
})

/**
 * 禁用的原因要三條路徑都讀得到：`title` 只給指標，`aria-describedby` 指向的
 * sr-only 說明給輔助技術，`aria-disabled` 讓按鈕仍可聚焦——原生 `disabled`
 * 的按鈕不進 tab 序列，鍵盤使用者連停都停不上去。
 */
function revealDisabled(path: string | null): boolean {
  return !settings.canReveal || !path
}

function onReveal(path: string | null): void {
  if (!revealDisabled(path))
    settings.reveal(path)
}

function revealHint(path: string | null, kind: 'file' | 'folder'): string {
  if (!settings.diagnostics)
    return 'Checking whether this app can show a file in its folder.'
  if (!settings.canReveal)
    return 'Showing a file in its folder is not available on this platform.'
  if (!path)
    return 'There is no path to show for this item yet.'
  return kind === 'folder' ? 'Open in Finder' : 'Show in Finder'
}
</script>

<template>
  <SettingsGroup data-testid="app-update">
    <SettingsRow label="Specrun">
      <template v-if="appUpdate.state.kind !== 'unsupported'" #description>
        <span v-if="appStatusIcon" class="h-[14px] w-[14px] shrink-0" :class="appStatusIcon" aria-hidden="true" />
        <span class="min-w-0">
          <span role="status">
            <template v-if="checkingApp">Checking for updates…</template>
            <template v-else-if="appUpdate.state.kind === 'current'">Up to date</template>
            <template v-else-if="appUpdate.state.kind === 'unavailable'">Can't check for updates right now</template>
            <span v-else-if="appUpdate.state.kind === 'available'" class="text-text">{{ appUpdate.state.version }} available</span>
            <span v-else-if="appUpdate.state.kind === 'downloading'" class="text-text-2">Downloading {{ appUpdate.state.version }}…</span>
            <span v-else-if="appUpdate.state.kind === 'ready'" class="text-text">{{ appUpdate.state.version }} is ready. Restart to finish.</span>
            <span v-else-if="appUpdate.state.kind === 'failed'" class="text-text">Update failed</span>
          </span>
          {{ ' ' }}
          <span v-if="appUpdate.state.kind === 'downloading'" class="text-text-2 tabular-nums">{{ downloadProgress }}</span>
        </span>
      </template>

      <span class="whitespace-nowrap tabular-nums">{{ appVersion }}</span>
      <div v-if="appUpdate.state.kind === 'available'" class="btn-gap flex shrink-0">
        <button type="button" class="btn shrink-0" @click="openReleasePage(`tag/v${appUpdate.state.version}`)">
          What's new
        </button>
        <button type="button" class="btn shrink-0" @click="appUpdate.update()">
          Update
        </button>
      </div>
      <button v-else-if="appUpdate.state.kind === 'ready'" type="button" class="btn shrink-0" @click="appUpdate.restart()">
        Restart
      </button>
      <div v-else-if="appUpdate.state.kind === 'failed'" class="btn-gap flex shrink-0">
        <button type="button" class="btn shrink-0" @click="openReleasePage('latest')">
          Download manually
        </button>
        <button type="button" class="btn shrink-0" @click="appUpdate.retry()">
          Retry
        </button>
      </div>

      <template v-if="appUpdate.state.kind === 'failed'" #below>
        <p class="break-words">
          {{ appUpdate.state.message }}
        </p>
      </template>
    </SettingsRow>
  </SettingsGroup>

  <SettingsGroup title="Environment" data-testid="environment">
    <SettingsRow label="Live refresh" description="Updates the screen when project files change">
      <span class="flex items-center gap-[7px] whitespace-nowrap" :class="{ 'text-text': settings.liveRefreshMissing }">
        <span v-if="settings.liveRefreshMissing" class="i-lucide-triangle-alert h-[16px] w-[16px] shrink-0 text-error" aria-hidden="true" />
        {{ liveRefresh }}
      </span>
    </SettingsRow>

    <SettingsRow v-for="row in pathRows" :key="row.key" keep-name :label="row.label">
      <span v-if="row.path" class="min-w-0 break-all tabular-nums" :title="row.path">
        <span aria-hidden="true">{{ row.short }}</span>
        <span class="sr-only">{{ row.path }}</span>
      </span>
      <span v-else>{{ row.empty }}</span>
      <button
        type="button"
        class="icon-btn h-[28px] w-[28px] before:-inset-[8px]"
        :aria-disabled="revealDisabled(row.path)"
        :aria-describedby="revealDisabled(row.path) ? `${row.key}-reveal-hint` : undefined"
        :title="revealHint(row.path, row.kind)"
        :aria-label="row.ariaLabel"
        @click="onReveal(row.path)"
      >
        <span class="i-lucide-folder-open h-[14px] w-[14px]" aria-hidden="true" />
      </button>
      <span v-if="revealDisabled(row.path)" :id="`${row.key}-reveal-hint`" class="sr-only">
        {{ revealHint(row.path, row.kind) }}
      </span>
    </SettingsRow>
  </SettingsGroup>
</template>
