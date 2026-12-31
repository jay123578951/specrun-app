# Tasks

**交付條件**：第 3 段沒有全部通過之前，不能回報完成，也不能封存。

## 1. 名稱與樣子

- [x] 1.1 `AppSidebar.vue` 的 `Ask` 改成 `Ask AI`，圖示、尺寸與底色照 design D1、D3。案例：名稱左緣與專案名稱相同；滑過、目前的頁時圖示沒有自己的底；轉圈與圓點還在右側；沒有專案時不列出。驗證：`AppSidebar.test.ts`、`AskPage.test.ts` 通過
- [x] 1.2 說明的出現與收起照 design D2。案例：平常透明但輔助工具讀得到；滑鼠停留、離開、鍵盤選到、減少動態四種的樣式；這一項的高度與 `Projects` 標題的位置在前後相同。驗證：`AppSidebar.test.ts` 通過，並在瀏覽器量過位置
- [x] 1.3 `AskHistory.vue` 的標題改成 `Ask AI`，送出按鈕維持 `Ask`。驗證：`AskHistory.test.ts`、`AskComposer.test.ts` 通過

## 2. 文件與整合檢查

- [x] 2.1 `docs/ui-structure-decisions.md` 裡指這個名稱的 `Ask` 改成 `Ask AI`，`openspec/config.yaml` 的詞彙墓碑加上一行（Ask AI ← Ask，指左側選單與頁名）。驗證：逐一看過全文搜尋 `Ask` 的結果，留下的都是指 Ask 頁或送出的動作
- [x] 2.2 用暫存的測試專案在瀏覽器走一遍：從左側選單進 Ask 頁、回到 Changes、用鍵盤選到、滑鼠快速經過。驗證：都符合規格，快速經過時說明沒有閃（由操作流程驗證覆蓋）
- [x] 2.3 `pnpm test`、`pnpm lint`、`pnpm typecheck` 都沒有錯誤。驗證：三個指令的輸出（由全部測試覆蓋）

## 3. 對照 prototype 最終版本

- [x] 3.1 照 design「對照 prototype」截兩邊的圖並排，用程式量位置、寬高、字級與顏色，差異修到對齊。驗證：每種都有數字，沒有說不出原因的差異
- [x] 3.2 把並排圖打開給使用者看。驗證：使用者看過並明確說可以

## Workflow follow-up

- `redesign-sidebar` 先收完、合併，再從 `main` 開這筆的分支。
