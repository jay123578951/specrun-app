<script setup lang="ts">
import { computed } from 'vue'
import { gateway } from '../api'
import { useAppUpdateStore } from '../stores/app-update'
import { useChangesStore } from '../stores/changes'
import { useSettingsStore } from '../stores/settings'
import { isTauri } from '../utils/is-tauri'

const settings = useSettingsStore()
const appUpdate = useAppUpdateStore()

const RELEASES_URL = 'https://github.com/jay123578951/specrun-app/releases'

const appVersion = computed(() => settings.diagnostics?.appVersion ?? '—')

const checkingApp = computed(() => {
  if (!appUpdate.checking)
    return false
  const { kind } = appUpdate.state
  return kind === 'current' || kind === 'unavailable' || (kind === 'unchecked' && isTauri())
})

const downloadedSize = computed(() => appUpdate.state.kind === 'downloading'
  ? `${(appUpdate.state.downloadedBytes / 1_000_000).toFixed(1)} MB`
  : '')

const appStatusIcon = computed(() => {
  if (checkingApp.value)
    return 'i-lucide-loader-circle animate-spin text-text-3'
  switch (appUpdate.state.kind) {
    case 'current': return 'i-lucide-circle-check text-done'
    case 'unavailable': return 'i-lucide-circle-question-mark text-text-3'
    case 'available': return 'i-lucide-circle-arrow-up text-accent-bright'
    case 'downloading': return 'i-lucide-loader-circle animate-spin text-text-3'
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
</script>

<template>
  <section class="mt-[14px]" data-testid="app-update">
    <div
      class="min-h-[42px] flex gap-[12px]"
      :class="appUpdate.state.kind === 'failed' ? 'items-start py-[10px]' : 'items-center'"
    >
      <p class="shrink-0 text-ui-count text-text">
        specrun <span class="text-ui-sm text-text-2 font-mono">{{ appVersion }}</span>
      </p>

      <div
        v-if="appUpdate.state.kind !== 'unsupported'"
        class="min-w-0 flex flex-1 gap-[8px] text-ui-sm"
        :class="appUpdate.state.kind === 'failed' ? 'items-start' : 'items-center'"
        data-testid="app-update-status"
      >
        <span
          v-if="appStatusIcon"
          class="h-[16px] w-[16px] shrink-0"
          :class="[appStatusIcon, { 'mt-[2px]': appUpdate.state.kind === 'failed' }]"
          aria-hidden="true"
        />
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-baseline gap-x-[8px]">
            <div class="min-w-0" role="status">
              <p v-if="checkingApp" class="text-text-2">
                Checking for updates…
              </p>
              <p v-else-if="appUpdate.state.kind === 'current'" class="text-text-2">
                Up to date
              </p>
              <p v-else-if="appUpdate.state.kind === 'unavailable'" class="text-text-2">
                Can't check for updates right now.
              </p>
              <p v-else-if="appUpdate.state.kind === 'available'" class="text-text">
                <span class="font-mono">{{ appUpdate.state.version }}</span> available
              </p>
              <p v-else-if="appUpdate.state.kind === 'downloading'" class="text-text">
                Downloading <span class="font-mono">{{ appUpdate.state.version }}</span>…
              </p>
              <p v-else-if="appUpdate.state.kind === 'ready'" class="text-text">
                <span class="font-mono">{{ appUpdate.state.version }}</span> is ready. Restart to finish.
              </p>
              <template v-else-if="appUpdate.state.kind === 'failed'">
                <p class="text-text">
                  Update failed
                </p>
                <p class="mt-0.5 break-words text-text-3 font-mono">
                  {{ appUpdate.state.message }}
                </p>
                <p class="mt-0.5 text-text-2">
                  You're still on <span class="font-mono">{{ appVersion }}</span>.
                </p>
              </template>
            </div>
            <p v-if="appUpdate.state.kind === 'downloading'" class="text-text-2 tabular-nums">
              <template v-if="appUpdate.downloadPercent !== null">
                {{ appUpdate.downloadPercent }}% ·
              </template>
              {{ downloadedSize }}
            </p>
          </div>
          <div v-if="appUpdate.state.kind === 'failed'" class="mt-[8px] flex flex-wrap gap-[8px]">
            <button type="button" class="btn text-text" @click="appUpdate.retry()">
              Retry
            </button>
            <button type="button" class="btn text-text" @click="openReleasePage('latest')">
              Download manually
            </button>
          </div>
        </div>
        <template v-if="appUpdate.state.kind === 'available'">
          <button type="button" class="btn shrink-0 text-text" @click="openReleasePage(`tag/v${appUpdate.state.version}`)">
            What's new
          </button>
          <button type="button" class="btn shrink-0 text-text" @click="appUpdate.update()">
            Update
          </button>
        </template>
        <button v-else-if="appUpdate.state.kind === 'ready'" type="button" class="btn shrink-0 text-text" @click="appUpdate.restart()">
          Restart
        </button>
      </div>
    </div>
  </section>
</template>
