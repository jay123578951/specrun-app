# Tasks

**安全**：會寫入 git 的測試與走查只在暫存資料夾的 repo 執行，遠端用本機的 bare repo。不在使用者的專案上 commit、合併或推送。

## 1. 讀取檔案清單

- [x] 1.1 狀態多帶 `uncommittedFiles`，照 design D1。用真的 git 測：改、刪、還沒加入 git、`git mv`、換成符號連結、加入後又刪掉、`git mv` 後又刪掉、`git rm --cached` 後留在資料夾裡、檔名有空白與中文、照路徑排列、超過 300 個時截斷而數量不變。驗證：`parse.test.ts` 與 `read.test.ts` 通過
- [x] 1.2 `describeGitPanel()` 指出哪一行是未 commit 的檔案數，照 design D3。案例：一般、不在分支上、都 commit 了、合併做到一半、還沒有任何 commit。驗證：`rules.test.ts` 通過

## 2. 檔案清單元件

- [x] 2.1 從 `CommitDetails.vue` 抽出 `GitFileList.vue`，照 design D2，並支援 `R` 與原本的路徑。驗證：`CommitDetails.test.ts` 不改斷言就通過，新的 `GitFileList.test.ts` 通過，`History` 看 commit 的畫面改之前與改之後的截圖沒有差異

## 3. 三個看得到清單的地方

- [x] 3.1 `3 uncommitted` 可以按，打開 `Uncommitted files`，照 design D3 與 D4。規格「從 Git 區查看未 commit 的檔案」與「未 commit 檔案的彈窗開著時」的每個情境各一個案例，另加：先按 `3 uncommitted` 再按 `Merge`、先按 `Merge` 再按 `3 uncommitted`、讀取期間切換專案。驗證：`GitSection.test.ts`、`GitSection.repo.test.ts` 通過
- [x] 3.2 推送與合併的彈窗可以展開檔案，照 design D5。規格「在推送與合併的彈窗裡展開檔案」的每個情境各一個案例，另加：清單不在 `role="status"` 裡、展開期間重新讀取仍然展開。「檔案很多」要看實際的捲動，由 4.1 驗證。驗證：`GitPushDialog.test.ts` 與 `GitMergeDialog.test.ts` 通過
- [x] 3.3 更新 `docs/ui-structure-decisions.md`：三個地方怎麼看檔案、`Uncommitted files` 彈窗用到的顏色與字級、`R` 的顏色。驗證：Git 區、推送與合併的段落都寫到

## 4. 整合檢查

- [x] 4.1 用暫存的測試專案在瀏覽器走一遍：從 Git 區打開、數字是舊的、都 commit 了、不在分支上、推送與合併的彈窗展開與收起、合併有衝突時展開、102 個與 312 個檔案、視窗寬 900px。驗證：都符合規格，`pnpm test`、`pnpm lint`、`pnpm typecheck` 沒有錯誤（由操作流程驗證與全部測試覆蓋）
- [x] 4.2 把三個地方的截圖做成一頁給使用者看，跟 `History` 的檔案清單並排。驗證：使用者明確同意

## Workflow follow-up

- 封存後開 `Commit`，彈窗裡的檔案用 `GitFileList.vue`。
