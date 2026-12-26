# Tasks

**安全**：會寫入 git 的測試與操作，只能在暫存資料夾的 repo 執行，遠端用本機的 bare repo。不在使用者的專案上 commit、合併或推送。

**交付條件**：第 5 段的畫面比對沒有全部通過之前，不能回報完成，也不能封存。

## 1. 從 git 找出還沒推的封存

- [x] 1.1 `src/api/git/` 的 `args.ts`、`parse.ts`、`read.ts`、`types.ts` 加上 `openArchives` 與 `archiveDirs`，照 design D2。用暫存資料夾的真 repo 測：未暫存、已暫存（改名）、commit 後、推送後、推了開發分支、沒有遠端、還沒有任何 commit、在舊封存新增檔案、拉回別人的封存、合併後刪除分支、專案是 repo 的子資料夾、名稱含中文與空白、`archive/` 裡直接放檔案。驗證：新增的 `read.test.ts` 與 `parse.test.ts`、`args.test.ts` 通過
- [x] 1.2 這幾步失敗或逾時時兩個欄位為 `null`，Git 區照常顯示。桌面版與 web 版都帶得到新欄位。驗證：`read.test.ts`、`desktop/git.test.ts`、`server/utils/git.test.ts` 通過

## 2. 資料

- [x] 2.1 `ArchivedSummary` 新增 `lastModified`，照 design D3。缺少或格式不對時為 `null`，不讓整份清單失敗。驗證：`normalize-archived.test.ts` 通過，Archived 頁的測試不用改
- [x] 2.2 `stores/changes.ts` 新增還沒推的封存。案例：沒有時不呼叫 `listArchived()`、版本低於 1.14、這次讀取失敗保留上一次、切換專案後晚到的結果被丟掉、推送後清空。驗證：`changes.test.ts` 通過

## 3. 正在看哪一筆

- [x] 3.1 `stores/detail.ts` 改成三種來源，照 design D4。規格「正在看的那一筆不會自己換掉」與「正在看的那一筆離開進行中之後」的每個情境各一個案例，另加清單比 git 先回來、git 比清單先回來兩種順序，都要檢查中途沒有換到別筆。驗證：`detail.test.ts` 通過
- [x] 3.2 啟動、切換專案、從別頁回來時打開哪一筆，照 design D4 與 D5。規格「一進來就打開一筆」的每個情境各一個案例，另加 git 超過 3 秒沒回來、之後才回來也不換。驗證：`detail.test.ts`、`App.test.ts`、`view.test.ts` 通過
- [x] 3.3 封存的內容與分頁，照 design D6：`specs/` 合成一個分頁、整份唯讀、沒有 `Check all`。封存那一刻分頁與捲動位置不變。驗證：`detail.test.ts`、`ChangesPage.test.ts` 通過
- [x] 3.4 規劃檔連到還沒推的封存時直接打開它。驗證：`view.test.ts` 通過

## 4. 畫面

- [x] 4.1 `ChangeSwitcher.vue`：標籤、切換按鈕的文字與樣式、選單的組。規格「名稱旁的切換按鈕」「切換選單的內容」的每個情境各一個案例。驗證：`ChangeSwitcher.test.ts` 通過
- [x] 4.2 `StatusIcon.vue` 新增還沒推的封存的顏色，`ChangeDetails.vue` 的 `Status` 寫 `Archived`。案例：8/8 為綠色、7/8 為橘色、沒有任務。驗證：`StatusIcon.test.ts`、`ChangeDetails.test.ts` 通過
- [x] 4.3 `ChangesPage.vue`：封存的沒有 Park 與關閉鈕；有還沒推的封存時，打開 Parked 也沒有關閉鈕，Esc 沒有作用。驗證：`ChangesPage.test.ts` 通過
- [x] 4.4 更新 `docs/ui-structure-decisions.md`：正在看的被封存之後、切換按鈕與選單、右欄的狀態、鍵盤、狀態顏色、`Parked` 標籤的樣式。驗證：文件與畫面一致

## 5. 實際操作與畫面比對

- [x] 5.1 用暫存專案實際走一遍：打開 `add-report` → 用 `openspec archive` 封存 → 終端機 commit → 在 App 合併 → 在 App 推送 → 切到 Specs 再回來。另有 `fix-login` 進行中。每一步截圖。驗證：推送前每一步離開再回來都是 `add-report`，推送後才換成 `fix-login`，中途沒有閃過別筆（由操作流程驗證覆蓋）
- [x] 5.2 用暫存專案把封存、commit、推送用一個指令做完，App 停在 `add-report`。驗證：主區仍是 `add-report`，換走後選單沒有它（由操作流程驗證覆蓋）
- [x] 5.3 跟 prototype 比對四種畫面，範圍與標準見 design D7。驗證：差異在 2px 以內，其他差異都先給使用者看過（已量測，差異給使用者看過，選單裡做完的數字維持綠色）
- [x] 5.4 桌面版（`pnpm dev:app`）走一次 5.1。驗證：結果與網頁版相同（使用者驗收通過）

## 6. 收尾

- [x] 6.1 跑全部測試、lint、typecheck。驗證：全部通過（最終版本實跑通過）
- [x] 6.2 請使用者用自己的專案封存一筆後看畫面，這一步只看不按 Merge、Push。驗證：使用者確認（使用者驗收通過）
- [x] 6.3 封存時檢查 `view-branch-history` 的 `visual-language`：它也改了「狀態顏色的意思」，把這次的內容併進去。驗證：`openspec validate --all` 通過，兩筆的內容都在（已併入 `view-branch-history`）
