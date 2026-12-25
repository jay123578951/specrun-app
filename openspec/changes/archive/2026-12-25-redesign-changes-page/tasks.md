# Tasks

動工前確認 `restyle-toasts-as-pills` 已經封存。

**交付條件**：畫面要對齊 prototype 的最終版本，做法與標準見 design「對照 prototype」。第 8 段沒有全部通過之前，不能回報完成，也不能封存。

## 0. 對照的基準

- [x] 0.1 照 design「對照 prototype」打開 prototype，把 13 種畫面在兩個大小各截一張，放在 `.claude/debug/changes-page-reference/`，並記下 `src/`、`public/`、`data/` 各檔案的 `shasum`。驗證：26 張圖都在、每張都是對的情況（不是「真實資料」），`git status` 看不到這些檔案
- [x] 0.2 用 `data/change-samples.json` 的內容在暫存資料夾寫好建立測試專案的指令稿，能切換 13 種畫面需要的組合。驗證：每一種組合的 `openspec list --json` 筆數與任務數，跟 prototype 畫面上的數字相同

## 1. 分段與資料

- [x] 1.1 照 design D4 新增 `src/utils/task-sections.ts`。案例：11 段中第 8 段做一部分、標題開頭的編號省略、沒有任務的分段不計、沒有 `##` 時為一段 `Tasks`、全部做完時沒有目前分段、`*` 與大寫 `X` 也算、CRLF 檔案。驗證：新的測試檔通過，各段總數相加等於 `countTasks()` 的結果
- [x] 1.2 在 `ParkedSummary` 加 `currentSection`，由 `normalize-parked.ts` 算出。案例：做到一半、全部做完為 `null`、沒有 tasks 檔為 `null`。驗證：`normalize-parked.test.ts`、`desktop/parked.test.ts` 通過
- [x] 1.3 照 design D7 在 `changes.ts` 加 `live` 與 `checkLive()`。案例用假時鐘：第一次沒接上、1.5 秒後接上，全程為 `true`；兩次都沒接上才為 `false`；之後接上會恢復；診斷取不到時維持原值；等待期間換專案時作廢。驗證：`changes.test.ts` 通過

## 2. 打開哪一筆

- [x] 2.1 照 design D1 在 `detail.ts` 加 `reselect()`，取代四處 `close()`，並改搬移失敗的處理。表格每一列各一個案例，另加：Restore 成功時內容沒有清空過、分頁不變；Park 失敗留在同一筆；Restore 失敗且已從 Active 點開時改回 Parked；清單讀取失敗時不動。驗證：`detail.test.ts` 通過
- [x] 2.2 照 design D2 改 `view.ts`、`syncWithChanges()` 與 `App.vue` 的啟動順序。案例：去 Specs 再回來仍是同一筆同一分頁並重新取得一次；離開期間收到通知不重新取得內容；離開期間被封存，回來是最近改過的那一筆；切換專案後打開新專案的第一筆；Roadmap 連結找得到與找不到各一。驗證：`view.test.ts`、`projects.test.ts`、`roadmap.test.ts` 通過
- [x] 2.3 照 design D4 在 `detail.ts` 提供快取裡的目前分段，以及「只重抓比快取新的」。案例：快取較新時不抓、較舊時抓一次、沒有快取時回傳 `null`。驗證：`detail.test.ts` 通過

## 3. 標題列與選單

- [x] 3.1 從 `ChangeRow.vue` 抽出 `ParkButton.vue`，外觀、停用原因、搬移中的樣子不變。驗證：原本 `ChangeRow.test.ts` 裡按鈕的案例搬過來後通過
- [x] 3.2 照 design D5 新增 `ChangeSwitcher.vue` 的名稱與按鈕。案例：只有 1 筆時沒有按鈕；3 筆與 7 筆進行中；1 筆進行中加 Parked；正在看 Parked。驗證：`ChangeSwitcher.test.ts` 通過，並對照基準圖 1、5、6、11
- [x] 3.3 加上選單的開合與內容，新增 `--sr-menu`。案例用假時鐘：停 120ms 展開、更短不展開、離開 200ms 收起、移到選單途中不收起、按一下固定、Esc 收起並把焦點還給按鈕、點外面收起；兩組的順序；第二行有無分段；按 Park 不換筆也不收起；同名的 Active 與 Parked 只有一筆是選中。驗證：`ChangeSwitcher.test.ts` 通過；`tokens.test.ts` 確認三階文字在選單底色與選中底色上不低於 4.5:1；對照基準圖 7

## 4. 右欄

- [x] 4.1 新增 `ChangeDetails.vue` 的 `Status` 與 `Updated`，新增 `--sr-aside`。案例：五種狀態文字、Parked 的第二行、park 時點不明、時間每分鐘更新。驗證：`ChangeDetails.test.ts` 通過；`tokens.test.ts` 確認文字對比；對照基準圖 1 到 4、11
- [x] 4.2 加上 `Progress`，新增 `--sr-track`。案例：橫條各格的顏色（目前這段整格黃色，後面的分段依完成比例）、`Section 8 of 11`、`All 4 sections done`、`No tasks yet`、做完的收合與展開、超過 4 段的收合與展開、換到另一筆時恢復收合、勾選後立即更新。驗證：`ChangeDetails.test.ts` 通過，並對照基準圖 1 到 4、8
- [x] 4.3 照 design D6 在 `view.ts` 加 `detailsCollapsed` 與 `detailsVisible`。案例：存取後重建 store 仍為收起、`localStorage` 丟錯時為展開。驗證：`view.test.ts` 通過

## 5. 組成 Changes 頁

- [x] 5.1 把 `DetailPane.vue` 的淡入抽成 `src/utils/content-fade.ts`，把 `ArtifactPanel.vue` 的內文抽成 `ArtifactBody.vue`。驗證：`DetailPane.test.ts` 與 `DetailPanels.test.ts` 原有案例不改預期就通過
- [x] 5.2 新增 `ChangesPage.vue`：標題列、內容區、右欄、右欄的開關。案例：左右順序；`Check all` 只在可勾選的 tasks 分頁；用鍵盤按 `Check all` 後，寫入中、失敗、全部勾完三種情況焦點都留在這顆按鈕上，停用時按下不會寫入；收起時按鈕有 `Details` 與朝左的圖示；沒有進行中時打開 Parked 有關閉鈕；標題列的空白處可拖動視窗、名稱與按鈕不行。驗證：`ChangesPage.test.ts` 通過，並對照基準圖 1、9、11、13
- [x] 5.3 加上其他畫面：載入中、還沒有專案、不是 openspec 專案、第一次載入失敗、openspec 無法執行的橫幅、`No active changes` 與 Parked 清單、單筆讀取失敗。文字沿用現有的，拿掉提到拖曳的那一句。每種各一個案例。驗證：`ChangesPage.test.ts` 通過，並對照基準圖 10、12
- [x] 5.4 加上 `Not live`、`Not refreshed` 與 Refresh。案例：平常都沒有；各自出現；同時成立只寫 `Not refreshed`；`No active changes` 時出現在右上角；按下後清單、Parked、內容都重新取得。驗證：`ChangesPage.test.ts` 通過
- [x] 5.5 `App.vue` 改用 `ChangesPage.vue`，照 design D8、D11 接上切回視窗重讀與鍵盤，照 D2 還原捲動位置。案例：3 秒內多次 `focus` 只重讀一次；停在 Roadmap 時一併重讀；↑↓ 捲動不換筆；Esc 的三種情況；其他三頁的鍵盤案例不變。驗證：`App.test.ts` 通過
- [x] 5.6 照 design D10 改 `ToastStack.vue` 的右邊界。案例：右欄展開、收起、其他頁、Settings 開著。驗證：`ToastStack.test.ts` 通過

## 6. 移除舊的部分

- [x] 6.1 刪除 `ChangeList.vue`、`ArtifactPanel.vue`、`ParkedDropZone.vue`、`ChangeRow.vue` 與它們的測試（Parked 清單改由 5.3 的 `NoActiveChanges.vue` 列出，不用 `ChangeRow.vue`），刪掉 `StateNotice.vue` 的 `target`、`interactions.css` 的拖曳樣式。`formatCreatedAt`、`formatCreatedAtFull` 仍由 `RoadmapPanel.vue` 的更新時刻使用，不刪，改名為 `formatDateTime`、`formatDateTimeFull`。驗證：在 `src/` 搜尋 `dragStart`、`card-dragging`、`formatCreatedAt` 都沒有結果，`pnpm typecheck`、`pnpm lint` 通過
- [x] 6.2 更新 `docs/ui-structure-decisions.md`：畫面示意圖、主區兩組、詳情並排、鍵盤、色票、已推翻的決定（拖曳 Park、詳情與清單並排在 Changes 頁）。在 `openspec/config.yaml` 的詞彙說明加上「切換選單 ← Changes 頁的清單、拖曳 Park」，並註明「詳情與清單並排」只剩三頁。驗證：在文件搜尋 `拖曳`，剩下的都在講專案排序或已推翻的決定

## 7. 整合檢查

- [x] 7.1 起 dev server，在瀏覽器走一遍 `changes-page` 的情境：0、1、3 筆進行中，有無 Parked，封存正在看的那一筆，Park 與 Restore，去別頁再回來，收起右欄後重新整理。視窗 1280×800 與 900×600 各看一次，沒有橫向捲軸、按鈕沒有超出。另外三頁各打開一筆確認沒變。驗證：都符合規格，`pnpm test`、`pnpm lint`、`pnpm typecheck` 沒有錯誤（由 gate 覆蓋：操作流程驗證與全部測試）
- [x] 7.2 桌面版確認：切到別的 App 再切回來會重讀、標題列空白處能拖動視窗、重開 App 後右欄維持收起。驗證：三項都實際操作過；切回來沒有重讀時照 design 的 Risks 改用 Tauri 的焦點事件（使用者 2026-12-25 驗收通過）

## 8. 對齊 prototype 才能交付

- [x] 8.1 用 0.2 的測試專案，把 App 的 13 種畫面在兩個大小各截一張，跟基準圖並排。用程式量兩邊標題列、切換按鈕、選單、內容區、右欄、進度橫條與分段清單的位置、寬高、字級與顏色。列出所有差異。驗證：13 種畫面、兩個大小都有並排圖與量到的數字，沒有跳過任何一種
- [x] 8.2 逐項處理 8.1 的差異：在 design「跟 prototype 刻意不同的地方」裡的標明是哪一列，其餘的改程式後重新截圖、重新量。驗證：表以外的差異為零，位置與寬高相差都在 2px 以內
- [x] 8.3 兩邊實際操作一遍並比對：滑過與按一下展開選單、收起選單、換到另一筆、展開分段、收起右欄、捲動。驗證：行為與時間相同，不同的已照 8.2 處理
- [x] 8.4 把並排圖、刻意不同的清單、另外兩張 prototype 沒有的畫面（`Not live`、收起時的 `Details`）交給使用者看。驗證：使用者明確說可以。使用者指出的差異改完後，從 8.1 重跑受影響的畫面（使用者 2026-12-25 驗收通過）

## Workflow follow-up

- 同步規格時，一併改 `openspec/specs/change-list/spec.md` 與 `openspec/specs/artifact-view/spec.md` 的 Purpose，拿掉「主畫面以清單呈現」與「清單旁並排」套用在 Changes 頁的說法。
