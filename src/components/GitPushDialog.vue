<script setup lang="ts">
import type { GitPushRequest } from '../api/git/types'
import { computed, ref, useTemplateRef, watch } from 'vue'
import { count, isBlocked, pushableCount, pushDestination, pushedUpstream } from '../api/git/rules'
import { useGitStore } from '../stores/git'
import { uncommittedNote } from '../utils/uncommitted-note'
import GitBranchSelect from './GitBranchSelect.vue'
import GitDialog from './GitDialog.vue'

const props = defineProps<{ path: string }>()
const emit = defineEmits<{ push: [request: GitPushRequest], close: [] }>()

const git = useGitStore()
const shell = useTemplateRef('shell')

const repo = computed(() => {
  const result = git.stateOf(props.path)
  const state = result?.kind === 'ready' ? result.state : null
  return state && state.branch !== null && !isBlocked(state) ? state : null
})

const choices = computed(() => {
  const state = repo.value
  if (!state)
    return []
  return state.branches
    .flatMap(({ name, sha }) => {
      const destination = pushDestination(state, name)
      const count = pushableCount(state, name)
      return destination && count > 0 ? [{ name, sha, destination, count }] : []
    })
    .sort((a, b) => Number(b.name === state.branch) - Number(a.name === state.branch) || a.name.localeCompare(b.name))
})

const chosen = ref(repo.value?.branch ?? null)
const target = computed(() => choices.value.find(each => each.name === chosen.value))
watch(target, (found) => {
  if (!found)
    chosen.value = null
})

const createsBranch = computed(() => !!repo.value && !!target.value && pushedUpstream(repo.value, target.value.name) === null)
const excluded = computed(() => target.value && target.value.name === repo.value?.branch ? uncommittedNote(repo.value.uncommittedCount) : '')

function close(): void {
  shell.value?.close()
}

watch(() => choices.value.length === 0, (stale) => {
  if (stale)
    close()
})

function confirm(): void {
  if (!target.value)
    return
  const { name, sha, destination } = target.value
  emit('push', { branch: name, sha, destination })
  close()
}
</script>

<template>
  <GitDialog ref="shell" title="Push" @close="emit('close')">
    <GitBranchSelect label="Branch" select-label="Branch to push" :value="target?.name ?? ''" @choose="chosen = $event">
      <option v-for="each in choices" :key="each.name" :value="each.name">
        {{ each.name }} · {{ count(each.count, 'commit') }}
      </option>
    </GitBranchSelect>

    <!-- 螢幕報讀只唸 `role="status"` 裡後來變動的內容，所以這個容器要一直在 -->
    <div role="status">
      <div v-if="target" class="p-[2px] text-ui-side text-text-3 leading-[1.55] [overflow-wrap:anywhere]" data-test="note">
        <p>Pushes to {{ target.destination.remote }}/{{ target.destination.branch }}.</p>
        <p>{{ count(target.count, 'commit') }} will be pushed.</p>
        <p v-if="createsBranch">
          This creates a new branch on {{ target.destination.remote }}.
        </p>
        <p v-if="excluded">
          {{ excluded }}
        </p>
      </div>
    </div>

    <template #footer>
      <button type="button" class="btn btn-ghost !h-[34px] !px-[16px]" data-test="cancel" @click="close">
        Cancel
      </button>
      <button type="button" class="btn btn-primary !h-[34px] !px-[16px]" data-test="confirm" :disabled="!target" @click="confirm">
        Push
      </button>
    </template>
  </GitDialog>
</template>
