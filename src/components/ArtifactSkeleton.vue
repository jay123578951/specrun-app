<template>
  <!-- 沒有內容可顯示時的佔位文字行。只承諾「正在載入、寬度到這裡」，不預告段落結構——每個 artifact 的首個
       元素不同，預告不準。行寬 68ch、行距 1.8em 對齊 md-body，換成真內容時位移最小 -->
  <div class="max-w-[68ch] text-[16px]" aria-hidden="true">
    <div class="h-[1.8em] flex items-center">
      <div class="h-3 w-full animate-pulse rounded-full bg-skeleton" />
    </div>
    <div class="h-[1.8em] flex items-center">
      <div class="h-3 w-full animate-pulse rounded-full bg-skeleton" />
    </div>
    <div class="h-[1.8em] flex items-center">
      <div class="h-3 w-full animate-pulse rounded-full bg-skeleton" />
    </div>
    <div class="h-[1.8em] flex items-center">
      <div class="h-3 w-full animate-pulse rounded-full bg-skeleton" />
    </div>
    <div class="h-[1.8em] flex items-center">
      <div class="h-3 w-3/5 animate-pulse rounded-full bg-skeleton" />
    </div>
  </div>
</template>
