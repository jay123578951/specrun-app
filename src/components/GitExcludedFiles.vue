<script setup lang="ts">
import type { GitUncommittedFile } from '../api/git/types'
import { ref, useTemplateRef } from 'vue'
import { useFocusFallback } from '../utils/focus-fallback'
import GitFileList from './GitFileList.vue'

const props = defineProps<{ count: number, files: GitUncommittedFile[] }>()

const expanded = ref(false)
const root = useTemplateRef('root')

useFocusFallback(root, [() => props.count > 0])
</script>

<template>
  <div ref="root" class="outline-none" tabindex="-1">
    <!-- 清單放在 `role="status"` 外面，否則展開時螢幕報讀會把每個檔案唸一遍 -->
    <div role="status">
      <p v-if="count > 0">
        <button
          type="button"
          class="relative max-w-full inline-flex items-center gap-[6px] rounded text-left align-top kbd-focus before:absolute before:content-[''] before:-inset-x-[6px] before:-inset-y-[4px] active:text-text-2 hover:text-text"
          :aria-expanded="expanded"
          data-test="excluded"
          @click="expanded = !expanded"
        >
          Your {{ count }} uncommitted {{ count === 1 ? 'file' : 'files' }} will not be included.
          <span
            class="i-lucide-chevron-right h-[13px] w-[13px] shrink-0 text-text-3 transition-transform duration-150 ease-[var(--sr-ease-out)] motion-reduce:transition-none"
            :class="expanded ? 'rotate-90' : ''"
            aria-hidden="true"
          />
        </button>
      </p>
    </div>
    <GitFileList
      v-if="expanded && count > 0"
      class="mt-[4px] max-h-[216px] overflow-y-auto overscroll-contain rounded text-text -mx-[6px] [scrollbar-color:var(--sr-line)_transparent] [scrollbar-width:thin] kbd-focus focus-visible:outline-offset-[-2px]"
      :files="files"
      :total="count"
      aria-label="Uncommitted files"
      tabindex="0"
      data-test="excluded-files"
    />
  </div>
</template>
