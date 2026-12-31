<script setup lang="ts">
import CopyNameButton from './CopyNameButton.vue'

defineOptions({ inheritAttrs: false })
defineProps<{ hint: string, command: string, copyLabel: string }>()
</script>

<template>
  <p v-bind="$attrs">
    {{ hint }}
  </p>
  <div class="mt-[8px] flex items-center gap-[12px] rounded bg-reason py-[4px] pl-[12px] pr-[4px]">
    <code class="min-w-0 flex-1 select-text break-words text-ui-menu text-text font-mono">{{ command }}</code>
    <CopyNameButton
      :key="command"
      :name="command"
      :label="copyLabel"
      class="h-[28px] w-[28px] !rounded-[6px] before:-inset-[8px] [&>span]:!h-[14px] [&>span]:!w-[14px]"
    />
  </div>
</template>
