<script setup lang="ts">
import type { ChangeSummary, ParkedSummary } from '../api'
import { computed, onUnmounted, ref } from 'vue'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
import { useNow } from '../utils/now'
import { parkUnavailableCopy } from '../utils/park-copy'
import { formatAbsoluteTime, formatRelativeTime } from '../utils/time'
import CopyNameButton from './CopyNameButton.vue'
import ListRow from './ListRow.vue'
import StatusIcon from './StatusIcon.vue'

const props = defineProps<{ change: ChangeSummary | ParkedSummary }>()

const emit = defineEmits<{
  /** 位移超過門檻、正式進入拖曳：清單據此標示目的地群組 */
  dragStart: [payload: { name: string, from: 'active' | 'parked' }]
  /** 放手（座標）或中斷（null）；清單判定落點並決定是否觸發搬移 */
  dragEnd: [payload: { x: number, y: number } | null]
}>()

const changes = useChangesStore()
const detail = useDetailStore()

/** active 與 parked 共用同一個元件：`parkedAt` 的有無就是判別式（active 卡沒有這個欄位） */
const parked = computed(() => 'parkedAt' in props.change ? props.change : null)

const hasTasks = computed(() => props.change.totalTasks > 0)
const isComplete = computed(() => props.change.status === 'complete')

/** active 卡＝最後修改時間；parked 卡＝停放時點，且可能不明 */
const timestamp = computed(() => parked.value ? parked.value.parkedAt : (props.change as ChangeSummary).lastModified)
const now = useNow()
const timeLabel = computed(() => {
  if (!parked.value)
    return formatRelativeTime(timestamp.value as number, now.value)
  return timestamp.value === null ? 'parked · time unknown' : `parked ${formatRelativeTime(timestamp.value, now.value)}`
})

const pending = computed(() => changes.parkPending === props.change.name)
const waitingFor = computed(() => pending.value ? null : changes.parkPending)
// park 只有在專案有正常 .git 目錄時才成立；restore 是既有 parked 項目，搬移進行中以外永遠可做
const disabled = computed(() => changes.parkPending !== null || (!parked.value && !changes.parkAvailable))
const actionTitle = computed(() => {
  if (waitingFor.value)
    return `Wait until ${waitingFor.value} has finished moving`
  if (parked.value)
    return 'Restore to openspec/changes'
  if (changes.parkAvailable)
    return 'Park this change'
  return parkUnavailableCopy(changes.parkReason)
})

const opened = computed(() => detail.changeName === props.change.name && detail.isParked === (parked.value !== null))
const current = computed(() => opened.value
  || (detail.changeName === props.change.name && changes.moving?.name === props.change.name))
const draggable = computed(() => changes.parkAvailable && changes.parkPending === null)

/**
 * 拖曳＝狀態切換。自製 Pointer Events：
 * 目的地只有一個群組、群組內不重排，需要的只是「跟著指標走」，不值得引入拖曳庫。
 * 5px 門檻把「點開詳情」與「拖去對面」分流——清單的一筆是大目標，容得下略大的門檻。
 */
const DRAG_THRESHOLD_PX = 5
/** 返回原位比進場動畫長，讓「沒去成」看得見 */
const RETURN_MS = 250

/** 指標按下的起點；null＝這次互動不具拖曳資格（右鍵、按在動作按鈕上、park 不可用、有一筆正在搬移） */
const origin = ref<{ id: number, x: number, y: number } | null>(null)
const dragging = ref(false)
const returning = ref(false)
const offset = ref({ x: 0, y: 0 })
/** 拖曳啟動當下量到的高度：這一筆脫離文件流後由凹槽頂著，下方各筆才不會跳 */
const frozenHeight = ref(0)
/** 拖曳過的那次互動不得開詳情——click 在 pointerup 之後才來 */
const swallowClick = ref(false)
const group = computed<'active' | 'parked'>(() => parked.value ? 'parked' : 'active')
/** 拖曳中或正在飛回去：兩種都脫離文件流、原位留凹槽 */
const floating = computed(() => dragging.value || returning.value)

let returnTimer: ReturnType<typeof setTimeout> | undefined

function onButton(event: Event): boolean {
  return (event.target as HTMLElement).closest('button') !== null
}

function onPointerDown(event: PointerEvent): void {
  // 上一趟拖曳若在這一筆外放手，click 不會補來；不在這裡歸零，那面旗子會吃掉下一次真正的點擊
  swallowClick.value = false
  // park 不可用時整個拖曳關閉；動作按鈕自己就是等價操作，按著不該拖
  if (event.button !== 0 || !draggable.value)
    return
  if (onButton(event))
    return

  origin.value = { id: event.pointerId, x: event.clientX, y: event.clientY }
  // capture 保證指標移出視窗後續事件仍送到這裡，省掉自行綁 window 監聽與清理
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent): void {
  const start = origin.value
  if (!start || start.id !== event.pointerId)
    return

  const dx = event.clientX - start.x
  const dy = event.clientY - start.y
  if (!dragging.value) {
    if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX)
      return
    // 量在這一筆還在文件流裡的最後一刻
    frozenHeight.value = (event.currentTarget as HTMLElement).getBoundingClientRect().height
    clearReturn()
    dragging.value = true
    emit('dragStart', { name: props.change.name, from: group.value })
  }
  offset.value = { x: dx, y: dy }
}

function onPointerUp(event: PointerEvent): void {
  const start = origin.value
  if (!start || start.id !== event.pointerId)
    return

  origin.value = null
  ;(event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId)
  if (!dragging.value)
    return // 門檻內放開＝點擊，交給既有的 open()

  swallowClick.value = true
  dragging.value = false
  emit('dragEnd', { x: event.clientX, y: event.clientY })

  // 落點被接受的唯一憑據：清單已把這一筆交給 store 的樂觀搬移。此時它即將重新
  // 渲染於目的地群組，飛回原位只會多出一段看不到的動畫
  if (changes.parkPending === props.change.name) {
    offset.value = { x: 0, y: 0 }
    return
  }
  playReturn()
}

/** 指標被系統收走（視窗失焦、觸控被捲動接管）＝取消，比照同群組內放手 */
function onPointerCancel(event: PointerEvent): void {
  if (!origin.value || origin.value.id !== event.pointerId)
    return

  origin.value = null
  if (!dragging.value)
    return

  swallowClick.value = true
  dragging.value = false
  emit('dragEnd', null)
  playReturn()
}

function playReturn(): void {
  returning.value = true
  offset.value = { x: 0, y: 0 }
  // 用計時器而非 transitionend：reduced motion 下沒有補間，事件永遠不會來
  returnTimer = setTimeout(clearReturn, RETURN_MS)
}

function clearReturn(): void {
  clearTimeout(returnTimer)
  returning.value = false
}

// 拖曳中的那一筆被 watcher 重載移除（外部剛好刪了這個 change）：清單的目的地標示得跟著收掉
onUnmounted(() => {
  clearTimeout(returnTimer)
  if (dragging.value)
    emit('dragEnd', null)
})

function onClickCapture(event: MouseEvent): void {
  if (!swallowClick.value || onButton(event))
    return
  swallowClick.value = false
  event.stopPropagation()
}

// 點目前這一筆＝收合，點其他筆＝面板原地換內容（不收合再重開）
function open(): void {
  if (opened.value)
    detail.close()
  else
    detail.show(props.change.name, parked.value !== null)
}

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
  <!-- 外層是這一筆的版位：拖曳期間它脫離文件流，這層留在原地變成凹槽（bg-bg 比面板深，讀起來是
       挖穿面板），高度釘在拖起前量到的實測值，位置整段拖曳不動 -->
  <div
    class="relative"
    :class="floating ? 'z-10 border border-line rounded-row border-dashed bg-bg' : ''"
    :style="floating ? { height: `${frozenHeight}px` } : undefined"
  >
    <!-- cursor 走 grab 而非 pointer：拖曳是這裡唯一「指標形狀才講得出來」的能力。
         拿起後由 .card-dragging 接手 grabbing -->
    <ListRow
      :class="[
        draggable ? 'cursor-grab' : '',
        floating ? 'absolute inset-x-0 top-0 select-none card-dragging' : '',
        floating && !current ? 'bg-row-hover' : '',
        returning ? 'card-returning' : '',
      ]"
      :style="floating ? { translate: `${offset.x}px ${offset.y}px` } : undefined"
      :name="change.name"
      :current="current"
      :muted="parked !== null"
      :summary="change.summary"
      :actions-pinned="pending"
      @toggle="open()"
      @click.capture="onClickCapture"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
    >
      <template #icon>
        <StatusIcon :kind="group" :completed="change.completedTasks" :total="change.totalTasks" />
      </template>

      <template #actions>
        <CopyNameButton :name="change.name" class="icon-btn-row" />
        <!-- 禁用走 aria-disabled 而非 disabled 屬性：原生 disabled 收不到 hover，
             「為什麼不能按」的 tooltip 就永遠沒機會出現 -->
        <button
          type="button"
          class="icon-btn icon-btn-row"
          :class="[
            disabled ? 'cursor-not-allowed text-text-3 hover:bg-control hover:text-text-3 active:bg-control' : '',
            disabled && !pending ? 'opacity-55' : '',
          ]"
          :aria-disabled="disabled"
          :aria-label="actionTitle"
          :title="actionTitle"
          @click="runAction()"
        >
          <span
            class="h-4 w-4"
            :class="pending
              ? 'i-lucide-loader-circle animate-spin'
              : (parked ? 'i-lucide-play' : 'i-lucide-pause')"
            aria-hidden="true"
          />
        </button>
      </template>

      <template #number>
        <span :class="hasTasks && isComplete && !parked ? 'text-done' : 'text-text-2'">
          {{ hasTasks ? `${change.completedTasks}/${change.totalTasks}` : 'No tasks' }}
        </span>
      </template>

      <template #time>
        <time
          :datetime="typeof timestamp === 'number' ? new Date(timestamp).toISOString() : undefined"
          :title="typeof timestamp === 'number' ? formatAbsoluteTime(timestamp) : undefined"
        >
          {{ timeLabel }}
        </time>
      </template>
    </ListRow>
  </div>
</template>
