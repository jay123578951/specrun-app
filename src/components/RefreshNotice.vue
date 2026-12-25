<script setup lang="ts">
import { useId } from 'vue'

defineProps<{ label: string, reason: string, busy: boolean }>()

const emit = defineEmits<{ refresh: [] }>()

const reasonId = useId()
</script>

<template>
  <div class="flex shrink-0 items-center gap-[10px]" data-tauri-drag-region>
    <span class="whitespace-nowrap text-ui-sm text-text-2" role="status" :title="reason">{{ label }}</span>
    <span :id="reasonId" class="sr-only">{{ reason }}</span>
    <button
      type="button"
      class="icon-btn"
      :aria-disabled="busy"
      :aria-busy="busy"
      aria-label="Refresh"
      :aria-describedby="reasonId"
      title="Refresh"
      @click="busy || emit('refresh')"
    >
      <span class="i-lucide-refresh-cw h-[16px] w-[16px]" :class="busy ? 'animate-spin' : ''" aria-hidden="true" />
    </button>
  </div>
</template>
