<script setup lang="ts">
import type { GitCommitResult } from '../api/git/types'
import { computed, shallowRef, watch } from 'vue'
import { useGitStore } from '../stores/git'
import { shortAuthor } from '../utils/branch-tree'
import { useCopied } from '../utils/copied'
import { formatDateTimeFull } from '../utils/time'
import GitFileList from './GitFileList.vue'

const props = defineProps<{ path: string, sha: string }>()
const emit = defineEmits<{ close: [], go: [sha: string] }>()

const NOTE = 'px-[10px] text-ui-note text-text-3'

const git = useGitStore()
const { copiedText, copy } = useCopied()

const result = shallowRef<GitCommitResult | null>(null)
const commit = computed(() => result.value?.kind === 'ready' ? result.value.commit : null)
const totals = computed(() => (commit.value?.files ?? []).reduce(
  (sum, file) => ({ added: sum.added + (file.added ?? 0), deleted: sum.deleted + (file.deleted ?? 0) }),
  { added: 0, deleted: 0 },
))

watch(() => props.sha, async (sha) => {
  result.value = null
  const read = await git.readCommit(props.path, sha)
  if (sha === props.sha)
    result.value = read
}, { immediate: true })
</script>

<template>
  <aside class="mb-[12px] ml-[4px] mr-[12px] w-[320px] shrink-0 overflow-y-auto rounded-lg bg-aside px-[10px] pb-[16px] pt-[12px] [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin]" aria-label="Commit">
    <div class="mb-[8px] flex items-center justify-between pr-[4px]">
      <h3 class="px-[10px] text-ui-count text-text-2">
        Commit
      </h3>
      <button type="button" class="icon-btn !h-[28px] !w-[28px]" aria-label="Close commit" title="Close" data-test="close-commit" @click="emit('close')">
        <span class="i-lucide-x h-[14px] w-[14px]" aria-hidden="true" />
      </button>
    </div>

    <p v-if="!result" :class="NOTE">
      Loading…
    </p>
    <p v-else-if="!commit" :class="NOTE" role="alert">
      Could not read this commit.
    </p>

    <template v-else>
      <h4 class="mt-[8px] px-[10px] text-ui-name font-semibold leading-[1.55] [overflow-wrap:anywhere]" data-test="commit-subject">
        {{ commit.subject }}
      </h4>
      <p v-if="commit.body" class="whitespace-pre-wrap px-[10px] pt-[10px] text-ui-count text-text-2 leading-[1.7] [overflow-wrap:anywhere]" data-test="commit-body">
        {{ commit.body }}
      </p>

      <dl class="grid grid-cols-[64px_1fr] mb-[18px] mt-[16px] gap-y-[6px] px-[10px] text-ui-note">
        <dt class="text-text-3">
          Author
        </dt>
        <dd class="min-w-0 [overflow-wrap:anywhere]" :title="commit.email" data-test="commit-author">
          {{ shortAuthor(commit.author) }}
        </dd>
        <dt class="text-text-3">
          Date
        </dt>
        <dd>{{ formatDateTimeFull(commit.committedAt) }}</dd>
        <dt class="text-text-3">
          SHA
        </dt>
        <dd class="flex">
          <button
            type="button"
            class="h-[24px] flex items-center gap-[8px] rounded-[6px] px-[4px] text-ui-menu text-text-3 font-mono -mx-[4px] kbd-focus hover:bg-control-hover hover:text-text"
            :title="copiedText === commit.sha ? 'Copied' : `Copy ${commit.sha}`"
            data-test="commit-sha"
            @click="copy(commit.sha)"
          >
            {{ commit.sha.slice(0, 7) }}
            <span class="h-[13px] w-[13px]" :class="copiedText === commit.sha ? 'i-lucide-check text-done' : 'i-lucide-copy'" aria-hidden="true" />
          </button>
          <span class="sr-only" role="status">{{ copiedText ? 'Copied' : '' }}</span>
        </dd>
        <dt class="text-text-3">
          {{ commit.parents.length > 1 ? 'Parents' : 'Parent' }}
        </dt>
        <dd class="min-w-0 flex flex-wrap gap-x-[10px] gap-y-[4px]">
          <template v-if="!commit.parents.length">
            None, first commit
          </template>
          <button
            v-for="parent in commit.parents"
            :key="parent"
            type="button"
            class="rounded text-ui-menu text-text-3 leading-[20px] font-mono underline decoration-link-line underline-offset-[3px] kbd-focus hover:text-text"
            title="Go to this commit"
            data-test="parent"
            @click="emit('go', parent)"
          >
            {{ parent.slice(0, 7) }}
          </button>
        </dd>
      </dl>

      <h3 class="flex items-baseline gap-[8px] border-t border-aside-line px-[10px] pb-[6px] pt-[14px] text-ui-sm text-text-3">
        {{ commit.parents.length > 1 ? 'Brought in' : 'Changed' }}
        <span class="text-text-2">{{ commit.files.length }} {{ commit.files.length === 1 ? 'file' : 'files' }}</span>
        <span class="ml-auto flex gap-[7px] text-ui-menu tabular-nums">
          <span class="text-diff-add">+{{ totals.added }}</span>
          <span class="text-diff-del">−{{ totals.deleted }}</span>
        </span>
      </h3>
      <GitFileList :files="commit.files" :total="commit.files.length" />
    </template>
  </aside>
</template>
