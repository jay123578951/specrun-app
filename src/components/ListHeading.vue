<script setup lang="ts">
defineProps<{ label: string, count: number }>()
</script>

<template>
  <h2 class="px-[12px] pb-[6px] text-ui-sm text-text-3 font-medium leading-[1.5]">
    {{ label }} <span class="ml-[4px] font-normal">{{ count }}</span>
  </h2>
</template>
