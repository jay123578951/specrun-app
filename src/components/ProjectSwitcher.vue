<script setup lang="ts">
import type { ProjectEntry } from '../api'
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { FAILURE_TITLES, useGitStore } from '../stores/git'
import { useProjectsStore } from '../stores/projects'
import { useViewStore } from '../stores/view'
import PageNav from './PageNav.vue'
import StatusIcon from './StatusIcon.vue'

/**
 * 側欄的專案清單：全展開直接點擊切換、hover ✕ 移除、
 * 貼在側欄底部的「＋ Add project」。清單超過門檻才折疊，current 永遠可見。
 */

/** 超過這個數量才折疊；side bar 高度容得下的量，數字純憑手感 */
const COLLAPSE_THRESHOLD = 12

const projects = useProjectsStore()
const view = useViewStore()
const git = useGitStore()

const showAll = ref(false)
/** 正在確認移除的專案路徑；同時只會有一個 */
const confirming = ref<string | null>(null)

const visible = computed<ProjectEntry[]>(() => {
  const all = projects.projects
  if (showAll.value || all.length <= COLLAPSE_THRESHOLD)
    return all

  const head = all.slice(0, COLLAPSE_THRESHOLD)
  if (head.some(each => each.current))
    return head

  // current 被折在門檻外時擠掉最後一項——切換入口不能是「先展開才找得到」
  const current = all.find(each => each.current)
  return current ? [...head.slice(0, COLLAPSE_THRESHOLD - 1), current] : head
})

const collapsible = computed(() => projects.projects.length > COLLAPSE_THRESHOLD)

const DRAG_THRESHOLD_PX = 5

const listRef = ref<HTMLElement | null>(null)

const scrollerRef = ref<HTMLElement | null>(null)
const contentRef = ref<HTMLElement | null>(null)
const moreBelow = ref(false)
let resizeObserver: ResizeObserver | undefined

function measureFade(): void {
  const el = scrollerRef.value
  moreBelow.value = !!el && el.scrollHeight - el.clientHeight - el.scrollTop > 1
}

onMounted(() => {
  measureFade()
  // jsdom 沒有 ResizeObserver
  if (typeof ResizeObserver === 'undefined')
    return
  resizeObserver = new ResizeObserver(measureFade)
  resizeObserver.observe(scrollerRef.value!)
  resizeObserver.observe(contentRef.value!)
})

onUnmounted(() => resizeObserver?.disconnect())

const sortablePaths = computed(() => projects.projects.filter(each => !each.temporary).map(each => each.path))

const canReorder = computed(() => !projects.busy && (showAll.value || !collapsible.value))

function badgeOf(project: ProjectEntry): ProjectEntry['badge'] {
  return !project.current && project.badge?.length ? project.badge : null
}

function failureTitle(project: ProjectEntry): string | null {
  const failure = project.current ? null : git.shownFailureOf(project.path)
  return failure && FAILURE_TITLES[failure.action]
}

function countLabel(badge: NonNullable<ProjectEntry['badge']>): string {
  return `${badge.length} active ${badge.length === 1 ? 'change' : 'changes'}`
}

function rowTitle(project: ProjectEntry): string {
  const lines = [project.path]
  const badge = badgeOf(project)
  if (badge)
    lines.push(countLabel(badge))
  if (canReorder.value && !project.temporary)
    lines.push('Alt+↑ / Alt+↓ to reorder')
  return lines.join('\n')
}

function moveTo(path: string, toIndex: number): void {
  const next = sortablePaths.value.filter(each => each !== path)
  next.splice(toIndex, 0, path)
  if (next.every((each, index) => each === sortablePaths.value[index]))
    return
  void projects.reorder(next)
}

function onProjectKeydown(event: KeyboardEvent, project: ProjectEntry): void {
  if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown'))
    return

  event.preventDefault()
  const from = sortablePaths.value.indexOf(project.path)
  if (!canReorder.value || from === -1)
    return

  const to = from + (event.key === 'ArrowUp' ? -1 : 1)
  if (to < 0 || to >= sortablePaths.value.length)
    return

  moveTo(project.path, to)
  // Vue 搬移有 key 的 DOM 節點時，瀏覽器可能讓 focus 掉到 body
  void nextTick(() => {
    const buttons = listRef.value?.querySelectorAll<HTMLElement>('button[data-project-path]') ?? []
    Array.from(buttons).find(each => each.dataset.projectPath === project.path)?.focus()
  })
}

interface DragRow { path: string, top: number, height: number }
interface DragState {
  pointerId: number
  startY: number
  active: boolean
  path: string
  rows: DragRow[]
  from: number
  offset: number
  to: number
  step: number
}

const drag = ref<DragState | null>(null)
const dragging = computed(() => drag.value?.active === true)
let swallowClick = false

function onItemPointerDown(event: PointerEvent, project: ProjectEntry): void {
  swallowClick = false
  if (event.button !== 0 || !canReorder.value || project.temporary || confirming.value === project.path)
    return
  if ((event.target as HTMLElement).closest('[data-remove], [data-pages]'))
    return

  drag.value = { pointerId: event.pointerId, startY: event.clientY, active: false, path: project.path, rows: [], from: -1, offset: 0, to: -1, step: 0 }
}

function measureRows(state: DragState): void {
  const items = Array.from(listRef.value?.querySelectorAll<HTMLElement>('li[data-project-path]') ?? [])
  state.rows = items
    .filter(each => sortablePaths.value.includes(each.dataset.projectPath ?? ''))
    .map((each) => {
      const rect = each.getBoundingClientRect()
      return { path: each.dataset.projectPath!, top: rect.top, height: rect.height }
    })
  state.from = state.rows.findIndex(each => each.path === state.path)
  const gap = state.rows.length > 1 ? state.rows[1].top - (state.rows[0].top + state.rows[0].height) : 0
  state.step = (state.rows[state.from]?.height ?? 0) + gap
  state.to = state.from
}

function rowOf(path: string): HTMLElement | undefined {
  const items = listRef.value?.querySelectorAll<HTMLElement>('li[data-project-path]') ?? []
  return Array.from(items).find(each => each.dataset.projectPath === path)
}

function onListPointerMove(event: PointerEvent): void {
  const state = drag.value
  if (!state || state.pointerId !== event.pointerId)
    return

  const dy = event.clientY - state.startY
  if (!state.active) {
    if (Math.abs(dy) < DRAG_THRESHOLD_PX)
      return
    measureRows(state)
    if (state.from === -1) {
      drag.value = null
      return
    }
    state.active = true
    // capture 讓指標移出列之後事件仍送到這裡；門檻內不 capture，click 才會送到按鈕
    rowOf(state.path)?.setPointerCapture?.(event.pointerId)
  }

  const self = state.rows[state.from]
  const first = state.rows[0]
  const last = state.rows[state.rows.length - 1]
  state.offset = Math.min(Math.max(dy, first.top - self.top), last.top + last.height - self.top - self.height)

  const top = self.top + state.offset
  const bottom = top + self.height
  const center = top + self.height / 2
  state.to = state.rows.filter((each, index) => {
    const mid = each.top + each.height / 2
    return index < state.from
      ? mid < center && each.top < top
      : index > state.from && (mid <= center || each.top + each.height <= bottom)
  }).length
}

function onListPointerUp(event: PointerEvent): void {
  const state = drag.value
  if (!state || state.pointerId !== event.pointerId)
    return

  drag.value = null
  rowOf(state.path)?.releasePointerCapture?.(event.pointerId)
  if (!state.active)
    return

  swallowClick = true
  moveTo(state.path, state.to)
}

function onListPointerCancel(event: PointerEvent): void {
  if (drag.value?.pointerId !== event.pointerId)
    return

  if (drag.value.active)
    swallowClick = true
  drag.value = null
}

function onListPointerLeave(): void {
  if (drag.value && !drag.value.active)
    drag.value = null
}

function onItemClickCapture(event: MouseEvent): void {
  if (!swallowClick)
    return
  swallowClick = false
  event.stopPropagation()
}

function rowStyle(path: string): { transform: string } | undefined {
  const state = drag.value
  if (!state?.active)
    return undefined

  const index = state.rows.findIndex(each => each.path === path)
  if (index === -1)
    return undefined
  if (index === state.from)
    return { transform: `translateY(${state.offset}px)` }
  if (index > state.from && index <= state.to)
    return { transform: `translateY(${-state.step}px)` }
  if (index < state.from && index >= state.to)
    return { transform: `translateY(${state.step}px)` }
  return undefined
}

/** 開 dialog 前先收掉開著的移除確認；分流與提示全在 store */
function startAdd(): void {
  confirming.value = null
  void projects.startAdd()
}

/**
 * 點專案項＝進入該專案的 Changes 主頁。換頁與換專案是
 * 兩件獨立的事：點目前專案時 `switchTo` 會早退，但頁還是要回主頁；已在主頁時兩者
 * 都不作用，所以「已在主頁點目前專案」自然是無反應。
 */
function openProject(project: ProjectEntry): void {
  if (switchBlocked(project))
    return
  view.show('changes')
  void projects.switchTo(project.path)
}

function switchBlocked(project: ProjectEntry): boolean {
  return projects.busy && !project.current
}

async function confirmRemove(path: string): Promise<void> {
  confirming.value = null
  await projects.remove(path)
}
</script>

<template>
  <div class="min-h-0 flex flex-1 flex-col">
    <p
      class="shrink-0 px-[20px] pb-[8px] text-ui-menu text-side-quiet font-medium leading-[1.5]"
      :class="projects.hasProject ? 'pt-[26px]' : 'pt-[8px]'"
    >
      Projects
    </p>

    <!-- 清單長到擠壓側欄其他段時自己捲，不把 Add project／Settings 推出畫面 -->
    <nav
      ref="scrollerRef"
      class="-mt-[4px] min-h-0 scroll-pb-[40px] scroll-pt-[4px] overflow-y-auto px-[10px] pb-[8px] pt-[4px] [scrollbar-width:none]"
      :class="moreBelow ? '[-webkit-mask:linear-gradient(#000_calc(100%_-_40px),transparent)] [mask:linear-gradient(#000_calc(100%_-_40px),transparent)]' : ''"
      aria-label="Projects"
      @scroll="measureFade"
    >
      <div ref="contentRef">
        <!-- 空清單：側欄只留一句與底下的 Add 入口，主區負責完整引導 -->
        <p v-if="projects.loaded && !projects.projects.length" class="px-[10px] text-ui-sm text-text-3">
          No projects yet.
        </p>

        <ul
          ref="listRef"
          class="flex flex-col gap-[2px]"
          :class="dragging ? 'cursor-grabbing select-none' : ''"
          @pointermove="onListPointerMove"
          @pointerup="onListPointerUp"
          @pointercancel="onListPointerCancel"
          @pointerleave="onListPointerLeave"
        >
          <li
            v-for="project in visible"
            :key="project.path"
            class="relative"
            :class="dragging ? (drag?.path === project.path ? 'z-1' : 'reorder-shift') : ''"
            :style="rowStyle(project.path)"
            :data-project-path="project.path"
            @click.capture="onItemClickCapture"
            @pointerdown="onItemPointerDown($event, project)"
          >
            <!-- 移除確認就地取代該列：側欄 224px 放不下對話框，而且確認的對象就在這一行 -->
            <div
              v-if="confirming === project.path"
              class="border border-line rounded bg-panel px-2.5 py-2"
            >
              <p class="text-ui-sm text-text-2 text-pretty">
                Remove <span class="text-text font-medium">{{ project.name }}</span> from this list? Nothing on disk is deleted.
              </p>
              <div class="mt-2 flex gap-1.5">
                <button type="button" class="btn-sm btn-danger flex-1" @click="confirmRemove(project.path)">
                  Remove
                </button>
                <button type="button" class="btn-sm flex-1" @click="confirming = null">
                  Cancel
                </button>
              </div>
            </div>

            <div v-else class="group relative">
              <button
                type="button"
                class="side-action aria-disabled:cursor-not-allowed aria-disabled:opacity-55 aria-disabled:active:bg-side-hover"
                :class="project.current ? '!text-text font-semibold' : ''"
                :aria-current="project.current ? 'true' : undefined"
                :aria-disabled="switchBlocked(project) || undefined"
                :title="rowTitle(project)"
                :data-project-path="project.path"
                @click="openProject(project)"
                @keydown="onProjectKeydown($event, project)"
              >
                <span
                  data-side-icon
                  class="h-[16px] w-[16px] shrink-0"
                  :class="project.current ? 'i-lucide-folder-open' : 'i-lucide-folder'"
                  aria-hidden="true"
                />
                <span class="min-w-0 flex-1 truncate">{{ project.name }}</span>

                <span v-if="failureTitle(project)" class="flex shrink-0 text-error" :title="failureTitle(project)!" data-test="git-failure">
                  <span class="i-lucide-triangle-alert h-[16px] w-[16px]" aria-hidden="true" />
                  <span class="sr-only">{{ failureTitle(project) }}</span>
                </span>

                <!-- 暫時項（env／cwd 決定、未寫入設定）要看得出來，否則使用者會以為它已被記住。
                   與 badge 一起在 hover 時淡出，把右側讓給 ✕；拖曳中沒有 ✕，所以不淡出 -->
                <span
                  v-if="project.temporary"
                  class="shrink-0 text-ui-xs text-side-quiet font-normal group-hover:text-text-3 transition-opacity duration-150 ease-[var(--sr-ease-out)]"
                  :class="{ 'group-hover:opacity-0': !dragging }"
                  title="Not saved to your project list"
                >temp</span>

                <span
                  v-if="badgeOf(project)"
                  class="flex shrink-0 gap-[4px] transition-opacity duration-150 ease-[var(--sr-ease-out)]"
                  :class="{ 'group-hover:opacity-0': !dragging }"
                >
                  <StatusIcon
                    v-for="(change, index) in badgeOf(project)!.slice(0, 3)"
                    :key="index"
                    class="h-[15px] w-[15px]"
                    :completed="change.completedTasks"
                    :total="change.totalTasks"
                  />
                  <span class="sr-only">{{ countLabel(badgeOf(project)!) }}</span>
                </span>

                <!-- 右側空無一物的專案照樣要預留 ✕ 的位置，否則只有它的名稱會被 ✕ 蓋掉尾巴——
                   遮擋只該發生在本來就被 badge 佔走的那一格 -->
                <span v-if="!badgeOf(project) && !project.temporary" class="h-[20px] shrink-0" :class="failureTitle(project) ? 'w-[8px]' : 'w-[20px]'" aria-hidden="true" />
              </button>

              <!-- 移除入口：hover 時就地取代右側的 temp／badge。不外擴點擊面積、也不撐寬，整顆
                 落在 badge 原本佔的那一格內，長專案名不會因此被多遮一個字。right 是對齊
                 side-action 的水平 padding——badge 走 flex 流、✕ 走絕對定位，右緣要自己對上。
                 底色不透明是為了鍵盤 focus 這條路——那時列沒有 hover、下層 badge 還在，半透明
                 會疊字。移上去與按下只把中性灰底提亮、字轉亮：紅色留給確認框裡的移除鈕 -->
              <button
                v-if="!dragging"
                type="button"
                data-remove
                class="absolute right-[10px] top-1/2 h-[20px] w-[20px] flex items-center justify-center rounded bg-line text-text-2 opacity-0 transition-[opacity,color,background-color] duration-150 ease-[var(--sr-ease-out)] -translate-y-1/2 hover:bg-[color-mix(in_srgb,var(--sr-text)_15%,var(--sr-line))] hover:text-text active:bg-[color-mix(in_srgb,var(--sr-text)_25%,var(--sr-line))] group-hover:opacity-100 disabled:cursor-not-allowed focus-visible:opacity-100 kbd-focus"
                :disabled="projects.busy"
                :aria-label="`Remove ${project.name} from the list`"
                :title="`Remove ${project.name} from the list`"
                @click="confirming = project.path"
              >
                <span class="i-lucide-x h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <PageNav v-if="project.current" data-pages class="pb-[16px] pt-[3px]" :below-confirm="confirming === project.path" />
          </li>
        </ul>

        <button
          v-if="collapsible"
          type="button"
          class="mt-0.5 rounded py-1 pl-[38px] pr-[10px] text-ui-sm text-text-3 transition-colors duration-150 ease-[var(--sr-ease-out)] hover:text-text active:text-text-2 kbd-focus"
          @click="showAll = !showAll"
        >
          {{ showAll ? 'Show less' : `Show ${projects.projects.length - visible.length} more` }}
        </button>
      </div>
    </nav>

    <div class="mt-auto shrink-0 px-[12px] pb-[14px] pt-[12px]">
      <slot name="above-add" />
      <div class="flex items-center gap-[8px]">
        <button
          type="button"
          class="side-foot min-w-0 flex-1 gap-[8px] pl-[4px]"
          :disabled="projects.busy || projects.picking"
          @click="startAdd()"
        >
          <span class="h-[24px] w-[24px] flex shrink-0 items-center justify-center rounded-full bg-side-plus transition-colors duration-150 ease-[var(--sr-ease-out)] [button:enabled:hover>&]:bg-side-plus-hover" aria-hidden="true">
            <span class="i-lucide-plus h-[15px] w-[15px]" />
          </span>
          Add project
        </button>
        <slot name="beside-add" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.reorder-shift {
  transition: transform 150ms var(--sr-ease-in-out);
}

@media (prefers-reduced-motion: reduce) {
  .reorder-shift {
    transition: none;
  }
}
</style>
