# Design

## Context

- 徽章的筆數來自每個專案各跑一次 `openspec list --json`，桌面版在 `src/api/desktop/projects.ts` 的 `countActiveChanges()`，web 版在 `server/utils/projects-snapshot.ts` 的同名函式。每次約 0.8 秒，最多同時跑 4 個。
- 同一份輸出已經有每筆的 `completedTasks` 與 `totalTasks`，順序是最近修改在前，所以圖示不需要多跑指令。
- `App.vue` 的 `onFocus()` 已經處理切回視窗，3 秒內只做一次。
- `refreshBadges()` 收到結果後用 `applySnapshot()` 換掉整份清單，包含順序。

## Goals / Non-Goals

**Goals:** 圖示沿用 `StatusIcon.vue`；兩種執行形態用同一個解析函式。

**Non-Goals:** 不監看非目前專案的檔案；不在圖示上提供點擊或選單。

## 決策清單

### 使用者決定的

| # | 決策點 | 結論 | 理由 |
|---|---|---|---|
| 1 | 專案旁顯示什麼 | 狀態圖示取代數字，每筆一個、最多三個 | 一眼看得出做到哪，不只是有幾筆 |
| 2 | 沒有進行中的 change | 空白 | 沒有事情要看的專案不該吸引注意 |

### 討論時提出、使用者沒有反對的

1. 切回視窗時也更新。圖示會寫出進度，過時的圖示比過時的數字更容易誤導。

### 我填的預設，待使用者審閱

1. 超過三筆時不加 `+2` 這種字，只在滑鼠停留時說明總筆數。

## Decisions

### D1 `badge` 改成各筆進度

`ProjectEntry.badge` 的型別由 `number | null` 改為 `{ completedTasks: number, totalTasks: number }[] | null`，`null` 仍代表取不到。傳回全部筆數，截成三個是畫面的事，因為滑鼠停留的說明要寫總數。

解析搬到 `src/api/project-badge.ts` 的 `parseProjectBadge(stdout)`，桌面版與 web 版都呼叫它。`root.source` 為 `implicit` 時回 `null` 的規則一起搬過去。任何一筆缺少兩個數字時整份回 `null`，不猜。

### D2 切回視窗時只更新徽章，不換整份清單

新增 `refreshBadgesInPlace()`：取得結果後依路徑只換 `badge`，不動順序、名稱與目前專案。不換掉整份清單，因為使用者剛拖曳好的順序可能被還沒寫入的舊順序蓋掉。切換專案與更換 CLI 後呼叫的 `refreshBadges()` 有同樣的問題，也改成只換 `badge`，兩者共用同一段程式。

- 由 `onFocus()` 呼叫，共用它的 3 秒間隔。不等它完成，也不擋目前專案的重讀。
- 正在切換專案（`busy`）或上一次還沒回來時略過。
- 沿用 `generation` 比對，期間切過專案就丟掉結果。
- 整個請求失敗時保留原本的圖示，不跳提示。單一專案取不到則為空白。

目前專案的 `badge` 仍由 `changesLandSeq` 的 `watch` 即時改寫，這樣切走之後那一行立刻有正確的圖示。

### D3 畫面

- 圖示放在原本數字的位置，靠右，間距 4px，大小 15px，跟 prototype（`.pdots`）相同。`StatusIcon.vue` 固定 18px，由外層樣式縮小，不加新的參數。
- 空陣列與 `null` 都走現有「右側空無一物」的分支，預留 20px 給移除按鈕。
- 圖示本身 `aria-hidden`，旁邊放一段只給螢幕閱讀器的文字 `2 active changes`。同一句話也用在滑鼠停留的說明。

## 對照 prototype

`http://127.0.0.1:4455/changes.html#v=l6&l=f&r=2&m=b&n=1&s=half`，非 `live` 的情況側欄圖示是假資料，用來對照外觀。圖示的大小、間距、右緣位置相差 2px 以內。顏色沿用 App 的 `StatusIcon.vue`。側欄寬度 App 224px、prototype 236px，以右緣為準量。

**跟 prototype 刻意不同的地方**

| 地方 | prototype | App | 原因 |
|---|---|---|---|
| 滑過專案時 | 圖示不變 | 圖示淡出，換成移除按鈕 | 保留現有的移除功能 |
| 目前專案底下的四頁 | 緊接著排，沒有空隙 | 離專案名稱 2px、彼此隔 1px、離下一個專案 11px | 看得出四頁屬於上面那個專案；數字是 `adopt-prototype-layout` 定的 |

上表已由使用者於 2026-12-25 看過並排圖後同意保留。

**比對結果（1280×800 與 900×600 相同）**

- 圖示的大小 15px、間距 4px、離側欄右緣 20px、垂直置中、顏色與線條粗細，兩邊量到的數字完全相同。
- 專案之間的間隔原本是 37.75px，比 prototype 的 35.75px 多 2px。使用者決定改成一樣，所以拿掉專案清單的 2px 間距；四頁離下一個專案的 11px 原本含這 2px，改由四頁自己的下方留白補足。

## Risks / Trade-offs

- [切回視窗時每個專案多跑一次 openspec，8 個專案約 2 秒] → 在背景執行、同時最多 4 個、3 秒內只跑一次，畫面不等它。
- [使用者的 8 個專案目前都沒有進行中的 change，側欄會全部空白] → 這是決策 2 的結果，不是壞掉。
