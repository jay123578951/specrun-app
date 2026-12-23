<script setup lang="ts">
import type { WorkflowFilesEntry } from '../api'
import { useSettingsStore } from '../stores/settings'

defineProps<{ entry: WorkflowFilesEntry }>()

const settings = useSettingsStore()

const WORKFLOW_STATUS = {
  behind: { label: 'Behind CLI', color: 'text-attention' },
  current: { label: 'Up to date', color: 'text-done' },
  ahead: { label: 'Newer than CLI', color: 'text-text-3' },
  unset: { label: 'Not set up', color: 'text-text-3' },
  missing: { label: 'Folder not found', color: 'text-error' },
} as const

function projectName(entry: WorkflowFilesEntry): string {
  return entry.path.split(/[\\/]/).filter(Boolean).pop() ?? entry.path
}

function rowNote(path: string): { failed: boolean, prefix?: string, text: string } | null {
  const op = settings.workflowOps[path]
  if (op?.kind === 'failed')
    return { failed: true, prefix: 'Update failed: ', text: op.message }
  if (op?.kind === 'done' && op.warning)
    return { failed: false, text: op.warning }
  return null
}
</script>

<template>
  <li data-testid="workflow-row">
    <div class="min-h-[42px] flex items-center gap-[12px]">
      <span class="min-w-0 truncate text-ui-count text-text" :title="entry.path">
        {{ projectName(entry) }}
      </span>
      <span v-if="entry.status" class="shrink-0 text-ui-sm" :class="WORKFLOW_STATUS[entry.status].color">
        {{ WORKFLOW_STATUS[entry.status].label }}
      </span>
      <span v-if="entry.version" class="shrink-0 text-ui-sm text-text-3 font-mono tabular-nums">
        {{ entry.version }}
      </span>
      <button
        v-if="entry.status === 'behind'"
        type="button"
        class="ml-auto shrink-0 btn btn-primary"
        :aria-label="`Update ${projectName(entry)}`"
        :disabled="settings.workflowOps[entry.path]?.kind === 'updating'"
        :aria-busy="settings.workflowOps[entry.path]?.kind === 'updating'"
        @click="settings.updateWorkflowFile(entry.path)"
      >
        <span
          v-if="settings.workflowOps[entry.path]?.kind === 'updating'"
          class="i-lucide-loader-circle h-[14px] w-[14px] animate-spin"
          aria-hidden="true"
        />
        {{ settings.workflowOps[entry.path]?.kind === 'updating' ? 'Updating' : 'Update' }}
      </button>
    </div>
    <p
      v-if="rowNote(entry.path)"
      class="flex items-start gap-[8px] pb-[10px] text-ui-sm text-text-3"
      role="status"
    >
      <span
        class="mt-[2px] h-[16px] w-[16px] shrink-0"
        :class="rowNote(entry.path)!.failed ? 'i-lucide-triangle-alert text-error' : 'i-lucide-info'"
        aria-hidden="true"
      />
      <span class="min-w-0 text-pretty">{{ rowNote(entry.path)!.prefix }}<span class="font-mono">{{ rowNote(entry.path)!.text }}</span></span>
    </p>
  </li>
</template>
