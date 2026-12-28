# Tasks

動工前確認 `finish-change-from-git-panel` 已經封存，並以它實際的程式為準核對 design 的 Context。

**交付條件**：做完要跟 prototype 比對樣式，不一樣的地方要跟使用者確認，做法與標準見 design「對照 prototype」。第 5 段沒有全部通過之前，不能回報完成，也不能封存。

**安全**：會寫入 git 的測試只在暫存資料夾的 repo 執行，遠端用本機的 bare repo。

## 1. 讀取與 fetch

- [x] 1.1 在 `src/api/git/` 加上讀取樹狀圖與讀取一筆 commit，照 design D1。用真的 git 測：兩個遠端、標籤、合併的 commit、第一筆 commit、檔名含中文與空白、二進位檔、超過 10,000 筆、不合格式的編號。驗證：新的測試通過
- [x] 1.2 加上 fetch 與上次時間的判斷，照 design D1、D2。案例：沒有新東西、有新分支、一個遠端失敗另一個成功、逾時、使用者設定了 `fetch.prune=true` 仍不清掉、本地分支與工作區不變、`FETCH_HEAD` 為 0 位元組與不存在、網址裡的密碼被遮住。驗證：新的測試通過
- [x] 1.3 桌面版與 web 版接上三個動作，web 版的 fetch 只收 `application/json` 並檢查專案路徑在清單內。驗證：`desktop-gateway.test.ts`、`web-gateway.test.ts` 通過，並以 `curl` 對暫存 repo 各呼叫一次
- [x] 1.4 `stores/git.ts` 加上樹狀圖資料、fetch 的狀態與 10 分鐘的判斷。案例用假時鐘：剛拿過、很久沒拿、失敗後不自動重試、手動不受限制、合併或推送進行中略過、途中切換專案、結束後 Git 區重讀。驗證：`git.test.ts` 通過

## 2. 樹狀圖的計算

- [x] 2.1 新增 `src/utils/branch-tree.ts`，照 design D3。案例：三條在同一條線上、分出去再合回來、同一筆 commit 有多條分支、沒有共同來源的兩段歷史、目前分支在最左邊、中間的數量、展開 20 筆與剩下的數量、超過 26 條線、簽出單一 commit。驗證：`branch-tree.test.ts` 通過
- [x] 2.2 用 1,600 筆 commit、50 條分支的假資料量計算時間。驗證：`My branches` 與 `All` 各在 50 毫秒以內，超過時照 design D1 改寫並重新量

## 3. 畫面

- [x] 3.1 新增 `HistoryPanel.vue` 與 Git 區的 `History` 按鈕，照 design D4。規格「打開與收起 History」的每個情境各一個案例，另加：Settings 開著時 Esc 不收起面板、焦點回到按鈕。驗證：`HistoryPanel.test.ts`、`GitSection.test.ts` 通過
- [x] 3.2 新增 `BranchTree.vue` 與 `My branches`／`All`。案例：規格「樹狀圖一格一條分支」「中間的 commit 收成數字」「My branches 與 All」「複製分支名稱與編號」的每個情境，另加鍵盤操作。驗證：`BranchTree.test.ts` 通過，並對照畫面 1、2、3、6
- [x] 3.3 新增 commit 內容的面板。規格「看一筆 commit 的內容」的每個情境各一個案例，另加：快速點兩筆時只顯示後面那一筆。驗證：`CommitDetails.test.ts` 通過，並對照畫面 4、5
- [x] 3.4 加上 `Fetch`、時間與失敗的訊息。案例：進行中、成功、沒有新東西、失敗、沒有遠端、時間每分鐘更新。驗證：`HistoryPanel.test.ts` 通過，並對照畫面 7
- [x] 3.5 線的顏色加進 `tokens.css`，確認分支名稱在自己的底色上對比不低於 4.5:1。更新 `docs/ui-structure-decisions.md`：History 的入口、這次不做的 Branches 清單與合併，以及使用者說之後要加回來。驗證：`tokens.test.ts` 通過

## 4. 整合檢查

- [x] 4.1 起 dev server，用暫存的測試專案走一遍：打開、切換 `All`、展開、看 commit、按上一筆、另一個 clone 推新的分支後按 Fetch、連續開關五次確認只自動 fetch 一次、斷線時打開。驗證：都符合規格，`git reflog` 與 `git status` 前後相同，`pnpm test`、`pnpm lint`、`pnpm typecheck` 沒有錯誤
- [x] 4.2 桌面版走一次 4.1，遠端各用一次 https 與 ssh，確認不會卡住等待登入。驗證：兩種都實際操作過

## 5. 比對 prototype 的樣式

- [x] 5.1 照 design「對照 prototype」把 7 種畫面在兩個大小各截兩邊的圖並排，用程式量位置、寬高、字級與顏色。驗證：沒有跳過任何一種，每種都有數字
- [x] 5.2 逐項處理差異：表內的標明是哪一列，其餘的修到對齊後重新量。驗證：表以外的差異為零，位置與寬高相差都在 2px 以內
- [x] 5.3 逐項跟使用者確認還不一樣的地方，包含 design 已經列出的。每一項給兩邊的並排圖、寫明差在哪裡與原因。使用者要改成跟 prototype 一樣的就改，改完重新比對那個畫面。驗證：每一項都有使用者明確的答覆，沒有自行決定保留的差異；使用者同意保留的都寫進 design 的表

## 6. 驗收後的修正

- [x] 6.1 檔名、檔案路徑與版本號改成一般字體，照規格「等寬字體只用於程式文字」：commit 內容的檔名與資料夾、文件上方的檔案路徑、Settings 的三個路徑、輸入 openspec 路徑的格子與所有版本號。`docs/ui-structure-decisions.md` 補上新的分法。驗證：`typography.test.ts`、`CommitDetails.test.ts` 改成檢查新規則並通過
- [x] 6.2 讀取一筆 commit 也收 64 碼的編號，跟合併、推送共用同一條檢查。驗證：以 `--object-format=sha256` 建立的 repo 讀得到 commit 內容，41 碼與 63 碼仍然拒絕
- [x] 6.3 partial clone 的案例：缺少檔案內容時讀得到，連不到遠端時算讀取失敗。驗證：新的測試通過
- [x] 6.4 重新跟 prototype 比對畫面 4、5，兩個大小都要。驗證：檔名與資料夾的字體、位置、寬高跟 prototype 相同，表以外的差異為零
