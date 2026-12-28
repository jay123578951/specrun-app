# Tasks

**安全**：會寫入 git 的檢查只在暫存資料夾的 repo 執行，遠端用本機的 bare repo。不在使用者的專案上 commit、合併或推送。

## 1. 推上遠端後換走

- [x] 1.1 `src/stores/detail.ts` 加上 `leavePushed()`，由 `checkArchived()` 呼叫，照 design D2。改寫 `detail.test.ts` 裡「正在看的被推上去：內容不動」，並新增案例：換到最近修改的一筆、沒有別筆時關閉、進行中的 change 推送後不動、git 讀取失敗與 `openArchives` 為 `null` 時不動、推送失敗時不動、沒有遠端時 commit 後換走。驗證：`pnpm vitest run src/stores/detail.test.ts` 通過
- [x] 1.2 等待與取消，照 design D2 第 1 到 4 步。案例：封存清單還沒回來時留在原本內容，回來後直接換到對的那一筆；超過 3 秒照已讀到的換；等待期間自己換走、離開 Changes 頁、切換專案、從連結打開別筆，晚到的結果都不再換；git 與清單先後不同時只換一次。驗證：`detail.test.ts` 通過
- [x] 1.3 一口氣做完，照 design D3。改寫 `detail.test.ts` 的「一口氣做完：留在同一筆」，git 先回來與清單先回來各一個案例，並記錄途中出現過的畫面，確認沒有 `archived` 的標示被畫出來。驗證：`detail.test.ts` 通過
- [x] 1.4 提示，照 design D4。案例：`<name> pushed`、沒有遠端時 `<name> committed`、不含日期前綴、一次推 3 筆只有一則、從別頁回來沒有提示、回來等超過 3 秒後才讀到時有提示。驗證：`detail.test.ts` 與 `App.test.ts` 通過

## 2. 切換選單

- [x] 2.1 `ChangeSwitcher.vue` 拿掉 `Archived` 這一組，`stage` 讀不到時沿用原本的，照 design D5。改寫 `ChangeSwitcher.test.ts` 的「正在看的已經推上去：列在 Archived」與 `detail.test.ts` 的「推送後圖示與數字維持 8/8」，新增「之後讀不到 git，仍列在原本那一組」。驗證：兩個測試檔通過，搜尋不到 `archivedRows(null)`
- [x] 2.2 `ChangesPage.test.ts` 新增：按 `Push` 成功後變成 `No active changes`，Git 區還在，焦點不掉到 `body`；另有一筆進行中時換到它，Git 區不重新載入。驗證：`ChangesPage.test.ts` 通過
- [x] 2.3 更新 `docs/ui-structure-decisions.md`：正在看的被推上去、選單的分組，並在「已推翻的決定」加上這一項與理由。驗證：全文搜尋不到描述舊行為的句子

## 3. 整合檢查

- [x] 3.1 用暫存的測試專案在瀏覽器走一遍，開發伺服器照 `openspec/config.yaml` 的起法：在 App 按 `Push`、在終端機推送後切回、封存到推送一口氣做完、只有一筆、一次推 3 筆、先推 `feat/x` 再合併、propose 後先 commit 並推送、推送失敗。驗證：每一種都符合規格（由操作流程驗證覆蓋）
- [x] 3.2 `pnpm test`、`pnpm lint`、`pnpm typecheck` 都沒有錯誤。驗證：三個指令的輸出（由全部測試覆蓋）

## Workflow follow-up

- `line-up-git-buttons` 也會改 `docs/ui-structure-decisions.md`，但改的是 Git 區的段落，後做的那一筆照當時的內容改。
