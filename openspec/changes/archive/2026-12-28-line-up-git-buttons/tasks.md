# Tasks

**交付條件**：第 4 段沒有全部通過之前，不能回報完成，也不能封存。做法與標準見 design「對照 prototype」。

**安全**：會寫入 git 的測試只在暫存資料夾的 repo 執行，遠端用本機的 bare repo。不在使用者的專案上合併或推送。

## 1. 讀取與規則

- [x] 1.1 `GitRepoState` 加上 `unpushedCount`，照 design D2。用真的 git 測：從推過的 `dev` 開出來多 2 個 commit、commit 分散在兩條遠端分支、沒有遠端、有遠端但沒有任何遠端分支的紀錄、推過的分支為 `null`、不在分支上。驗證：`read.test.ts` 通過
- [x] 1.2 `describeGitPanel()` 改成回傳狀態清單與按鈕清單，照 design D1；平常不再跟合併目標比較。規格「按鈕排成一排」與「狀態一種一行」的每個情境各一個案例，另加：單數與複數、合併做到一半、沒有分支。驗證：`rules.test.ts` 通過，合併的彈窗仍拿得到每條分支的比較結果
- [x] 1.3 `GitFailure` 加上 `cause` 與推送的目的地，照 design D3。案例：真的 git 推送被拒時為 `remote-ahead`，連不到、登入失敗、`pre-push` 擋下時沒有。驗證：`actions.test.ts` 通過，狀況改變時的失敗原因文字跟現在相同

## 2. 畫面

- [x] 2.1 `GitSection.vue` 改成標題列的 `History`、分行的狀態、排成一排的按鈕，刪掉「⋯」選單，照 design D4。案例：兩顆都有、只有一顆、沒有按鈕時不留空白、執行中另一顆不能按、連按只執行一次、按 `Merge` 讀取期間顯示進行中、做到一半只有 `Copy`、`History` 在動作進行中仍能按。驗證：`GitSection.test.ts`、`GitSection.repo.test.ts`、`HistoryPanel.test.ts`、`GitMergeDialog.test.ts`、`ChangesPage.test.ts` 通過
- [x] 2.2 失敗的訊息加上 `Copy`，再試一次改成再按同一顆，照 design D3、D4、D5。案例：每一種失敗都有 `Copy`、遠端有新 commit 時複製請人先 fetch 再合併的文字、彈窗的 `Copy` 文字相同、複製失敗不顯示 `Copied`、再試一次先收起訊息。驗證：`GitSection.test.ts` 通過
- [x] 2.3 焦點：`Push` 推完後消失、按鈕全部消失、關閉失敗訊息後，焦點都留在 Git 區而不是 `body`；收起 History 後回到標題列的按鈕。驗證：新的測試通過
- [x] 2.4 更新 `docs/ui-structure-decisions.md` 裡提到主要按鈕、「⋯」與 `History` 位置的段落。驗證：全文搜尋不到描述舊排法的句子

## 3. 整合檢查

- [x] 3.1 用暫存的測試專案走一遍：沒推過的分支合併、合併後推送、推送被拒後複製、關掉訊息再推、在終端機製造衝突、只有一條分支、沒有遠端。驗證：都符合規格，`pnpm test`、`pnpm lint`、`pnpm typecheck` 沒有錯誤（由 gate 覆蓋：操作流程驗證與全部測試）
- [x] 3.2 搜尋整個專案，確認沒有留下只給「⋯」用的程式、樣式與測試。驗證：搜尋結果為零（由 gate 覆蓋：Reviewer 與主對話搜尋）

## 4. 比對 prototype 的樣式

- [x] 4.1 照 design「對照 prototype」把 5 種畫面在兩個大小各截兩邊的圖並排，用程式量位置、寬高、字級與顏色。驗證：沒有跳過任何一種，每種都有數字
- [x] 4.2 逐項處理差異：表內的標明是哪一列，其餘的修到對齊後重新量。驗證：表以外的差異為零
- [x] 4.3 逐項跟使用者確認還不一樣的地方，包含 design 已經列出的，每一項給並排圖與原因。驗證：每一項都有使用者明確的答覆，同意保留的寫進 design 的表

## Workflow follow-up

- 封存時把 `git-panel` 主規格的 Purpose 改掉：現在寫「目前分支的下一步」，改成「目前分支的狀況與做得了的動作」。
- 封存時把 `visual-language` 主規格的情境標題「Git 區的主要按鈕」改成「Git 區的按鈕」。OpenSpec 不接受在這筆 change 裡改既有情境的標題，所以封存後直接改主規格，放進同一個 commit。
- 封存後再開下一筆 change：`Commit`。
