<script setup lang="ts">
defineProps<{ label?: string, description?: string, keepName?: boolean }>()
</script>

<template>
  <div>
    <div class="min-h-[60px] flex items-center gap-[12px] py-[10px] text-ui-sm text-text-2 media-compact:flex-wrap">
      <slot name="lead" />
      <div class="flex-1 media-compact:min-w-[min(150px,calc(100%-28px))]" :class="keepName ? 'min-w-min' : 'min-w-0'">
        <p class="truncate text-ui-count text-text font-medium leading-[1.5]">
          <slot name="label">
            {{ label }}
          </slot>
        </p>
        <div v-if="description || $slots.description" class="flex items-center gap-[6px] text-text-3 leading-[1.5]">
          <slot name="description">
            {{ description }}
          </slot>
        </div>
      </div>
      <slot />
    </div>
    <div v-if="$slots.below" class="settings-note">
      <slot name="below" />
    </div>
  </div>
</template>
