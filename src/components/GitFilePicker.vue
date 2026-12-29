<script setup lang="ts">
import type { CommitFile, LeftOutReason } from '../utils/commit-form'
import { computed, ref, useId } from 'vue'
import { LISTED_FILES } from '../api/git/rules'
import { describeFile, STATUS_COLORS, STATUS_LABELS } from '../utils/git-file'

const props = defineProps<{ title: string, files: CommitFile[], checked: Set<string>, disabled?: boolean }>()
const emit = defineEmits<{ check: [paths: string[], checked: boolean] }>()

const FIXED_REASONS: Record<Exclude<LeftOutReason['kind'], 'unrelated'>, string> = {
  'secret': 'Not sent to AI. The name looks like a password or key file.',
  'other-repo': 'This folder is another git repo.',
  'new': 'Added after the message was written.',
}

const expanded = ref(true)
const listId = useId()

const rows = computed(() => props.files.slice(0, LISTED_FILES).map(file => ({
  ...file,
  ...describeFile(file),
  reason: file.leftOut && (file.leftOut.kind === 'unrelated' ? file.leftOut.reason : FIXED_REASONS[file.leftOut.kind]),
})))
const rest = computed(() => props.files.slice(LISTED_FILES).map(file => file.path))
const restChecked = computed(() => rest.value.filter(path => props.checked.has(path)).length)

function isChecked(event: Event): boolean {
  return (event.target as HTMLInputElement).checked
}
</script>

<template>
  <section class="mt-[2px]">
    <button
      type="button"
      class="min-h-[32px] w-full flex items-center gap-[8px] rounded py-[5px] pl-[2px] pr-[10px] text-left text-ui-count text-text-2 kbd-focus focus-visible:outline-offset-[-2px] active:text-text-2 hover:text-text"
      :aria-expanded="expanded"
      :aria-controls="listId"
      data-test="group"
      @click="expanded = !expanded"
    >
      <span
        class="i-lucide-chevron-right h-[14px] w-[14px] shrink-0 text-text-3 transition-transform duration-150 ease-[var(--sr-ease-out)] motion-reduce:transition-none"
        :class="expanded ? 'rotate-90' : ''"
        aria-hidden="true"
      />
      {{ title }}
      <span class="ml-auto text-ui-sm text-text-3 tabular-nums" data-test="group-count">{{ files.length }}</span>
    </button>
    <ul
      v-show="expanded"
      :id="listId"
      class="mb-[8px] max-h-[min(288px,45vh)] overflow-y-auto overscroll-contain pl-[24px] [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin]"
      :class="disabled ? 'opacity-55' : ''"
      :aria-label="title"
    >
      <li v-for="file in rows" :key="file.path" data-test="pick">
        <label class="flex items-start gap-[9px] px-[2px] py-[5px]" :class="disabled ? 'cursor-not-allowed' : 'cursor-pointer'" :title="file.title">
          <input
            type="checkbox"
            class="mt-[3px] h-[15px] w-[15px] shrink-0 accent-[var(--sr-check)] kbd-focus"
            :checked="checked.has(file.path)"
            :disabled="disabled"
            @change="emit('check', [file.path], isChecked($event))"
          >
          <span class="w-[11px] shrink-0 text-ui-tag font-medium leading-[20px] font-mono" :class="STATUS_COLORS[file.status]" role="img" :aria-label="STATUS_LABELS[file.status]" :title="STATUS_LABELS[file.status]">{{ file.status }}</span>
          <span class="min-w-0 flex-1 leading-[1.45] [overflow-wrap:anywhere]">
            <span class="block text-ui-note">{{ file.name }}</span>
            <span v-if="file.folder" class="block text-ui-menu text-text-3">{{ file.folder }}</span>
            <span v-if="file.reason" class="block text-ui-menu text-text-3" data-test="reason">{{ file.reason }}</span>
          </span>
        </label>
      </li>
      <li v-if="rest.length > 0" data-test="pick-rest">
        <label class="flex items-start gap-[9px] px-[2px] py-[5px]" :class="disabled ? 'cursor-not-allowed' : 'cursor-pointer'">
          <input
            type="checkbox"
            class="mt-[3px] h-[15px] w-[15px] shrink-0 accent-[var(--sr-check)] kbd-focus"
            :checked="restChecked === rest.length"
            :indeterminate.prop="restChecked > 0 && restChecked < rest.length"
            :disabled="disabled"
            @change="emit('check', rest, isChecked($event))"
          >
          <span class="text-ui-note text-text-3 leading-[1.45]">and {{ rest.length }} more</span>
        </label>
      </li>
    </ul>
  </section>
</template>
