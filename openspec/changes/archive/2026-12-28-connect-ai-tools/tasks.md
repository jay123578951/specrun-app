# Tasks

**安全**：測試與走查不得動到使用者真正的登入與設定。執行 Claude Code 時用 `CLAUDE_CONFIG_DIR`、執行 Codex 時用 `CODEX_HOME` 指到暫存資料夾，App 的設定檔用暫存的 `HOME`。自動測試用假的工具，不連線、不開瀏覽器。只有 1.1 與 5.2 由使用者自己登入。

## 1. 確認 Codex 的行為

- [x] 1.1 使用者安裝並登入 Codex 後，記錄這些情況的結束代碼與輸出：已登入、沒登入（用空的 `CODEX_HOME`）、沒有終端機時執行 `codex login`、等待時送 SIGTERM。跟 design D2、D4 不同時先改 design。驗證：結果寫進 design 的 Context，取代「還沒執行過」那一段

## 2. 執行與判斷

- [x] 2.1 `src/api/ai-tools.ts`：工具的描述、檢查與登入的腳本、輸出解析，照 design D1、D2。案例：兩家各種狀態、只有 API key、輸出前後夾雜文字、逾時只有一家有結果、輸出不是 JSON、解析結果不含 email、清單以外的代號被拒絕。驗證：`ai-tools.test.ts` 通過
- [x] 2.2 設定檔記住選擇與「目前使用哪一家」的函式，照 design D3。案例：舊設定檔、認不得的值、沒選過且一家／兩家／零家登入、選定的那家沒登入。驗證：`app-config.test.ts` 與 `ai-tools.test.ts` 通過
- [x] 2.3 `spawn_bin` 可以取消，App 結束時終止帶代號的行程，照 design D4。規格「取消執行中的外部指令」的每個情境各一個案例，另加：不帶代號時行為不變。驗證：`cargo test` 通過，既有的測試不改斷言

## 3. 兩種執行形態

- [x] 3.1 網頁版的檢查、選擇、登入、取消，照 design D1、D4。用暫存資料夾裡假的 `claude` 與 `codex` 測：檢查、登入成功、登入失敗、取消後沒有留下行程、再按一次會停掉前一次、伺服器結束時終止、失敗原因不含網址、清單以外的代號回 400。驗證：`server/utils/ai-tools.test.ts` 通過
- [x] 3.2 桌面版的同樣四個動作，並接上 `types.ts` 與兩個 gateway。案例同 3.1 中不涉及伺服器的部分。驗證：`src/api/desktop/ai-tools.test.ts` 與 gateway 的測試通過，`pnpm typecheck` 沒有錯誤

## 4. 畫面

- [x] 4.1 `src/stores/ai-tools.ts`，照 design D5。案例：登入成功後改用那一家、取消不留錯誤、失敗留原因、逾時、檢查進行中再按一次只檢查一次、晚到的舊結果被丟掉、選擇寫不進設定檔時這次執行仍有效。驗證：`ai-tools.test.ts` 通過
- [x] 4.2 `AiToolList.vue`：規格 `ai-tools` 裡每個看得到的情境各一個案例，另加：圓點可以用方向鍵切換、複製安裝指令與登入指令、狀態改變時螢幕報讀唸得到。驗證：`AiToolList.test.ts` 通過
- [x] 4.3 Settings 多 `AI tools` 分頁與切回 App 時的檢查。案例：規格 `app-settings` 改動的兩條、打開 Settings 仍停在 `Updates`、沒打開這一頁時不檢查、等待登入時關掉再打開。驗證：`SettingsModal.test.ts` 與 `App.test.ts` 通過
- [x] 4.4 更新 `docs/ui-structure-decisions.md` 的 Settings 段落：三個分頁、`AI tools` 的內容與各種狀態。驗證：表格有 `AI tools`，不再寫「分成兩頁」

## 5. 整合檢查

- [x] 5.1 用假的工具在瀏覽器走一遍：五種狀態、換一家、登入成功、取消、失敗、沒安裝、最長的失敗原因、視窗矮時捲動。驗證：都符合規格，`pnpm test`、`pnpm lint`、`pnpm typecheck` 沒有錯誤；截圖做成一頁給使用者看，使用者明確同意
- [x] 5.2 使用者在桌面版操作：從 Finder 打開 App、確認兩家的狀態、登入其中一家、按一次 `Cancel`、等待時關掉 App。驗證：狀態與終端機一致，登入後圓點移過去，沒有留下等待登入的程式

## Workflow follow-up

- 發布前重讀 Claude Code 的條款（code.claude.com/docs/en/legal-and-compliance）。
- 封存後開 `Commit`，登入提示用 `AiToolList.vue`，兩筆一起發布。
