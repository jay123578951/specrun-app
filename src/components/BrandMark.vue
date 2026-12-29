<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue'
import { BRAND_STOPS, brandColor, brandColorPosition } from '../utils/brand-gradient'

const FRAME_INTERVAL_MS = 50

const body = useTemplateRef<SVGLinearGradientElement>('body')
const initialColors = BRAND_STOPS.map(x => brandColor(brandColorPosition(x, 0)))

let rafId = 0
let animating = false
let lastDrawnAt = -Infinity
let reducedMotionQuery: MediaQueryList | null = null

function drawAt(seconds: number): void {
  const stops = body.value?.querySelectorAll('stop') ?? []
  stops.forEach((stop, i) => {
    stop.style.stopColor = brandColor(brandColorPosition(BRAND_STOPS[i]!, seconds))
  })
}

function tick(): void {
  const now = performance.now()
  if (now - lastDrawnAt >= FRAME_INTERVAL_MS) {
    lastDrawnAt = now
    drawAt(now / 1000)
  }
  if (animating)
    rafId = requestAnimationFrame(tick)
}

function startLoop(): void {
  if (animating)
    return
  animating = true
  lastDrawnAt = -Infinity
  rafId = requestAnimationFrame(tick)
}

function stopLoop(): void {
  animating = false
  cancelAnimationFrame(rafId)
}

/**
 * 讀 visibilityState 與 reduced-motion，決定跑不跑。
 * 不看 hasFocus：視窗看得見但沒焦點時記號照樣要動。
 */
function syncRunState(): void {
  if (reducedMotionQuery?.matches) {
    stopLoop()
    drawAt(0)
    return
  }
  if (document.visibilityState === 'visible')
    startLoop()
  else
    stopLoop()
}

onMounted(() => {
  document.addEventListener('visibilitychange', syncRunState)
  reducedMotionQuery = matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotionQuery.addEventListener('change', syncRunState)
  syncRunState()
})

onBeforeUnmount(() => {
  stopLoop()
  document.removeEventListener('visibilitychange', syncRunState)
  reducedMotionQuery?.removeEventListener('change', syncRunState)
})
</script>

<template>
  <!-- 純呈現、對輔助技術隱藏：App 名稱已由旁邊的 wordmark 承擔 -->
  <div aria-hidden="true" class="h-[50px] w-[38px] flex shrink-0 items-center">
    <svg class="block h-[38px] w-[38px]" viewBox="11 14 78 72">
      <defs>
        <linearGradient id="mark-body" ref="body" gradientUnits="userSpaceOnUse" x1="22" y1="79" x2="80" y2="21">
          <stop v-for="(color, i) in initialColors" :key="i" :offset="BRAND_STOPS[i]" :style="{ stopColor: color }" />
        </linearGradient>
        <linearGradient id="mark-wing" gradientUnits="userSpaceOnUse" x1="49" y1="39" x2="16" y2="47">
          <stop offset="0" style="stop-color: var(--sr-bright)" />
          <stop offset="1" style="stop-color: var(--sr-brand-wing)" />
        </linearGradient>
        <linearGradient id="mark-belly-fade" gradientUnits="userSpaceOnUse" x1="60" y1="58" x2="36" y2="80">
          <stop offset="0.4" stop-color="#fff" />
          <stop offset="1" stop-color="#000" />
        </linearGradient>
        <linearGradient id="mark-wing-fade" gradientUnits="userSpaceOnUse" x1="49" y1="40" x2="16" y2="47">
          <stop offset="0" stop-color="#fff" />
          <stop offset="0.25" stop-color="#f4f4f4" />
          <stop offset="1" stop-color="#8c8c8c" />
        </linearGradient>
        <path id="mark-body-shape" stroke-width="4" stroke-linejoin="round" d="M73.76 20H48.96A15.2 15.2 0 0 0 35.3 41.86C39.46 50.4 40.5 59.5 30 70L20 80H52.72A24.8 24.8 0 0 0 70.26 37.66C66.01 33.42 66.58 27.18 71.68 22.08Z" />
        <mask id="mark-belly-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
          <use href="#mark-body-shape" fill="url(#mark-belly-fade)" stroke="url(#mark-belly-fade)" />
        </mask>
        <!-- WebKit 把半透明遮罩分別套在同一個 path 的 fill 與 stroke 上，重疊處會疊加變亮 -->
        <mask id="mark-wing-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
          <path fill="url(#mark-wing-fade)" stroke="url(#mark-wing-fade)" stroke-width="4" stroke-linejoin="round" d="M49 39h-25l-8 8h25Z" />
        </mask>
      </defs>
      <g transform="translate(51 50) skewX(-9) scale(.94) translate(-50 -50)">
        <use href="#mark-body-shape" fill="url(#mark-body)" stroke="url(#mark-body)" />
        <g mask="url(#mark-belly-mask)">
          <path style="fill: var(--sr-bright)" d="M72.18 25.98C58.18 29.38 49.82 38.28 50.24 50.2C51.04 64.56 45 75.5 28 82.5V90H90V25.98Z" />
        </g>
        <g mask="url(#mark-wing-mask)">
          <rect width="100" height="100" fill="url(#mark-wing)" />
        </g>
      </g>
    </svg>
  </div>
</template>
