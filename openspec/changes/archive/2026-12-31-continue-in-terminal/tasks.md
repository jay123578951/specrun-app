# Tasks

**安全**：自動測試與瀏覽器檢查用假的 `claude`、`codex`、`osascript`、`open` 與 `rex`，不打開真的終端機、不連線、不花額度。會打開真的終端機或用到額度的任務（1.1、5.3），執行前先跟使用者說一聲。測試用暫存資料夾裡的假專案。

**順序**：1.1 四個終端機都試不成，就停下來跟使用者重談，不做後面的任務。有幾個試不成時照規格不列，把結果告訴使用者後繼續。

## 1. 試開終端機

- [x] 1.1 用 design D3 的做法實際打開 Rex、Ghostty、iTerm、Terminal，AI 工具換成把收到的內容寫進檔案的假指令。從 Finder 打開的小程式執行，不從終端機執行。每個都試：App 沒開著、開著而且有工作在執行、專案位置含中文、空白與單引號、內容含引號、`$(...)`、反引號、換行與 200 KB 的中文；Rex 另外試沒有 session 與有兩個 session。記下：用什麼方法、開新分頁還是視窗、macOS 或終端機有沒有先詢問、會不會每次都問、指令紀錄裡有什麼、結束後停在哪裡。驗證：結果寫進 design 的 Context，每個終端機收到的內容跟送出的逐字相同，暫存的檔案已經刪掉

## 2. 內容與指令

- [x] 2.1 `src/api/ask/handoff.ts`，照 design D1。規格「帶過去的內容」「帶過去前面的問答」「請 AI 先討論」的每個情境各一個案例，另加：沒有照格式的回答、沒有行號的來源、行號範圍、回答裡的 `##` 與程式碼區塊裡的 `#`、有圖的回答。驗證：`handoff.test.ts` 通過
- [x] 2.2 `src/api/terminals.ts` 的名單、偵測與打開的指令，照 design D2、D3 與 1.1 的結果。案例：全部有裝、只有 Terminal、查詢失敗、查詢逾時、不是 macOS；用真的 `/bin/sh` 加假的 `open` 與 `rex` 執行：1.1 的特殊內容、兩家工具、Codex 的 `$名稱`、找不到工具、打開失敗時的原因、檔案權限只有自己讀得到、開始後刪掉、清掉一小時以前留下的、不刪別的程式的檔案、多餘的環境變數沒有帶進去、Rex 沒有 session／一個／兩個時各選哪一個、macOS 不允許控制時的原因。`src-tauri/Info.plist` 寫 `NSAppleEventsUsageDescription`。驗證：`terminals.test.ts` 通過

## 3. 兩種形態與設定

- [x] 3.1 `config.json` 的 `terminal`，照 design D4。案例：存了再讀相同、沒有這個欄位、不認得的值、寫不進去時這次執行期間有效、改選 AI 工具或加入專案後還在。驗證：兩邊的設定測試通過，既有測試不改斷言
- [x] 3.2 兩個 gateway 與伺服器的三個路徑，照 design D4。案例：不在名單的終端機與工具、不在清單的專案、資料夾不存在、剛好 512 KB 與超過、逾時、其他網站的要求被擋、用 `GET` 打開被拒絕、連不到伺服器時寫出原因。驗證：gateway、桌面版與伺服器的測試通過，`pnpm typecheck` 沒有錯誤

## 4. 畫面

- [x] 4.1 `src/stores/terminal-handoff.ts`，照 design D5。規格「選擇終端機」「列出哪些終端機」「開在哪個資料夾」「用哪一家 AI」「還不能用 AI 的時候」「打不開的時候」中跟狀態有關的情境各一個案例，另加：打開期間再按、打開期間換到別題、刪除題目後打的字一併刪掉。驗證：`terminal-handoff.test.ts` 通過
- [x] 4.2 `AskHandoff.vue` 並接到 `AskAnswer`，照 design D5。規格「帶到終端機的入口」「補充的話」「打開終端機」「複製到終端機」的每個情境各一個案例，另加：只用鍵盤走完、選單開著時按 Esc 只收選單、輸入法選字時的 Enter 與 Esc、⌘Enter、清單列著時切回 App 會重新檢查、只有一個終端機時沒有箭頭、不是 macOS 時沒有 `Open in`。驗證：`AskHandoff.test.ts`、`AskAnswer.test.ts` 通過
- [x] 4.3 更新 `docs/ui-structure-decisions.md` 的 Ask 頁：入口、展開的那一塊、選終端機、工具清單、錯誤。驗證：文件寫的跟畫面相同

## 5. 整合檢查

- [x] 5.1 用假的工具在瀏覽器走一遍：第一次使用、換終端機後重新整理、好幾個專案、追問三次後按第二次的、都沒登入、登入後再按、打不開、專案移出清單、複製、打到一半換題、回答在畫面最下方、視窗寬 900px、只用鍵盤。驗證：都符合規格，`pnpm test`、`pnpm lint`、`pnpm typecheck` 沒有錯誤（由 gate 覆蓋：操作流程驗證、全部測試）
- [x] 5.2 使用者看過改版後的按鈕與選單並同意。原本跟 prototype 並排比較的是展開的那一塊，那一塊已經拿掉
- [ ] 5.3 取得使用者同意後，用打包好、從 Finder 打開的 App 試一次：每個列出的終端機各用 Claude Code 打開一次，其中一個再用 Codex 打開一次。Rex 另外在沒有開著時打開一次（任務 1.1 沒有試）。會用到使用者的額度。驗證：AI 都開始讀來源、沒有直接改檔案，結束後停在專案資料夾；結果寫進 design
  2026-12-31 使用者用打包好的 App 試過並驗收通過，沒有逐項回報。用 Codex 打開、Rex 沒有開著時打開這兩項還沒有試，移到 `ROADMAP.md` 的發布前檢查

## 6. 驗收後的簡化

照 design「驗收後的簡化」。4.1、4.2、4.3 做的展開那一塊由這裡取代。

- [x] 6.1 `handoffText(turns)` 拿掉補充的話，說明改成先核對來源、再問使用者想做什麼。`512 KB` 的原因文字不再提到 `Copy for terminal`；終端機回報的錯誤前面寫出是哪個終端機打不開。驗證：`handoff.test.ts`、`terminals.test.ts` 通過
- [x] 6.2 `terminal-handoff.ts` 與 `AskHandoff.vue` 改成按一次就打開，照 design D5。刪掉用不到的程式：補充的話、選資料夾、工具清單、複製，以及只為了它們加在 `ai-tools.ts`、`copy-toast.ts`、`tokens.css` 的部分。規格每個情境各一個案例，另加：連按兩次、打開期間換到別題、好幾次回答只讀一次清單、只用鍵盤、Esc 只收選單、只有一個終端機、不是 macOS。驗證：`terminal-handoff.test.ts`、`AskHandoff.test.ts`、`AskAnswer.test.ts` 通過，搜尋不到用不到的程式
- [x] 6.3 更新 `docs/ui-structure-decisions.md` 的「帶到終端機」。驗證：文件寫的跟畫面相同

## Workflow follow-up

- 封存後在 `ROADMAP.md` 的「Ask 發布前要補做的檢查」加一項：用發布的那一版 App，從 Finder 打開後再按一次 `Continue in Rex`。
