# Tasks

**安全**：自動測試用假的 `claude` 與 `codex`，不連線、不花額度。只有 6.2 執行真的工具，要先取得使用者同意。

**順序**：1.1 沒有通過就停下來跟使用者重談，不做後面的任務。

## 1. 先確認做得到

- [x] 1.1 用最小的試作確認桌面版的視窗可以在按下按鈕時把 PNG 放進剪貼簿，照 design D6 用 Promise 交給 `ClipboardItem`。會蓋掉使用者剪貼簿的內容，執行前先講。驗證：請使用者在桌面版按一次，貼到接受圖片的軟體看得到圖，結果寫進 design D6，試作的程式刪掉
- [x] 1.2 加入 `mermaid` 13，用到圖才載入。驗證：`pnpm build` 之後主要的檔案沒有變大，mermaid 在另外的檔案裡，實際大小寫進 design

## 2. 追問的資料

- [x] 2.1 `AskRequest` 加上 `earlier`，`askRequestOf()` 檢查格式，兩個 gateway 與 `POST /api/ask` 都傳得到，照 design D1。案例：第一次提問是空的、格式不對被拒絕、前一次沒有回答。驗證：`ask.test.ts`、gateway 與伺服器的測試通過
- [x] 2.2 `buildAskPrompt()` 放進前面的問答，加上畫圖的規則，照 design D1、D8。案例：由舊到新、指定過專案、沒有回答的那一次、換到另一家、前面的回答含有區塊結尾標記與 `$名稱`、沒有任何要求留在或離開原專案的句子、第一次與追問的規則相同。驗證：`prompt.test.ts` 通過
- [x] 2.3 紀錄的排序改用最後一次的時間，照 design D2。案例：好幾次問答存了再讀內容相同、只有一次的舊紀錄讀得出來、最後一次是 `running` 時只有它變成已停止。驗證：`records.test.ts` 通過

## 3. 狀態

- [x] 3.1 `src/stores/ask.ts` 支援追問，拿掉 `askAgain()`，照 design D2。規格「追問」「查詢中先打下一個問題」「查哪些專案」「停止查詢」「離開時繼續查」「沒有回答成功」「保留問過的問題」「刪除問過的問題」的每個情境各一個案例，另加：每一題各自留著打的字與專案、確認工具期間換到別題、晚到的結果不改到前面的問答。驗證：`ask.test.ts` 通過，`src` 裡沒有 `askAgain`

## 4. 追問的畫面

- [x] 4.1 一題列出每一次問答，輸入框固定在底部，照 design D3。案例：打開舊題目捲到最後一次的問題、送出後捲到新的問題、查詢中不能送出而 `Stop` 在送出鈕的位置、停止後焦點在輸入框、工具清單在輸入框上方、失敗的問題可以選取複製。驗證：`AskPage`、`AskTurn`、`AskComposer` 的元件測試通過
- [x] 4.2 問題清單的標題用第一次，時間與專案用最後一次，刪除的說明改成刪掉整題。驗證：`AskHistory.test.ts` 通過
- [x] 4.3 提示在 Ask 頁出現在輸入框上方，照 design D7。案例：輸入框變高、Settings 開著、其他頁的位置不變。驗證：`ToastStack` 的測試通過
- [x] 4.4 更新 `docs/ui-structure-decisions.md` 的 Ask 頁：追問、`Stop` 的位置、提示的位置、拿掉 `Ask again`。在 `openspec/config.yaml` 的詞彙墓碑加上 `Ask again`。驗證：文件裡沒有把 `Ask again` 寫成現在的做法

## 5. 圖與複製

- [x] 5.1 `clean-svg.ts`，照 design D5。案例：外部圖片、連結、`foreignObject`、`script`、事件屬性、`url(https://…)`、`@import`、`data:` 圖片，以及四種正常的圖清理後節點、文字、箭頭都還在。驗證：單元測試通過
- [x] 5.2 `AskDiagram.vue` 與補充內容的切段，照 design D4。規格「回答裡的圖」「圖畫不出來」「圖上的按鈕」的每個情境各一個案例，另加：圖在開頭、中間、結尾、兩張圖、清單裡的 Mermaid、沒有照格式的回答。其他頁的 Markdown 輸出不變。驗證：元件與 `src/markdown/` 的測試通過
- [x] 5.3 複製成圖片，照 design D6。案例：寬圖與長圖的倍率、失敗時的紅色提示與原因。驗證：單元測試通過，並用真的 Chromium 與 macOS 的 WebKit 各轉一張四種圖，看得到中文字與箭頭
- [x] 5.4 `Copy answer`，照 design D6。規格「複製回答」的每個情境各一個案例，另加：表格、巢狀清單、程式碼、英文回答的說明、畫不出來的圖。驗證：單元測試通過
- [x] 5.5 更新 `docs/ui-structure-decisions.md`：圖、圖上的按鈕、放大、`Copy answer`。驗證：都寫到

## 6. 整合檢查

- [x] 6.1 用假的工具在瀏覽器走一遍：問、追問、查詢中先打字、停止、失敗後再問、換一家再追問、打開舊題目追問、四種圖、畫不出來的圖、放大、三種複製、重新整理後都還在、視窗寬 900px。用含有外部圖片與連結的圖確認沒有任何對外連線，包含放大與複製。驗證：都符合規格，`pnpm test`、`pnpm lint`、`pnpm typecheck` 沒有錯誤
- [x] 6.2 取得使用者同意後，真的 Claude Code 與 Codex 各問一題會畫圖的問題，再各追問一次。驗證：兩家的圖都畫得出來，追問知道前面的內容；畫不出來時先調整 design D8 的規則再試
- [x] 6.3 跟 prototype `/?c=a` 並排的截圖做成一頁給使用者看。驗證：使用者明確同意

## Workflow follow-up

- 發布前補做 `ROADMAP.md` 的「Ask 發布前要補做的檢查」。追問做好後，那 8 題裡的 2 題追問可以照原樣問，不用改寫。
- 發布前重讀 Claude Code 的條款（code.claude.com/docs/en/legal-and-compliance）。
