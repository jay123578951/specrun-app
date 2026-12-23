<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { useSettingsStore } from '../stores/settings'
import SettingsAppUpdate from './SettingsAppUpdate.vue'
import WorkflowFileRow from './WorkflowFileRow.vue'

const emit = defineEmits<{ fixConnection: [] }>()
const settings = useSettingsStore()

const upgradeCommand = computed(() =>
  settings.updateCheck?.status === 'available' ? settings.updateCheck.command : undefined,
)

const COPIED_MS = 2500

const copied = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

async function copyCommand(command: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(command)
  }
  catch {
    return
  }
  copied.value = true
  clearTimeout(timer)
  timer = setTimeout(() => {
    copied.value = false
  }, COPIED_MS)
}

onUnmounted(() => clearTimeout(timer))
</script>

<template>
  <SettingsAppUpdate />

  <section data-testid="openspec">
    <div class="min-h-[42px] flex items-center gap-[12px]">
      <p class="shrink-0 text-ui-count text-text">
        openspec <span class="text-ui-sm text-text-2 font-mono">{{ settings.settings?.version ?? '—' }}</span>
      </p>

      <template v-if="settings.cliBroken">
        <div class="min-w-0 flex flex-1 items-center gap-[8px] text-ui-sm">
          <span class="i-lucide-triangle-alert h-[16px] w-[16px] shrink-0 text-error" aria-hidden="true" />
          <p class="text-text" role="status">
            Not working
          </p>
        </div>
        <button type="button" class="btn shrink-0 text-text" @click="emit('fixConnection')">
          Fix connection
        </button>
      </template>

      <div
        v-else-if="settings.checkingUpdate || settings.updateCheck"
        class="min-w-0 flex flex-1 items-center gap-[8px] text-ui-sm"
        data-testid="update-check"
      >
        <span
          class="h-[16px] w-[16px] shrink-0"
          :class="{
            'i-lucide-loader-circle animate-spin text-text-3': settings.checkingUpdate,
            'i-lucide-circle-arrow-up text-accent-bright': settings.updateCheck?.status === 'available',
            'i-lucide-circle-check text-done': settings.updateCheck?.status === 'current',
            'i-lucide-triangle-alert text-error': settings.updateCheck?.status === 'too-old',
            'i-lucide-circle-question-mark text-text-3': settings.updateCheck?.status === 'unavailable',
          }"
          aria-hidden="true"
        />
        <div class="min-w-0 flex-1" role="status">
          <p v-if="settings.checkingUpdate" class="text-text-2">
            Checking for updates…
          </p>
          <p v-else-if="settings.updateCheck?.status === 'available'" class="text-text">
            <span class="font-mono">{{ settings.updateCheck.latest }}</span> available
          </p>
          <p v-else-if="settings.updateCheck?.status === 'current'" class="text-text-2">
            Up to date
          </p>
          <p v-else-if="settings.updateCheck?.status === 'too-old'" class="text-pretty text-text-2">
            The Archived page and update checks need openspec 1.14 or later.
          </p>
          <p v-else class="text-text-2">
            Can't check for updates right now.
          </p>
        </div>

        <div v-if="upgradeCommand" class="group relative shrink-0">
          <button
            type="button"
            class="btn text-text"
            aria-describedby="openspec-upgrade-command"
            @click="copyCommand(upgradeCommand)"
          >
            <span class="h-[14px] w-[14px]" :class="copied ? 'i-lucide-check text-done' : 'i-lucide-copy'" aria-hidden="true" />
            Copy command
          </button>
          <span class="sr-only" role="status">{{ copied ? 'Copied' : '' }}</span>
          <div class="invisible absolute right-0 top-full z-popover pt-[6px] group-hover:visible group-has-[:focus-visible]:visible">
            <p
              id="openspec-upgrade-command"
              role="tooltip"
              class="w-max max-w-[min(420px,70vw)] select-text break-words rounded bg-panel px-[10px] py-[8px] text-text-2 leading-[1.5] font-mono shadow-[0_0_0_1px_var(--sr-line),var(--sr-shadow-overlay)]"
            >
              {{ upgradeCommand }}
            </p>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section data-testid="workflow-files">
    <h3 class="mb-[6px] mt-[20px] text-ui-sm text-text-2 font-semibold leading-[1.5]">
      Project workflow files
    </h3>
    <p
      v-if="settings.workflowFiles === null && settings.workflowFilesError === null"
      class="min-h-[42px] flex items-center gap-[8px] text-ui-sm text-text-2"
      role="status"
    >
      <span class="i-lucide-loader-circle h-[16px] w-[16px] shrink-0 animate-spin text-text-3" aria-hidden="true" />
      Reading project workflow files…
    </p>
    <p v-else-if="settings.workflowFilesError !== null" class="min-h-[42px] flex items-start gap-[8px] py-[10px] text-ui-sm text-text-2" role="status">
      <span class="i-lucide-triangle-alert mt-[2px] h-[16px] w-[16px] shrink-0 text-error" aria-hidden="true" />
      <span class="min-w-0 text-pretty">Can't read project workflow files: <span class="font-mono">{{ settings.workflowFilesError }}</span></span>
    </p>
    <p v-else-if="settings.workflowFiles?.length === 0" class="min-h-[42px] flex items-center text-ui-sm text-text-2">
      No projects added yet.
    </p>
    <template v-else>
      <p v-if="settings.workflowCurrent === null" class="min-h-[42px] flex items-center text-ui-sm text-text-2" data-testid="workflow-no-current">
        The current project isn't in your project list.
      </p>
      <ul v-else>
        <WorkflowFileRow :entry="settings.workflowCurrent" />
      </ul>
      <button
        v-if="settings.workflowOthers.length > 0"
        type="button"
        class="h-[42px] w-full flex items-center gap-[6px] rounded text-left text-ui-sm text-text-2 transition-[color] duration-150 ease-[var(--sr-ease-out)] hover:text-text kbd-focus"
        data-testid="workflow-others-toggle"
        aria-controls="workflow-others"
        :aria-expanded="settings.workflowOthersOpen"
        @click="settings.workflowOthersOpen = !settings.workflowOthersOpen"
      >
        <span
          class="i-lucide-chevron-right h-[16px] w-[16px] shrink-0 text-text-3"
          :class="{ 'rotate-90': settings.workflowOthersOpen }"
          aria-hidden="true"
        />
        <span>Other projects ({{ settings.workflowOthers.length }}) · <span class="tabular-nums">{{ settings.workflowOthersBehind }}</span> behind</span>
      </button>
      <div id="workflow-others">
        <ul v-if="settings.workflowOthersOpen">
          <WorkflowFileRow v-for="entry in settings.workflowOthers" :key="entry.path" :entry="entry" />
        </ul>
      </div>
    </template>
  </section>
</template>
