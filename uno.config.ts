import type { Theme } from 'unocss/preset-wind4'
import { defineConfig, presetIcons, presetWind4 } from 'unocss'

/**
 * UI 字級：封閉集合。全表見 docs/ui-structure-decisions.md，
 * 想用表上沒有的字級必須先改這裡，蔓延就會在 review 現形。
 * mono 與 sans 共用同一組數值——字體差異交由 font-mono 表達，不做光學補償。
 * 閱讀階梯（Markdown 正文）不在本檔：它的唯一消費者是 v-html 產出的 HTML，
 * 吃不到 utility，定義處為 src/styles/markdown.css，兩者刻意不共用。
 * 只有 ui-base 綁行高，其餘階承接父層行高。
 */
const text = {
  'ui-xs': { fontSize: '11px' }, // 暫存專案的標記
  'ui-tag': { fontSize: '12px' },
  'ui-menu': { fontSize: '12.5px' },
  'ui-sm': { fontSize: '13px' }, // 群組標題、相對時間、n/m 進度數字、按鈕
  'ui-note': { fontSize: '13.5px' },
  'ui-count': { fontSize: '14px' },
  'ui-side': { fontSize: '14.5px' },
  'ui-base': { fontSize: '15px', lineHeight: '1.6' }, // 狀態畫面與 CLI 提示的標題
  'ui-name': { fontSize: '15.5px' },
  'ui-dialog': { fontSize: '16px' },
  'ui-title': { fontSize: '17px' },
  'ui-page': { fontSize: '19px' },
  'ui-lg': { fontSize: '21px' }, // 側欄 wordmark
  'ui-detail-sm': { fontSize: '22px' },
  'ui-detail': { fontSize: '26px' },
}

/** 圓角：同為封閉集合；pill 走 preset 內建的 rounded-full。 */
const radius = {
  DEFAULT: '8px', // 側欄項目、輸入框
  row: '10px',
  lg: '12px', // 清單與詳情的面板
  modal: '14px',
  toast: '21px',
  dialog: '16px',
  composer: '18px',
}

/** 停用時的樣子，原生 disabled 與 aria-disabled 各產一份 */
const off = (classes: string) => classes.split(' ').flatMap(name => [`disabled:${name}`, `aria-disabled:${name}`]).join(' ')

/** lucide 沒有 git stash 的圖示，照它的 24 格與 2px 圓頭線條畫 */
const stash = (arrow: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 13h-6l-2 3h-4l-2-3H2v5a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2zM12 3v7${arrow}"/></svg>`

export default defineConfig<Theme>({
  presets: [
    presetWind4(),
    presetIcons({
      collections: {
        specrun: { park: stash('m-3-3 3 3 3-3'), restore: stash('M9 6l3-3 3 3') },
      },
      extraProperties: { 'display': 'inline-block', 'vertical-align': 'middle' },
    }),
  ],

  /**
   * 語意化組合：元件寫 shortcut、不在 template 堆長串 utility。
   * 互動八態（ui-interaction-states）在這裡一次備齊，元件只補 loading／error 的內容差異。
   */
  shortcuts: {
    // 鍵盤 focus ring：accent-bright、2px、永不做動畫（淡入的 ring 等於鍵盤使用者前半段沒有指示）。
    // 名稱刻意避開 focus-ring——那會先被解析成 focus: 變體＋ring utility。
    'kbd-focus': 'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-accent-bright focus-visible:outline-offset-2',

    /**
     * 按鈕體系：尺寸兩階（btn 主階／btn-sm 窄脈絡）＋ icon-btn 自成一路（圓形、尺寸固定），
     * 色調正交覆蓋在尺寸階上（btn-danger、btn-primary、btn-ghost）。低調外觀直接內建在尺寸階裡，
     * 不拆成「盒子 class ＋ 色調 class」併寫。
     * 點擊面積外擴（::before）刻意用釘死的 px 而非 rem 級距：根字級 14px 下 -inset-2 只有 7px，
     * 無障礙下限不該隨排版基準漂移（見 design.md - D4）。
     */

    // 主階按鈕：default／hover／focus／active／disabled 齊備；loading 由呼叫端接 aria-busy＋轉圈圖示。
    // 停用的樣子也在這裡，呼叫端只給 disabled 或 aria-disabled；圓形按鈕轉圈時不變淡
    'btn': `[--sr-control:var(--sr-control-text)] [--sr-control-hover:var(--sr-control-text-hover)] [--sr-control-active:var(--sr-control-text-active)] [--sr-shadow-control:var(--sr-shadow-button)] inline-flex items-center gap-[7px] h-[32px] px-[14px] rounded-full bg-control shadow-[var(--sr-shadow-control)] text-ui-sm font-medium text-text-2 transition-[background-color,color,transform] duration-150 ease-[var(--sr-ease-out)] hover:bg-control-hover hover:text-text active:bg-control-active active:scale-[0.96] kbd-focus ${off('cursor-not-allowed opacity-55 hover:bg-control hover:text-text-2 active:bg-control active:scale-100')}`,

    'btn-primary': `!bg-primary !text-primary-ink !shadow-none hover:!bg-primary-hover active:!bg-primary-active ${off('hover:!bg-primary active:!bg-primary')}`,

    'btn-ghost': `!bg-transparent !shadow-none hover:!bg-control-hover active:!bg-control-active ${off('hover:!bg-transparent active:!bg-transparent')}`,

    // 同一組按鈕（含分頁）彼此的距離。再小，icon-btn 往外多 6px 的點擊範圍會蓋到隔壁那顆
    'btn-gap': 'gap-[6px]',

    'settings-note': 'pt-[8px] pb-[16px] text-ui-sm text-text-3 leading-[1.5]',

    'side-action': 'w-full h-[36px] flex items-center gap-[12px] px-[10px] rounded text-left text-ui-side leading-[1.5] text-text-2 transition-colors duration-150 ease-[var(--sr-ease-out)] hover:bg-side-hover hover:text-text active:bg-panel disabled:cursor-not-allowed disabled:opacity-55 kbd-focus [&>[data-side-icon]]:text-side-icon [&>[data-side-icon]]:transition-colors [&>[data-side-icon]]:duration-150 [&>[data-side-icon]]:ease-[var(--sr-ease-out)] [&:hover>[data-side-icon]]:text-inherit [&[aria-current]>[data-side-icon]]:text-inherit',

    'page-item': 'relative w-full h-[34px] flex items-center gap-[12px] pl-[8px] pr-[10px] rounded text-left text-ui-count leading-[1.5] transition-colors duration-150 ease-[var(--sr-ease-out)] kbd-focus',

    'side-foot': 'h-[32px] flex items-center rounded-full text-left text-ui-sm font-medium text-text-3 transition-[background-color,color,transform] duration-150 ease-[var(--sr-ease-out)] hover:bg-side-foot-hover hover:text-text active:bg-side-foot-active active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:bg-transparent disabled:hover:text-text-3 disabled:active:scale-100 kbd-focus',

    // 窄脈絡用：側欄 224px 的就地確認列要並排兩顆，左右內距比主階小、字不加粗
    'btn-sm': `[--sr-control:var(--sr-control-text)] [--sr-control-hover:var(--sr-control-text-hover)] [--sr-control-active:var(--sr-control-text-active)] [--sr-shadow-control:var(--sr-shadow-button)] inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-full bg-control shadow-[var(--sr-shadow-control)] text-ui-sm text-text-2 transition-[background-color,color] duration-150 ease-[var(--sr-ease-out)] hover:bg-control-hover hover:text-text active:bg-control-active kbd-focus ${off('cursor-not-allowed opacity-55 hover:bg-control hover:text-text-2 active:bg-control')}`,

    // 破壞性動作（移除確認）的色調變體，用法 class="btn-sm btn-danger"：
    // 淡紅底＋紅字，hover／press 遞深。
    // important 不可省：要壓過的 bg-control／text-text-2 與這裡來自同一條規則，
    // 勝負只由 CSS 產生順序決定（不是 class 屬性的書寫順序），漏了會靜默變灰。
    'btn-danger': `!bg-error/10 !text-error hover:!bg-error/14 active:!bg-error/18 ${off('hover:!bg-error/10 active:!bg-error/10')}`,

    // 文字輸入：邊框恆為 1px、focus ring 走預留的 outline 槽，任何狀態都不動 layout
    'input-quiet': 'h-8 w-full min-w-0 px-2 rounded border border-line bg-bg text-ui-sm text-text outline-solid outline-2 outline-transparent outline-offset-1 transition-[background-color,border-color] duration-150 ease-[var(--sr-ease-out)] placeholder:text-text-3 hover:bg-surface-hover focus-visible:outline-accent-bright disabled:cursor-not-allowed disabled:opacity-55',

    'wide-only': '[[data-narrow]_&]:hidden',

    'tab-item': 'relative h-[32px] shrink-0 whitespace-nowrap px-[14px] rounded-full text-ui-note transition-[background-color,color] duration-150 ease-[var(--sr-ease-out)] before:absolute before:inset-x-0 before:-inset-y-[6px] before:content-[\'\'] kbd-focus max-[960px]:px-[10px] max-[960px]:text-ui-sm',
    'tab-current': 'bg-tab-active text-bright shadow-[var(--sr-shadow-tab-current)]',
    'tab-existing': 'bg-tab text-text-3 shadow-[var(--sr-shadow-tab)] hover:bg-tab-hover hover:text-text active:bg-tab-active',
    'tab-missing': 'text-text-3 shadow-[inset_0_0_0_1px_var(--sr-line)] hover:bg-tab-hover hover:text-text active:bg-tab-active',

    // 圖示按鈕：視覺 32px、實際點擊面積外擴到 44px（32 ＋ 6×2；::before 撐開，不動版面）
    'icon-btn': `relative h-[32px] w-[32px] flex shrink-0 items-center justify-center rounded-full bg-control shadow-[var(--sr-shadow-control)] text-icon transition-[background-color,color] duration-150 ease-[var(--sr-ease-out)] before:absolute before:-inset-[6px] before:content-[''] hover:bg-control-hover hover:text-bright active:bg-control-active kbd-focus aria-busy:!opacity-100 ${off('cursor-not-allowed opacity-55 hover:bg-control hover:text-icon active:bg-control')}`,

    'icon-btn-row': '[--sr-control:var(--sr-control-row)] [--sr-control-hover:var(--sr-control-row-hover)] [--sr-control-active:var(--sr-control-row-active)] h-[26px] w-[26px] before:-inset-x-[2px] before:-inset-y-[9px]',

    'icon-btn-menu': '[--sr-control:var(--sr-menu-action)] [--sr-control-hover:var(--sr-menu-action-hover)] [--sr-control-active:var(--sr-menu-action-active)] h-[28px] w-[28px] before:-inset-[8px]',

    // 具名層級，template 不出現裸 z 值。toast 疊在 modal 之上——Settings 內觸發的失敗提示必須看得見
    'z-popover': 'z-10',
    'z-panel': 'z-20',
    'z-modal': 'z-50',
    'z-toast': 'z-100',
  },

  theme: {
    animation: {
      keyframes: { pulse: '{50%{opacity:.45}}' },
      durations: { pulse: '1.4s' },
      timingFns: { pulse: 'ease-in-out' },
    },
    // 語意色：值定義於 src/styles/tokens.css，這裡只接 var()
    colors: {
      'bg': 'var(--sr-bg)',
      'panel': 'var(--sr-panel)',
      'surface': 'var(--sr-surface)',
      'surface-hover': 'var(--sr-surface-hover)',
      'selected': 'var(--sr-selected)',
      'line': 'var(--sr-line)',
      'side-hover': 'var(--sr-side-hover)',
      'side-selected': 'var(--sr-side-selected)',
      'side-quiet': 'var(--sr-side-quiet)',
      'side-icon': 'var(--sr-side-icon)',
      'side-branch': 'var(--sr-side-branch)',
      'update-card': 'var(--sr-update-card)',
      'update-icon': 'var(--sr-update-icon)',
      'update-action': 'var(--sr-update-action)',
      'update-action-hover': 'var(--sr-update-action-hover)',
      'update-action-active': 'var(--sr-update-action-active)',
      'update-progress': 'var(--sr-update-progress)',
      'update-progress-fill': 'var(--sr-update-progress-fill)',
      'side-foot-hover': 'var(--sr-side-foot-hover)',
      'side-foot-active': 'var(--sr-side-foot-active)',
      'side-plus': 'var(--sr-side-plus)',
      'side-plus-hover': 'var(--sr-side-plus-hover)',
      'row-hover': 'var(--sr-row-hover)',
      'settings-selected': 'var(--sr-settings-selected)',
      'settings-group': 'var(--sr-settings-group)',
      'settings-divider': 'var(--sr-settings-divider)',
      'tab': 'var(--sr-tab)',
      'tab-hover': 'var(--sr-tab-hover)',
      'tab-active': 'var(--sr-tab-active)',
      'text': 'var(--sr-text)',
      'text-2': 'var(--sr-text-2)',
      'text-3': 'var(--sr-text-3)',
      'accent': 'var(--sr-accent)',
      'accent-bright': 'var(--sr-accent-bright)',
      'progress': 'var(--sr-progress)',
      'done': 'var(--sr-done)',
      'attention': 'var(--sr-attention)',
      'error': 'var(--sr-error)',
      'warning': 'var(--sr-warning)',
      'ring': 'var(--sr-ring)',
      'ring-muted': 'var(--sr-ring-muted)',
      'ring-done-old': 'var(--sr-ring-done-old)',
      'ring-tick': 'var(--sr-ring-tick)',
      'ring-tick-old': 'var(--sr-ring-tick-old)',
      'ring-bar': 'var(--sr-ring-bar)',
      'skeleton': 'var(--sr-skeleton)',
      'icon': 'var(--sr-icon)',
      'bright': 'var(--sr-bright)',
      'control': 'var(--sr-control)',
      'control-hover': 'var(--sr-control-hover)',
      'control-active': 'var(--sr-control-active)',
      'primary': 'var(--sr-primary)',
      'primary-hover': 'var(--sr-primary-hover)',
      'primary-active': 'var(--sr-primary-active)',
      'primary-ink': 'var(--sr-primary-ink)',
      'overlay': 'var(--sr-overlay)',
      'dialog': 'var(--sr-dialog)',
      'reason': 'var(--sr-reason)',
      'toast': 'var(--sr-toast)',
      'menu': 'var(--sr-menu)',
      'menu-hover': 'var(--sr-menu-hover)',
      'aside': 'var(--sr-aside)',
      'aside-hover': 'var(--sr-aside-hover)',
      'aside-line': 'var(--sr-aside-line)',
      'track': 'var(--sr-track)',
      'question': 'var(--sr-question)',
      'composer': 'var(--sr-composer)',
      'placeholder': 'var(--sr-placeholder)',
      'lane-ink': 'var(--sr-lane-ink)',
      'commit-selected': 'var(--sr-commit-selected)',
      'commit-sha': 'var(--sr-commit-sha)',
      'commit-fold': 'var(--sr-commit-fold)',
      'diff-add': 'var(--sr-diff-add)',
      'diff-del': 'var(--sr-diff-del)',
      'diff-mod': 'var(--sr-diff-mod)',
      'link-line': 'var(--sr-link-line)',
      'step-tick': 'var(--sr-step-tick)',
      'toast-underline': 'var(--sr-toast-underline)',
      // Roadmap 清單與詳情標題的行內 code（真 DOM 節點，非 v-html）沿用 markdown 行內 code 同一色板
      'code-bg': 'var(--sr-code-bg)',
      'code-text': 'var(--sr-code-text)',
    },
    font: {
      ui: 'var(--sr-font-ui)',
      mono: 'var(--sr-font-mono)',
      tc: 'var(--sr-font-tc)',
      serif: 'var(--sr-font-serif)',
    },
    text,
    radius,
    media: { short: '(max-height:639px)', compact: '(max-width:688px)' },
  },

  // theme 是深合併，字級與圓角要「封閉」得把 preset 預設階整組換掉
  configResolved(config) {
    config.theme.text = text
    config.theme.radius = radius
  },
})
