<script setup lang="ts">
import type { ProjectEntry } from '../api/types'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useChangesStore } from '../stores/changes'
import { useProjectIntrosStore } from '../stores/project-intros'
import { fitHeight } from '../utils/fit-height'
import { useFocusFallback } from '../utils/focus-fallback'

const props = defineProps<{ project: ProjectEntry }>()

const MAX_HEIGHT_PX = 200

const intros = useProjectIntrosStore()
const changes = useChangesStore()
const row = useTemplateRef<HTMLElement>('row')
const input = useTemplateRef<HTMLTextAreaElement>('input')
const rewriteButton = useTemplateRef<HTMLElement>('rewriteButton')
const cancelButton = useTemplateRef<HTMLElement>('cancelButton')

const stored = computed(() => intros.introOf(props.project.path)?.text ?? '')
const status = computed(() => intros.statusOf(props.project.path))
const failure = computed(() => intros.failureOf(props.project.path))

const draft = ref(stored.value)
const saved = ref(false)
const saveFailure = ref<string | null>(null)
const finding = ref(false)
const confirming = ref(false)

let typed = false
let closed = false

watch(stored, (text) => {
  if (!typed)
    draft.value = text
})

function fitInput(): void {
  if (input.value)
    fitHeight(input.value, MAX_HEIGHT_PX)
}

watch(draft, fitInput, { flush: 'post' })

onMounted(async () => {
  // 介紹已經讀好時，這裡比外層的 `showModal()` 早執行；沒開的 `<dialog>` 裡 `scrollHeight` 是 0
  await nextTick()
  fitInput()
})

function onBoxMousedown(event: MouseEvent): void {
  if ((event.target as Element).closest('textarea, button'))
    return
  // 不擋的話，瀏覽器會先讓文字區失去焦點
  event.preventDefault()
  input.value?.focus()
}

function onInput(event: Event): void {
  draft.value = (event.target as HTMLTextAreaElement).value
  typed = true
  saved.value = false
}

async function save(): Promise<boolean> {
  if (!typed)
    return true
  const sent = draft.value
  const result = await intros.save(props.project.path, sent)
  if (result && !result.ok) {
    saveFailure.value = result.message
    if (closed)
      changes.notify(result.message, undefined, `intro:${props.project.path}`)
    return false
  }
  saveFailure.value = null
  if (draft.value !== sent)
    return true
  typed = false
  draft.value = stored.value
  if (result)
    saved.value = true
  return true
}

async function startRewrite(): Promise<void> {
  finding.value = true
  try {
    await intros.rewrite(props.project.path)
  }
  finally {
    finding.value = false
  }
}

async function onRewrite(event: MouseEvent): Promise<void> {
  if (finding.value)
    return
  const button = event.currentTarget as HTMLElement
  // WebKit 按滑鼠點按鈕時不會把焦點移到按鈕上
  button.focus()
  if (!await save() || status.value)
    return
  if (intros.introOf(props.project.path)?.by !== 'user') {
    await startRewrite()
    return
  }
  confirming.value = true
  await nextTick()
  cancelButton.value?.focus()
}

async function cancel(): Promise<void> {
  confirming.value = false
  await nextTick()
  rewriteButton.value?.focus()
}

async function confirm(): Promise<void> {
  confirming.value = false
  rewriteButton.value?.focus()
  if (await save())
    await startRewrite()
}

watch(status, (now) => {
  if (!now)
    return
  confirming.value = false
  saved.value = false
  if (now === 'writing')
    void save()
})

onBeforeUnmount(() => {
  closed = true
  void save()
})

useFocusFallback(row, [status, confirming])
</script>

<template>
  <div ref="row" class="px-[2px] pb-[14px] pt-[10px] outline-none" tabindex="-1" data-test="intro" :data-project="project.path">
    <div class="mb-[6px] flex items-center gap-[10px]">
      <div class="min-w-0 flex flex-1 items-center gap-[8px]">
        <span class="i-lucide-folder h-[15px] w-[15px] shrink-0 text-text-3" aria-hidden="true" />
        <h3 class="min-w-0 truncate text-ui-side text-text font-medium" :title="project.name">
          {{ project.name }}
        </h3>
      </div>
      <div class="flex shrink-0 items-center gap-[6px] text-ui-menu text-text-3" role="status" data-test="status">
        <template v-if="status === 'writing'">
          <span class="i-lucide-loader-circle h-[13px] w-[13px] animate-spin" aria-hidden="true" />
          Reading the project
        </template>
        <template v-else-if="status === 'waiting'">
          Waiting
        </template>
        <template v-else-if="saved">
          <span class="i-lucide-check h-[13px] w-[13px] text-done" aria-hidden="true" />
          Saved
        </template>
      </div>
    </div>

    <div
      class="cursor-text rounded bg-bg pb-[10px] pt-[9px] has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-accent-bright has-[textarea:focus-visible]:outline-offset-2 has-[textarea:focus-visible]:outline-solid"
      :class="status === 'writing' ? '!cursor-not-allowed opacity-55' : ''"
      data-test="box"
      @mousedown="onBoxMousedown"
    >
      <textarea
        ref="input"
        class="block max-h-[200px] w-full resize-none border-0 bg-transparent px-[12px] py-0 text-ui-count text-text leading-[1.6] outline-none [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin] placeholder:text-placeholder"
        :class="status === 'writing' ? 'cursor-not-allowed' : ''"
        rows="2"
        :aria-label="`Intro for ${project.name}`"
        :placeholder="status ? '' : 'AI will write this the next time you ask about this project.'"
        :readonly="status === 'writing'"
        :value="draft"
        @input="onInput"
        @blur="save"
      />
      <div class="mt-[4px] h-[26px] flex justify-end px-[10px]">
        <button
          v-if="!status"
          ref="rewriteButton"
          type="button"
          class="btn cursor-default !h-[26px] !gap-[6px] !px-[10px] !text-ui-menu aria-disabled:cursor-not-allowed aria-disabled:opacity-55 aria-disabled:active:scale-100"
          :aria-label="finding ? `Checking your AI tools for ${project.name}` : `Rewrite the intro for ${project.name}`"
          :aria-disabled="finding"
          :aria-busy="finding"
          data-test="rewrite"
          @click="onRewrite"
        >
          <span class="h-[12px] w-[12px]" :class="finding ? 'i-lucide-loader-circle animate-spin' : 'i-lucide-refresh-cw'" aria-hidden="true" />
          {{ finding ? 'Checking your AI tools' : 'Rewrite' }}
        </button>
      </div>
    </div>

    <div
      v-if="confirming"
      class="mt-[8px] border border-line rounded-row px-[10px] py-[8px] outline-none"
      tabindex="-1"
      role="group"
      :aria-label="`Rewrite the intro for ${project.name}`"
      data-test="confirm"
      @keydown.esc.stop.prevent="cancel"
    >
      <p class="text-pretty text-ui-sm text-text-2">
        Replace the intro you wrote with a new one from AI? This cannot be undone.
      </p>
      <div class="mt-[8px] flex justify-end gap-[6px]">
        <button type="button" class="btn-sm btn-danger" data-test="confirm-rewrite" @click="confirm">
          Rewrite
        </button>
        <button ref="cancelButton" type="button" class="btn-sm" data-test="cancel-rewrite" @click="cancel">
          Cancel
        </button>
      </div>
    </div>

    <div role="status" data-test="failures">
      <div v-if="saveFailure" class="mt-[6px] flex items-start gap-[9px] px-[2px] leading-[1.5]" data-test="save-failure">
        <span class="i-lucide-triangle-alert mt-[3px] h-[14px] w-[14px] shrink-0 text-error" aria-hidden="true" />
        <p class="min-w-0 text-ui-note text-text-2 [overflow-wrap:anywhere]">
          {{ saveFailure }}
        </p>
      </div>
      <div v-if="failure && !status" class="mt-[6px] flex items-start gap-[9px] px-[2px] leading-[1.5]" data-test="write-failure">
        <span class="i-lucide-triangle-alert mt-[4px] h-[14px] w-[14px] shrink-0 text-error" aria-hidden="true" />
        <div class="min-w-0 [overflow-wrap:anywhere]">
          <p class="text-ui-side text-text font-semibold">
            Could not write this intro.
          </p>
          <p class="text-ui-note text-text-2">
            {{ failure }}
          </p>
        </div>
      </div>
    </div>
  </div>
</template>
