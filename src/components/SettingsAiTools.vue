<script setup lang="ts">
import { onMounted } from 'vue'
import { useAiToolsStore } from '../stores/ai-tools'
import AiToolList from './AiToolList.vue'

const aiTools = useAiToolsStore()

onMounted(() => aiTools.check())
</script>

<template>
  <section data-testid="ai-tools">
    <p class="mb-[6px] mt-[20px] text-pretty text-ui-sm text-text-3 leading-[1.5]">
      Specrun uses the AI tool you pick here, with your own account. You log in on the tool's own
      page, so Specrun never sees your password or API key.
    </p>

    <AiToolList />

    <button
      type="button"
      class="mt-[10px] btn text-text aria-disabled:cursor-default aria-disabled:active:scale-100 aria-disabled:active:bg-control aria-disabled:hover:bg-control"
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
  </section>
</template>
