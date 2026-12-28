<script setup lang="ts">
import type { GitMergePreview, GitMergeRequest } from '../api/git/types'
import { computed, onMounted, ref, shallowRef, useId, watch } from 'vue'
import { canMerge, dialogTarget, pushedUpstream } from '../api/git/rules'
import { useGitStore } from '../stores/git'
import { askGitMergeText } from '../utils/ask-claude'
import { useCopied } from '../utils/copied'

const props = defineProps<{ path: string, branch: string }>()
const emit = defineEmits<{ merge: [request: GitMergeRequest], close: [] }>()

const git = useGitStore()
const dialog = ref<HTMLDialogElement>()
const titleId = useId()
const { copiedText, copy } = useCopied()

const repo = computed(() => {
  const result = git.stateOf(props.path)
  const state = result?.kind === 'ready' ? result.state : null
  return state && state.branch === props.branch && canMerge(state) ? state : null
})

const targets = computed(() => (repo.value?.branches ?? [])
  .filter(each => each.name !== props.branch)
  .sort((a, b) => a.name.localeCompare(b.name)))

const chosen = ref(repo.value && dialogTarget(repo.value))
const target = computed(() => targets.value.find(each => each.name === chosen.value))
const deleteBranch = ref(repo.value !== null && pushedUpstream(repo.value, props.branch) === null)

const commits = computed(() => {
  const head = repo.value?.head
  const comparison = target.value?.comparison
  return head && comparison && comparison.onlyHead > 0 && comparison.onlyBranch > 0
    ? `${head} ${target.value!.sha}`
    : null
})
const preview = shallowRef<{ commits: string, result: GitMergePreview } | null>(null)

watch(commits, async (key) => {
  preview.value = null
  if (!key)
    return
  const [head, targetSha] = key.split(' ') as [string, string]
  const result = await git.previewMerge(props.path, { head, targetSha })
  if (key === commits.value)
    preview.value = { commits: key, result }
}, { immediate: true })

const outcome = computed(() => {
  const comparison = target.value?.comparison
  if (!comparison)
    return null
  if (comparison.onlyHead === 0)
    return { kind: 'nothing' } as const
  if (comparison.onlyBranch === 0)
    return { kind: 'forward' } as const
  return preview.value && preview.value.commits === commits.value ? preview.value.result : { kind: 'checking' } as const
})
const conflicts = computed(() => outcome.value?.kind === 'conflicts' ? outcome.value.files : [])
const needsHelp = computed(() => outcome.value?.kind === 'conflicts' || outcome.value?.kind === 'unknown')
const mergeable = computed(() => outcome.value?.kind === 'forward' || outcome.value?.kind === 'clean')

const excluded = computed(() => {
  const count = repo.value?.uncommittedCount ?? 0
  return count > 0 ? `Your ${count} uncommitted ${count === 1 ? 'file' : 'files'} will not be included.` : ''
})

const request = computed(() => target.value
  ? askGitMergeText({ projectPath: props.path, branch: props.branch, target: target.value.name, deleteBranch: deleteBranch.value, conflicts: conflicts.value })
  : '')

onMounted(() => dialog.value?.showModal())

function close(): void {
  dialog.value?.close()
}

watch(() => repo.value === null, (stale) => {
  if (stale)
    close()
})

function confirm(): void {
  const head = repo.value?.head
  if (!head || !target.value || !mergeable.value)
    return
  emit('merge', { branch: props.branch, head, target: target.value.name, targetSha: target.value.sha, deleteBranch: deleteBranch.value })
  close()
}

function copyRequest(): void {
  void git.rememberTarget(props.path, target.value!.name)
  void copy(request.value)
}
</script>

<template>
  <dialog
    ref="dialog"
    class="app-dialog pointer-events-auto m-auto max-h-[min(760px,calc(100vh-64px))] max-w-none w-[min(640px,calc(100vw-48px))] border-0 rounded-dialog bg-dialog p-0 text-text shadow-[var(--sr-shadow-dialog)]"
    :aria-labelledby="titleId"
    @keydown.stop
    @pointerdown.self.prevent="close"
    @close="emit('close')"
  >
    <div class="min-h-0 min-w-0 flex flex-1 flex-col px-[20px] pt-[18px] outline-none" tabindex="-1">
      <header class="mb-[12px] flex shrink-0 items-center justify-between">
        <h2 :id="titleId" class="text-ui-dialog font-semibold">
          Merge
        </h2>
        <button type="button" class="icon-btn !h-[28px] !w-[28px] before:!-inset-[8px]" aria-label="Close" title="Close" autofocus @click="close">
          <span class="i-lucide-x h-[14px] w-[14px]" aria-hidden="true" />
        </button>
      </header>

      <div class="min-h-0 overflow-y-auto -m-[4px] p-[4px] scroll-py-[4px]">
        <label class="flex items-center gap-[8px] pb-[12px] text-ui-count text-text-3">
          Into
          <span class="relative min-w-0 flex-1">
            <select
              class="h-[28px] w-full appearance-none border-0 rounded bg-control pl-[10px] pr-[32px] text-text-2 kbd-focus"
              aria-label="Merge into"
              :value="target?.name ?? ''"
              @change="chosen = ($event.target as HTMLSelectElement).value"
            >
              <option v-if="!target" value="" disabled>
                Choose a branch
              </option>
              <option v-for="each in targets" :key="each.name" :value="each.name">
                {{ each.name }}
              </option>
            </select>
            <span class="pointer-events-none absolute right-[10px] top-1/2 h-[14px] w-[14px] text-text-3 i-lucide-chevron-down -translate-y-1/2" aria-hidden="true" />
          </span>
        </label>

        <label class="flex cursor-pointer items-start gap-[9px] px-[2px] pb-[8px] text-ui-side text-text-2 leading-[1.5] [overflow-wrap:anywhere]">
          <input v-model="deleteBranch" type="checkbox" class="mt-[3px] h-[15px] w-[15px] shrink-0 accent-[var(--sr-check)] kbd-focus">
          <span>Delete {{ branch }} afterwards</span>
        </label>

        <!-- 螢幕報讀只唸 `role="status"` 裡後來變動的內容，所以這個容器要一直在 -->
        <div role="status">
          <p v-if="outcome?.kind === 'forward'" class="p-[2px] text-ui-side text-text-3 leading-[1.55]" data-test="note">
            No conflicts. {{ target!.name }} just moves forward. {{ excluded }}
          </p>
          <p v-else-if="outcome?.kind === 'clean'" class="p-[2px] text-ui-side text-text-3 leading-[1.55]" data-test="note">
            No conflicts. This adds a merge commit to {{ target!.name }}. {{ excluded }}
          </p>
          <p v-else-if="outcome?.kind === 'nothing'" class="p-[2px] text-ui-side text-text-3 leading-[1.55]" data-test="note">
            {{ target!.name }} already has everything on this branch. {{ excluded }}
          </p>
          <p v-else-if="outcome?.kind === 'checking'" class="p-[2px] text-ui-side text-text-3 leading-[1.55]" data-test="note">
            Checking for conflicts… {{ excluded }}
          </p>
          <p v-else-if="needsHelp" class="px-[2px] pt-[7px] text-ui-sm text-warning leading-[1.5]" data-test="note">
            <template v-if="conflicts.length > 0">
              {{ target!.name }} and this branch have conflicts in {{ conflicts.length }} {{ conflicts.length === 1 ? 'file' : 'files' }}. Copy this request to get {{ conflicts.length === 1 ? 'it' : 'them' }} merged.
            </template>
            <template v-else>
              {{ target!.name }} has commits this branch does not. Copy this request to get it merged.
            </template>
          </p>
        </div>
        <template v-if="needsHelp">
          <ul
            v-if="conflicts.length > 0"
            class="mt-[6px] max-h-[132px] overflow-y-auto px-[2px] text-ui-side text-text-2 leading-[1.6] [overflow-wrap:anywhere] [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin] kbd-focus"
            aria-label="Files with conflicts"
            tabindex="0"
            data-test="conflicts"
          >
            <li v-for="file in conflicts" :key="file">
              {{ file }}
            </li>
          </ul>
          <p v-if="excluded" class="p-[2px] text-ui-side text-text-3 leading-[1.55]">
            {{ excluded }}
          </p>
          <textarea
            class="mt-[8px] block max-h-[42vh] min-h-[210px] w-full resize-y border-0 rounded bg-bg px-[15px] py-[13px] text-ui-side text-text-2 leading-[1.65] kbd-focus [field-sizing:content]"
            aria-label="Merge request text"
            readonly
            :value="request"
          />
        </template>
      </div>

      <footer class="mt-[12px] flex shrink-0 justify-end gap-[8px] pb-[18px] pt-[14px]">
        <button type="button" class="btn btn-ghost !h-[34px] !px-[16px]" data-test="cancel" @click="close">
          Cancel
        </button>
        <button v-if="!target || mergeable || outcome?.kind === 'checking'" type="button" class="btn btn-primary !h-[34px] !px-[16px]" data-test="confirm" :disabled="!mergeable" @click="confirm">
          Merge
        </button>
        <button v-else-if="needsHelp" type="button" class="btn btn-primary !h-[34px] !px-[16px]" data-test="copy" @click="copyRequest">
          <span class="h-[14px] w-[14px]" :class="copiedText === request ? 'i-lucide-check' : 'i-lucide-copy'" aria-hidden="true" />
          {{ copiedText === request ? 'Copied' : 'Copy' }}
        </button>
        <span class="sr-only" role="status">{{ copiedText === request && request ? 'Copied' : '' }}</span>
      </footer>
    </div>
  </dialog>
</template>
