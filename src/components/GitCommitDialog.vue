<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { toolOf } from '../api/ai-tools'
import { count, describeGitPanel } from '../api/git/rules'
import { useAiToolsStore } from '../stores/ai-tools'
import { useCommitStore } from '../stores/commit'
import { useGitStore } from '../stores/git'
import { currentFiles, filesChanged, hasMessage } from '../utils/commit-form'
import { useFocusFallback } from '../utils/focus-fallback'
import AiToolList from './AiToolList.vue'
import GitBranchSelect from './GitBranchSelect.vue'
import GitDialog from './GitDialog.vue'
import GitFilePicker from './GitFilePicker.vue'

const props = defineProps<{ path: string }>()
const emit = defineEmits<{ commit: [], close: [] }>()

const git = useGitStore()
const commit = useCommitStore()
const aiTools = useAiToolsStore()
const shell = useTemplateRef('shell')
const root = useTemplateRef<HTMLElement>('root')

const repo = computed(() => {
  const result = git.stateOf(props.path)
  return result?.kind === 'ready' && describeGitPanel(result).actions.includes('commit') ? result.state : null
})
const entry = computed(() => commit.entryOf(props.path))
const form = computed(() => entry.value?.forms[entry.value.current.key] ?? null)
const writing = computed(() => entry.value?.writing ?? null)
const activeTool = computed(() => aiTools.active && toolOf(aiTools.active).name)

const options = computed(() => {
  const current = entry.value?.current
  return !current || commit.choices.some(each => each.key === current.key) ? commit.choices : [current, ...commit.choices]
})

const files = computed(() => form.value ? currentFiles(form.value, entry.value!.latest) : [])
const groups = computed(() => [
  { title: 'In this commit', files: files.value.filter(file => !file.leftOut) },
  { title: 'Left out', files: files.value.filter(file => file.leftOut) },
].filter(group => group.files.length > 0))
const checkedCount = computed(() => files.value.filter(file => form.value!.checked.has(file.path)).length)
const partlyRead = computed(() => files.value.filter(file => file.partlyRead))
const showsPartlyRead = ref(false)

const showsForm = computed(() => form.value !== null && (!writing.value || hasMessage(form.value)))
const ready = computed(() => !writing.value && checkedCount.value > 0 && !!form.value?.message.trim())
const listsTools = computed(() => !writing.value && form.value !== null && (form.value.failure !== null || !form.value.writtenBy))

const changed = computed(() => !!form.value && hasMessage(form.value) && filesChanged(form.value, entry.value!.latest))
const canReplaceTyped = computed(() => !!form.value && !form.value.writtenBy && hasMessage(form.value) && activeTool.value !== null)

const notices = computed(() => {
  const shown = form.value
  if (!shown || writing.value)
    return []
  const branch = repo.value?.branch
  const list: { tone: 'error' | 'note', text: string, reason?: string }[] = []
  if (shown.failure)
    list.push({ tone: 'error', text: `${toolOf(shown.failure.tool).name} did not write a message`, reason: shown.failure.reason })
  if (entry.value!.readError !== null)
    list.push({ tone: 'error', text: 'Could not read the uncommitted files', reason: entry.value!.readError })
  if (hasMessage(shown) && branch && branch !== shown.branch)
    list.push({ tone: 'note', text: `This message was written on ${shown.branch}. It will be committed to ${branch}.` })
  if (changed.value)
    list.push({ tone: 'note', text: 'Some files changed after this message was written.' })
  if (list.length === 0 && canReplaceTyped.value)
    list.push({ tone: 'note', text: `${activeTool.value} can write this message for you.` })
  return list
})
const offersRewrite = computed(() => !writing.value && !!form.value && (form.value.failure !== null || changed.value || canReplaceTyped.value))

const seconds = ref(0)
watch(() => writing.value?.startedAt, (startedAt, _, onCleanup) => {
  if (startedAt === undefined)
    return
  const tick = () => seconds.value = Math.floor((Date.now() - startedAt) / 1000)
  tick()
  const timer = setInterval(tick, 500)
  onCleanup(() => clearInterval(timer))
}, { immediate: true })

function close(): void {
  shell.value?.close()
}

function cancel(): void {
  commit.discard(props.path)
  close()
}

function confirm(): void {
  if (!ready.value)
    return
  emit('commit')
  close()
}

watch(() => !repo.value || !entry.value, (stale) => {
  if (stale)
    close()
})

function onFocus(): void {
  if (listsTools.value)
    void aiTools.check()
}

onMounted(() => window.addEventListener('focus', onFocus))
onUnmounted(() => window.removeEventListener('focus', onFocus))

useFocusFallback(root, [() => writing.value === null, offersRewrite, listsTools, showsForm])
</script>

<template>
  <GitDialog ref="shell" title="Commit" @close="emit('close')">
    <div v-if="entry && repo" ref="root" class="outline-none" tabindex="-1">
      <p class="flex items-start gap-[8px] pb-[10px] text-ui-count text-text-3 leading-[1.45]" data-test="branch-line">
        <span class="i-lucide-git-branch mt-[3px] h-[14px] w-[14px] shrink-0" aria-hidden="true" />
        <span class="min-w-0 [overflow-wrap:anywhere]">Commits to <span class="text-text-2">{{ repo.branch }}</span></span>
      </p>

      <GitBranchSelect label="For" select-label="Change to commit" :icon="false" :value="entry.current.key" @choose="commit.choose(path, $event)">
        <option v-for="each in options" :key="each.key" :value="each.key">
          {{ each.label }}
        </option>
      </GitBranchSelect>

      <div class="flex items-start gap-[12px]" :class="notices.length > 0 ? 'pb-[12px]' : ''">
        <!-- 螢幕報讀只唸 `role="status"` 裡後來變動的內容，所以這個容器要一直在 -->
        <div class="min-w-0 flex-1" role="status" data-test="notices">
          <p v-if="writing" class="flex items-center gap-[9px] px-[2px] text-ui-side text-text-2" :class="showsForm ? 'pb-[12px]' : 'pb-[30px] pt-[14px]'" data-test="writing">
            <span class="i-lucide-loader-circle h-[14px] w-[14px] shrink-0 animate-spin text-text-3" aria-hidden="true" />
            {{ writing.tool ? `${toolOf(writing.tool).name} is writing the message` : 'Checking your AI tools' }}
            <span class="ml-auto text-text-3 tabular-nums" aria-hidden="true">{{ seconds }}s</span>
          </p>
          <p v-else-if="form?.writtenBy" class="sr-only">
            {{ toolOf(form.writtenBy).name }} wrote the message
          </p>
          <div v-for="notice in notices" :key="notice.text" class="flex items-start gap-[9px] px-[2px] py-[2px] leading-[1.5]" data-test="notice">
            <span v-if="notice.tone === 'error'" class="i-lucide-triangle-alert mt-[4px] h-[14px] w-[14px] shrink-0 text-error" aria-hidden="true" />
            <div class="min-w-0 [overflow-wrap:anywhere]">
              <p :class="notice.tone === 'error' ? 'text-ui-side font-semibold' : 'text-ui-side text-text-3'">
                {{ notice.text }}
              </p>
              <p v-if="notice.reason" class="text-ui-note text-text-2">
                {{ notice.reason }}
              </p>
            </div>
          </div>
        </div>
        <button v-if="offersRewrite" type="button" class="btn shrink-0 !h-[28px] !px-[12px]" :disabled="!aiTools.active" data-test="write-again" @click="commit.writeAgain(path)">
          Write again
        </button>
      </div>

      <AiToolList v-if="listsTools" class="mb-[10px] px-[2px]" />

      <template v-if="showsForm && form">
        <textarea
          class="block max-h-[42vh] min-h-[210px] w-full resize-y border-0 rounded bg-bg px-[15px] py-[13px] text-ui-side leading-[1.65] kbd-focus [field-sizing:content]"
          :class="writing ? 'cursor-not-allowed opacity-55' : ''"
          aria-label="Commit message"
          spellcheck="false"
          :readonly="writing !== null"
          :value="form.message"
          data-test="message"
          @input="commit.editMessage(path, ($event.target as HTMLTextAreaElement).value)"
        />
        <div v-if="form.writtenBy" class="px-[2px] pt-[8px] text-ui-sm text-text-3 leading-[1.5]">
          <p data-test="written-by">
            Written by {{ toolOf(form.writtenBy).name }}.
          </p>
          <template v-if="partlyRead.length > 0">
            <button
              type="button"
              class="relative inline-flex items-center gap-[6px] rounded text-left kbd-focus before:absolute before:content-[''] before:-inset-x-[6px] before:-inset-y-[4px] active:text-text-2 hover:text-text"
              :aria-expanded="showsPartlyRead"
              data-test="partly-read"
              @click="showsPartlyRead = !showsPartlyRead"
            >
              {{ count(partlyRead.length, 'file') }} {{ partlyRead.length === 1 ? 'was' : 'were' }} only partly read
              <span
                class="i-lucide-chevron-right h-[13px] w-[13px] shrink-0 text-text-3 transition-transform duration-150 ease-[var(--sr-ease-out)] motion-reduce:transition-none"
                :class="showsPartlyRead ? 'rotate-90' : ''"
                aria-hidden="true"
              />
            </button>
            <ul v-if="showsPartlyRead" class="max-h-[132px] overflow-y-auto overscroll-contain text-text-2 [overflow-wrap:anywhere] [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin] kbd-focus" aria-label="Files that were only partly read" tabindex="0" data-test="partly-read-files">
              <li v-for="file in partlyRead" :key="file.path">
                {{ file.path }}
              </li>
            </ul>
          </template>
        </div>

        <div class="mt-[8px]">
          <GitFilePicker
            v-for="group in groups"
            :key="group.title"
            :title="group.title"
            :files="group.files"
            :checked="form.checked"
            :disabled="writing !== null"
            :data-test="group.title"
            @check="(paths, checked) => commit.check(path, paths, checked)"
          />
        </div>
      </template>
    </div>

    <template #footer>
      <button type="button" class="btn btn-ghost !h-[34px] !px-[16px]" data-test="cancel" @click="cancel">
        Cancel
      </button>
      <button type="button" class="btn btn-primary !h-[34px] !px-[16px]" data-test="confirm" :disabled="!ready" @click="confirm">
        {{ !writing && checkedCount > 0 ? `Commit ${count(checkedCount, 'file')}` : 'Commit' }}
      </button>
    </template>
  </GitDialog>
</template>
