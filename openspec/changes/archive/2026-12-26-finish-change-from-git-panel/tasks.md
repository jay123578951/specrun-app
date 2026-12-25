# Tasks

**交付條件**：做完要跟 prototype 比對樣式，不一樣的地方要跟使用者確認，做法與標準見 design「對照 prototype」。第 7 段沒有全部通過之前，不能回報完成，也不能封存。

**安全**：所有會寫入 git 的測試與操作，只能在暫存資料夾的 repo 執行，遠端用本機的 bare repo。不在使用者的專案上按 Merge 或 Push。

## 1. 讀取與判斷

- [x] 1.1 新增 `src/api/git/` 的 `args.ts`、`parse.ts` 與型別，照 design D2。案例：兩個遠端、對應的遠端名稱不同、`gone`、檔名含空白與中文、衝突的檔案、reflog 的本地與遠端與 commit 編號三種來源。驗證：`parse.test.ts` 通過
- [x] 1.2 新增 `rules.ts`：長期分支、預設目標、主要按鈕、「⋯」、狀態那一行的文字。規格「分辨長期分支與開發分支」「主要按鈕」「預設的合併目標」的每個情境各一個案例，另加 `demo` 這類推過但沒有紀錄的分支，與 `feat/x` 曾合併過 `jay` 的情況。驗證：`rules.test.ts` 通過

## 2. 執行

- [x] 2.1 新增 `actions.ts` 的合併，照 design D3。用真的 git 在暫存資料夾測：正常合併並刪除、有未 commit 與已暫存的修改時檔案內容與修改時間不變、目標途中被改、目標在別的 worktree、接不上去、`post-checkout` 失敗但已切換、切換失敗後目標恢復、刪除失敗。驗證：`actions.test.ts` 通過，每個失敗案例都檢查 repo 沒有多餘的改變
- [x] 2.2 加上推送與失敗分類，照 design D4，遠端用 bare repo。案例：推過的、第一次推且有兩個遠端、沒有 `origin`、被拒、連不到、逾時、網址裡的密碼被遮住、系統語言為中文時仍分得出原因。驗證：`actions.test.ts` 通過
- [x] 2.3 桌面版 `src/api/desktop/git.ts`：用 `spawnBin()`，帶登入 shell 的 `PATH`，沿用 `roadmap.ts` 的 `xcode-select` 檢查（抽成共用）。驗證：`desktop/git.test.ts` 與原有的 `roadmap.test.ts` 通過
- [x] 2.4 web 版 `server/utils/git.ts` 與三個端點，照 design D9。案例：清單外的專案路徑、不存在的分支、`-` 開頭的分支名稱都被拒絕。驗證：測試通過，並以 `curl` 對暫存 repo 各呼叫一次
- [x] 2.5 在 gateway 加上三個方法，兩種執行形態都接上。驗證：`desktop-gateway.test.ts`、`web-gateway.test.ts` 通過

## 3. 狀態

- [x] 3.1 新增 `stores/git.ts`，照 design D5。案例：重讀合併成一次、晚到的結果不蓋到新專案、動作進行中不能再按、推送途中切換專案、失敗在分支或 commit 改變後消失、刪除失敗不擋下一步、移除專案後清掉。驗證：`git.test.ts` 通過
- [x] 3.2 接上 `App.vue` 與 `projects.ts` 的觸發點。驗證：`App.test.ts`、`projects.test.ts` 通過，讀取 git 失敗時 change 清單照常載入

## 4. Git 區

- [x] 4.1 新增 `GitSection.vue` 並放進 `ChangeDetails.vue`，包含「⋯」選單與讀不到 git 的五種說明。案例：規格「Git 區的位置與內容」「沒有分支或讀不到 git」「動作進行中」的每個情境、選單的鍵盤操作與 Esc。驗證：`GitSection.test.ts` 通過，並對照畫面 1、2、3、8、9
- [x] 4.2 把 `ToastDetails.vue` 改成共用的 `ErrorDetails.vue`，照 design D7。驗證：原有 `ToastDetails.test.ts`、`ToastStack.test.ts` 的案例只改元件名稱與參數，預期結果不變
- [x] 4.3 加上失敗訊息、`Copy for Claude` 與再試一次，並在 `ask-claude.ts` 新增三種文字。驗證：`GitSection.test.ts`、`ask-claude.test.ts` 通過，並對照畫面 4、5
- [x] 4.4 新增 `GitMergeDialog.vue`，照 design D8。規格「合併的彈窗」「目標有這條分支沒有的 commit」的每個情境各一個案例，另加：打開期間分支改變就關閉、關閉後焦點回到按鈕。驗證：`GitMergeDialog.test.ts` 通過，並對照畫面 6、7

## 5. 右欄與記號

- [x] 5.1 照 design D6 改 `view.ts`、`ChangesPage.vue`、`ToastStack.vue`，讓 `No active changes` 保留只放 Git 的右欄。案例：右欄原本收起、不是 git repo、第一次讀取期間、載入中、openspec 無法執行、`Not live` 的位置、提示的位置。驗證：`view.test.ts`、`ChangesPage.test.ts`、`ToastStack.test.ts` 通過，並對照畫面 10
- [x] 5.2 加上側欄的警示圖示與右欄開關的紅點，警示圖示放在專案右側最左邊，跟現有的數字或狀態圖示並存。驗證：`ProjectSwitcher.test.ts`、`ChangesPage.test.ts` 通過，並對照畫面 11
- [x] 5.3 更新 `docs/ui-structure-decisions.md`：右欄多了 Git、沒有進行中的 change 時的版面、Git 區的範圍與不做的項目。驗證：文件的示意圖與實際畫面一致

## 6. 整合檢查

- [x] 6.1 起 dev server，用暫存的測試專案與 bare repo 走完整個收尾：封存唯一一筆、在終端機 commit、切回視窗、Merge 並刪除分支、Push。再走一次遠端被別人推過的情況。驗證：每一步的畫面符合規格，最後 `git log`、`git branch -a` 的結果正確，`pnpm test`、`pnpm lint`、`pnpm typecheck` 沒有錯誤（由 gate 覆蓋：操作流程驗證、全部測試）
- [ ] 6.2 桌面版用同一個測試專案走一次 6.1。另外從 Finder 啟動，確認 `pre-push` 程式找得到 node。驗證：兩項都實際操作過（2026-12-26 歸檔時還沒有結果：自動檢查只跑得到瀏覽器版，桌面版沒有實際操作過）

## 7. 比對 prototype 的樣式

- [x] 7.1 照 design「對照 prototype」把 11 種畫面在兩個大小各截兩邊的圖並排，用程式量位置、寬高、字級與顏色。驗證：沒有跳過任何一種，每種都有數字
- [x] 7.2 逐項處理差異：表內的標明是哪一列，其餘的修到對齊後重新量。驗證：表以外的差異為零，位置與寬高相差都在 2px 以內
- [x] 7.3 逐項跟使用者確認還不一樣的地方，包含 design 已經列出的。每一項給兩邊的並排圖、寫明差在哪裡與原因。使用者要改成跟 prototype 一樣的就改，改完重新比對那個畫面。驗證：每一項都有使用者明確的答覆，沒有自行決定保留的差異；使用者同意保留的都寫進 design 的表

## 8. 驗收後的修改：自己選合併目標

- [x] 8.1 `rules.ts`、`read.ts`、`parse.ts`、`args.ts`、`actions.ts`、`types.ts` 改成規格「主要按鈕」「記住合併目標」：刪掉長期分支與合併紀錄的判斷、讀 reflog 的部分、`undo merge` 的特別處理；記住的目標由呼叫端傳入。驗證：`rules.test.ts`、`actions.test.ts`、`args.test.ts`、`parse.test.ts` 通過，規格表格每一列與每個情境各一個案例
- [x] 8.2 `stores/git.ts` 記住合併目標，照 design D5。案例：重開後保留、每個專案各自記、記住的分支被刪掉、`localStorage` 不能用、移除專案後清掉、取消不記。驗證：`git.test.ts`、`projects.test.ts` 通過
- [x] 8.3 `GitSection.vue` 與 `GitMergeDialog.vue`：按鈕固定寫 `Merge`；「⋯」收其他能做的動作；彈窗預設記住的目標，不知道時留空；推過的分支預設不勾刪除。驗證：`GitSection.test.ts`、`GitMergeDialog.test.ts`、`GitSection.repo.test.ts` 通過，含主線叫 `trunk` 又沒有遠端的完整流程
- [x] 8.4 `Copy for Claude` 全部改成 `Copy`，包含提示的彈窗；畫面說明與複製的文字不提 Claude。驗證：`ErrorDetails.test.ts`、`ToastStack.test.ts`、`ask-claude.test.ts` 通過，`src/` 的畫面文字搜尋不到 `Claude`
- [x] 8.5 更新 `docs/ui-structure-decisions.md` 的 Git 區、`Copy` 與實心按鈕的敘述。重新比對受影響的畫面（1、2、3、4、5、6、7、8、9、10、11），更新並排圖與 `量測.md` 的待確認清單。驗證：文件與畫面一致，新的差異都列進清單

## 9. 驗收後的修改：兩張卡片、沒有衝突就直接合併

- [x] 9.1 `src/api/git/`：事前檢查衝突（`previewMerge`）與目標有新 commit 時的合併，照 design D3。案例：沒有衝突、有衝突、檔名含中文與空白、沒有共同來源、git 不支援 `--write-tree`、逾時；未 commit 的修改重疊與不重疊、未追蹤的檔案重疊、已暫存的修改保留、途中目標或目前分支多了 commit、沒有設定 git 身分、合併後刪除分支。驗證：`actions.test.ts`、`args.test.ts`、`parse.test.ts` 通過，合併的案例用暫存資料夾的真 repo，檢查 commit 的兩個 parent、訊息與檔案內容
- [x] 9.2 桌面版與 web 版的 `previewMerge`，照 design D9。案例：專案不在清單內、編號不是十六進位、內容類型不對。驗證：`desktop/git.test.ts`、`server/utils/git.test.ts`、兩個 gateway 的測試通過
- [x] 9.3 `GitMergeDialog.vue` 顯示檢查中、沒有衝突、有衝突、檢查不出來四種結果，並改 `ask-claude.ts` 的文字。案例：換目標時丟掉晚到的結果、檢查途中不能按 Merge、重讀後 commit 變了要重查、複製的文字列出檔案、本地與遠端各有新 commit 的文字先寫 fetch。驗證：`GitMergeDialog.test.ts`、`GitSection.test.ts`、`GitSection.repo.test.ts`、`ask-claude.test.ts` 通過
- [x] 9.4 `ChangeDetails.vue` 與 `GitSection.vue` 改成兩張卡片，照 design D6。案例：換 change 時 Git 卡片不變、沒有 change 時只有 Git 卡片且在最上面、選單打開的方向、標題是專案名稱。驗證：`ChangeDetails.test.ts`、`GitSection.test.ts` 通過
- [x] 9.5 更新 `docs/ui-structure-decisions.md` 的右欄、Git 區與不做的項目。驗證：文件與畫面一致
- [x] 9.7 審查後的修正，照 design D3「目標有新 commit 時」的第 4 到 6 點與 Risks：`switch` 不蓋掉被忽略的檔案、重疊的兩種原因、有檔案沒更新、換到一半失敗、桌面版逾時先送 SIGTERM。驗證：`actions.test.ts` 用真 repo 測規格「執行合併」新增的每個情境，`GitSection.test.ts` 測 `Some files differ` 的畫面，`cargo test` 測逾時的程式收得到 SIGTERM
- [x] 9.6 用 `q=a` 的 prototype 重新比對 11 種畫面，更新並排圖與 `量測.md`。驗證：design 兩張表以外的差異為零，新的差異都先給使用者看過
