<script setup lang="ts">
withDefaults(defineProps<{ icon?: boolean, grouped?: boolean }>(), { icon: true })

const BAR = 'h-[10px] animate-pulse rounded-full bg-skeleton'
</script>

<template>
  <div aria-hidden="true">
    <div v-if="grouped" class="h-[25.5px]" />
    <div v-for="n in 6" :key="n" class="flex gap-[12px] px-[12px] py-[11px]" data-skeleton-row>
      <span v-if="icon" class="grid h-[24px] w-[18px] shrink-0 place-items-center">
        <span class="h-[16px] w-[16px] animate-pulse rounded-full bg-skeleton" />
      </span>
      <div class="grid min-w-0 flex-1 gap-[11px] py-[7px]">
        <div :class="BAR" :style="{ width: `${130 + n * 37 % 120}px` }" />
        <div :class="BAR" :style="{ width: `${48 + n * 17 % 40}%` }" />
      </div>
    </div>
  </div>
</template>
