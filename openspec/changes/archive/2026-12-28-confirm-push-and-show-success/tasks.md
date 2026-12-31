# Tasks

**安全**：會寫入 git 的測試與走查只在暫存資料夾的 repo 執行，遠端用本機的 bare repo。不在使用者的專案上合併或推送。

## 1. 讀取與推送

- [x] 1.1 `unpushedCount` 移到 `GitBranch`，讀取選項加上 `countAll`，照 design D1；網頁版的 `git.get.ts` 與 `web-gateway.ts`、桌面版一起傳。用真的 git 測：沒推過的別條分支、推過的、對應到不同名稱、有同名遠端但沒設定對應、跟標籤同名、沒有遠端；平常的讀取只數目前分支。驗證：`read.test.ts`、`web-gateway.test.ts`、`server/utils/git.test.ts` 通過
- [x] 1.2 `pushDestination()` 可以指定分支，新增 `pushableCount()`，`Push` 只在大於 0 時出現，照 design D1。規格「按鈕排成一排」的每個情境各一個案例。驗證：`rules.test.ts` 通過
- [x] 1.3 `pushBranch()` 可以推別條分支，推送前比對 `sha` 與目的地，照 design D2。用真的 git 測：推 `main` 時目前分支、工作區與暫存的檔案都不變，另一條沒推的分支沒有被推上去；沒推過的別條分支會記住對應；`sha` 變了就不推；做到一半時不推。驗證：`actions.test.ts` 通過

## 2. 彈窗

- [x] 2.1 抽出 `GitDialog.vue`，`GitMergeDialog.vue` 改用它，照 design D4。驗證：`GitMergeDialog.test.ts` 不改斷言就通過，合併的彈窗改之前與改之後的截圖沒有差異
- [x] 2.2 新增 `GitPushDialog.vue`。規格「推送的彈窗」的每個情境各一個案例，另加：單數與複數、推到不同名稱的遠端分支、連按兩下只推一次。驗證：`GitPushDialog.test.ts` 通過
- [x] 2.3 `GitSection.vue` 按 `Push` 改成打開彈窗，照 design D3。案例：讀取期間顯示進行中、讀完沒有東西可以推就不打開、`Merge` 與 `Push` 先後按只開後按的、關閉後焦點回到 `Push`、推送失敗後再按也會再跳。驗證：`GitSection.test.ts`、`GitSection.repo.test.ts`、`ChangesPage.test.ts`、`ChangeDetails.test.ts`、`HistoryPanel.test.ts` 通過
- [x] 2.4 推別條分支失敗的標題、訊息何時消失與複製的文字，照 design D5。驗證：`stores/git.test.ts` 與 `GitSection.test.ts` 通過

## 3. 成功的提示

- [x] 3.1 提示多一種成功的樣子，同來源的成功提示原地換掉文字，照 design D6。案例：三種圖示、`role`、6 秒後消失、滑鼠停著不消失、換掉文字後重新計時。驗證：`ToastStack.test.ts` 與 `stores/changes.test.ts` 通過
- [x] 3.2 合併與推送成功時發出提示。規格「成功的提示」的每個情境各一個案例。驗證：`stores/git.test.ts` 通過
- [x] 3.3 `add-report pushed` 與 `committed` 改成成功的提示，跟推送的那一則只留一則。案例：封存清單已經讀好、還沒讀好要等、在終端機推送。驗證：`stores/detail.test.ts` 與 `ChangesPage.test.ts` 通過
- [x] 3.4 合併與推送失敗時也發出提示，照 design D7。規格「失敗的提示」的每個情境各一個案例，另加：`Branch not deleted`、`Some files differ`、先成功再失敗。驗證：`stores/git.test.ts`、`stores/changes.test.ts`、`GitSection.test.ts` 通過

## 4. 文件與整合檢查

- [x] 4.1 更新 `docs/ui-structure-decisions.md`：「推送不再確認」、`Push` 出現的條件、提示的三種圖示、完成的顏色用在哪裡。驗證：全文搜尋不到舊的說法
- [x] 4.2 用暫存的測試專案在瀏覽器走一遍：推目前分支、推別條分支、第一次推的分支、取消、推送被拒後再推、合併成功、合併成功但分支沒刪掉、推送後換到下一筆 change。驗證：都符合規格，`pnpm test`、`pnpm lint`、`pnpm typecheck` 沒有錯誤（由 gate 覆蓋：操作流程驗證與全部測試）
- [x] 4.3 在有 44 條分支的專案（唯讀，只打開彈窗、不推送）量按下 `Push` 到彈窗出現的時間。驗證：回報數字，超過 1 秒就說明花在哪裡（實測 0.13 到 0.19 秒；project-1 現在只有 6 條本地分支，用它的副本補到 44 條量）
- [x] 4.4 把推送的彈窗與三種提示的截圖做成一頁給使用者看，推送的彈窗跟合併的彈窗並排。驗證：使用者明確同意

## Workflow follow-up

- 封存後，下一筆 `Commit` 的彈窗直接用 `GitDialog.vue`。
