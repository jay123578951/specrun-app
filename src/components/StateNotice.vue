<script setup lang="ts">
withDefaults(defineProps<{
  icon: string
  title: string
  body: string
  /** 目標專案路徑等技術細節，mono 顯示、完整值留在 title */
  detail?: string
  tone?: 'neutral' | 'error'
  /**
   * 空群組作為拖曳目的地：由自身的虛線框與底色表達標示。
   * 呼叫端 MUST NOT 在外層另加 outline，否則會出現兩圈框。
   */
  target?: boolean
}>(), { tone: 'neutral', target: false })
</script>

<template>
  <!-- 空狀態與區塊級錯誤共用：圖示＋一句原因＋一句怎麼辦，四種文案互不重複 -->
  <div
    class="grid justify-items-center gap-[6px] rounded px-[24px] py-[44px] text-center transition-[background-color] duration-150 ease-[var(--sr-ease-out)]"
    :class="target ? 'bg-control outline-1 outline-text-3 outline-dashed -outline-offset-1' : ''"
  >
    <span
      class="h-[22px] w-[22px]"
      :class="[icon, tone === 'error' ? 'text-error' : 'text-text-2']"
      aria-hidden="true"
    />
    <p class="mt-[4px] text-ui-base text-text font-semibold leading-[1.5]">
      {{ title }}
    </p>
    <p class="max-w-[46ch] text-pretty text-ui-sm leading-[1.5]" :class="target ? 'text-text' : 'text-text-2'">
      {{ body }}
    </p>
    <p v-if="detail" class="max-w-full min-w-0 truncate text-ui-sm text-text-3 font-mono" :title="detail">
      {{ detail }}
    </p>
    <div v-if="$slots.default" class="mt-[10px]">
      <slot />
    </div>
  </div>
</template>
