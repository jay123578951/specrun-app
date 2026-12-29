# Proposal

## Why

Git 區已經可以合併與推送，但 commit 還是要離開 App，請 AI 挑檔案、寫訊息。這筆讓使用者在 App 裡完成 commit：AI 挑檔案、寫訊息，使用者看過再確認。

## What Changes

**Git 區多一顆 `Commit`**

- 有檔案還沒 commit 時出現，排在 `Merge`、`Push` 前面，三顆外觀相同。
- 按下後跳出彈窗，AI 馬上開始挑檔案、寫訊息。這時還沒有 commit 任何東西。

```
+-- Commit ----------------------------------------+
|  To    main                                      |
|  For   [ add-commit-button                   v ] |
|                                                  |
|  +--------------------------------------------+  |
|  | feat: 新增 Commit 按鈕                     |  |
|  |                                            |  |
|  | - 請 AI 挑檔案並寫訊息                     |  |
|  +--------------------------------------------+  |
|  Written by Claude Code                          |
|                                                  |
|  v In this commit  12                            |
|    [x] M GitSection.vue      src/components      |
|    ...                                           |
|  v Left out  2                                   |
|    [ ] M README.md           跟這筆 change 無關  |
|    [ ] A .env                Not sent to AI      |
|                                                  |
|                           [ Cancel ] [ Commit ]  |
+--------------------------------------------------+
```

**彈窗裡可以做的事**

- 改訊息、改勾選哪些檔案。只 commit 勾選的檔案，其他檔案維持原樣。
- `For` 選這次 commit 屬於哪一筆 change，預設是畫面上那一筆，也可以選 `All files`。換了就重寫；換回寫過的那一筆，直接顯示剛才的結果。
- 按 `Cancel` 會停止並丟掉訊息。按關閉鈕或 Esc 會留著，Git 區的按鈕變成 `Writing…`，寫完變成 `Review`，按了接著看。
- 訊息寫好後檔案又變了，訊息留著，彈窗寫一行提醒並出現 `Write again`。

**訊息的格式**

- 用 Claude Code 寫時照 `CLAUDE.md`，用 Codex 寫時照 `AGENTS.md`。沒有對應的那一份就看另一份，都沒有就照最近的 commit。
- 個人的和專案的各自照這條規則找，互相衝突時以專案的為準。

**還沒登入，或 AI 沒寫成**

- 彈窗裡直接列出 Claude Code 與 Codex，可以登入或選擇。登入完成後 AI 開始寫。
- 額度用完、超過 2 分鐘等情況，寫出原因，可以換另一家再按 `Write again`。
- 不論哪一種情況，都可以自己打訊息。

**確認之後**

- 彈窗馬上關閉，按鈕變成 `Committing…`。專案在 commit 前執行的檢查程式照常執行。
- 成功時跳綠色提示 `Committed to main`。失敗時跳紅色提示，Git 區寫出原因，訊息留著可以再試。

**會傳給 AI 的內容**

- 還沒 commit 的修改內容、這筆 change 的 proposal 與 tasks、上面說的格式文件、最近 10 筆 commit 的訊息。只傳給使用者選的那一家。
- 檔名像密碼或金鑰的檔案不傳，也不預先勾選。

**不在這次範圍**

- 只 commit 一個檔案的其中幾行。
- 修改上一筆 commit、丟棄修改、暫存。
- 在彈窗裡看檔案改了什麼內容。
- commit 完自動推送或合併。
- 解衝突，以及合併做到一半時的 commit。
- 在 App 裡設定訊息格式。

## Capabilities

### New Capabilities

- `git-commit`：從 App 完成 commit。包含 AI 挑檔案與寫訊息、commit 的彈窗、傳給 AI 的內容、只 commit 勾選的檔案

### Modified Capabilities

- `git-panel`：Git 區多出 `Commit`，原本「不自行 commit」「不把內容傳到任何地方」的條文跟著改；進行中、成功與失敗的規則加上 commit
- `ai-tools`：除了 Settings，commit 的彈窗也會檢查登入狀態、登入與選擇
- `desktop-shell`：執行外部指令時可以傳內容進去
- `changes-page`：在 App 裡 commit 而換走時，也只留一則提示

## Impact

- **前置條件**：`connect-ai-tools` 要先做完並封存。登入、選擇與執行 AI 工具的方式都用它的。兩筆一起發布
- 新增 `src/api/commit/`（讀取修改、組出要傳的內容、解析回答、執行 commit）、`src/stores/commit.ts`、`src/components/GitCommitDialog.vue` 與可以勾選的檔案清單
- `src/api/git/`：`Commit` 加入動作清單，執行 git 時可以傳內容與環境變數
- `src/api/types.ts` 與兩個 gateway、`src/api/desktop/`、`server/utils/`、`server/api/git/`：讀取修改、請 AI 寫、執行 commit 三個動作
- `src/components/GitSection.vue`、`src/stores/git.ts`、`src/utils/ask-claude.ts`
- `src-tauri/src/lib.rs`：外部指令可以收內容；讀取個人的 `CLAUDE.md` 與 `AGENTS.md`
- `docs/ui-structure-decisions.md`（只在本機，不在 repo 裡）
- 網頁版與桌面版都支援，不新增套件
- `refresh-on-git-actions` 會留意 `.git` 的變動，這筆會在 `.git` 放暫時的檔案，後做完的那一筆要略過它
