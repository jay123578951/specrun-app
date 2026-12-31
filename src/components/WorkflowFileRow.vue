<script setup lang="ts">
import type { WorkflowFilesEntry } from '../api'
import { computed } from 'vue'
import { useSettingsStore } from '../stores/settings'
import SettingsRow from './SettingsRow.vue'

const props = defineProps<{ entry: WorkflowFilesEntry }>()

const settings = useSettingsStore()

const WORKFLOW_STATUS = {
  behind: { label: 'Behind CLI', color: 'text-attention' },
  current: { label: 'Up to date', color: 'text-done' },
  ahead: { label: 'Newer than CLI', color: 'text-text-3' },
  unset: { label: 'Not set up', color: 'text-text-3' },
  missing: { label: 'Folder not found', color: 'text-error' },
} as const

const name = computed(() => props.entry.path.split(/[\\/]/).filter(Boolean).pop() ?? props.entry.path)

const updating = computed(() => settings.workflowOps[props.entry.path]?.kind === 'updating')

const note = computed(() => {
  const op = settings.workflowOps[props.entry.path]
  if (op?.kind === 'failed')
    return { failed: true, text: op.message }
  if (op?.kind === 'done' && op.warning)
    return { failed: false, text: op.warning }
  return null
})
</script>

<template>
  <SettingsRow data-testid="workflow-row">
    <template #label>
      <span :title="entry.path">{{ name }}</span>
    </template>
    <template v-if="entry.status" #description>
      <span :class="WORKFLOW_STATUS[entry.status].color">{{ WORKFLOW_STATUS[entry.status].label }}</span>
    </template>

    <span v-if="entry.version" class="whitespace-nowrap tabular-nums">{{ entry.version }}</span>
    <button
      v-if="entry.status === 'behind'"
      type="button"
      class="btn btn-primary shrink-0"
      :aria-label="`Update ${name}`"
      :disabled="updating"
      :aria-busy="updating"
      @click="settings.updateWorkflowFile(entry.path)"
    >
      <span v-if="updating" class="i-lucide-loader-circle h-[14px] w-[14px] animate-spin" aria-hidden="true" />
      {{ updating ? 'Updating' : 'Update' }}
    </button>

    <template v-if="note" #below>
      <p class="flex items-start gap-[8px]" role="status">
        <span
          class="mt-[2px] h-[16px] w-[16px] shrink-0"
          :class="note.failed ? 'i-lucide-triangle-alert text-error' : 'i-lucide-info'"
          aria-hidden="true"
        />
        <span class="min-w-0 break-words">
          <span v-if="note.failed" class="text-text">Update failed.</span> {{ note.text }}
        </span>
      </p>
    </template>
  </SettingsRow>
</template>
