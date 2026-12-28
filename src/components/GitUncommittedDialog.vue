<script setup lang="ts">
import { computed, useTemplateRef, watch } from 'vue'
import { count, describeGitPanel } from '../api/git/rules'
import { useGitStore } from '../stores/git'
import GitDialog from './GitDialog.vue'
import GitFileList from './GitFileList.vue'

const props = defineProps<{ path: string }>()
const emit = defineEmits<{ close: [] }>()

const git = useGitStore()
const shell = useTemplateRef('shell')

const repo = computed(() => {
  const result = git.stateOf(props.path)
  return result?.kind === 'ready' && describeGitPanel(result).uncommittedLine !== null ? result.state : null
})

watch(() => repo.value === null, (stale) => {
  if (stale)
    shell.value?.close()
})
</script>

<template>
  <GitDialog ref="shell" title="Uncommitted files" @close="emit('close')">
    <template v-if="repo">
      <p class="px-[2px] pb-[6px] text-ui-side text-text-3 leading-[1.55]" role="status" data-test="file-count">
        {{ count(repo.uncommittedCount, 'file') }}
      </p>
      <GitFileList
        class="max-h-[min(620px,calc(100vh-204px))] overflow-y-auto overscroll-contain rounded -mx-[4px] [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin] kbd-focus focus-visible:outline-offset-[-2px]"
        :files="repo.uncommittedFiles"
        :total="repo.uncommittedCount"
        aria-label="Uncommitted files"
        tabindex="0"
      />
    </template>
  </GitDialog>
</template>
