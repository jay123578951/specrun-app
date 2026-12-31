# Tasks

**交付條件**：第 3 段沒有全部通過之前，不能回報完成，也不能封存。做法與標準見 design「對照 prototype」。

**安全**：會寫入 git 的操作只在暫存資料夾的 repo 執行，遠端用本機的 bare repo。

## 1. 版面

- [x] 1.1 `view.ts` 拆成 `asideVisible` 與 `gitCentered`，照 design D2。案例：打開 change 時右欄展開與收起、`No active changes` 時收起過 `Details`、git 還沒讀到、讀取失敗、不是 git repo、沒有安裝 git、載入中、openspec 無法執行、停在別頁。驗證：`view.test.ts` 通過
- [x] 1.2 `ChangesPage.vue`、`NoActiveChanges.vue`、`ChangeDetails.vue` 照 design D1、D3 改成由上往下排。案例：順序為標題、說明、卡片、Parked；有卡片時沒有圖示，沒有用 git 時有圖示；沒有 Parked 時沒有那個標題；Restore 途中那一筆留在原位；`Not live` 在主區右上角而且不隨內容捲動；捲到底後打開一筆 Parked 再回來，從最上面開始。驗證：`ChangesPage.test.ts`、`NoActiveChanges.test.ts`、`ChangeDetails.test.ts` 通過
- [x] 1.3 卡片換位置時不重建。案例：推完唯一一筆封存後卡片是同一個 DOM 節點，焦點在卡片上；在中間打開 commit 的彈窗並改了訊息後多出一筆 change，彈窗與訊息都還在；History 開著時換位置，面板不收起。驗證：`ChangesPage.test.ts` 通過，原本「Git 區是同一個，沒有重建」的測試仍在
- [x] 1.4 `GitSection.vue` 的窄視窗樣式只在右欄套用，照 design D3。案例：視窗寬 900px 時，在右欄只有文字，在中間有圖示；`Committing…`、`Merge`、`Push` 三顆在 320px 的卡片裡排在同一行。驗證：`GitSection.test.ts` 通過
- [x] 1.5 底部的提示在這個畫面對整個主區置中。案例：`No active changes` 有卡片、沒有卡片、打開 change 且右欄展開。驗證：`ToastStack.test.ts` 通過
- [x] 1.6 更新 `docs/ui-structure-decisions.md`：這個畫面的示意圖與說明、提示的位置、右欄卡片底色的用途。驗證：全文搜尋不到「沒有進行中的 change 時仍有右欄」這類舊的說法

## 2. 整合檢查

- [x] 2.1 用暫存的測試專案在瀏覽器走一遍，開發伺服器照 `openspec/config.yaml` 的起法：推完唯一一筆封存、在這個畫面 commit、推送被拒後關掉訊息、Park 最後一筆、打開 Parked 再按 Esc、Restore、換到沒有 git 的專案、收起 `Details` 後回到這個畫面。驗證：都符合規格，卡片變高變矮時標題的位置量起來相同（由操作流程驗證覆蓋）
- [x] 2.2 `pnpm test`、`pnpm lint`、`pnpm typecheck` 都沒有錯誤。驗證：三個指令的輸出（由全部測試覆蓋）

## 3. 對照 prototype 最終版本

- [x] 3.1 截 prototype 的基準圖，再照 design「對照 prototype」把 7 種畫面在兩個大小各截兩邊的圖並排，用程式量位置、寬高、字級與顏色。驗證：沒有跳過任何一種，每種都有數字
- [x] 3.2 逐項處理差異：表內的標明是哪一列，其餘的修到對齊後重新量。驗證：表以外的差異為零
- [x] 3.3 把並排圖打開給使用者看，還不一樣的地方逐項附上原因。驗證：使用者看過並明確說可以，同意保留的寫進 design 的表

## Workflow follow-up

- `refresh-on-git-actions` 的改動還沒 commit，跟這筆在同一個工作目錄。先把那筆收完、合併，再從 `main` 開這筆的分支，兩筆才能各自一個 commit。
- 封存後直接改主規格，放進同一個 commit（OpenSpec 不接受在這筆 change 裡改）：`changes-page` 的情境標題「只放 Git 的右欄」改成「卡片在中間」；`git-panel` 的 Purpose 開頭「右欄的 Git 區」改成「Git 區」。
