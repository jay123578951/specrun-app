<script setup lang="ts">
import type { ChangeSummary, ParkedSummary } from '../api'
import { computed } from 'vue'
import { useChangesStore } from '../stores/changes'
import { isParked } from '../utils/change-status'

const props = defineProps<{ change: ChangeSummary | ParkedSummary }>()

const changes = useChangesStore()

const parked = computed(() => isParked(props.change))
const pending = computed(() => changes.parkPending === props.change.name)
const waitingFor = computed(() => pending.value ? null : changes.parkPending)
const gone = computed(() => !parked.value && changes.vanishingName === props.change.name)
const disabled = computed(() => gone.value || changes.parkPending !== null || (!parked.value && !changes.parkAvailable))
const actionTitle = computed(() => {
  if (gone.value)
    return 'This change is no longer in openspec/changes'
  if (waitingFor.value)
    return `Wait until ${waitingFor.value} has finished moving`
  if (parked.value)
    return 'Restore to openspec/changes'
  if (changes.parkAvailable)
    return 'Park this change'
  return changes.parkReason === 'git-worktree'
    ? 'Parking is not supported in a git worktree'
    : 'Parking needs a git repository — this project has no .git directory'
})

function runAction(): void {
  if (disabled.value)
    return
  if (parked.value)
    changes.unpark(props.change.name)
  else
    changes.park(props.change.name)
}
</script>

<template>
  <!-- 禁用走 aria-disabled 而非 disabled 屬性：原生 disabled 收不到 hover，
       「為什麼不能按」的 tooltip 就永遠沒機會出現 -->
  <button
    type="button"
    class="icon-btn"
    :aria-disabled="disabled"
    :aria-busy="pending"
    :aria-label="actionTitle"
    :title="actionTitle"
    @click="runAction()"
  >
    <span
      class="h-4 w-4"
      :class="pending
        ? 'i-lucide-loader-circle animate-spin'
        : (parked ? 'i-specrun-restore' : 'i-specrun-park')"
      aria-hidden="true"
    />
  </button>
</template>
