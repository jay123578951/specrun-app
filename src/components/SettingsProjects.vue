<script setup lang="ts">
import { computed } from 'vue'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import SettingsGroup from './SettingsGroup.vue'
import SettingsRow from './SettingsRow.vue'
import WorkflowFileRow from './WorkflowFileRow.vue'

const settings = useSettingsStore()
const projects = useProjectsStore()

const othersCount = computed(() => {
  const { length } = settings.workflowOthers
  return `${length} ${length === 1 ? 'project' : 'projects'}`
})
</script>

<template>
  <div data-testid="workflow-files">
    <p class="mb-[16px] text-pretty text-ui-sm text-text-3 leading-[1.55]">
      Workflow files are what openspec adds to each project for your AI tool. Update them after you upgrade openspec.
    </p>

    <SettingsGroup v-if="settings.workflowFilesError !== null">
      <SettingsRow>
        <template #label>
          <span role="status">Can't read project workflow files</span>
        </template>
        <template #below>
          <div class="flex items-start gap-[8px]">
            <span class="i-lucide-triangle-alert mt-[2px] h-[16px] w-[16px] shrink-0 text-error" aria-hidden="true" />
            <p class="min-w-0 break-words">
              {{ settings.workflowFilesError }}
            </p>
          </div>
        </template>
      </SettingsRow>
    </SettingsGroup>

    <SettingsGroup v-else-if="settings.workflowFiles === null">
      <SettingsRow>
        <template #label>
          <span role="status">Reading project workflow files…</span>
        </template>
        <span class="i-lucide-loader-circle h-[16px] w-[16px] shrink-0 animate-spin" aria-hidden="true" />
      </SettingsRow>
    </SettingsGroup>

    <SettingsGroup v-else-if="settings.workflowFiles.length === 0">
      <SettingsRow label="No projects added yet" description="Add a project from the bottom of the sidebar" />
    </SettingsGroup>

    <template v-else>
      <SettingsGroup title="Current project">
        <WorkflowFileRow v-if="settings.workflowCurrent" :entry="settings.workflowCurrent" />
        <div v-else data-testid="workflow-no-current">
          <SettingsRow v-if="projects.currentProject" label="Not in your project list" description="Add it from the sidebar to see its workflow files" />
          <SettingsRow v-else label="No project selected" />
        </div>
      </SettingsGroup>

      <SettingsGroup v-if="settings.workflowOthers.length > 0" title="Other projects">
        <button
          type="button"
          class="min-h-[60px] w-full flex items-center gap-[12px] rounded py-[10px] text-left kbd-focus"
          data-testid="workflow-others-toggle"
          :aria-controls="settings.workflowOthersOpen ? 'workflow-others' : undefined"
          :aria-expanded="settings.workflowOthersOpen"
          @click="settings.workflowOthersOpen = !settings.workflowOthersOpen"
        >
          <span class="min-w-0 flex-1">
            <span class="block truncate text-ui-count text-text font-medium leading-[1.5]">{{ othersCount }}</span>
            <span v-if="!settings.cliBroken" class="block text-ui-sm text-text-3 leading-[1.5]">
              <span v-if="settings.workflowOthersBehind" class="text-attention">{{ settings.workflowOthersBehind }} behind CLI</span>
              <template v-else>None behind CLI</template>
            </span>
          </span>
          <span
            class="i-lucide-chevron-right h-[16px] w-[16px] shrink-0 text-text-3 transition-[rotate] duration-150 ease-[var(--sr-ease-out)]"
            :class="{ 'rotate-90': settings.workflowOthersOpen }"
            aria-hidden="true"
          />
        </button>
        <div
          v-if="settings.workflowOthersOpen"
          id="workflow-others"
          class="[&>*+*]:border-t [&>*+*]:border-settings-divider"
        >
          <WorkflowFileRow v-for="entry in settings.workflowOthers" :key="entry.path" :entry="entry" />
        </div>
      </SettingsGroup>
    </template>
  </div>
</template>
