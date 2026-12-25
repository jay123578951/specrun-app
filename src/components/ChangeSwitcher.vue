<script setup lang="ts">
import type { ChangeSummary, ParkedSummary } from '../api'
import { computed, nextTick, onMounted, onUnmounted, ref, useId, useTemplateRef, watch } from 'vue'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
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

const changes = useChangesStore()
const detail = useDetailStore()
const settings = useSettingsStore()
const now = useNow()

const menuId = useId()
const root = useTemplateRef<HTMLElement>('root')
const trigger = useTemplateRef<HTMLElement>('trigger')
const menu = useTemplateRef<HTMLElement>('menu')

const current = computed(() => detail.currentChange)
const parked = computed(() => current.value ? isParked(current.value) : detail.isParked)
const name = computed(() => splitName(detail.changeName ?? ''))
const switchable = computed(() => changes.activeCount + changes.parkedCount > 1)
const showsIcons = computed(() => changes.activeCount > 1)
const otherGroup = computed(() => parked.value && changes.activeCount ? `${changes.activeCount} active` : `${changes.parkedCount} parked`)

const openedBy = ref<'hover' | 'click' | null>(null)
const menuMaxHeight = ref<string>()
let timer: ReturnType<typeof setTimeout> | undefined

const groups = computed(() => [
  { title: 'Active', rows: changes.visibleChanges.map(toRow) },
  { title: 'Parked', rows: changes.visibleParked.map(toRow) },
].filter(group => group.rows.length > 0))

function toRow(change: ChangeSummary | ParkedSummary) {
  const moving = changes.parkPending === change.name
  const at = isParked(change) ? change.parkedAt : change.lastModified
  return {
    change,
    name: splitName(change.name),
    parked: isParked(change),
    status: isParked(change) ? null : changeStatusLabel(change),
    section: isParked(change) && !moving ? change.currentSection : detail.cachedSection(change.name),
    done: !isParked(change) && change.totalTasks > 0 && change.completedTasks >= change.totalTasks,
    moving,
    time: describeTime(at, now.value),
  }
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

function choose(change: ChangeSummary | ParkedSummary): void {
  if (menu.value?.contains(document.activeElement))
    trigger.value?.focus()
  close()
  if (change !== current.value)
    void detail.show(change.name, isParked(change))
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
        class="h-[36px] max-w-full flex items-center gap-[10px] rounded-row pl-[10px] pr-[6px] text-ui-dialog text-text leading-[1.6]"
        :class="switchable ? ['hover:bg-control active:bg-control-hover kbd-focus', openedBy ? 'bg-control' : ''] : ''"
        :type="switchable ? 'button' : undefined"
        :aria-expanded="switchable ? openedBy !== null : undefined"
        :aria-controls="switchable ? menuId : undefined"
        @click="switchable && toggle()"
      >
        <StatusIcon
          v-if="current && (parked || !showsIcons)"
          :kind="parked ? 'parked' : 'active'"
          :completed="current.completedTasks"
          :total="current.totalTasks"
        />
        <span class="flex font-medium" :title="detail.changeName ?? undefined">
          <span
            class="line-clamp-1 break-all text-left"
            :class="name.head.length > 12 ? (name.tail ? 'min-w-[54px]' : 'min-w-[90px]') : 'shrink-0'"
          >{{ name.head }}</span>
          <span v-if="name.tail" class="shrink-0 whitespace-nowrap">{{ name.tail }}</span>
        </span>
        <span
          v-if="parked"
          class="[--sr-control:var(--sr-control-tag)] h-[24px] shrink-0 rounded-full bg-control px-[10px] text-ui-menu text-text-2 leading-[24px]"
        >Parked</span>
        <span
          v-if="switchable"
          class="ml-[4px] h-[26px] inline-flex shrink-0 items-center gap-[5px] whitespace-nowrap rounded-full bg-control pl-[8px] pr-[7px] text-ui-sm text-text-2 font-medium tabular-nums"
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
          <span class="i-lucide-chevron-down h-[14px] w-[14px] text-text-3 -ml-[1px]" aria-hidden="true" />
        </span>
      </component>
    </h2>

    <div
      v-if="openedBy"
      :id="menuId"
      ref="menu"
      class="absolute left-0 top-[calc(100%+6px)] z-popover w-[min(560px,62vw)] origin-top-left rounded-modal bg-menu shadow-[var(--sr-shadow-menu)] transition-[opacity,scale] duration-160 ease-[var(--sr-ease-out)] sr-motion before:absolute before:inset-x-0 before:h-[8px] starting:scale-97 starting:opacity-0 before:content-[''] before:-top-[8px]"
      role="group"
      aria-label="Switch change"
    >
      <div class="overflow-y-auto p-[6px]" :style="{ maxHeight: menuMaxHeight }">
        <div v-for="group in groups" :key="group.title" role="group" :aria-labelledby="`${menuId}-${group.title}`">
          <h2 :id="`${menuId}-${group.title}`" class="px-[10px] pb-[5px] pt-[8px] text-ui-menu text-text-3">
            {{ group.title }}
          </h2>
          <div v-for="row in group.rows" :key="row.change.name" class="group relative">
            <button
              type="button"
              class="w-full flex items-start gap-[11px] rounded-row px-[10px] py-[9px] text-left text-ui-side text-text kbd-focus"
              :class="row.change === current ? 'bg-selected' : 'hover:bg-menu-hover'"
              :aria-current="row.change === current ? 'true' : undefined"
              @click="choose(row.change)"
            >
              <StatusIcon
                class="mt-[3px]"
                :kind="row.parked ? 'parked' : 'active'"
                :completed="row.change.completedTasks"
                :total="row.change.totalTasks"
              />
              <span class="min-w-0 flex-1">
                <span class="flex whitespace-nowrap font-medium" :class="row.parked ? 'text-text-2' : ''" :title="row.change.name">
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
                :class="row.moving ? 'invisible' : 'group-focus-within:invisible group-hover:invisible'"
                :datetime="row.time.iso"
              >{{ row.time.label }}</time>
            </button>
            <span
              class="absolute right-[9px] top-1/2 -translate-y-1/2"
              :class="row.moving ? '' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'"
            >
              <ParkButton
                :change="row.change"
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
  </div>
</template>
