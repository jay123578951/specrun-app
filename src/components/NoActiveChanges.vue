<script setup lang="ts">
import type { ParkedSummary } from '../api'
import { computed, shallowRef, watch } from 'vue'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
import { useNow } from '../utils/now'
import { splitName } from '../utils/split-name'
import { describeTime, formatAbsoluteTime } from '../utils/time'
import ParkButton from './ParkButton.vue'
import StateNotice from './StateNotice.vue'
import StatusIcon from './StatusIcon.vue'

const changes = useChangesStore()
const detail = useDetailStore()
const now = useNow()

const restoring = () => changes.moving?.direction === 'unpark'
const parked = shallowRef(restoring() ? changes.parked : changes.visibleParked)

watch(() => changes.visibleParked, (latest) => {
  if (!restoring())
    parked.value = latest
})

const rows = computed(() => parked.value.map(change => ({
  change,
  name: splitName(change.name),
  time: timeOf(change),
})))

function timeOf({ parkedAt }: ParkedSummary) {
  return { ...describeTime(parkedAt, now.value), full: parkedAt === null ? undefined : formatAbsoluteTime(parkedAt) }
}
</script>

<template>
  <div>
    <StateNotice
      class="mt-[-30px] !py-0"
      icon="i-lucide-inbox"
      title="No active changes"
      body="Create one with the openspec CLI and it shows up here."
    />

    <section v-if="rows.length" class="mx-auto mt-[35px] w-[min(620px,70vw,100%-32px)]" aria-labelledby="parked-heading">
      <h2 id="parked-heading" class="px-[12px] pb-[6px] text-ui-sm text-text-3">
        Parked
      </h2>
      <div
        v-for="row in rows"
        :key="row.change.name"
        class="flex items-center gap-[6px] rounded-row pr-[10px] hover:bg-row-hover"
      >
        <button
          type="button"
          class="min-w-0 flex flex-1 items-start gap-[12px] rounded-row px-[12px] py-[11px] text-left kbd-focus"
          @click="detail.show(row.change.name, true)"
        >
          <StatusIcon class="mt-[3px]" kind="parked" :completed="row.change.completedTasks" :total="row.change.totalTasks" />
          <span class="min-w-0 flex-1">
            <span class="flex whitespace-nowrap text-ui-base text-text-2 font-medium" :title="row.change.name">
              <span class="truncate">{{ row.name.head }}</span>
              <span v-if="row.name.tail" class="shrink-0">{{ row.name.tail }}</span>
            </span>
            <span v-if="row.change.summary" class="block truncate text-ui-note text-text-3">{{ row.change.summary }}</span>
          </span>
          <span class="shrink-0 text-ui-note text-text-3 leading-[24px] tabular-nums">
            {{ row.change.totalTasks ? `${row.change.completedTasks}/${row.change.totalTasks}` : 'No tasks' }}
          </span>
          <time class="shrink-0 text-ui-note text-text-3 leading-[24px] tabular-nums" :datetime="row.time.iso" :title="row.time.full">{{ row.time.label }}</time>
        </button>
        <ParkButton :change="row.change" />
      </div>
    </section>
  </div>
</template>
