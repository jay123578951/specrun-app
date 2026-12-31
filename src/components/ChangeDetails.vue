<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
import { useProjectsStore } from '../stores/projects'
import { useViewStore } from '../stores/view'
import { BOTTOM_FADE, useBottomFade } from '../utils/bottom-fade'
import { changeStatusLabel, isParked } from '../utils/change-status'
import { useNow } from '../utils/now'
import { currentSection } from '../utils/task-sections'
import { describeTime } from '../utils/time'
import GitSection from './GitSection.vue'
import StatusIcon from './StatusIcon.vue'

const changes = useChangesStore()
const detail = useDetailStore()
const projects = useProjectsStore()
const view = useViewStore()
const now = useNow()

const list = useTemplateRef<HTMLElement>('list')
const listContent = useTemplateRef<HTMLElement>('listContent')
const { overflows, moreBelow, measure: measureFade } = useBottomFade(list, listContent)

const summary = computed(() => {
  const archived = detail.currentArchived
  if (archived) {
    return {
      change: archived,
      kind: 'unpushed' as const,
      status: 'Archived',
      timeLabel: 'Updated',
      time: describeTime(archived.lastModified ?? null, now.value),
    }
  }
  const change = detail.currentChange
  if (!change)
    return null
  const parked = isParked(change)
  const at = parked ? change.parkedAt : change.lastModified
  return {
    change,
    kind: parked ? 'parked' as const : 'active' as const,
    timeLabel: parked ? 'Parked' : 'Updated',
    status: parked ? 'Parked' : changeStatusLabel(change),
    time: describeTime(at, now.value),
  }
})

const sections = computed(() => {
  const current = currentSection(detail.sections)
  return detail.sections.map((section, index) => ({
    index,
    title: section.title,
    filled: `${section.completedTasks / section.totalTasks * 100}%`,
    state: section === current ? 'current' : section.completedTasks < section.totalTasks ? 'left' : 'done',
  } as const))
})
const current = computed(() => sections.value.find(section => section.state === 'current'))
const done = computed(() => sections.value.filter(section => section.state === 'done'))
const left = computed(() => sections.value.filter(section => section.state !== 'done'))
const tasks = computed(() => ({
  done: detail.sections.reduce((sum, section) => sum + section.completedTasks, 0),
  total: detail.sections.reduce((sum, section) => sum + section.totalTasks, 0),
}))
const notStarted = computed(() => !current.value && left.value.length > 0)

const showsDone = ref(false)
const listed = computed(() => [...(showsDone.value ? done.value : []), ...left.value])

function noun(n: number): string {
  return n === 1 ? 'section' : 'sections'
}

watch(() => [detail.switchCount, detail.isParked] as const, ([count], [previousCount]) => {
  const restored = count === previousCount && !changes.parked.some(item => item.name === detail.changeName)
  if (restored)
    return
  showsDone.value = false
  if (list.value)
    list.value.scrollTop = 0
})

watch([showsDone, () => current.value?.index], ([open]) => {
  const item = list.value?.querySelector<HTMLElement>('[aria-current]')
  if (open && list.value && item)
    list.value.scrollTop = item.offsetTop - list.value.offsetTop - (list.value.clientHeight - item.offsetHeight) / 2
}, { flush: 'post' })
</script>

<template>
  <aside
    class="flex shrink-0 flex-col text-ui-count text-text"
    :class="view.gitCentered
      ? 'mx-auto mt-[24px] w-[min(320px,100%-32px)]'
      : 'mb-[12px] mr-[12px] mt-[4px] min-h-0 w-[320px] overflow-auto rounded-lg [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin] max-[1180px]:w-[270px]'"
    aria-label="Details"
  >
    <dl
      v-if="summary"
      class="grid grid-cols-[84px_1fr] shrink-0 gap-y-[9px] bg-aside px-[20px] pb-[14px] pt-[18px]"
      :class="detail.detail ? 'rounded-t-lg' : 'flex-1 content-start rounded-lg'"
    >
      <dt class="text-text-3">
        Status
      </dt>
      <dd class="flex items-center gap-[9px]">
        <StatusIcon
          :kind="summary.kind"
          :completed="summary.change.completedTasks"
          :total="summary.change.totalTasks"
        />
        {{ summary.status }}
      </dd>
      <dt class="text-text-3">
        {{ summary.timeLabel }}
      </dt>
      <dd>
        <time :datetime="summary.time.iso">{{ summary.time.label }}</time>
      </dd>
    </dl>

    <section
      v-if="detail.detail"
      class="min-h-[174px] flex flex-1 flex-col bg-aside px-[10px] pb-[10px] pt-[14px]"
      :class="summary ? 'border-t border-aside-line rounded-b-lg' : 'rounded-lg'"
      aria-labelledby="progress-heading"
    >
      <header class="flex shrink-0 items-baseline justify-between px-[10px]">
        <h2 id="progress-heading" class="text-ui-sm text-text-3">
          Progress
        </h2>
        <span v-if="current" class="text-ui-note text-text-2 tabular-nums">Section {{ current.index + 1 }} of {{ sections.length }}</span>
        <span v-else-if="notStarted" class="text-ui-note text-text-2 tabular-nums">{{ `${sections.length} ${noun(sections.length)}` }}</span>
      </header>

      <p v-if="!sections.length" class="px-[10px] py-[6px] text-text-2">
        No tasks yet
      </p>

      <template v-else>
        <div
          class="mx-[10px] mb-[12px] mt-[9px] h-[5px] flex shrink-0 gap-[2px]"
          role="progressbar"
          aria-label="Tasks done"
          :aria-valuenow="tasks.done"
          aria-valuemin="0"
          :aria-valuemax="tasks.total"
        >
          <span
            v-for="section in sections"
            :key="section.index"
            class="min-w-[2px] flex-1 overflow-hidden rounded-[2px]"
            :class="{ done: 'bg-done', current: 'bg-progress', left: 'bg-track' }[section.state]"
            :title="section.title"
          >
            <span v-if="section.state === 'left'" class="block h-full bg-progress" :style="{ width: section.filled }" />
          </span>
        </div>

        <div class="relative min-h-0 flex flex-1 flex-col [&:has(>:focus-visible)]:outline-solid [&:has(>:focus-visible)]:outline-2 [&:has(>:focus-visible)]:outline-accent-bright [&:has(>:focus-visible)]:outline-offset-[-2px]">
          <div
            ref="list"
            class="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none] focus-visible:outline-none"
            :class="moreBelow ? BOTTOM_FADE : ''"
            role="group"
            aria-labelledby="progress-heading"
            :tabindex="overflows ? 0 : undefined"
            @scroll="measureFade"
          >
            <div ref="listContent">
              <button
                v-if="done.length"
                type="button"
                class="w-full flex items-center gap-[11px] rounded px-[10px] py-[7px] text-left text-text-2 kbd-focus hover:bg-aside-hover focus-visible:outline-offset-[-2px]"
                :aria-expanded="showsDone"
                @click="showsDone = !showsDone"
              >
                <span class="grid h-[16px] w-[16px] shrink-0 place-items-center rounded-full bg-done text-step-tick" aria-hidden="true">
                  <span class="i-lucide-check h-[10px] w-[10px]" />
                </span>
                {{ current ? '' : 'All ' }}{{ `${done.length} ${noun(done.length)}` }} done
                <span
                  class="i-lucide-chevron-right ml-auto h-[13px] w-[13px] shrink-0 text-text-3 transition-transform duration-150 ease-[var(--sr-ease-out)] motion-reduce:transition-none"
                  :class="showsDone ? 'rotate-90' : ''"
                  aria-hidden="true"
                />
              </button>

              <ol>
                <li
                  v-for="section in listed"
                  :key="section.index"
                  class="flex items-start gap-[11px] px-[10px] py-[7px] leading-[1.45]"
                  :class="{ done: 'text-text-3', current: 'text-text font-semibold', left: 'text-text-2' }[section.state]"
                  :aria-current="section.state === 'current' ? 'step' : undefined"
                >
                  <span
                    class="mt-[2px] grid h-[16px] w-[16px] shrink-0 place-items-center rounded-full"
                    :class="{
                      done: 'bg-done text-step-tick',
                      current: 'shadow-[inset_0_0_0_2px_var(--sr-progress)]',
                      left: 'shadow-[inset_0_0_0_1.5px_var(--sr-step-ring)]',
                    }[section.state]"
                    aria-hidden="true"
                  >
                    <span v-if="section.state === 'done'" class="i-lucide-check h-[10px] w-[10px]" />
                    <span v-else-if="section.state === 'current'" class="h-[6px] w-[6px] rounded-full bg-progress" />
                  </span>
                  <span class="min-w-0 flex-1 [overflow-wrap:anywhere]">{{ section.title }}</span>
                </li>
              </ol>
            </div>
          </div>
        </div>
      </template>
    </section>

    <GitSection
      v-if="projects.currentPath"
      :key="projects.currentPath"
      :path="projects.currentPath"
    />
  </aside>
</template>
