# Proposal

## Why

推送前，使用者想確認有沒有漏掉該 commit 的檔案，但彈窗只寫 `Your 8 uncommitted files will not be included.`，看不到是哪 8 個。合併的彈窗和 Git 區的 `3 uncommitted` 也一樣只有數量，要知道是哪些檔案得去終端機看。

## What Changes

**Git 區的 `3 uncommitted` 可以點**

- 這行字加上底線。點下去先重新讀一次，再跳出 `Uncommitted files` 彈窗，列出每個檔案。
- 這個彈窗只能看，沒有確認的按鈕，也不會動到 git。
- 檔案全部 commit 完，彈窗自己關掉。
- 合併或推送進行中也能點。

**推送與合併的彈窗可以展開檔案**

- 點 `Your 8 uncommitted files will not be included.`，檔案就列在這句話下面。再點一次收起。
- 每次打開彈窗都先收起，高度跟現在一樣。
- 合併的彈窗裡，這句話從接在 `No conflicts.` 後面改成自己一行，才有地方點。

**三個地方列出來的樣子相同**

- 一個檔案寫記號、檔名和資料夾，跟 `History` 裡看 commit 時一樣，照路徑排列。
- 記號為 `A` 新增、`M` 修改、`D` 刪除、`T` 換了類型，另加 `R` 改了名稱或位置。
- 超過 300 個時只列前 300 個，最後寫還有幾個。

**不在這次範圍**

- 檔案改了幾行、改了什麼內容。
- 點清單裡的檔案、在清單裡暫存或丟棄修改。
- `Commit` 按鈕。這筆做完再開。
- 只改程式碼時，`3 uncommitted` 的數字照舊不會馬上變。點下去時才重新讀。
- 有衝突或合併做到一半時，Git 區照舊不寫未 commit 的檔案數，所以沒有東西可以點。

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `git-panel`：新增從 Git 區查看未 commit 的檔案、在推送與合併的彈窗裡展開，以及檔案清單的寫法

## Impact

- `src/api/git/types.ts`、`parse.ts`、`rules.ts`：狀態多帶檔案的清單。用現在已經在跑的 `git status`，不多跑指令
- `src/components/GitSection.vue`、`GitPushDialog.vue`、`GitMergeDialog.vue`、`GitDialog.vue`、`CommitDetails.vue`，新增檔案清單與 `Uncommitted files` 彈窗
- `docs/ui-structure-decisions.md`（只在本機，不在 repo 裡）
- 網頁版與桌面版共用同一份讀取程式，不用分開做
- 不新增套件，不改 Rust，不改動 repo，不連到遠端
