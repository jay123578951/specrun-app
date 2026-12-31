<script setup lang="ts">
import { onMounted } from 'vue'
import { useAiToolsStore } from '../stores/ai-tools'
import AiToolList from './AiToolList.vue'

const aiTools = useAiToolsStore()

onMounted(() => aiTools.check())
</script>

<template>
  <section data-testid="ai-tools">
    <p class="mb-[22px] text-pretty text-ui-sm text-text-3 leading-[1.55]">
      Specrun uses the AI tool you pick here, with your own account. You log in on the tool's own
      page, so Specrun never sees your password or API key.
    </p>

    <AiToolList title="Tool to use">
      <template #action>
        <button
          type="button"
          class="btn btn-ghost shrink-0 -mr-[10px] !h-[26px] !px-[10px] [--sr-control-text-hover:var(--sr-control-ghost-hover)]"
          :aria-disabled="aiTools.checking"
          :aria-busy="aiTools.checking"
          @click="aiTools.check()"
        >
          <span
            class="h-[14px] w-[14px]"
            :class="aiTools.checking ? 'i-lucide-loader-circle animate-spin' : 'i-lucide-refresh-cw'"
            aria-hidden="true"
          />
          Check again
        </button>
      </template>
    </AiToolList>
  </section>
</template>
