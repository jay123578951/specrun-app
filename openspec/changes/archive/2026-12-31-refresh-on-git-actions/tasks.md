# Tasks

**安全**：會寫入 git 的檢查只在暫存資料夾的 repo 執行，遠端用本機的 bare repo。不在使用者的專案上 commit、合併或推送。

## 1. git 變動通知

- [x] 1.1 `server/utils/change-watcher.ts` 多監看 `.git`，照 design D4。案例用暫存 repo 實際執行 git：commit、push、fetch、切換分支、快轉合併、刪分支各收到通知；連續動作只有一則；只改 `src/` 檔案與執行 App 的讀取指令沒有通知；持續有事件超過 2 秒時先送一則；`.git` 不存在或是檔案時，檔案變動通知照常，`isWatching()` 不變；切換專案後舊專案不再通知。驗證：`pnpm vitest run server/utils/change-watcher.test.ts` 通過
- [x] 1.2 `src/api/desktop/watch.ts` 做同樣的事。案例：監看的路徑是專案實際位置底下的 `.git`；兩個監看互不影響；換專案時兩個都換、途中作廢的那一輪立刻收掉；取消訂閱後不留下監看；停 400ms 送出、滿 2 秒先送。驗證：`src/api/desktop/watch.test.ts` 通過
- [x] 1.3 `Gateway` 加上 `subscribeToGitChanges`，網頁版照 design D3，桌面版接 1.2。案例：`git` 事件只通知 git 的訂閱者，原本的事件只通知檔案變動的訂閱者；兩個訂閱共用一條連線，都取消才關閉；重連後檔案變動的訂閱者收到一次。驗證：`web-gateway.test.ts` 與 `desktop-gateway.test.ts` 通過
- [x] 1.4 兩種監看都略過 `.git` 裡 `specrun-commit-` 開頭的檔案，照 design D6（由 `add-commit-button` 任務 5.4 加入）。案例：只建立與刪除 `specrun-commit-read-<編號>` 與它的 `.lock` 時沒有通知；同一批裡還有 `refs/heads/main` 變動時照常通知一則；用暫存 repo 對未 commit 的檔案實際執行一次 `readUncommittedChanges()`，沒有通知。驗證：`server/utils/change-watcher.test.ts` 與 `src/api/desktop/watch.test.ts` 通過

## 2. 畫面更新

- [x] 2.1 `src/App.vue` 訂閱 git 變動，收到時只重讀 git，卸載時取消。案例：收到通知後 `getGitState` 被呼叫、`listChanges` 沒有；沒有專案時不出錯；History 開著時樹狀圖一起重讀；App 自己推送進行中時畫面維持 `Pushing…`。驗證：`App.test.ts` 通過
- [x] 2.2 `App.test.ts` 新增：不送出 focus 事件，正在看的封存被推上去後，收到 git 變動通知就換走並出現 `<名稱> pushed`；合併的彈窗開著時收到通知，彈窗與選好的目標都留著；commit 的彈窗開著時收到一次通知，只重讀一次檔案，不會一直重讀。驗證：`App.test.ts` 通過
- [x] 2.3 更新 `docs/ui-structure-decisions.md` 的「Watcher 即時回饋」：加上 git 動作後自動更新，以及只改程式碼時不即時的理由。驗證：全文搜尋不到「git 要切回視窗才更新」這類舊的說法

## 3. 整合檢查

- [x] 3.1 用暫存的測試專案在瀏覽器走一遍，開發伺服器照 `openspec/config.yaml` 的起法，全程不送出 focus 事件：在終端機 commit、推送、切換分支、合併後刪分支；正在看的封存被推上去；History 開著時 commit；只改 `src/` 檔案。驗證：每一種都符合規格，並記下從 git 指令結束到畫面更新花了多久（由 gate 覆蓋：操作流程驗證 PASS，2026-12-31；從 git 指令結束到畫面更新花 428 到 609 毫秒）
- [x] 3.2 在開發版桌面 App（`pnpm dev:app`）與終端機並排，對暫存的測試專案 commit 並推送，不點 App。驗證：由使用者看畫面有沒有自己更新（使用者驗收通過，2026-12-31）
- [x] 3.3 `pnpm test`、`pnpm lint`、`pnpm typecheck` 都沒有錯誤。驗證：三個指令的輸出（由 gate 覆蓋：2026-12-31 實跑，5324 個測試全過，lint 與 typecheck 沒有錯誤）

## Workflow follow-up

- `line-up-git-buttons` 改的是 Git 區的按鈕與文字，跟這筆沒有先後關係。規格條文不重疊；`docs/ui-structure-decisions.md` 兩筆都會改，後做的照當時的內容改。
