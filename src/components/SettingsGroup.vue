<script setup lang="ts">
defineProps<{ title?: string, box?: Record<string, string> }>()
</script>

<template>
  <section :class="{ 'mt-[22px] first:mt-0': title }">
    <div v-if="title" class="mb-[8px] min-h-[26px] flex items-center justify-between gap-[12px]">
      <h4 class="text-ui-sm text-text-2 font-semibold">
        {{ title }}
      </h4>
      <slot name="action" />
    </div>
    <div v-bind="box" class="rounded-lg bg-settings-group px-[16px] [&>*+*]:border-t [&>*+*]:border-settings-divider">
      <slot />
    </div>
  </section>
</template>
