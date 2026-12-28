<script setup lang="ts">
import type { GitCommitFile, GitFileStatus, GitUncommittedFile } from '../api/git/types'
import { computed } from 'vue'
import { LISTED_FILES } from '../api/git/rules'

const props = defineProps<{ files: (GitUncommittedFile & Partial<GitCommitFile>)[], total: number }>()

const STATUS_COLORS: Record<GitFileStatus, string> = { A: 'text-diff-add', M: 'text-diff-mod', D: 'text-diff-del', T: 'text-diff-mod', R: 'text-diff-mod' }
const STATUS_LABELS: Record<GitFileStatus, string> = { A: 'Added', M: 'Modified', D: 'Deleted', T: 'Type changed', R: 'Renamed' }

const rows = computed(() => props.files.slice(0, LISTED_FILES).map((file) => {
  const slash = file.path.lastIndexOf('/', file.path.length - 2)
  return {
    ...file,
    // `git rm --cached` 之後同一個路徑會有 `D` 與 `A` 兩筆
    key: `${file.status} ${file.path}`,
    title: file.from ? `${file.from} → ${file.path}` : file.path,
    name: file.path.slice(slash + 1),
    folder: file.path.slice(0, Math.max(slash, 0)),
  }
}))
</script>

<template>
  <ul>
    <li v-for="file in rows" :key="file.key" class="flex items-baseline gap-[9px] px-[10px] py-[5px] text-ui-note" :title="file.title" data-test="file">
      <span class="w-[11px] shrink-0 text-ui-tag font-medium font-mono" :class="STATUS_COLORS[file.status]" role="img" :aria-label="STATUS_LABELS[file.status]" :title="STATUS_LABELS[file.status]">{{ file.status }}</span>
      <span class="min-w-0 flex-1">
        <span class="block leading-[1.45] [overflow-wrap:anywhere]">{{ file.name }}</span>
        <span class="block truncate text-ui-menu text-text-3">{{ file.folder }}</span>
      </span>
      <span v-if="typeof file.added === 'number'" class="flex gap-[7px] text-ui-menu tabular-nums">
        <span class="text-diff-add">+{{ file.added }}</span>
        <span class="text-diff-del">−{{ file.deleted }}</span>
      </span>
    </li>
    <li v-if="total > rows.length" class="px-[10px] text-ui-note text-text-3" data-test="more-files">
      and {{ total - rows.length }} more
    </li>
  </ul>
</template>
