<script setup lang="ts">
import { computed } from 'vue'
import { useSettingsStore } from '../stores/settings'

const settings = useSettingsStore()

const isAuto = computed(() => settings.mode === 'auto')

interface RevealableRow {
  key: string
  label: string
  value: string
  mono: boolean
  revealable: true
  target: string | null
  kind: 'file' | 'folder'
  ariaLabel: string
}

interface StaticRow {
  key: string
  label: string
  value: string
  mono: boolean
  revealable: false
  target: null
  alert: boolean
}

/** 診斷區三行：值取不到就是佔位，不編一份看起來像真的假資料 */
const rows = computed<(RevealableRow | StaticRow)[]>(() => {
  const env = settings.diagnostics
  return [
    {
      key: 'watch',
      label: 'Live refresh',
      value: watchValue(env?.watching),
      mono: false,
      revealable: false,
      target: null,
      alert: settings.liveRefreshMissing,
    },
    {
      key: 'project',
      label: 'Current project',
      // 無目標專案要明確說出來，不能留空白或顯示誤導的路徑
      value: env ? (env.projectPath ?? 'No project selected') : '—',
      mono: Boolean(env?.projectPath),
      revealable: true,
      target: env?.projectPath ?? null,
      kind: 'folder',
      ariaLabel: 'Open current project folder',
    },
    {
      key: 'config',
      label: 'Config file',
      value: env?.configPath ?? '—',
      mono: true,
      revealable: true,
      target: env?.configPath ?? null,
      kind: 'file',
      ariaLabel: 'Show config file in its folder',
    },
  ]
})

/** 診斷尚未回來時（env 本身不存在）先佔位；watching 一旦有值就只剩已接上／未接上兩態 */
function watchValue(watching: boolean | undefined): string {
  if (watching === undefined)
    return '—'
  return watching ? 'Connected' : 'Not connected'
}

/**
 * 禁用的原因要三條路徑都讀得到：`title` 只給指標，`aria-describedby` 指向的
 * sr-only 說明給輔助技術，`aria-disabled` 讓按鈕仍可聚焦——原生 `disabled`
 * 的按鈕不進 tab 序列，鍵盤使用者連停都停不上去。
 */
function revealDisabled(target: string | null): boolean {
  return !settings.canReveal || !target
}

function onReveal(target: string | null): void {
  if (revealDisabled(target))
    return
  settings.reveal(target)
}

/** 禁用有三個成因，措辭要各自對得上——說明會被輔助技術當成「為什麼不能按」唸出來 */
function revealHint(target: string | null, kind: 'file' | 'folder'): string {
  // 診斷還沒回來時按鈕已經是禁用態，這一瞬給的理由得是「還在問」——診斷區的
  // 三行以「—」表達同一件事，不能在這裡改口說成「這個平台辦不到」
  if (!settings.diagnostics)
    return 'Checking whether this app can show a file in its folder.'
  // 每個執行形態都持有自己的開啟通道、答得出可不可用，禁用只剩這一種平台成因
  if (!settings.canReveal)
    return 'Showing a file in its folder is not available on this platform.'
  if (!target)
    return 'There is no path to show for this item yet.'
  return kind === 'folder' ? 'Open in Finder' : 'Show in Finder'
}
</script>

<template>
  <section>
    <h3 class="mb-[6px] mt-[20px] text-ui-sm text-text-2 font-semibold leading-[1.5]">
      openspec CLI
    </h3>
    <p class="mb-[4px] text-pretty text-ui-sm text-text-3 leading-[1.5]">
      The engine behind every list and detail view. Auto-detect covers a normal install; set the
      path yourself when this app cannot see your shell's PATH.
    </p>

    <!-- 兩模式互斥：原生 radio 才拿得到方向鍵與群組語意，focus ring 走全站同一條規則 -->
    <div class="min-h-[42px] flex flex-wrap items-center gap-x-[24px] gap-y-[6px]">
      <label
        class="flex items-center gap-[8px] text-ui-count text-text-2 transition-opacity duration-150 ease-[var(--sr-ease-out)] has-[:disabled]:opacity-55 has-[:enabled]:hover:text-text"
      >
        <input
          class="kbd-focus h-[16px] w-[16px] accent-text-2 disabled:cursor-not-allowed"
          type="radio"
          name="cli-mode"
          :checked="isAuto"
          :disabled="settings.busy"
          @change="settings.useAuto()"
        >
        Auto-detect
      </label>
      <label
        class="flex items-center gap-[8px] text-ui-count text-text-2 transition-opacity duration-150 ease-[var(--sr-ease-out)] has-[:disabled]:opacity-55 has-[:enabled]:hover:text-text"
      >
        <input
          class="kbd-focus h-[16px] w-[16px] accent-text-2 disabled:cursor-not-allowed"
          type="radio"
          name="cli-mode"
          :checked="!isAuto"
          :disabled="settings.busy"
          @change="settings.useManual()"
        >
        Set path manually
      </label>
    </div>

    <div v-if="isAuto" class="min-h-[42px] flex items-center gap-[12px]">
      <p class="min-w-0 flex-1 truncate text-ui-sm text-text-2" :class="{ 'font-mono': settings.settings?.bin }" :title="settings.settings?.bin ?? ''">
        {{ settings.settings?.bin ?? 'Nothing detected' }}
      </p>
      <button
        type="button"
        class="btn shrink-0 text-text disabled:hover:text-text"
        :disabled="settings.busy"
        :aria-busy="settings.detecting"
        @click="settings.useAuto()"
      >
        <span
          v-if="settings.detecting"
          class="i-lucide-loader-circle h-[14px] w-[14px] animate-spin"
          aria-hidden="true"
        />
        Detect again
      </button>
    </div>

    <div v-else>
      <div class="min-h-[42px] flex items-center gap-[12px]">
        <input
          class="input-quiet h-[32px] flex-1"
          type="text"
          spellcheck="false"
          autocomplete="off"
          aria-label="Path to the openspec executable"
          placeholder="/Users/you/Library/pnpm/openspec"
          :disabled="settings.busy"
          :value="settings.draft"
          @input="settings.setDraft(($event.target as HTMLInputElement).value)"
          @keydown.enter="settings.apply()"
        >
        <button
          type="button"
          class="btn shrink-0 text-text disabled:hover:text-text"
          :disabled="settings.busy"
          :aria-busy="settings.applying"
          @click="settings.apply()"
        >
          <span
            v-if="settings.applying"
            class="i-lucide-loader-circle h-[14px] w-[14px] animate-spin"
            aria-hidden="true"
          />
          Verify &amp; apply
        </button>
      </div>
      <!-- 不做檔案選擇對話框：openspec 幾乎都裝在隱藏目錄，
           原生 dialog 預設看不到；路徑的來源本來就是終端機輸出 -->
      <p class="mb-[4px] mt-[4px] text-pretty text-ui-sm text-text-3 leading-[1.5]">
        Run <code class="text-text-2 font-mono">which openspec</code> in your terminal and paste the
        path here. Verifying applies it right away — there is nothing else to save.
      </p>
    </div>

    <!-- 狀態列就地呈現，不走 toast：toast 會自動消失，而驗證結果要一直留著，
         讓人核對版本或照著失敗訊息排錯。設定盒裡本來就有位置可貼——
         有專屬位置就地貼、沒有位置才 toast -->
    <!-- 單行狀態（ok／unverified）真的上下置中；只有 failed 是兩行，才靠上對齊第一行 -->
    <div
      class="min-h-[42px] flex gap-[8px]"
      :class="settings.status.kind === 'failed' ? 'items-start py-[10px]' : 'items-center'"
      data-testid="cli-status"
    >
      <span
        class="h-[16px] w-[16px] shrink-0"
        :class="{
          'mt-[2px]': settings.status.kind === 'failed',
          'i-lucide-circle-dashed text-text-3': settings.status.kind === 'unverified',
          'i-lucide-circle-check text-done': settings.status.kind === 'ok',
          'i-lucide-triangle-alert text-error': settings.status.kind === 'failed',
        }"
        aria-hidden="true"
      />
      <div class="min-w-0" role="status">
        <!-- 成功態只講版本：路徑在上面那一區已經看得到（自動模式一行、手動模式在輸入欄裡），
             在這裡再貼一次是同一個值佔兩個位置 -->
        <p v-if="settings.status.kind === 'ok'" class="text-ui-sm text-text">
          Working — openspec <span class="font-mono">{{ settings.status.version }}</span>
        </p>
        <template v-else-if="settings.status.kind === 'failed'">
          <p class="text-ui-sm text-text">
            Not working
          </p>
          <p class="mt-0.5 text-ui-sm text-text-3 font-mono text-pretty">
            {{ settings.status.message }}
          </p>
        </template>
        <p v-else class="text-ui-sm text-text-2">
          Not verified yet.
        </p>
      </div>
    </div>
  </section>

  <section>
    <h3 class="mb-[6px] mt-[20px] text-ui-sm text-text-2 font-semibold leading-[1.5]">
      Environment
    </h3>
    <!-- 這一區不是設定，是「App 到底連到什麼」的答案：唯讀，沒有任何改值的操作 -->
    <dl>
      <div v-for="row in rows" :key="row.key" class="min-h-[42px] flex items-center gap-[12px]">
        <dt class="w-[120px] shrink-0 text-ui-sm text-text-3">
          {{ row.label }}
        </dt>
        <!-- 值與按鈕同在 dd 內：dl 的內容只放得下 dt／dd，按鈕與說明是這一項的一部分 -->
        <dd class="min-w-0 flex flex-1 items-center gap-[12px]">
          <span v-if="!row.revealable && row.alert" class="i-lucide-triangle-alert h-[16px] w-[16px] shrink-0 text-error" aria-hidden="true" />
          <span
            class="min-w-0 flex-1 truncate"
            :class="row.mono ? 'text-ui-sm text-text-2 font-mono' : 'text-ui-count text-text'"
            :title="row.value"
          >
            {{ row.value }}
          </span>
          <!-- 不支援的平台顯示為禁用＋說明原因，不隱藏：隱藏會讓使用者
               既不知道有這個能力、也不知道為何沒有。原因不另闢一行，
               它只屬於這兩顆按鈕 -->
          <template v-if="row.revealable">
            <button
              type="button"
              class="icon-btn h-[26px] w-[26px] aria-disabled:cursor-not-allowed before:-inset-[8px] aria-disabled:active:bg-control aria-disabled:hover:bg-control aria-disabled:hover:text-icon aria-disabled:opacity-55"
              :aria-disabled="revealDisabled(row.target)"
              :aria-describedby="revealDisabled(row.target) ? `${row.key}-reveal-hint` : undefined"
              :title="revealHint(row.target, row.kind)"
              :aria-label="row.ariaLabel"
              @click="onReveal(row.target)"
            >
              <span class="i-lucide-folder-open h-[14px] w-[14px]" aria-hidden="true" />
            </button>
            <span v-if="revealDisabled(row.target)" :id="`${row.key}-reveal-hint`" class="sr-only">
              {{ revealHint(row.target, row.kind) }}
            </span>
          </template>
        </dd>
      </div>
    </dl>
  </section>
</template>
