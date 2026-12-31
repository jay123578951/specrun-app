# Tasks

**交付條件**：第 4 段沒有全部通過之前，不能回報完成，也不能封存。做法與標準見 design「對照 prototype」。

## 1. 專案與四頁

- [x] 1.1 `tokens.css`、`uno.config.ts` 加上 design D2 的三個顏色，改 `side-action`、`page-item`，新增 `side-foot`。案例：`side-quiet` 在 `bg` 上不低於 4.5:1；`text-3` 在 `side-hover`、`text-2` 在 `side-selected` 上不低於 4.5:1；三個顏色的值。驗證：`tokens.test.ts`、`buttons.test.ts` 通過
- [x] 1.2 `PageNav.vue` 拿掉圖示、加上分支線，尺寸照 design D2、D3。案例：四頁沒有圖示；灰底左緣距離側欄 40px；名稱與專案名稱左緣相同；最後一頁之後沒有線；數量在平常、滑過、目前的頁各是哪個顏色；取不到數量時留空。驗證：`AppSidebar.test.ts` 通過，原本要求四頁有圖示的測試改成新的規格
- [x] 1.3 `ProjectSwitcher.vue` 的標題、專案列與間距照 design D3。案例：標題、其他專案、目前專案的顏色；專案圖示比名稱暗、滑過時一起變亮；`temp`、狀態圖示、紅色警示與 ✕ 的位置不變；`Show n more` 對齊專案名稱；目前專案出現移除確認時分支線不疊在框上。驗證：`ProjectSwitcher.test.ts`、`AppSidebar.test.ts` 通過
- [x] 1.4 拖曳排序在新的間隔下仍正確。案例：把上面的專案拖過展開四頁的目前專案、拖曳目前的專案時四頁與分支線一起移動、Alt+↑↓。驗證：`ProjectSwitcher.test.ts` 通過
- [x] 1.5 切換專案後焦點留在按下的專案，照 design D6。案例：切換途中與完成後焦點都在按下的那一顆；切換失敗也是；途中按別的專案沒有反應、不換頁、不跳提示；途中其他專案變淡，輔助工具讀得出不能按；完成後可以接著按 Alt+↑↓。驗證：`ProjectSwitcher.test.ts` 通過，切換途中確實停在「進行中」再檢查焦點

## 2. 底部與更新卡片

- [x] 2.1 底部照 design D1 改成一排，`Settings` 只剩齒輪。案例：Tab 順序為更新、`Add project`、`Settings`；齒輪讀得到 `Settings`；切換專案途中 `Add project` 不能按；按 `Add project` 會收掉開著的移除確認；打開 Settings 時頁不變、齒輪沒有目前頁的底色；沒有專案時底部照常。驗證：`AppSidebar.test.ts` 通過
- [x] 2.2 清單淡出照 design D5。案例：放得下時沒有淡出；放不下時有；捲到底時沒有；展開 `Show n more`、出現更新卡片、視窗變矮之後重新判斷；鍵盤選到的項目不在淡出範圍。驗證：`ProjectSwitcher.test.ts` 通過
- [x] 2.3 `AppUpdateRow.vue` 改名 `AppUpdateCard.vue`，照 design D3、D4 做成卡片。案例：四種狀態的標題、說明、按鈕與按下的動作；沒有新版時不輸出任何元素，`role="status"` 不佔高度；下載中按下沒有作用；沒有總大小、剛按下、重試時重新檢查的進度條是空的；收到資料後填滿的寬度等於百分比；四種狀態高度相同；焦點從 `Update` 到 `Restart` 都在同一顆按鈕。驗證：`AppUpdateCard.test.ts` 通過
- [x] 2.4 視窗高度低於 640px 時縮成一排。案例：639px 與 640px 的樣子；五種樣子都放得下，不截斷也不撐寬側欄。驗證：樣式測試通過，並在瀏覽器量過寬度

## 3. 文件與整合檢查

- [x] 3.1 更新 `README.md` 的更新說明（按鈕文字、位置）、`docs/ui-structure-decisions.md` 的側欄、顏色、字級、圓角，以及 `openspec/config.yaml` 的詞彙墓碑（側欄的更新卡片 ← 更新列）。驗證：這三份與 `src` 全文搜尋不到 `Update to `、`Restart to update` 與「更新列」，詞彙墓碑那一行、`docs/release-notes-*` 與封存的 change 除外
- [x] 3.2 用暫存的測試專案在瀏覽器走一遍，開發伺服器照 `openspec/config.yaml` 的起法：切換專案與四頁、加入與移除專案、拖曳排序、16 個專案時展開與捲到底、用鍵盤從頭 Tab 到底、用鍵盤切換專案後接著按 Tab、打開 Settings。驗證：都符合規格（由操作流程驗證覆蓋）
- [x] 3.3 `pnpm test`、`pnpm lint`、`pnpm typecheck` 都沒有錯誤。驗證：三個指令的輸出（由全部測試覆蓋）

## 4. 對照 prototype 最終版本

- [x] 4.1 截 prototype 的基準圖，再照 design「對照 prototype」把每一種畫面截兩邊的圖並排，用程式量位置、寬高、字級與顏色。驗證：沒有跳過任何一種，每種都有數字
- [x] 4.2 逐項處理差異：表內的標明是哪一列，其餘的修到對齊後重新量。驗證：表以外的差異為零
- [x] 4.3 把並排圖打開給使用者看，還不一樣的地方逐項附上原因；同時請使用者在桌面版看過分支線與淡出。驗證：使用者看過並明確說可以，同意保留的寫進 design 的表

## Workflow follow-up

- `center-git-card-when-no-changes` 先收完、合併，再從 `main` 開這筆的分支。兩筆都會改 `docs/ui-structure-decisions.md`。
- 這筆做完再做 `rename-ask-to-ask-ai`，兩筆改同一個檔案。
- 下次發版後，用舊版在 App 內更新一次，看過卡片的四種狀態。
