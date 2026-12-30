<script setup lang="ts">
import type { AskRecord } from '../api/ask/types'
import type { TerminalId } from '../api/terminals'
import { computed, nextTick, onMounted, onUnmounted, ref, useId, useTemplateRef } from 'vue'
import { TERMINALS } from '../api/terminals'
import { useTerminalHandoffStore } from '../stores/terminal-handoff'

const props = defineProps<{ record: AskRecord, turnIndex: number }>()

const MENU_ITEM_PX = 34
const MENU_PADDING_PX = 12

const handoff = useTerminalHandoffStore()

const menuId = useId()
const split = useTemplateRef<HTMLElement>('split')
const arrow = useTemplateRef<HTMLElement>('arrow')
const menu = useTemplateRef<HTMLElement>('menu')
const menuOpen = ref(false)
const opensUp = ref(false)

const folder = computed(() => handoff.folderOf(props.record.turns[props.turnIndex]!))
const choices = computed(() => TERMINALS.filter(each => handoff.terminals?.includes(each.id)))
const hasMenu = computed(() => choices.value.length > 1)
const label = computed(() => handoff.terminals === null ? 'terminal' : TERMINALS.find(each => each.id === handoff.terminal)!.name)
const canOpen = computed(() => handoff.terminals !== null && handoff.opening === null && folder.value !== null)
const isOpening = computed(() => handoff.opening?.record === props.record.id && handoff.opening.turn === props.turnIndex)

function open(): void {
  if (!canOpen.value)
    return
  closeMenu()
  void handoff.open({ record: props.record.id, turn: props.turnIndex }, props.record.turns.slice(0, props.turnIndex + 1), folder.value!.path)
}

async function openMenu(): Promise<void> {
  if (handoff.opening)
    return
  void handoff.load()
  const button = arrow.value!.getBoundingClientRect()
  const region = arrow.value!.closest('[role="region"]')?.getBoundingClientRect()
  const below = (region?.bottom ?? window.innerHeight) - button.bottom
  const above = button.top - (region?.top ?? 0)
  opensUp.value = below < choices.value.length * MENU_ITEM_PX + MENU_PADDING_PX && above > below
  menuOpen.value = true
  await nextTick()
  menu.value?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true })
}

function closeMenu(): void {
  menuOpen.value = false
}

function toggleMenu(): void {
  if (menuOpen.value)
    closeMenu()
  else
    void openMenu()
}

function choose(id: TerminalId): void {
  arrow.value!.focus()
  closeMenu()
  void handoff.select(id)
}

function onEscape(event: KeyboardEvent): void {
  if (!menuOpen.value)
    return
  event.stopPropagation()
  event.preventDefault()
  arrow.value!.focus()
  closeMenu()
}

function onMenuKeydown(event: KeyboardEvent): void {
  if (event.key === 'Tab') {
    arrow.value!.focus()
    closeMenu()
    return
  }
  const items = [...menu.value!.querySelectorAll<HTMLElement>('[role="menuitemradio"]')]
  const current = items.indexOf(document.activeElement as HTMLElement)
  const next = {
    ArrowDown: (current + 1) % items.length,
    ArrowUp: (current - 1 + items.length) % items.length,
    Home: 0,
    End: items.length - 1,
  }[event.key]
  if (next === undefined)
    return
  event.preventDefault()
  items[next]!.focus()
}

function onPointerDown(event: PointerEvent): void {
  if (menuOpen.value && !split.value?.contains(event.target as Node))
    closeMenu()
}

onMounted(() => document.addEventListener('pointerdown', onPointerDown))
onUnmounted(() => document.removeEventListener('pointerdown', onPointerDown))
</script>

<template>
  <span v-if="handoff.terminals?.length !== 0" ref="split" class="relative inline-flex" @keydown.esc="onEscape">
    <button
      type="button"
      class="btn relative focus-visible:z-1 active:!scale-100 aria-disabled:cursor-not-allowed aria-disabled:opacity-55 aria-disabled:hover:!bg-control aria-disabled:active:!bg-control"
      :class="hasMenu && '!rounded-r-0'"
      :aria-disabled="!canOpen"
      :aria-busy="isOpening"
      :title="folder ? `Opens in ${folder.name}` : undefined"
      data-test="continue"
      @click="open"
    >
      <span class="h-[14px] w-[14px]" :class="isOpening ? 'i-lucide-loader-circle animate-spin' : 'i-lucide-square-terminal'" aria-hidden="true" />
      Continue in {{ label }}
    </button>
    <button
      v-if="hasMenu"
      ref="arrow"
      type="button"
      class="btn relative !rounded-l-0 !px-[8px] -ml-px focus-visible:z-1 active:!scale-100 aria-disabled:cursor-not-allowed aria-disabled:opacity-55 aria-disabled:hover:!bg-control aria-disabled:active:!bg-control"
      :aria-disabled="handoff.opening !== null"
      aria-haspopup="menu"
      :aria-expanded="menuOpen"
      :aria-controls="menuOpen ? menuId : undefined"
      aria-label="Choose a terminal"
      title="Choose a terminal"
      data-test="choose-terminal"
      @click="toggleMenu"
      @keydown.down.prevent="openMenu"
    >
      <span class="i-lucide-chevron-down h-[14px] w-[14px]" aria-hidden="true" />
    </button>

    <div
      v-if="menuOpen && hasMenu"
      :id="menuId"
      ref="menu"
      class="absolute right-0 z-popover min-w-[160px] flex flex-col rounded-modal bg-menu p-[6px] shadow-[var(--sr-shadow-menu)] transition-[opacity,scale] duration-160 ease-[var(--sr-ease-out)] sr-motion starting:scale-97 starting:opacity-0"
      :class="opensUp ? 'bottom-[calc(100%+4px)] origin-bottom-right' : 'top-[calc(100%+4px)] origin-top-right'"
      role="menu"
      aria-label="Terminal to open"
      @keydown="onMenuKeydown"
    >
      <button
        v-for="each in choices"
        :key="each.id"
        type="button"
        class="w-full flex items-center gap-[8px] rounded-row px-[9px] py-[7px] text-left text-ui-count text-text kbd-focus !outline-offset-[-2px] hover:bg-menu-hover active:bg-control-active"
        role="menuitemradio"
        tabindex="-1"
        :aria-checked="each.id === handoff.terminal"
        @click="choose(each.id)"
      >
        <span class="w-[16px] flex shrink-0 items-center" aria-hidden="true">
          <span v-if="each.id === handoff.terminal" class="i-lucide-check h-[14px] w-[14px]" />
        </span>
        {{ each.name }}
      </button>
    </div>
  </span>
</template>
