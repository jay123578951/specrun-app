# Tasks

**交付條件**：做完要跟 prototype 比對樣式，不一樣的地方要跟使用者確認。第 4 段沒有全部通過之前，不能回報完成，也不能封存。

## 1. 資料

- [x] 1.1 照 design D1 新增 `src/api/project-badge.ts`，改 `ProjectEntry.badge` 的型別，桌面版與 web 版都改用它。案例：兩筆照原順序、空陣列、`implicit` 回 `null`、缺數字回 `null`、不是 JSON 回 `null`。驗證：新的測試檔與 `desktop/projects.test.ts` 通過，`pnpm typecheck` 沒有錯誤
- [x] 1.2 改 `stores/projects.ts` 裡目前專案即時更新的 `watch`，寫入各筆進度；`blockingError` 有值時仍為 `null`。驗證：`projects.test.ts` 通過
- [x] 1.3 照 design D2 新增 `refreshBadgesInPlace()` 並由 `onFocus()` 呼叫。案例：只換徽章不換順序；期間切過專案就丟掉；`busy` 時略過；上一次還沒回來時略過；請求失敗保留原本的；3 秒內多次 `focus` 只呼叫一次。驗證：`projects.test.ts`、`App.test.ts` 通過

## 2. 畫面

- [x] 2.1 照 design D3 改 `ProjectSwitcher.vue`。案例：兩筆、五筆只畫三個且說明寫 5 筆、零筆與 `null` 都空白、目前專案沒有圖示、`temp` 與圖示並存、螢幕閱讀器的文字、拖曳中不出現移除按鈕。驗證：`ProjectSwitcher.test.ts` 通過
- [x] 2.2 更新 `docs/ui-structure-decisions.md` 裡側欄數字的說明。驗證：文件中不再寫非目前專案顯示數字

## 3. 整合檢查

- [x] 3.1 起 dev server，加入三個測試專案（零筆、兩筆、五筆），在 1280×800 與 900×600 確認圖示、滑過、切換專案、切回視窗更新。驗證：符合兩份規格，`pnpm test`、`pnpm lint`、`pnpm typecheck` 沒有錯誤（由操作流程驗證與全部測試覆蓋）

## 4. 比對 prototype 的樣式

- [x] 4.1 照 design「對照 prototype」把 App 與 prototype 並排截圖：一筆、兩筆、三筆以上、沒有圖示、滑過專案，1280×800 與 900×600 各一次。用程式量圖示的大小、間距、右緣與顏色，列出所有不一樣的地方。驗證：每種畫面都有並排圖與數字（主對話量測並截圖）
- [x] 4.2 把做錯的修到跟 prototype 一樣，位置與大小相差 2px 以內，改完重新量。驗證：剩下的差異都說得出原因（主對話修正並重新量測）
- [x] 4.3 逐項跟使用者確認還不一樣的地方，包含 design 已經列出的。每一項給兩邊的並排圖、寫明差在哪裡與原因。使用者要改成跟 prototype 一樣的就改，改完重新比對那個畫面。驗證：每一項都有使用者明確的答覆，沒有自行決定保留的差異；使用者同意保留的都寫進 design 的表（使用者 2026-12-25 逐項答覆）
