<script setup lang="ts">
withDefaults(defineProps<{ label: string, selectLabel: string, value: string, icon?: boolean }>(), { icon: true })
const emit = defineEmits<{ choose: [branch: string] }>()
</script>

<template>
  <label class="flex items-center gap-[8px] pb-[12px] text-ui-count text-text-3">
    <span v-if="icon" class="i-lucide-git-branch h-[14px] w-[14px] shrink-0" aria-hidden="true" />
    {{ label }}
    <span class="relative min-w-0 flex-1">
      <select
        class="h-[28px] w-full appearance-none border-0 rounded bg-control pl-[10px] pr-[32px] text-text-2 kbd-focus"
        :aria-label="selectLabel"
        :value="value"
        @change="emit('choose', ($event.target as HTMLSelectElement).value)"
      >
        <option v-if="!value" value="" disabled>
          Choose a branch
        </option>
        <slot />
      </select>
      <span class="pointer-events-none absolute right-[10px] top-1/2 h-[14px] w-[14px] text-text-3 i-lucide-chevron-down -translate-y-1/2" aria-hidden="true" />
    </span>
  </label>
</template>
