# Design

## Context

- 每次讀取狀態已經跑 `git status --porcelain=v1 -z -uall --find-renames=100%`。`parse.ts` 的 `statusEntries()` 解析出每個檔案的代碼與路徑，`parseStatus()` 只留下數量與有衝突的檔案，其餘丟掉。
- `describeGitPanel()` 回傳的狀態是純文字的陣列，`GitSection.vue` 不知道哪一行是未 commit 的檔案數。
- 推送與合併的彈窗共用外框 `GitDialog.vue`，文字共用 `uncommittedNote()`。合併的彈窗把那句話接在同一段的最後面。
- `History` 的檔案清單直接寫在 `CommitDetails.vue`，最多列 300 個。
- 現在未 commit 的檔案數：使用者的專案多半 1 到 8 個，`ds` 有 102 個。

## Goals / Non-Goals

**Goals:** 四個列出檔案的地方（`History`、`Uncommitted files`、推送、合併）用同一個元件，下一筆 `Commit` 的彈窗也能用。

**Non-Goals:** 不多跑 git 指令。不替清單做選取或勾選，等 `Commit` 需要時再加。

## 決策清單

### 使用者決定的（2026-12-28）

| # | 決策點 | 結論 | 理由 |
|---|---|---|---|
| 1 | Git 區的 `3 uncommitted` 能不能點 | 能，跳出只能看的彈窗，外框跟合併的彈窗相同 | 推完之後又改了檔案時沒有 `Push` 可以按，只改彈窗就看不到 |
| 2 | 推送與合併的彈窗怎麼看 | 點那句話，在原地展開 | 不用再跳一層彈窗 |
| 3 | 跟 `Commit` 一起做還是分開 | 分開，這筆先做 | 這三個地方都不需要 `Commit`；按 `Commit` 會讓 Claude 開始寫，只想看檔案時不該用它 |

### 討論時講過、使用者沒有反對的

1. 只列記號、檔名和資料夾，不列行數與內容。
2. 最多列 300 個；改了名稱的算 1 個，記號為 `R`。
3. 清單開著時跟著更新；`Uncommitted files` 在檔案都 commit 完時自動關閉。
4. 按下 `3 uncommitted` 先重新讀取再打開。
5. 每次打開推送或合併的彈窗，檔案都是收起的。
6. 合併或推送進行中也能點開看。
7. 照路徑排列，點檔案沒有反應。

### 我填的預設，待使用者審閱

1. 合併的彈窗裡，`Your 3 uncommitted files will not be included.` 從接在前一句後面改成自己一行。
2. `R` 用跟 `M` 相同的黃色，滑鼠停著時寫出原本的路徑。
3. `Uncommitted files` 沒有 `Close` 按鈕，用右上角的關閉鈕、Esc 或點外面關閉。

## Decisions

### D1 狀態多帶檔案清單

`GitRepoState` 新增 `uncommittedFiles`，每一項有 `path`、`status`，改名的另有 `from`。`parseStatus()` 照路徑排序後只留前 300 個；`uncommittedCount` 照舊是全部的數量。

- 在解析時就截斷：忘記忽略 `node_modules` 的專案會有幾萬個檔案，不該每次重讀都傳到畫面。
- 不另開一個「讀檔案清單」的通道：資料已經在手上，另外讀一次還會讓數量與清單對不起來。
- 不從 `GitRepoState` 拿掉 `uncommittedCount`：超過 300 個時需要它。

代碼換成記號時，兩欄一起看，依序判斷：工作區那一欄是 `D`，或暫存那一欄是 `D` → `D`；任一欄是 `R` → `R`；`??`、任一欄是 `A` 或 `C` → `A`；任一欄是 `T` → `T`；其餘 `M`。先看 `D` 是因為 git 會回報 `RD`、`AD`，這時檔案已經不在了。有衝突的檔案不會出現在畫面上，不另外處理。

同一個路徑可能出現兩次（`git rm --cached` 之後是 `D ` 與 `??`），清單的 key 不能只用路徑。

`GitFileStatus` 加上 `R`。commit 的讀取仍然不會產生 `R`，`History` 的畫面不變。

### D2 共用的檔案清單元件

從 `CommitDetails.vue` 抽出 `GitFileList.vue`，放記號的顏色與名稱、檔名與資料夾的拆法、選填的增減行數，以及 `and 12 more`。`CommitDetails.vue` 改用它，長相不變，既有測試不改斷言。

捲動由放清單的地方決定，不寫在元件裡：`CommitDetails.vue` 整欄一起捲，彈窗裡展開的清單要自己捲。

### D3 哪一行可以按

`GitPanelView` 多一個欄位，指出 `statusLines` 裡哪一行是未 commit 的檔案數，沒有就是 `null`。不在元件裡用文字比對，文字改了會默默失效。

那一行的 key 用固定值，不用文字。用文字的話，數字一變按鈕就重建，彈窗關閉時焦點回不去。底線沿用 `Show details` 的樣式。`useFocusFallback()` 多看這一行在不在，它消失時焦點留在 Git 區。

### D4 打開 `Uncommitted files`

`GitSection.vue` 的 `opening` 多一種值，跟 `Merge`、`Push` 共用「讀完時已經換成別的就不打開」的做法。這一種只要呼叫 store 的 `refresh()`，不需要 `compareAll` 或 `countAll`；先按過 `Merge` 或 `Push` 時要清掉它們留下的讀取選項。

動作進行中 `refresh()` 會直接返回，所以會用最近一次讀到的資料馬上打開，不用另外判斷。`openDialog()` 開頭擋掉動作進行中的那個條件只留給合併與推送。

讀取期間那一行用 `aria-busy`，不放轉動的圖示：推送的彈窗在 44 條分支的專案實測是 0.13 到 0.19 秒，這裡讀的更少。

`GitDialog.vue` 沒有給 footer 時不留按鈕區的空間。焦點照其他彈窗停在關閉鈕。

### D5 彈窗裡展開

那句話是 `aria-expanded` 的按鈕，箭頭沿用 `ChangeDetails.vue` 展開已完成分段的樣式。展開的狀態放在各自的彈窗裡，彈窗關閉就沒了，所以每次打開都是收起的。

清單放在 `role="status"` 的外面，那句話留在裡面。清單放進去的話，螢幕報讀會在展開時把每個檔案唸一遍。

清單高度最多約 5 個檔案，超過就自己捲動，可以用鍵盤捲，照合併的彈窗列出衝突檔案的做法。

## Risks / Trade-offs

- [每次讀取多傳最多 300 個路徑] → 一個路徑約 100 位元組，最多約 30 KB，都在本機。
- [只改程式碼時清單不會馬上更新] → 打開前會重讀；開著時等切回 App 或下一次重讀，跟 Git 區的數字一致。
- [`refresh-on-git-actions` 也會改 `git-panel` 規格] → 兩筆都是新增條文，沒有改到同一條，先做哪一筆都可以。
- [抽出 `GitFileList.vue` 可能動到 `History` 的長相] → 改之前與改之後各拍一張截圖比對。
