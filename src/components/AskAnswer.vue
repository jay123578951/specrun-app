<script setup lang="ts">
import type { Answer, Source, SourceNote } from '../api/ask/types'
import { computed, useId, useTemplateRef } from 'vue'
import { describeFile } from '../api/ask/places'
import { splitDiagrams } from '../markdown/split-diagrams'
import { answerForPeople, copyRich } from '../utils/copy-answer'
import { toastCopy } from '../utils/copy-toast'
import AskDiagram from './AskDiagram.vue'
import MarkdownView from './MarkdownView.vue'

const props = defineProps<{ answer: Answer }>()
defineEmits<{ rendered: [] }>()

const root = useTemplateRef<HTMLElement>('root')
const sourcesId = useId()
const parts = computed(() => splitDiagrams(props.answer.body))

function copyAnswer(): void {
  const content = answerForPeople(root.value!)
  void toastCopy(copyRich(content), content.hasDiagram ? 'Answer copied, without the diagram' : 'Answer copied', 'Could not copy the answer.')
}

const ICONS = {
  spec: 'i-lucide-file-text',
  roadmap: 'i-lucide-route',
  change: 'i-lucide-git-pull-request-arrow',
  file: 'i-lucide-file-code',
} as const satisfies Record<ReturnType<typeof describeFile>['kind'], string>

function iconOf({ path }: Source): string {
  return path.startsWith('openspec/changes/archive/') ? 'i-lucide-archive' : ICONS[describeFile(path).kind]
}

function noteText({ text, line, endLine }: SourceNote): string {
  return text || (endLine ? `Lines ${line}–${endLine}` : `Line ${line}`)
}
</script>

<template>
  <div ref="root">
    <ul v-if="answer.projects.length > 0" class="mb-[12px] flex flex-wrap gap-[6px]" aria-label="Projects looked in" data-test="answer-projects">
      <li
        v-for="project in answer.projects"
        :key="project.path"
        class="[--sr-control:var(--sr-control-tag)] h-[25px] max-w-full flex items-center gap-[6px] rounded bg-control px-[10px] text-ui-menu text-text-2"
        :title="project.path"
      >
        <span class="i-lucide-folder h-[13px] w-[13px] shrink-0" aria-hidden="true" />
        <span class="truncate">{{ project.name }}</span>
      </li>
    </ul>

    <MarkdownView v-if="answer.conclusion" class="ask-lead" :source="answer.conclusion" offline @rendered="$emit('rendered')" />
    <template v-for="(part, index) in parts" :key="index">
      <MarkdownView v-if="part.kind === 'text'" class="ask-body" :source="part.source" offline @rendered="$emit('rendered')" />
      <AskDiagram v-else :source="part.source" @rendered="$emit('rendered')" />
    </template>

    <section v-if="answer.sources.length > 0" class="mt-[28px]" :aria-labelledby="sourcesId" data-test="sources">
      <h3 :id="sourcesId" class="mb-[6px] text-ui-sm text-text-3 font-normal">
        Sources
      </h3>
      <ul>
        <li
          v-for="source in answer.sources"
          :key="`${source.project.path}/${source.path}`"
          class="grid grid-cols-[fit-content(45%)_minmax(0,1fr)_fit-content(30%)] items-baseline gap-x-[14px] py-[5px] text-ui-count"
        >
          <span class="min-w-0 flex items-center gap-[9px] text-text" :title="source.path">
            <span class="h-[14px] w-[14px] shrink-0 text-ring-muted" :class="iconOf(source)" aria-hidden="true" />
            <span class="truncate">{{ source.name }}</span>
          </span>
          <span class="min-w-0 flex flex-wrap gap-[4px]">
            <span
              v-for="(note, index) in source.notes"
              :key="index"
              class="[--sr-control:var(--sr-control-tag)] rounded bg-control px-[9px] py-[2px] text-ui-menu text-text-2 [overflow-wrap:anywhere]"
            >{{ noteText(note) }}</span>
          </span>
          <span class="truncate text-ui-tag text-text-3" :title="source.project.path">{{ source.project.name }}</span>
        </li>
      </ul>
    </section>

    <button type="button" class="btn mb-[18px] mt-[14px]" title="Copy the answer to share with people" data-test="copy-answer" @click="copyAnswer">
      <span class="i-lucide-copy h-[14px] w-[14px]" aria-hidden="true" />
      Copy answer
    </button>
  </div>
</template>
