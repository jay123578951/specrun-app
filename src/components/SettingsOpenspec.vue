<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useSettingsStore } from '../stores/settings'
import { homeFromConfigPath, shortPath } from '../utils/short-path'
import CommandHint from './CommandHint.vue'
import SettingsGroup from './SettingsGroup.vue'
import SettingsRow from './SettingsRow.vue'

const PATH_MAX = 38

const settings = useSettingsStore()

const rows = computed(() => settings.cliBroken
  ? ['status', 'location', 'version'] as const
  : ['version', 'location', 'status'] as const)

const version = computed(() => settings.cliBroken ? '—' : settings.settings?.version ?? '—')

const upgradeCommand = computed(() =>
  !settings.cliBroken && settings.updateCheck?.status === 'available' ? settings.updateCheck.command : undefined,
)

const bin = computed(() => settings.settings?.bin ?? null)

const shortBin = computed(() => bin.value
  ? shortPath(bin.value, homeFromConfigPath(settings.diagnostics?.configPath), PATH_MAX)
  : '')

const locationNote = computed(() => {
  const current = settings.settings
  if (!current)
    return undefined
  if (current.mode === 'override')
    return 'Set by you'
  return current.bin ? 'Found automatically' : 'Not found'
})

const detectBeside = computed(() => settings.settings?.mode === 'auto' && !settings.settings.bin)

const detectLabel = computed(() => settings.settings?.mode === 'override' ? 'Use auto-detect' : 'Detect again')

const root = ref<HTMLElement>()

function find<T extends HTMLElement>(action: string): T | null {
  return root.value?.querySelector<T>(`[data-action="${action}"]`) ?? null
}

function restoreFocus(action: string): void {
  if (!document.activeElement?.matches('button:enabled, input:enabled'))
    find(action)?.focus()
}

watch(() => settings.settings, async () => {
  const focused = document.activeElement as HTMLElement | null
  if (!focused || !root.value?.contains(focused))
    return
  const input = find<HTMLInputElement>('path')
  const before = input?.value
  await nextTick()
  // Chrome 與 Safari 會讓在 DOM 裡被搬動的元素失去焦點
  if (document.activeElement === document.body && focused.isConnected)
    focused.focus()
  if (input?.isConnected && document.activeElement === input && !settings.draftEdited && input.value !== before)
    input.select()
})

watch(upgradeCommand, async () => {
  if (!find('upgrade')?.contains(document.activeElement))
    return
  await nextTick()
  restoreFocus('change')
})

async function change(): Promise<void> {
  settings.editPath()
  await nextTick()
  const input = find<HTMLInputElement>('path')
  input?.focus()
  input?.select()
}

async function cancel(): Promise<void> {
  settings.cancelEditPath()
  await nextTick()
  find('change')?.focus()
}

async function apply(): Promise<void> {
  const from = document.activeElement as HTMLElement | null
  await settings.apply()
  await nextTick()
  if (!settings.editingPath)
    restoreFocus('change')
  else if (document.activeElement === document.body)
    from?.focus()
}

async function detect(): Promise<void> {
  const wasEditing = settings.editingPath
  await settings.useAuto()
  await nextTick()
  restoreFocus(!wasEditing && detectBeside.value ? 'detect' : 'change')
}
</script>

<template>
  <div ref="root">
    <div v-if="settings.editingPath" data-testid="openspec-location">
      <!-- openspec 幾乎都裝在隱藏目錄，原生的檔案選擇對話框預設看不到 -->
      <p class="mb-[16px] text-pretty text-ui-sm text-text-3 leading-[1.55]">
        Run <code class="text-ui-menu text-text-2 font-mono">which openspec</code> in your terminal and paste the
        path here.
      </p>
      <SettingsGroup>
        <div class="py-[16px]">
          <input
            class="input-quiet h-[32px] px-[10px]"
            type="text"
            spellcheck="false"
            autocomplete="off"
            aria-label="Path to the openspec executable"
            placeholder="/Users/you/Library/pnpm/openspec"
            data-action="path"
            :disabled="settings.busy"
            :value="settings.draft"
            :aria-invalid="settings.applyError ? 'true' : undefined"
            :aria-describedby="settings.applyError ? 'openspec-path-error' : undefined"
            @input="settings.setDraft(($event.target as HTMLInputElement).value)"
            @keydown.enter="apply()"
          >
          <div role="status">
            <p v-if="settings.applyError" id="openspec-path-error" class="mt-[8px] flex items-start gap-[8px] text-ui-sm text-text-3">
              <span class="i-lucide-triangle-alert mt-[2px] h-[16px] w-[16px] shrink-0 text-error" aria-hidden="true" />
              <span class="min-w-0 break-words">{{ settings.applyError }}</span>
            </p>
          </div>
          <div class="mt-[12px] flex items-center justify-between gap-[12px]">
            <button
              type="button"
              class="btn shrink-0"
              data-action="detect"
              :disabled="settings.busy"
              :aria-busy="settings.detecting"
              @click="detect()"
            >
              <span v-if="settings.detecting" class="i-lucide-loader-circle h-[14px] w-[14px] animate-spin" aria-hidden="true" />
              {{ detectLabel }}
            </button>
            <div class="btn-gap flex shrink-0">
              <button type="button" class="btn shrink-0" :disabled="settings.busy" @click="cancel()">
                Cancel
              </button>
              <button
                type="button"
                class="btn shrink-0"
                :disabled="settings.busy"
                :aria-busy="settings.applying"
                @click="apply()"
              >
                <span v-if="settings.applying" class="i-lucide-loader-circle h-[14px] w-[14px] animate-spin" aria-hidden="true" />
                Verify &amp; apply
              </button>
            </div>
          </div>
        </div>
      </SettingsGroup>
    </div>

    <SettingsGroup v-else>
      <template v-for="key in rows" :key="key">
        <SettingsRow v-if="key === 'version'" label="Version" data-testid="openspec-version">
          <template #description>
            <template v-if="settings.cliBroken">
              Unknown until openspec works
            </template>
            <template v-else>
              <span
                v-if="settings.checkingUpdate || settings.updateCheck"
                class="h-[14px] w-[14px] shrink-0"
                :class="{
                  'i-lucide-loader-circle animate-spin': settings.checkingUpdate,
                  'i-lucide-circle-arrow-up text-accent-bright': settings.updateCheck?.status === 'available',
                  'i-lucide-circle-check text-done': settings.updateCheck?.status === 'current',
                  'i-lucide-triangle-alert text-error': settings.updateCheck?.status === 'too-old',
                  'i-lucide-circle-question-mark': settings.updateCheck?.status === 'unavailable',
                }"
                aria-hidden="true"
              />
              <span class="min-w-0" role="status">
                <template v-if="settings.checkingUpdate">Checking for updates…</template>
                <span v-else-if="settings.updateCheck?.status === 'available'" class="text-text">{{ settings.updateCheck.latest }} available</span>
                <template v-else-if="settings.updateCheck?.status === 'current'">Up to date</template>
                <template v-else-if="settings.updateCheck?.status === 'too-old'">The Archived page and update checks need 1.14 or later</template>
                <template v-else-if="settings.updateCheck">Can't check for updates right now</template>
              </span>
            </template>
          </template>

          <span class="whitespace-nowrap tabular-nums">{{ version }}</span>

          <template v-if="upgradeCommand" #below>
            <div data-action="upgrade">
              <CommandHint
                hint="To upgrade openspec, run this in your terminal:"
                :command="upgradeCommand"
                copy-label="openspec upgrade command"
              />
            </div>
          </template>
        </SettingsRow>

        <SettingsRow v-else-if="key === 'location'" keep-name label="Location" :description="locationNote" data-testid="openspec-location">
          <span v-if="!settings.settings">—</span>
          <span v-else-if="bin" class="min-w-0 break-all tabular-nums" :title="bin">
            <span aria-hidden="true">{{ shortBin }}</span>
            <span class="sr-only">{{ bin }}</span>
          </span>
          <div class="btn-gap flex shrink-0">
            <button
              v-if="detectBeside"
              type="button"
              class="btn shrink-0"
              data-action="detect"
              :disabled="settings.busy"
              :aria-busy="settings.detecting"
              @click="detect()"
            >
              <span v-if="settings.detecting" class="i-lucide-loader-circle h-[14px] w-[14px] animate-spin" aria-hidden="true" />
              Detect again
            </button>
            <button
              type="button"
              class="btn shrink-0"
              data-action="change"
              :disabled="settings.busy"
              @click="change()"
            >
              Change
            </button>
          </div>
        </SettingsRow>

        <SettingsRow v-else label="Status" data-testid="cli-status">
          <template #description>
            <span class="min-w-0 break-words">
              {{ settings.status.kind === 'failed' ? settings.status.message : 'Specrun runs openspec to read your changes and specs' }}
            </span>
          </template>

          <span class="flex items-center gap-[7px] whitespace-nowrap" :class="{ 'text-text': settings.status.kind === 'failed' }" role="status">
            <template v-if="settings.status.kind === 'ok'">
              <span class="i-lucide-circle-check h-[16px] w-[16px] shrink-0 text-done" aria-hidden="true" />
              Working
            </template>
            <template v-else-if="settings.status.kind === 'failed'">
              <span class="i-lucide-triangle-alert h-[16px] w-[16px] shrink-0 text-error" aria-hidden="true" />
              Not working
            </template>
            <template v-else>—</template>
          </span>
        </SettingsRow>
      </template>
    </SettingsGroup>
  </div>
</template>
