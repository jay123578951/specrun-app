<script setup lang="ts">
import type { ChangeSummary, ParkedSummary } from '../api'
import type { GitOpenArchive } from '../api/git/types'
import type { OpenArchiveSummary } from '../stores/changes'
import { computed, nextTick, onMounted, onUnmounted, ref, useId, useTemplateRef, watch } from 'vue'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
import { useGitStore } from '../stores/git'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { changeStatusLabel, isParked } from '../utils/change-status'
import { useNow } from '../utils/now'
import { splitName } from '../utils/split-name'
import { describeTime } from '../utils/time'
import ParkButton from './ParkButton.vue'
import StatusIcon from './StatusIcon.vue'

const OPEN_DELAY_MS = 120
const CLOSE_DELAY_MS = 200
const ICON_LIMIT = 5
const MENU_MOTION = {
  'enter-active-class': '[transition-property:opacity,translate] duration-240 ease-[ease] sr-motion starting:opacity-0 starting:[translate:0_-8px]',
  'leave-active-class': 'pointer-events-none [transition-property:opacity,translate] duration-150 ease-[ease] sr-motion',
  'leave-to-class': 'opacity-0 -translate-y-[8px]',
} as const

const changes = useChangesStore()
const detail = useDetailStore()
const git = useGitStore()
const projects = useProjectsStore()
const settings = useSettingsStore()
const now = useNow()

const menuId = useId()
const root = useTemplateRef<HTMLElement>('root')
const trigger = useTemplateRef<HTMLElement>('trigger')
const menu = useTemplateRef<HTMLElement>('menu')

const current = computed(() => detail.currentChange)
const shown = computed(() => detail.currentArchived ?? current.value)
const parked = computed(() => current.value ? isParked(current.value) : detail.isParked)
const archived = computed(() => detail.source === 'archived')
const kind = computed(() => archived.value ? 'unpushed' : parked.value ? 'parked' : 'active')
const name = computed(() => splitName(detail.changeName ?? ''))

const unlisted = computed(() => {
  const item = detail.currentArchived
  if (!item || changes.archived.some(each => each.dir === item.dir))
    return null
  const result = git.stateOf(projects.currentPath)
  const open = result?.kind === 'ready' ? result.state.openArchives : null
  return { item, stage: open?.find(each => each.dir === item.dir)?.stage ?? item.stage }
})
const archivedCount = computed(() => changes.archived.length + (unlisted.value ? 1 : 0))

const switchable = computed(() => detail.entryCount > 1)
const showsIcons = computed(() => changes.activeCount > 1)
const otherGroup = computed(() => {
  const onlyActive = changes.activeCount === 1 ? changes.visibleChanges[0]!.name : null
  if (onlyActive !== null && (parked.value || archived.value || onlyActive !== detail.changeName))
    return '1 active'
  if (archivedCount.value > (archived.value ? 1 : 0))
    return `${archivedCount.value} archived`
  return `${changes.parkedCount} parked`
})

const openedBy = ref<'hover' | 'click' | null>(null)
const menuMaxHeight = ref<string>()
let timer: ReturnType<typeof setTimeout> | undefined

const groups = computed(() => [
  { title: 'Active', rows: changes.visibleChanges.map(toRow) },
  { title: 'Archived, not committed', rows: archivedRows('uncommitted') },
  { title: 'Archived, not pushed', rows: archivedRows('unpushed') },
  { title: 'Parked', rows: changes.visibleParked.map(toRow) },
].filter(group => group.rows.length > 0))

function toRow(change: ChangeSummary | ParkedSummary) {
  const moving = changes.parkPending === change.name
  const stopped = isParked(change)
  return {
    ...baseRow(change, stopped ? change.parkedAt : change.lastModified),
    key: change.name,
    movable: change,
    selected: change === current.value,
    kind: stopped ? 'parked' as const : 'active' as const,
    status: stopped ? null : changeStatusLabel(change),
    section: stopped && !moving ? change.currentSection : detail.cachedSection(change.name),
    done: !stopped && isDone(change),
    moving,
    show: () => detail.show(change.name, stopped),
  }
}

function archivedRows(stage: GitOpenArchive['stage']) {
  const listed = changes.archived.filter(item => item.stage === stage)
  const rows = unlisted.value?.stage === stage ? [unlisted.value.item, ...listed] : listed
  return rows.map(toArchivedRow)
}

function toArchivedRow(item: OpenArchiveSummary) {
  return {
    ...baseRow(item, item.lastModified ?? null),
    key: item.dir,
    movable: null,
    selected: item.dir === detail.archiveDir,
    kind: 'unpushed' as const,
    status: null,
    section: null,
    done: isDone(item),
    moving: false,
    show: () => detail.showArchived(item),
  }
}

function baseRow(change: ChangeSummary | ParkedSummary | OpenArchiveSummary, at: number | null) {
  return { change, name: splitName(change.name), time: describeTime(at, now.value) }
}

function isDone({ completedTasks, totalTasks }: { completedTasks: number, totalTasks: number }): boolean {
  return totalTasks > 0 && completedTasks >= totalTasks
}

function open(by: 'hover' | 'click'): void {
  if (openedBy.value === null) {
    const { bottom } = root.value!.getBoundingClientRect()
    menuMaxHeight.value = `calc(100vh - ${bottom + 22}px)`
    void detail.refreshOutdated()
  }
  openedBy.value = by
}

function close(): void {
  clearTimeout(timer)
  openedBy.value = null
}

function onPointerEnter(event: PointerEvent): void {
  clearTimeout(timer)
  if (event.pointerType === 'mouse' && switchable.value && openedBy.value === null)
    timer = setTimeout(open, OPEN_DELAY_MS, 'hover')
}

function onPointerLeave(): void {
  clearTimeout(timer)
  if (openedBy.value === 'hover')
    timer = setTimeout(close, CLOSE_DELAY_MS)
}

function pin(): void {
  clearTimeout(timer)
  open('click')
}

function toggle(): void {
  if (openedBy.value === 'click')
    close()
  else
    pin()
}

function choose(row: ReturnType<typeof toRow> | ReturnType<typeof toArchivedRow>): void {
  if (menu.value?.contains(document.activeElement))
    trigger.value?.focus()
  close()
  if (!row.selected)
    void row.show()
}

function onPointerDown(event: PointerEvent): void {
  if (openedBy.value !== null && !root.value?.contains(event.target as Node))
    close()
}

function onKeydown(event: KeyboardEvent): void {
  if (openedBy.value === null || settings.isOpen)
    return
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.stopPropagation()
    return
  }
  if (event.key !== 'Escape')
    return
  event.preventDefault()
  event.stopPropagation()
  close()
  trigger.value?.focus()
}

watch(switchable, (can) => {
  if (!can)
    close()
})

watch(groups, async () => {
  const held = document.activeElement
  if (!(held instanceof HTMLElement) || !menu.value?.contains(held) || !held.dataset.park)
    return
  const { park, group } = held.dataset
  await nextTick()
  if (document.activeElement !== document.body || !menu.value)
    return
  const same = [...menu.value.querySelectorAll<HTMLElement>('[data-park]')].filter(button => button.dataset.park === park)
  const next = same.find(button => button.dataset.group === group) ?? same[0]
  next?.focus()
})

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown)
  document.addEventListener('keydown', onKeydown)
})

onUnmounted(() => {
  clearTimeout(timer)
  document.removeEventListener('pointerdown', onPointerDown)
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div ref="root" class="relative" @pointerenter="onPointerEnter" @pointerleave="onPointerLeave">
    <h2>
      <component
        :is="switchable ? 'button' : 'div'"
        ref="trigger"
        class="h-[36px] max-w-full flex items-center gap-[8px] rounded-row pl-[10px] pr-[6px] text-ui-dialog text-text leading-[1.6]"
        :class="switchable ? ['hover:bg-control active:bg-control-hover kbd-focus', openedBy ? 'bg-control' : ''] : ''"
        :type="switchable ? 'button' : undefined"
        :aria-expanded="switchable ? openedBy !== null : undefined"
        :aria-controls="switchable ? menuId : undefined"
        @click="switchable && toggle()"
      >
        <StatusIcon
          v-if="shown && (kind !== 'active' || !showsIcons)"
          class="mr-[2px]"
          :kind="kind"
          :completed="shown.completedTasks"
          :total="shown.totalTasks"
        />
        <span class="flex font-medium" :title="openedBy ? undefined : detail.changeName ?? undefined">
          <span
            class="line-clamp-1 break-all text-left"
            :class="name.head.length > 12 ? (name.tail ? 'min-w-[54px]' : 'min-w-[90px]') : 'shrink-0'"
          >{{ name.head }}</span>
          <span v-if="name.tail" class="shrink-0 whitespace-nowrap">{{ name.tail }}</span>
        </span>
        <span v-if="parked || archived" class="shrink-0 text-ui-note text-text-3">{{ parked ? 'Parked' : 'Archived' }}</span>
        <span
          v-if="switchable"
          class="h-[26px] inline-flex shrink-0 items-center gap-[5px] whitespace-nowrap rounded-full bg-control-hover pl-[9px] pr-[7px] text-ui-sm text-text font-medium shadow-[var(--sr-shadow-switch)] tabular-nums"
        >
          <template v-if="showsIcons">
            <StatusIcon
              v-for="change in changes.visibleChanges.slice(0, ICON_LIMIT)"
              :key="change.name"
              class="h-[14px] w-[14px]"
              :completed="change.completedTasks"
              :total="change.totalTasks"
            />
            <span class="ml-[2px]">{{ changes.activeCount }}<span class="sr-only"> active</span></span>
          </template>
          <span v-else class="ml-[2px]">{{ otherGroup }}</span>
          <span class="i-lucide-chevron-down h-[14px] w-[14px] text-text-2 -ml-[1px]" aria-hidden="true" />
        </span>
      </component>
    </h2>

    <Transition v-bind="MENU_MOTION">
      <div
        v-if="openedBy"
        :id="menuId"
        ref="menu"
        class="absolute left-0 top-[calc(100%+6px)] z-popover w-[min(560px,62vw)] rounded-modal bg-menu shadow-[var(--sr-shadow-menu)] before:absolute before:inset-x-0 before:h-[8px] before:content-[''] before:-top-[8px]"
        role="group"
        aria-label="Switch change"
      >
        <div class="overflow-y-auto p-[6px]" :style="{ maxHeight: menuMaxHeight }">
          <div v-for="(group, index) in groups" :key="group.title" role="group" :aria-labelledby="`${menuId}-group-${index}`">
            <h2 :id="`${menuId}-group-${index}`" class="px-[10px] pb-[5px] pt-[8px] text-ui-menu text-text-3">
              {{ group.title }}
            </h2>
            <div v-for="row in group.rows" :key="row.key" class="group relative">
              <button
                type="button"
                class="w-full flex items-start gap-[11px] rounded-row px-[10px] py-[9px] text-left text-ui-side text-text kbd-focus"
                :class="row.selected ? 'bg-selected' : 'hover:bg-menu-hover'"
                :aria-current="row.selected ? 'true' : undefined"
                @click="choose(row)"
              >
                <StatusIcon
                  class="mt-[3px]"
                  :kind="row.kind"
                  :completed="row.change.completedTasks"
                  :total="row.change.totalTasks"
                />
                <span class="min-w-0 flex-1">
                  <span class="flex whitespace-nowrap font-medium" :class="row.kind === 'parked' ? 'text-text-2' : ''" :title="row.change.name">
                    <span class="truncate">{{ row.name.head }}</span>
                    <span v-if="row.name.tail" class="shrink-0">{{ row.name.tail }}</span>
                  </span>
                  <span v-if="row.status || row.section" class="flex gap-[12px] whitespace-nowrap text-ui-sm text-text-3 leading-[1.45]">
                    <span v-if="row.status" class="shrink-0">{{ row.status }}</span>
                    <span v-if="row.section" class="truncate text-text-2">{{ row.section }}</span>
                  </span>
                </span>
                <span class="shrink-0 text-ui-sm tabular-nums" :class="row.done ? 'text-done' : 'text-text-3'">
                  {{ row.change.totalTasks ? `${row.change.completedTasks}/${row.change.totalTasks}` : 'No tasks' }}
                </span>
                <time
                  class="min-w-[56px] shrink-0 text-right text-ui-sm text-text-3 tabular-nums"
                  :class="row.moving ? 'invisible' : row.movable ? 'group-focus-within:invisible group-hover:invisible' : ''"
                  :datetime="row.time.iso"
                >{{ row.time.label }}</time>
              </button>
              <span
                v-if="row.movable"
                class="absolute right-[9px] top-1/2 -translate-y-1/2"
                :class="row.moving ? '' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'"
              >
                <ParkButton
                  :change="row.movable"
                  class="icon-btn-menu"
                  :data-park="row.change.name"
                  :data-group="group.title"
                  @click="pin()"
                />
              </span>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>
