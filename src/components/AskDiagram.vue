<script setup lang="ts">
import { nextTick, ref, useTemplateRef, watch } from 'vue'
import { drawDiagram } from '../markdown/diagram'
import { toastCopy } from '../utils/copy-toast'
import { copyDiagramImage } from '../utils/diagram-png'

const props = defineProps<{ source: string }>()

const emit = defineEmits<{ rendered: [] }>()

const SOLID = '[--sr-control:var(--sr-control-solid)] [--sr-control-hover:var(--sr-control-solid-hover)] [--sr-control-active:var(--sr-control-solid-active)]'

const figure = useTemplateRef<HTMLElement>('figure')
const host = useTemplateRef<HTMLElement>('host')
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const zoomHost = useTemplateRef<HTMLElement>('zoomHost')
const zoomButton = useTemplateRef<HTMLElement>('zoomButton')
const state = ref<'drawing' | 'drawn' | 'failed'>('drawing')
let svg: SVGSVGElement | undefined

watch(() => props.source, async (source) => {
  state.value = 'drawing'
  let result: SVGSVGElement | undefined
  try {
    result = await drawDiagram(source)
  }
  catch {}
  if (source !== props.source)
    return
  result?.setAttribute('aria-label', 'Diagram')
  svg = result
  state.value = result ? 'drawn' : 'failed'
  await nextTick()
  if (result)
    host.value?.replaceChildren(result)
  emit('rendered')
}, { immediate: true })

function copyImage(): void {
  void toastCopy(copyDiagramImage(svg!, getComputedStyle(figure.value!).backgroundColor), 'Diagram copied', 'Could not copy the diagram.')
}

async function writeSource(): Promise<void> {
  await navigator.clipboard.writeText(props.source)
}

function copySource(): void {
  void toastCopy(writeSource(), 'Mermaid source copied', 'Could not copy the Mermaid source.')
}

function enlarge(): void {
  zoomHost.value!.replaceChildren(svg!.cloneNode(true))
  dialog.value!.showModal()
}

function onZoomClose(): void {
  zoomHost.value!.replaceChildren()
  // Safari 用滑鼠按按鈕不會讓它取得焦點，原生 `close()` 沒有地方可以還
  zoomButton.value?.focus({ preventScroll: true })
}
</script>

<template>
  <figure
    ref="figure"
    class="ask-diagram group relative my-[21px] rounded-lg bg-bg px-[20px]"
    :class="state === 'drawn' ? 'pb-[26px] pt-[52px]' : 'py-[26px]'"
    data-diagram
  >
    <div v-if="state === 'drawing'" class="h-[108px]" data-test="drawing" />

    <template v-else-if="state === 'failed'">
      <p class="text-ui-sm text-attention">
        This diagram could not be drawn. Showing its source instead.
      </p>
      <pre class="mt-[10px] overflow-x-auto text-ui-sm text-text-2 leading-[1.6] font-mono kbd-focus" tabindex="0" role="region" aria-label="Diagram source">{{ source }}</pre>
    </template>

    <template v-else>
      <div class="btn-gap absolute right-[10px] top-[10px] flex opacity-0 transition-opacity duration-150 ease-[var(--sr-ease-out)] group-focus-within:opacity-100 group-hover:opacity-100">
        <button type="button" class="btn relative !h-[28px] !gap-[6px] !px-[11px] !text-ui-menu before:absolute before:inset-x-0 before:content-[''] before:-inset-y-[8px]" :class="SOLID" data-test="copy-image" @click="copyImage">
          <span class="i-lucide-copy h-[13px] w-[13px]" aria-hidden="true" />
          Copy image
        </button>
        <button type="button" class="btn relative !h-[28px] !gap-[6px] !px-[11px] !text-ui-menu before:absolute before:inset-x-0 before:content-[''] before:-inset-y-[8px]" :class="SOLID" title="Copy the text this diagram is drawn from" data-test="copy-mermaid" @click="copySource">
          <span class="i-lucide-copy h-[13px] w-[13px]" aria-hidden="true" />
          Copy Mermaid
        </button>
        <button ref="zoomButton" type="button" class="icon-btn !h-[28px] !w-[28px] before:!-inset-x-[3px] before:!-inset-y-[8px]" :class="SOLID" aria-label="Enlarge diagram" title="Enlarge" data-test="enlarge" @click="enlarge">
          <span class="i-lucide-expand h-[13px] w-[13px]" aria-hidden="true" />
        </button>
      </div>
      <div ref="host" class="ask-diagram-view" data-test="diagram" />
    </template>

    <dialog
      ref="dialog"
      class="app-dialog ask-diagram ask-diagram-zoom m-0 h-full max-h-none max-w-none w-full cursor-zoom-out flex-col gap-[8px] border-0 px-[4vw] py-[4vh] outline-none"
      aria-label="Diagram"
      @keydown.stop
      @click="dialog!.close()"
      @close="onZoomClose"
    >
      <button type="button" class="icon-btn self-end" aria-label="Close" title="Close" autofocus>
        <span class="i-lucide-x h-[15px] w-[15px]" aria-hidden="true" />
      </button>
      <div ref="zoomHost" class="min-h-0 min-w-0 flex-1" />
    </dialog>
  </figure>
</template>
