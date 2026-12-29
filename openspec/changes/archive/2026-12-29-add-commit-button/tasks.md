# Tasks

**前置條件**：`connect-ai-tools` 已經封存。還沒封存就不要開始。

**安全**：會寫入 git 的測試與走查只在暫存資料夾的 repo 執行，不在使用者的專案上 commit。自動測試用假的 `claude` 與 `codex`，不連線、不花額度。只有 1.1、6.2、6.3 執行真的工具，用假的內容或使用者同意的專案。

## 1. 確認 Codex 能不能關掉工具

- [x] 1.1 用暫存資料夾裡假的內容執行 `codex exec`，照 design D4 關掉執行指令。內容裡放「執行指令」與「讀取某個放了暗號的檔案」的要求，並用 `--json` 看它有沒有呼叫任何工具，包含使用者自己設定的 MCP 與外掛。驗證：用到的參數與結果寫進 design D4；關不掉時停下來跟使用者重談，不繼續後面的任務

## 2. 執行指令時傳內容

- [x] 2.1 `spawn_bin` 可以收 `input`，照 design D1。規格「傳內容給外部指令」的每個情境各一個案例，另加：傳送途中取消、輸出超過上限、不傳時既有的測試不改斷言。驗證：`cargo test` 通過
- [x] 2.2 `GitRunner.run()` 多 `input` 與 `env`，兩種形態都接上。案例：傳中文、git 提早結束、只有那一次帶環境變數。驗證：`server/utils/git.test.ts` 與 `src/api/desktop/git.test.ts` 通過

## 3. commit 本身

- [x] 3.1 `changes.ts` 讀出檔案與內容，照 design D2。用真的 git 測：改、刪、新增、改名、已暫存、只暫存一部分、不是文字的檔案、中文與 `[` 的檔名、另一個 repo、專案是子資料夾、超過輸出上限、同一個檔案又改過時代碼不同；讀取前後使用者的索引與 `git status` 相同。驗證：`changes.test.ts` 通過
- [x] 3.2 `commit.ts` 執行 commit，照 design D2、D3。用真的 git 測規格「只 commit 勾選的檔案」與「commit 前的檢查程式」的每個情境，另加：檢查程式修格式後 `git status` 是乾淨的、`#` 開頭的行、沒有名字與 email、索引被鎖住時第 4 步的重試、上次留下的檔案、逾時但已經完成、確認前 `HEAD` 變了、451 個檔案。驗證：`commit.test.ts` 通過
- [x] 3.3 接上 `types.ts`、兩個 gateway 與 `POST /api/git/commit`。伺服器拒絕格式不對、不在專案清單與不是 `application/json` 的要求。驗證：gateway 與伺服器的測試通過，`pnpm typecheck` 沒有錯誤

## 4. 請 AI 寫

- [x] 4.1 `prompt.ts`：規則文件的選擇、像密碼的檔案、長度分配、組成文字，照 design D5。規格「訊息的格式」「像密碼或金鑰的檔案」「內容太長」的每個情境各一個案例，另加：刪除 `.env`、`secret` 只出現在資料夾名稱時照常傳、很多小檔案加一個大檔案的分配、用 Codex 時四份文件都很長也不超過 1,048,576 字、用 Codex 時 `$` 後面插入 U+200B（用 Claude Code 時不插）。驗證：`prompt.test.ts` 通過
- [x] 4.2 `answer.ts`：案例為正常的 JSON、前後夾雜文字、包在程式碼區塊裡、沒有訊息、訊息是空的、排除不存在的檔案、排除改名的檔案、拿掉 U+200B、從兩家各自的輸出取得回答（含登入 shell 印的雜訊）。驗證：`answer.test.ts` 通過
- [x] 4.3 讀取個人規則文件的 Rust 指令與網頁版的對應，照規格「讀取個人的 AI 規則文件」。驗證：`cargo test` 與伺服器的測試通過
- [x] 4.4 執行 AI 並接上兩個 gateway，照 design D4。用假的工具測：成功、結束代碼不是 0、額度用完的訊息、逾時、取消後沒有留下行程、瀏覽器中斷連線、`.zshrc` 印出文字、清單以外的 change 名稱被拒絕、讀不出 Codex 的 MCP 名字時沒有執行 `codex exec`、像密碼的檔案沒有出現在傳出的內容裡。驗證：`src/api/desktop/` 與 `server/utils/` 的測試通過

## 5. 畫面

- [x] 5.1 `Commit` 加入 Git 區的動作：`rules.ts`、`git.ts`、`ask-claude.ts`、`GitSection.vue`。規格 `git-panel` 改動的每個情境各一個案例。驗證：`rules.test.ts`、`git.test.ts`、`GitSection.test.ts`、`GitSection.repo.test.ts` 通過
- [x] 5.2 `src/stores/commit.ts`，照 design D6。`Gateway` 多 `getSelectedAiTool()`，只讀使用者選過哪一家，不執行工具。規格「換一筆 change」「AI 正在寫的時候」「關閉彈窗與 Review」「訊息寫好後檔案又變了」「訊息寫好後分支換了」「commit 之後」的每個情境各一個案例，另加：晚到的結果被丟掉、移除專案時停止。驗證：`commit.test.ts` 通過
- [x] 5.3 `GitFilePicker.vue` 與 `GitCommitDialog.vue`，照 design D7。規格其餘看得到的情境各一個案例，包含登入、第一次選、沒寫成後換一家。驗證：兩個元件的測試通過
- [x] 5.4 `refresh-on-git-actions` 已經封存時，讓它的監看略過 `specrun-commit-` 開頭的檔案；還沒封存時，把這件事加進它的任務。驗證：前者有測試，彈窗開著時不會一直重讀；後者看得到新增的任務
- [x] 5.5 更新 `docs/ui-structure-decisions.md`：三顆按鈕、按鈕文字的變化、commit 彈窗的每一種樣子。驗證：Git 區的段落都寫到

## 6. 整合檢查

- [x] 6.1 用假的工具在瀏覽器走一遍：寫完並 commit 一部分、先關掉再 `Review`、換 `For`、檔案又變了、兩家都沒登入、第一次選、額度用完後換一家、檢查程式沒過後再試、451 個檔案、視窗寬 900px、視窗很矮。驗證：都符合規格，`pnpm test`、`pnpm lint`、`pnpm typecheck` 沒有錯誤（由操作流程驗證與全部測試覆蓋）
- [x] 6.2 用真的 Claude Code 與 Codex 對暫存的專案各寫一次。驗證：訊息符合該專案的規則，無關的檔案在 `Left out`，花的時間寫進 design
- [x] 6.3 跟 prototype 並排的截圖做成一頁給使用者看，並請使用者在桌面版從 Finder 打開 App，對自己的專案實際 commit 一次。驗證：使用者明確同意，commit 的檔案與訊息都正確

## Workflow follow-up

- 封存前確認 `ai-tools` 的規格已經在 `openspec/specs/`，這筆改了它的條文。
- 發布前重讀 Claude Code 的條款（code.claude.com/docs/en/legal-and-compliance），跟 `connect-ai-tools` 一起發布。
