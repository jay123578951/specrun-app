# Design

## Context

動機見 proposal.md 的 Why。現況：

- `src/stores/detail.ts` 已經有 `isPushed(dir)`：`openArchives` 讀得到、`archiveDirs` 有這個資料夾、`openArchives` 沒有它。目前只有 `resume()`（從別頁回來）用它換走。
- 正在看封存的那一筆時，git 狀態或清單一有變動就會執行 `checkArchived()`。它只處理「資料夾不見了」，推上去時什麼都不做。
- `openLatest()` 已經會挑進行中與還沒推的封存之中最近修改的一筆，沒有就關閉。
- `useChangesStore().notifyInfo()` 已經有灰色圖示、6 秒後消失的提示。
- 檔案監看只看 `openspec/changes/**`，看不到 `git push`。App 自己的 `Push` 完成後會重讀 git；別的工具推送要等切回視窗，或 openspec 檔案有變動，才會重讀。

## Goals / Non-Goals

**Goals**
- 事情都做完的 change 不占著主畫面。
- 換走時不閃過別的畫面，使用者看得出為什麼換了。

**Non-Goals**
- 不監看 `.git`，不改重讀 git 的時機。
- 不改「怎麼判斷還沒推的封存」。

## Decisions

### D1 已經談定的決策

| # | 決策點 | 結論 | 理由 |
|---|---|---|---|
| 1 | 推上去之後 | 馬上換走，出現一則提示 | 事情做完還留著，使用者會困惑還要做什麼。這推翻 `keep-archived-until-pushed` 的決策 3，當時的理由是畫面不要在使用者看的時候跳走，現在由提示說明原因 |
| 2 | 怎樣算做完 | 推上任何一條遠端分支就算，規則不變 | 見下面 |
| 3 | 先推開發分支、之後才合併 | 也會換走，不另外處理 | 使用者平常先合併、再推主線 |
| 4 | 還沒封存的 change | 不受影響 | 使用者會在 propose 後先 commit，也會開發到一半先推 |

決策 1 考慮過兩個做法：

- 留著，把標示改成 `Archived, pushed`：還是占著畫面。
- 換成一個「做完了」的畫面，附一顆打開下一筆的按鈕：每一筆都要多按一次。

決策 2 考慮過兩個做法：

- **等合併進主線並推上去才算**：git 沒有可靠的紀錄說哪條是主線。`ds` 的 `origin/HEAD` 是 `main`，實際推的是 `jay` 與 `develop`。App 只能猜，猜錯時做完的 change 會一直留著。
- **每個專案由使用者指定一次**：不用猜，但只為了決策 3 那種少見的情況多一項設定。以後真的需要時再加。

分支刪了沒也不檢查。`ds` 的 `jay` 這類長期使用的分支不會刪，等它刪掉就永遠不會換走。

### D2 在哪裡換走

`checkArchived()` 在確認資料夾還在之後，多一個判斷：`isPushed(dir)` 成立就進入新的 `leavePushed(dir)`。

`leavePushed(dir)` 的順序：

1. 下列情況不動作，因為已經有別的流程會決定打開哪一筆：
   - 目前不在 Changes 頁。回來時由 `resume()` 換走，不出現提示。
   - `resuming` 成立。
   - 有指向 Changes 頁的連結還沒處理完（`pendingOpen`）。
2. 同一個 `dir` 已經在等，就不再開始一次。`checkArchived()` 會被 git、清單等好幾個來源觸發。
3. 等 `useChangesStore().loadArchived()` 用這次的 git 狀態讀完封存清單，上限 `ARCHIVED_WAIT_MS`（3 秒）。沒有還沒推的封存時它會立刻完成，不會多執行 openspec。
4. 等完後重新確認：仍在看同一個 `dir`、仍在 Changes 頁、`isPushed(dir)` 仍成立、第 1 步的情況都沒有出現。任一項不成立就放棄。
5. 先記下名稱與要用的字，執行 `openLatest({ dir })`，再出現提示。

第 3 步是為了挑對下一筆。剛封存 B 又推了 A 時，清單可能還沒有 B，不等就會換到比較舊的一筆。等待期間畫面留在原本的內容，不出現載入中的畫面。

`cancelWaits()` 要一併取消等待，這樣使用者自己換到別筆、關閉或切換專案時，晚到的結果不會再換一次。

### D3 一口氣做完

封存、commit、推送在 App 讀到之前全部做完時，走的是 `settleVanished()` → `becomeArchived()`。清單與 git 的先後不一定，git 先回來時，之後不會再有變動觸發 `checkArchived()`。所以 `becomeArchived()` 之後要直接再判斷一次 `isPushed(dir)`。

`openArchives` 為空時第 3 步立刻完成，畫面不會先閃過 `Archived` 的標示。

### D4 提示的文字

用 `notifyInfo()`。`GitRepoState.remotes` 有內容時為 `<name> pushed`，空的為 `<name> committed`。名稱不含日期前綴。

一次推好幾筆時，只寫正在看的那一筆，因為提示是在解釋畫面為什麼換了。

### D5 切換選單

`ChangeSwitcher.vue` 刪掉 `Archived` 這一組與 `archivedRows(null)`。

`unlisted` 的 `stage` 在 git 目前沒有列出它時，改用 `currentArchived` 自己記著的 `stage`。這樣等待換走的最多 3 秒，以及這次讀不到 git 時，正在看的那一筆仍列在原本那一組，不會從選單裡少掉。

## Risks / Trade-offs

- **推的時候使用者正在讀那一筆** → 會被打斷。提示寫出是哪一筆，內容在 Archived 頁看得到。
- **先推 `feat/x`、之後才合併** → 主區已經是別筆，右下角的 Git 區仍是 `feat/x`，兩邊對不起來。`Merge` 還在 Git 區，照樣能合併。使用者確認平常不這樣做；App 裡 8 個專案在這台電腦有推送紀錄的 15 條遠端分支，也都是長期使用的分支。遠端分支刪掉後紀錄會消失，所以這只代表沒看到。以後常遇到時，改用 D1 決策 2 的第二個做法。
- **在旁邊的視窗推送，沒有切回 App** → 切回來才換走。這是現有的重讀時機，Git 區的文字也一樣要等到那時候才更新。
- **遠端紀錄過期** → 只看電腦上的紀錄，跟現在一樣。
- **重讀來源很多，可能重複換走或重複提示** → D2 的第 2 步與第 4 步擋掉，測試要涵蓋 git 與清單兩種先後。

## Migration Plan

沒有資料要搬。
