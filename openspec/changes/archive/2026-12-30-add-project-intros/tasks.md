# Tasks

**安全**：自動測試與瀏覽器檢查用假的 `claude` 與 `codex`，不連線、不花額度。測試用暫存資料夾裡的假專案，不動使用者的專案、介紹與紀錄。只有 6.3 用真的工具，要先取得使用者同意。

## 1. 存取介紹

- [x] 1.1 `src/api/ask/intros.ts` 的讀取與儲存，照 design D1。案例：檔案不存在、存了再讀相同、改一個不影響其他、存空白等於刪掉、3 個同時存都留著、壞掉的 JSON、`version` 不認得、其中一筆格式不對、讀不到時不寫入、寫到一半失敗時舊內容還在。驗證：`intros.test.ts` 通過
- [x] 1.2 `listProjectIntros()`、`saveProjectIntro()` 接上兩個 gateway 與 `GET`、`POST /api/ask/intros`。案例：其他網站的要求被擋、不在清單的專案被拒絕、連不到伺服器時寫出原因、問過的問題清單不受 `intros.json` 影響。驗證：gateway、桌面版與伺服器的測試通過

## 2. 請 AI 寫

- [x] 2.1 寫介紹的內容與解析，照 design D3，並把區塊編號與 `$名稱` 的處理抽成共用。案例：有沒有 `sample`、`sample` 裡有區塊的結尾標記、專案說明是空的、沒有 `@intro`、`@intro` 下面是空的、前面有多餘的話、內容有換行。驗證：新測試通過，`prompt.test.ts` 不改斷言
- [x] 2.2 `writeProjectIntro()` 接上兩個 gateway 與 `POST /api/ask/intros/write`，照 design D2。案例：只傳那一個專案的資料夾、資料夾打不開時不執行 AI、專案不在清單、`replace` 為 `false` 而寫完時已經有介紹、AI 失敗、中途停止、寫好但存不進去、瀏覽器中斷連線時 AI 停止、桌面版執行編號以 `ask:` 開頭。驗證：相關測試通過，`pnpm typecheck` 沒有錯誤

## 3. 提問時使用

- [x] 3.1 `overview.ts` 與 `prompt.ts` 改用介紹，照 design D4。規格 `ask`「專案的簡短說明」的每個情境各一個案例，另加：介紹超過 2,000 字、介紹讀不到時提問照常。驗證：`overview.test.ts`、`prompt.test.ts`、`ask.test.ts` 通過

## 4. 排隊

- [x] 4.1 `src/stores/project-intros.ts`，照 design D5。規格「同時寫幾個」「沒寫成的再補一次」「介紹的語言」「重寫介紹」「移除專案後保留介紹」「讀不到存起來的介紹」中跟狀態有關的情境各一個案例，另加：兩題連續送出不重複寫、`Rewrite` 插在最前面、使用者寫好後從排隊拿掉。驗證：`project-intros.test.ts` 通過
- [x] 4.2 `ask.ts` 送出問題後呼叫 `fill()`。規格「送出問題時補介紹」「補介紹不影響正在問的問題」的每個情境各一個案例，另加：`fill()` 出錯時問題照常。驗證：`src/stores/ask.test.ts` 通過

## 5. 畫面

- [x] 5.1 `AskProjectPicker.vue` 顯示介紹與 `Edit project intros`，照 design D6。規格「選單裡的介紹」的每個情境各一個案例，另加：專案很多時最下面那一項不用捲動也看得到、選單向上展開時也一樣。驗證：`AskProjectPicker.test.ts` 通過
- [x] 5.2 `ProjectIntrosDialog.vue` 與 `ProjectIntroRow.vue` 的顯示與修改，照 design D6。規格「Project intros 視窗」「顯示沒寫成的原因」「修改介紹」的每個情境各一個案例，另加：正在編輯時別的專案寫好不影響打的字、存不進去時字還在、名稱與原因很長。驗證：元件測試通過
- [x] 5.3 `Rewrite`、確認與工具清單。規格「重寫介紹」「蓋掉使用者寫的介紹前先確認」「重寫時還不能用 AI」與 `ai-tools`「檢查狀態的時機」新增的情境各一個案例，另加：只用鍵盤走完、焦點不會掉到頁面最外層。驗證：元件測試通過
- [x] 5.4 更新 `docs/ui-structure-decisions.md` 的 Ask 頁：選單第二行、`Edit project intros`、`Project intros` 視窗，並拿掉「跟 prototype 刻意不同的地方」裡的「這一筆沒有專案介紹」。驗證：文件裡沒有寫選單第二行是專案的位置，還沒有介紹時除外

## 6. 整合檢查

- [x] 6.1 用假的工具在瀏覽器走一遍：8 個假專案第一次提問、寫到一半又問一題、指定專案、一個失敗後再補、修改、清空、直接按 Esc、`Rewrite` 有確認與沒有確認、沒登入、移除專案再加回來、`intros.json` 壞掉、重新整理頁面、視窗寬 900px、只用鍵盤。驗證：都符合規格，每個假專案的 `git status` 沒有改變，`pnpm test`、`pnpm lint`、`pnpm typecheck` 沒有錯誤
- [x] 6.2 跟 prototype 的選單與 `Project intros` 視窗用同樣內容、同樣大小並排，量位置、間距、字級與顏色，差異修掉。刻意不同的地方列成表：選單的介紹只有一行、沒有規格數量、多了排隊、沒寫成的原因與確認。做成一頁給使用者看。驗證：使用者明確同意
- [x] 6.3 取得使用者同意後，用真的工具替使用者的 8 個專案各寫一次介紹，同時問一題。記下每個花的時間、全部寫完的時間、那一題有沒有明顯變慢，以及有沒有碰到用量限制，寫進 design，並決定同時 3 個要不要改。把 8 段介紹列給使用者看。驗證：數字寫進 design，使用者看過 8 段介紹

## Workflow follow-up

- 封存後在 `ROADMAP.md` 的「Ask 發布前要補做的檢查」註明：兩家各問 8 題要在介紹都寫好之後做。
- 下一筆是「帶到終端機接著談」。先用 `/srun:decisions` 把還沒定的細節問完，再產出規格。
