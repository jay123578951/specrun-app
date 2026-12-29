<script setup lang="ts">
import type { Answer, Source, SourceNote } from '../api/ask/types'
import { describeFile } from '../api/ask/places'
import MarkdownView from './MarkdownView.vue'

defineProps<{ answer: Answer }>()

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
  <div>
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

    <MarkdownView v-if="answer.conclusion" class="ask-lead" :source="answer.conclusion" offline />
    <MarkdownView v-if="answer.body" class="ask-body" :source="answer.body" offline />

    <section v-if="answer.sources.length > 0" class="mt-[28px]" aria-labelledby="ask-sources" data-test="sources">
      <h3 id="ask-sources" class="mb-[6px] text-ui-sm text-text-3 font-normal">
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
  </div>
</template>
