# Design

## Context

動機見 proposal.md 的 Why。現況：

- 網頁版（`server/utils/change-watcher.ts`）與桌面版（`src/api/desktop/watch.ts`）各有一份監看，都只看 `openspec/`，事件停 400ms 後合併成一則通知。
- `src/App.vue` 收到通知後執行 `syncFromWatcher()`：重讀 git，也重新執行 openspec 取得清單與內容。切回視窗的 `onFocus()` 走同一條。
- `useGitStore().refresh()` 已經處理好重複呼叫（進行中時只再補一次）、App 自己合併或推送時略過、History 打開時一起重讀。
- `src/stores/detail.ts` 在 git 狀態改變時就會判斷要不要換走。所以只要更早重讀 git，換走與提示會自己跟上，不用改。
- 桌面版的 `allow_path`（`src-tauri/src/lib.rs`）已經放行專案的 `.git`，`shell.ts` 的 `watchPaths` 可以直接用。

在暫存 repo 用 Node 的 `fs.watch` 實測過（macOS，git 動作後看 `.git` 裡哪些檔案有事件）：

| 動作 | `.git` 裡變動的檔案（節錄） |
|---|---|
| commit | `logs/HEAD`、`refs/heads/main`、`index` |
| push | `refs/remotes/origin/main` |
| fetch | `FETCH_HEAD`，有新內容時還有 `refs/remotes/**` |
| 切換分支 | `HEAD`、`logs/HEAD`、`index` |
| 快轉合併 | `refs/heads/main`、`ORIG_HEAD`、`index` |
| 刪分支 | `refs/heads/feat`、`config` |
| 只改檔案 | 沒有 |
| 別的工具執行 `git status` | `index`（git 順手更新） |
| App 的讀取（帶 `--no-optional-locks`） | 沒有 |

## Goals / Non-Goals

**Goals**
- 收到 git 變動時只重讀 git，不多執行 openspec。
- 沒有 git 動作時 App 不做事。

**Non-Goals**
- 不定時讀取 git。
- 不支援 `.git` 不在專案資料夾裡的情況（worktree、專案是 repo 的子資料夾）。使用者的 8 個專案都不是這兩種。
- 不改提示的停留時間。
- 不改 `line-up-git-buttons` 正在改的規格條文。

## Decisions

### D1 已經談定的決策

| # | 決策點 | 結論 | 依據 / 理由 |
|---|---|---|---|
| 1 | 哪些變化要馬上更新 | 只管 git 動作。只改程式碼、還沒 commit 時不即時 | 使用者選的。srun 流程裡任務打勾時本來就會重讀 git，檔案數已經會跟著更新 |
| 2 | App 看不到時出現的提示 | 照舊 6 秒後消失，不等使用者看到，也不補 | 使用者決定：提示過了就過了 |
| 3 | 收不到 git 變動時 | 靠切回視窗更新，不顯示錯誤，也不顯示 `Not live` | 這就是現在的行為。`Not live` 說的是 openspec 的內容不會更新，這時它仍會更新 |
| 4 | 其他專案 | 照舊 | `project-management` 允許延後更新 |

決策 1 考慮過**每 2 秒讀一次 git**：連檔案數也能即時。實測每次讀 2 個指令，`ds` 約占一顆核心的 7.5%，`ui` 5.4%，其他 6 個專案 2% 以下，沒事也一直讀。使用者看過這個代價後選擇只管 git 動作。

決策 2 考慮過等 App 看得到才開始倒數，以及只留第一則，使用者都不要。

### D2 另外開一個通知，不併進現有的

`Gateway` 新增 `subscribeToGitChanges(onChange)`，與 `subscribeToChanges` 分開。`App.vue` 收到後只執行 `git.refresh(projects.currentPath)`。

不併進現有通知，是因為現有的那條會重新執行 openspec 取得清單與內容。別的工具執行 `git status` 也會動到 `.git/index`，Claude Code 常這樣做，每次都跑 openspec 太浪費。切換分支時 `openspec/` 裡的檔案也會變，現有的通知會自己送出，不用這條代勞。

### D3 網頁版共用同一條連線

`GET /api/watch` 用具名事件 `git` 送出，不另開一條 SSE。具名事件不會觸發 `onmessage`，現有的檔案變動通知不受影響。`web-gateway.ts` 讓兩個訂閱共用一個 `EventSource`，兩個都取消訂閱才關閉。重連後的補償維持現在的做法：檔案變動的訂閱者收到一次，它會連 git 一起重讀，所以 git 的訂閱者不用另外補。

### D4 監看的方式

- 監看專案底下的 `.git` 資料夾，遞迴。先確認它是資料夾，不是就不監看。
- 與 `openspec/` 的監看各自獨立：各有自己的計時器，其中一個建立失敗或中斷不影響另一個。`isWatching()` 照舊只看 `openspec/`，`Not live` 與環境診斷因此不變。
- 切換專案時兩個一起換，沿用現有的重接流程（作廢途中的那一輪、訂閱者離開就收掉）。
- 停 400ms 後送出，跟現有的一樣；從第一個事件起滿 2 秒還沒停時先送一次。很長的 rebase 會一直有事件，只等停下來的話畫面會停很久。

### D5 刻意留給 Coder 的留白

`.git` 裡哪些檔案的變動可以略過（例如 `objects/`、`*.lock`），由實作時決定。這不影響畫面，全部不略過也符合規格。限制有兩個：略過之後，上面表格裡的每一種動作仍要收得到通知；`specrun-commit-` 開頭的檔案一定要略過（D6）。

### D6 略過 App 自己另建的索引

`add-commit-button` 讀取未 commit 的檔案與 commit 時，會在 git 資料夾裡建立 `specrun-commit-read-<隨機字串>`、`specrun-commit-write-<隨機字串>` 與它們的 `.lock`，用完就刪掉。

commit 的彈窗開著時，每次重讀 git 狀態之後都會再讀一次檔案。監看不略過這些檔案的話，讀取會產生通知，通知又引發讀取，畫面會一直重讀。所以路徑最後一段是 `specrun-commit-` 開頭的變動一律不送通知，網頁版與桌面版都一樣。同一批裡還有其他檔案變動時照常通知。

## Risks / Trade-offs

- **`git status` 這類讀取也會觸發重讀** → 只重讀 git，最慢的專案主要指令在 0.1 秒內，合併通知後不會連續執行。好處是檔案數會順便更新。
- **讀到做到一半的狀態**：合併或 rebase 途中可能讀到 `Merge in progress` → 停 400ms 才讀，一般的合併已經做完。很長的 rebase 顯示進行中是對的，結束後會再讀一次。
- **使用者正在讀的那一筆，會在推送當下換走** → 這是 `leave-change-once-pushed` 定的行為，只是不用等到切回視窗。
- **App 被蓋住時換走，使用者回來看不到提示** → 使用者接受。
- **桌面版的監看沒有自動測試能涵蓋真正的外殼** → tasks 3.2 在開發版 App 實際並排操作一次。

## Migration Plan

沒有資料要搬。
