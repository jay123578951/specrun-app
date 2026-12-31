# Design

## Context

- `Push` 現在由 `GitSection.vue` 直接呼叫 store 的 `push()`，目的地由 `pushDestination(state)` 算出，只看目前分支。`actions.ts` 的 `pushBranch()` 推送前會重讀一次，比對分支與目的地沒有變。
- 合併已經有「重讀 → 開彈窗 → 確認後關閉」的流程（`compareAll`、`GitMergeDialog.vue`），推送照它做。
- 每次讀取只對目前分支找同名的遠端分支（`findSameNameRemote()`），也只數目前分支有幾個 commit 不在任何遠端（`unpushedCount`）。別條分支沒有這些資料。
- 提示有 `error` 與 `info` 兩種。`add-report pushed` 用的是 `info`，由 `detail.ts` 的 `leavePushed()` 發出，可能要先等封存清單，最多 3 秒。

## Goals / Non-Goals

**Goals:** 推送的彈窗跟合併的彈窗看起來、操作起來是同一種東西。下一筆 `Commit` 也要彈窗，外框可以直接拿去用。

**Non-Goals:** 不改合併的彈窗的內容與長相。不在平常的讀取多跑 git 指令。不預先警告這次推送會不會被拒：電腦上的紀錄可能過期，照舊按了真的推，失敗才說明。

## 決策清單

### 使用者決定的

| # | 決策點 | 結論 | 理由 |
|---|---|---|---|
| 1 | 成功的訊息放哪裡（2026-12-28） | 畫面下方的提示，綠色打勾，6 秒後消失 | 位置已經看習慣，卡片裡的按鈕不會因此移動 |
| 2 | 沒有新 commit 的新分支要不要有 `Push` | 不要 | 使用者誤按推了一條空的分支；跟推過的分支規則相同 |
| 3 | 推送要不要確認 | 要，每次都跳彈窗 | 推上去之後要復原比合併麻煩 |
| 4 | 能不能選要推的分支 | 可以，跟合併一樣用選單 | 使用者要求 |
| 5 | 確認後彈窗要不要等結果 | 不等，馬上關 | 跟合併一樣 |
| 6 | 哪些提示要用綠色 | 完成的事都用綠色 | 灰色看不出來是成功 |
| 7 | 失敗要不要跳提示（2026-12-28 驗收時） | 每次都要，Git 區的訊息照舊保留 | 卡片裡多一行字，很多時候沒有注意到 |
| 8 | 右欄收起時開關上的紅點 | 照舊保留 | 提示 6 秒後消失，紅點表示還有失敗沒處理 |

### 討論時講過、使用者沒有反對的

1. 選單只列有 commit 可以推的分支，目的地不能改。
2. `Push` 按鈕只看目前分支。放著沒推的分支會讓按鈕一直在，決定 2 就等於沒做。
3. 推送而且換到下一筆 change 時只留 `add-report pushed`。
4. 合併成功但分支沒刪掉、或有檔案不同時，不跳成功的提示。原本連失敗的提示也不跳，已由使用者決定 7 推翻。
5. 結束時已經切到別的專案就不跳提示。
6. 推別條分支失敗時，訊息寫出是哪一條。

### 我填的預設，待使用者審閱

1. 選單的每一項寫分支名稱與數量，例如 `main · 2 commits`。目前分支排第一，其餘依名稱。
2. 按 `Merge` 還在讀取時又按 `Push`，只打開後按的那一個彈窗。現在是直接推送。
3. 滑鼠停在 `Push` 上不再寫 `Push to origin/main`，因為彈窗會寫。
4. 推別條分支、因為遠端有新 commit 而失敗時，`Copy` 的文字多一句：目前在哪一條分支，做完切回來。
5. 推送別條分支成功時，也會收掉畫面上舊的推送失敗訊息，照現在「同一個動作成功」的規則。
6. 選好的分支在彈窗開著時被別的工具推完，選單變回 `Choose a branch`，不自動換成別條。

## Decisions

### D1 每條分支有幾個 commit 可以推

`unpushedCount` 從 `GitRepoState` 移到 `GitBranch`，選填。平常的讀取只填目前分支，條件與算法不變；讀取選項多一個 `countAll`，為真時每一條本地分支都填，並都找同名的遠端分支。

- `UNPUSHED_COUNT_ARGS` 改成吃分支名稱的函式，寫 `refs/heads/<名稱>`，不用短名稱，免得跟標籤同名。
- 已經有對應的分支直接用 `ahead`，不多跑指令。其餘用 `inBatches()` 一次最多 8 個。
- 跟 `compareAll` 分開：兩個彈窗要的資料不同，合併不用數、推送不用比較。

`rules.ts`：`pushDestination(state, name)` 改成可以指定分支；新增 `pushableCount(state, name)`，推過的回傳 `ahead`，沒推過的回傳 `unpushedCount`。`describeGitPanel()` 的 `committed` 與 `Push` 出現的條件都用它，`Push` 的條件為有目的地而且大於 0。

### D2 推送不限於目前分支

`GitPushRequest` 多 `sha`，是彈窗上看到的那條分支的 commit。`pushBranch()` 推送前用 `countAll` 重讀一次，比對那條分支的 `sha` 與目的地都相同才推，不再要求它是目前分支。`git push` 的參數本來就寫 `refs/heads/<本地>:refs/heads/<遠端>`，不需要切換分支。

不直接推 `sha`：`-u` 需要本地分支的名稱才能記住對應。

### D3 開彈窗的流程

`GitSection.vue` 用一個 `opening: GitAction | null` 取代 `reading`。按下時設成那一個動作並重讀，讀完時它已經換成別的就不打開，所以先後按兩顆只會開後按的。

store 的 `control.compareAll` 改成 `control.dialog: GitAction | null`，重讀時換成對應的選項。彈窗開著期間的重讀因此仍然有需要的資料，關閉時清掉。

### D4 兩個彈窗共用外框

新增 `GitDialog.vue`，放標題、關閉鈕、`showModal()`、點外面關閉、攔下鍵盤事件，內容與按鈕用 slot。`GitMergeDialog.vue` 改用它，長相與行為不變，既有測試不改斷言。新增 `GitPushDialog.vue`。

- `ErrorDetails.vue` 不併進來：它的標題列有專案與分支，也不屬於 Git。
- 選單的樣式照合併的那一個。
- 內容依序為選單、`Pushes to origin/main.`、`2 commits will be pushed.`、`This creates a new branch on origin.`、`Your 8 uncommitted files will not be included.`，後兩句有才寫。
- 焦點照合併的彈窗停在關閉鈕。

### D5 推別條分支失敗

`GitStoreFailure` 已經有 `branch`。它跟目前分支不同時，標題寫 `Push failed for main`。

`seenAt()` 改成看目前分支的名稱，加上失敗的那條分支的 `sha`、領先與落後。推目前分支與合併時的結果跟現在相同。

`askGitDivergedText()` 多一個選填的 `current`，有值時加上 `I am on feat/x now. Switch back to it when you are done.`

### D6 成功的提示

`Toast` 的 `tone` 多 `success`，圖示為 `i-lucide-circle-check` 與 `text-done`，跟 Settings 裡「正常」的圖示相同，`role` 為 `status`。`changes.ts` 新增 `notifySuccess(message, source?)`。

git store 的 `act()` 在動作回傳成功、還沒重讀狀態之前發出提示，`source` 為 `push` 或 `merge`，只在 `path` 是目前專案時發。

先發提示再重讀，是為了固定順序：換到下一筆 change 一定發生在重讀之後。`leavePushed()` 發出 `add-report pushed` 時帶同一個 `source: 'push'`，同來源的成功提示已經在畫面上時，原地換掉文字並重新計時，不會變成兩則，也不會閃一下。在終端機推送時沒有前一則，就照常新增。

不用「等換完再決定發哪一則」：換走可能要等 3 秒，這段時間使用者會以為沒有成功。

### D7 失敗的提示

`act()` 重讀完、記下 `failure` 的同時發出，只在 `path` 是目前專案時發。比成功的提示晚，因為標題要跟 Git 區那一則相同，要知道重讀後的目前分支。標題的算法從 `GitSection.vue` 移到 store，兩邊共用。

不帶 `detail`：帶了就會一直留著，跟 Git 區的訊息重複。`source` 沿用 `push`、`merge`，同一個 `source` 只留最新的一則，不分成功或失敗；只換掉 Git 動作的，其他用 `source` 的提示照舊。

## Risks / Trade-offs

- [平常推 `main` 要多按一下] → 使用者決定 3。
- [分支很多的專案開推送的彈窗比較慢，project-1 有 44 條分支] → 只有沒有對應遠端的分支要多跑指令，同時最多 8 個，讀取期間按鈕會轉。實作時量一次，超過 1 秒就回報。
- [想先推一條空的分支上去時沒有按鈕] → 在終端機推。使用者決定 2。
- [推別條分支失敗後，在終端機用不加 `-u` 的方式推上去，訊息不會自動消失] → 按關閉鈕。平常的讀取不替別條分支找同名的遠端分支。
- [`refresh-on-git-actions` 也會改 `git-panel` 與 `changes-page` 規格] → 改的是不同條文，先做哪一筆都可以；後做的那一筆實作前重跑一次 `openspec validate`。
