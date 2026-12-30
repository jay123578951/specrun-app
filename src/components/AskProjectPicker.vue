<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useId, useTemplateRef } from 'vue'
import { useAskStore } from '../stores/ask'
import { useProjectIntrosStore } from '../stores/project-intros'
import { useProjectsStore } from '../stores/projects'
import ProjectIntrosDialog from './ProjectIntrosDialog.vue'

const MAX_HEIGHT_PX = 340
const ENOUGH_HEIGHT_PX = 200
const BELOW_GAP_PX = 24
const ABOVE_GAP_PX = 72

const ask = useAskStore()
const projects = useProjectsStore()
const intros = useProjectIntrosStore()

const menuId = useId()
const root = useTemplateRef<HTMLElement>('root')
const trigger = useTemplateRef<HTMLElement>('trigger')
const menu = useTemplateRef<HTMLElement>('menu')
const isOpen = ref(false)
const opensUp = ref(false)
const maxHeight = ref<string>()
const editsIntros = ref(false)

const chosen = computed(() => ask.scope === 'auto' ? [] : ask.scope)
const label = computed(() => {
  if (chosen.value.length === 0)
    return 'Auto'
  return chosen.value.length === 1 ? chosen.value[0]!.name : `${chosen.value.length} projects`
})
const options = computed(() => [
  { path: null, name: 'Auto', note: 'AI finds the project your question is about', checked: chosen.value.length === 0 },
  ...projects.projects.map(({ path, name }) => ({ path, name, note: intros.introOf(path)?.text ?? path, checked: chosen.value.some(project => project.path === path) })),
])

async function open(): Promise<void> {
  void intros.load()
  const { top, bottom } = trigger.value!.getBoundingClientRect()
  const below = window.innerHeight - bottom - BELOW_GAP_PX
  const above = top - ABOVE_GAP_PX
  opensUp.value = below < ENOUGH_HEIGHT_PX && above > below
  maxHeight.value = `${Math.min(MAX_HEIGHT_PX, opensUp.value ? above : below)}px`
  isOpen.value = true
  await nextTick()
  const checked = menu.value?.querySelector<HTMLElement>('[aria-checked="true"]')
  checked?.focus({ preventScroll: true })
  checked?.scrollIntoView?.({ block: 'nearest' })
}

function close(): void {
  isOpen.value = false
}

function toggleMenu(): void {
  if (isOpen.value)
    close()
  else
    void open()
}

function editIntros(): void {
  trigger.value!.focus()
  close()
  editsIntros.value = true
}

async function closeIntros(): Promise<void> {
  editsIntros.value = false
  await nextTick()
  trigger.value?.focus({ preventScroll: true })
}

function choose(path: string | null): void {
  const paths = chosen.value.map(project => project.path)
  if (path === null)
    ask.chooseProjects([])
  else
    ask.chooseProjects(paths.includes(path) ? paths.filter(each => each !== path) : [...paths, path])
}

function onMenuKeydown(event: KeyboardEvent): void {
  const items = [...menu.value!.querySelectorAll<HTMLElement>('[role^="menuitem"]')]
  const current = items.indexOf(document.activeElement as HTMLElement)
  const next = {
    ArrowDown: (current + 1) % items.length,
    ArrowUp: (current - 1 + items.length) % items.length,
    Home: 0,
    End: items.length - 1,
  }[event.key]
  if (next !== undefined) {
    event.preventDefault()
    items[next]!.focus()
    return
  }
  if (event.key === 'Tab') {
    trigger.value!.focus()
    close()
    return
  }
  if (event.key !== 'Escape')
    return
  event.preventDefault()
  event.stopPropagation()
  trigger.value!.focus()
  close()
}

function onPointerDown(event: PointerEvent): void {
  if (isOpen.value && !root.value?.contains(event.target as Node))
    close()
}

onMounted(() => document.addEventListener('pointerdown', onPointerDown))
onUnmounted(() => document.removeEventListener('pointerdown', onPointerDown))
</script>

<template>
  <div ref="root" class="min-w-0">
    <button
      ref="trigger"
      type="button"
      class="btn max-w-full !h-[30px] !gap-[6px] !px-[10px] !font-normal"
      aria-haspopup="menu"
      :aria-expanded="isOpen"
      :aria-controls="isOpen ? menuId : undefined"
      :aria-label="`Projects to look in: ${label}`"
      :title="chosen.map(project => project.name).join(', ') || undefined"
      data-test="scope"
      @click="toggleMenu"
      @keydown.down.prevent="open"
    >
      <span class="i-lucide-layers h-[13px] w-[13px] shrink-0" aria-hidden="true" />
      <span class="min-w-0 truncate">{{ label }}</span>
      <span class="i-lucide-chevron-down h-[13px] w-[13px] shrink-0" aria-hidden="true" />
    </button>

    <div
      v-if="isOpen"
      :id="menuId"
      ref="menu"
      class="absolute left-[8px] z-popover w-[min(380px,calc(100%-16px))] flex flex-col rounded-modal bg-menu p-[6px] shadow-[var(--sr-shadow-menu)] transition-[opacity,scale] duration-160 ease-[var(--sr-ease-out)] sr-motion starting:scale-97 starting:opacity-0"
      :class="opensUp ? 'bottom-[50px] origin-bottom-left' : 'top-[calc(100%-4px)] origin-top-left'"
      :style="{ maxHeight }"
      role="menu"
      aria-label="Projects to look in"
      @keydown="onMenuKeydown"
    >
      <div class="min-h-0 overflow-y-auto [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin]">
        <template v-for="option in options" :key="option.path ?? ''">
          <button
            type="button"
            class="w-full flex gap-[8px] rounded-row px-[9px] py-[7px] text-left kbd-focus !outline-offset-[-2px] hover:bg-menu-hover"
            role="menuitemcheckbox"
            tabindex="-1"
            :aria-checked="option.checked"
            @click="choose(option.path)"
          >
            <span class="h-[1lh] w-[16px] flex shrink-0 items-center" aria-hidden="true">
              <span v-if="option.checked" class="i-lucide-check h-[14px] w-[14px] text-text" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-ui-count text-text font-medium" :title="option.name">{{ option.name }}</span>
              <span class="block truncate text-ui-menu text-text-3 leading-[1.5]" :title="option.note">{{ option.note }}</span>
            </span>
          </button>
          <hr v-if="option.path === null" class="mx-[8px] my-[5px] h-px border-0 bg-line">
        </template>
      </div>
      <hr class="mx-[8px] my-[5px] h-px shrink-0 border-0 bg-line">
      <button
        type="button"
        class="w-full flex shrink-0 gap-[8px] rounded-row px-[9px] py-[7px] text-left kbd-focus !outline-offset-[-2px] hover:bg-menu-hover"
        role="menuitem"
        tabindex="-1"
        data-test="edit-intros"
        @click="editIntros"
      >
        <span class="mb-[2px] h-[1lh] w-[16px] flex shrink-0 items-center" aria-hidden="true">
          <span class="i-lucide-book-open h-[14px] w-[14px] text-text-3" />
        </span>
        <span class="min-w-0 flex-1 truncate text-ui-count text-text font-medium">Edit project intros</span>
      </button>
    </div>

    <!-- 放在輸入框的 `<form>` 裡面時，在工具的單選鈕上按 Enter 會把問題送出 -->
    <Teleport to="body">
      <ProjectIntrosDialog v-if="editsIntros" @close="closeIntros" />
    </Teleport>
  </div>
</template>
