<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, useTemplateRef, watch } from 'vue'
import { useAiToolsStore } from '../stores/ai-tools'
import { useProjectIntrosStore } from '../stores/project-intros'
import { useProjectsStore } from '../stores/projects'
import { useFocusFallback } from '../utils/focus-fallback'
import AiToolList from './AiToolList.vue'
import GitDialog from './GitDialog.vue'
import ProjectIntroRow from './ProjectIntroRow.vue'

const emit = defineEmits<{ close: [] }>()

const intros = useProjectIntrosStore()
const aiTools = useAiToolsStore()
const projects = useProjectsStore()
const root = useTemplateRef<HTMLElement>('root')
const tools = useTemplateRef<HTMLElement>('tools')

intros.hideTools()

watch([() => intros.listsTools, () => intros.refusals], async ([shown]) => {
  if (!shown)
    return
  await nextTick()
  tools.value?.scrollIntoView?.({ block: 'nearest' })
})

function onFocus(): void {
  if (intros.listsTools)
    void aiTools.check()
}

onMounted(() => {
  void intros.load()
  window.addEventListener('focus', onFocus)
})
onUnmounted(() => window.removeEventListener('focus', onFocus))

useFocusFallback(root, [() => intros.listsTools, () => intros.read.kind])
</script>

<template>
  <GitDialog title="Project intros" @close="emit('close')">
    <div ref="root" class="outline-none" tabindex="-1">
      <p class="px-[2px] text-pretty text-ui-count text-text-3">
        AI reads these first to find the project your question is about.
      </p>

      <div ref="tools" class="px-[2px]" :class="intros.listsTools ? 'pt-[10px]' : ''" data-test="tools">
        <p class="text-ui-count text-text" role="status">
          {{ intros.listsTools ? 'Log in or choose the AI tool to use, then press Rewrite again.' : '' }}
        </p>
        <AiToolList v-if="intros.listsTools" class="mt-[4px]" />
      </div>

      <div v-if="intros.read.kind === 'failed'" class="px-[2px] pt-[12px]" role="alert" data-test="read-failed">
        <p class="break-words text-ui-menu text-text-3 font-mono">
          {{ intros.read.reason }}
        </p>
        <button type="button" class="btn mt-[10px]" data-test="retry" @click="intros.load()">
          Try again
        </button>
      </div>
      <p v-else-if="intros.read.kind === 'loading'" class="flex items-center gap-[9px] px-[2px] pt-[12px] text-ui-count text-text-3" role="status">
        <span class="i-lucide-loader-circle h-[14px] w-[14px] shrink-0 animate-spin" aria-hidden="true" />
        Loading…
      </p>
      <template v-else>
        <ProjectIntroRow v-for="project in projects.projects" :key="project.path" :project="project" />
      </template>
    </div>
  </GitDialog>
</template>
