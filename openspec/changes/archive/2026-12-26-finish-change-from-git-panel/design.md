# Design

## Context

動機見 proposal.md。會影響做法的現況：

- 兩種執行形態各自執行外部指令：桌面版用 `src/api/desktop/shell.ts` 的 `spawnBin()`，web 版用 Node 的 `execFile`。`roadmap` 已經有唯讀的 git 呼叫，參數共用一份（`src/api/roadmap-git-args.ts`），macOS 沒裝開發工具時會先問 `xcode-select -p`，避免跳出系統安裝視窗。
- 從 Finder 啟動的桌面版，搜尋路徑只有 `/usr/bin:/bin:/usr/sbin:/sbin`。`cliSettings().env` 已經有從登入 shell 問回來的 `PATH`。
- 使用者的 git 訊息是中文（`致命錯誤`、`錯誤`），不能拿預設語言的輸出判斷失敗原因。
- `view.ts` 的 `detailsVisible` 決定右欄看不看得到，`ToastStack.vue` 靠它讓位。沒有打開 change 時目前一律是 `false`。
- `ToastDetails.vue` 是顯示完整錯誤原因的彈窗，標題、原因、`Copy for Claude` 都有了，但只吃 `Toast`。
- 檔案變動通知只看 `openspec/`，收不到單純的 commit。

## Goals / Non-Goals

**Goals:**

- 判斷規則與執行步驟只寫一份，兩種執行形態只提供「怎麼跑一個指令」。
- 每個寫入步驟都帶著預期的舊值，狀態變了就停下，不會蓋掉別人剛做的事。
- 合併不經過「先切到主線、再把檔案改回來」。只有主線帶進來的檔案會更新，開發伺服器不會多編譯一輪。

**Non-Goals:**

- 不替 Commit 預留介面。下一筆加入時，它會接在 `Merge` 之前當主要按鈕。
- 不監看 `.git/`。
- 不支援設定合併方式。合併目標只記最近一次選的，不另外做設定畫面。

## 決策清單

### 使用者決定的

| # | 決策點 | 結論 | 理由 |
|---|---|---|---|
| 1 | 放在哪裡 | 收進 Changes 頁右欄，不另開 Git 頁（prototype F） | specrun 是管理規格開發的，Git 只圍繞目前的開發 |
| 2 | Git 區的用途 | 這次只做合併、推上去。定位由決策 11 補充 | Changes 頁管 change 的事就好 |
| 3 | 合併到任意分支 | 由決策 9 取代。在樹狀圖上直接合併仍留給 History | |
| 4 | Update（Pull）、合併前自動查遠端 | 這次不做，Pull 留到 History 那一筆再談 | 使用者在自己的主分支上開發，不會有別人推東西上去 |
| 5 | 失敗訊息 | 寫在 Git 區，不用提示 | 訊息跟發生的地方放在一起，也不會自己消失 |
| 6 | 一次幾個按鈕 | 一個，跟著流程換，其餘收進「⋯」 | 只留現在該做的那一步 |
| 7 | 拆成幾筆 | 這次只有合併與推送。Commit 一筆，History 一筆 | Commit 要呼叫 Claude，還有「排除的檔案之後怎麼提醒」沒談定；History 是另一塊畫面 |
| 8 | Fetch 放哪裡 | 放在 History，Git 區沒有 | 看各分支狀況時才需要拿最新的 |
| 9 | 合併到哪裡（2026-12-25 驗收時改） | 按鈕固定叫 `Merge`，每次都開彈窗讓使用者選，預設最近一次選的，每個專案各自記住。任何分支都能合併，推過的也可以 | 每個專案的分支名稱與狀況都不同，不寫死也不猜。選錯是使用者自己的選擇，還沒推之前都救得回來 |
| 10 | 複製按鈕的名稱（2026-12-25 驗收時改） | `Copy for Claude` 改成 `Copy`，複製的文字也不指定對象 | 不一定貼給 Claude |
| 11 | Git 區的定位與位置（2026-12-26 看過 prototype 後選 A） | 它是「專案目前分支的下一步」。右欄拆成兩張卡片，Git 在下面，標題是專案名稱 | git 分不出改動屬於哪一筆 change，夾在 change 的資料中間會被看成這筆 change 的狀態。側欄的版本（B）沒選 |
| 12 | 目標有新 commit 時（2026-12-26） | 沒有衝突就直接合併，多一筆合併紀錄，訊息固定用 git 的格式。有衝突才給 `Copy` 並列出檔案 | 沒有衝突時 git 自己就能合好，不該多經過一次 Claude Code。訊息只是哪條併進哪條，App 本來就知道 |
| 13 | 本地與遠端各有新 commit（2026-12-26） | 給 `Copy`，文字寫明先 fetch 再合併 | 四個專案約 90 天的 reflog 只看到一次 `pull` |
| 14 | 拆成幾筆（2026-12-26 再確認） | 這一筆先收，接著 Commit，再來 History | 合併與推送已經做好也測過，後面出問題時不牽連 |

討論途中的 `Keep a merge commit` 勾選框不做：可以直接接上去時一律直接接。這種情況仍想留合併紀錄的（`dev` 進 `main`），在 App 外做。

### 由使用者的規則推得

1. 可以直接接上去時一律直接接。使用者的 git 規則是小分支用 `--ff-only`。
2. （由決策 12 取代）
3. 沒有進行中的 change 時右欄留著。使用者封存之後才 commit 與合併。

### 討論時提出、使用者沒有反對的

1. 有檔案沒 commit 時 Merge 仍然能按。
2. 分支合併後預設刪除。推過的分支預設不刪，因為現在 `develop` 這類分支也能按 Merge。
3. Push 不再確認一次。

### 我填的預設，待使用者審閱

1. （由決策 9 取代）
2. （由決策 9 取代）
3. （使用者 2026-12-26 同意）prototype 的 `Delete branch`（內容已經在主線時出現）不做。剛開的新分支也符合這個條件，會一開始就叫人刪掉它。
4. （使用者 2026-12-26 同意）複製的文字用英文，跟提示的那一份相同。prototype 是中文。
5. 專案不是 git repo，又沒有進行中的 change 時，不顯示右欄。
6. 推送的時間上限為 5 分鐘。

### 刻意留給實作的

- 重讀時的動畫、失敗訊息出現的動畫：照 `ui-motion` 的規則決定，這裡不指定。

## Decisions

### D1 判斷與步驟寫在共用模組，執行方式由兩邊傳入

```
GitSection.vue / GitMergeDialog.vue
        |
  stores/git.ts            state per project: status, running action, failure
        |
  gateway                  getGitState / previewMerge / mergeBranch / pushBranch
     |           |
 desktop/git.ts  web-gateway.ts --> server/api/git/*.ts --> server/utils/git.ts
     |                                                          |
     +-------------------> src/api/git/ <-----------------------+
                 args.ts, parse.ts, rules.ts, actions.ts
```

- `src/api/git/` 收下一個 `GitRunner`：`run(args, { timeoutMs })`、`exists(path)`、`readText(path)`。它不 import Tauri 或 Node。
- `rules.ts` 是純函式：合併目標、主要按鈕、「⋯」裡有什麼。記住的目標由呼叫端傳進來。元件只畫它算出來的結果。
- 四個 gateway 方法都帶專案路徑，實作端比對它在專案清單內才執行。不用「目前專案」，否則推送途中切換專案會推錯。

替代做法是兩邊各寫一份。合併有五個步驟與回復，寫兩份遲早會不一樣。

### D2 讀取狀態

每個指令都加 `--no-optional-locks`，並設 `LC_ALL=C`、`GIT_TERMINAL_PROMPT=0`。

| 要知道什麼 | 怎麼取得 |
|---|---|
| 是不是 git repo | `rev-parse --absolute-git-dir`；找不到 `git` 執行檔另外算沒有安裝 |
| 目前分支、目前 commit | `symbolic-ref -q HEAD`（不用 `--short`：有同名 tag 時會回 `heads/<名稱>`）、`rev-parse -q --verify HEAD` |
| 分支、對應的遠端、相差幾個、在哪個 worktree | `for-each-ref`，欄位含 `%(upstream)`、`%(upstream:track,nobracket)`、`%(worktreepath)` |
| 遠端的預設分支 | `for-each-ref --format=%(symref) refs/remotes` |
| 還沒 commit 的檔案數、衝突的檔案 | `status --porcelain=v1 -z -uall --find-renames=100%` |
| 做到一半的動作 | git 目錄下有沒有 `MERGE_HEAD`、`CHERRY_PICK_HEAD`、`REVERT_HEAD`、`rebase-merge`、`rebase-apply`、`sequencer/todo`。最後一項看第一行分辨 cherry-pick 或 revert |
| 目前分支跟遠端同名分支差多少（沒有可用的對應時才查） | `rev-list --left-right --count refs/remotes/<遠端>/<分支>...refs/heads/<分支>` |
| 每條分支跟目前分支差多少 | `rev-list --left-right --count <分支>...HEAD`，平常只算合併目標；打開彈窗時才算其他的 |

- 合併目標依序為：記住的分支（本地還在才算）、遠端的預設分支之中本地有的（`origin` 優先），都沒有就是不知道。不讀 reflog、不看分支名稱。
- 遠端對應到別的名稱時，看本地有沒有跟那個遠端分支同名的分支。有，而且它沒有設定對應、或對應到同一個遠端分支，這個對應就不算推過。沒有那條同名分支，或它對應到別的地方時照樣算推過，因為分不出它是刻意取了不同名稱（`team-dev` 對應到 `team/dev`），還是從遠端分支開出來的。遠端分支已經不存在（`gone`）的對應也不算。
- 沒有可用的對應（沒設定、`gone`、對應到本地分支，或上一條判定不算），但某個遠端有同名分支時，仍視為推過：相差幾個 commit 另外計算，下一次推送用 `-u` 記住對應。多個遠端都有時 `origin` 優先，否則用第一個。
- `status` 只認內容完全相同的改名（`--find-renames=100%`）。相似度不到 100% 的比對要讀檔案內容，在 partial clone 會連到遠端。改名又改內容的檔案因此算成兩個。
- 在 8 個真實專案上讀取分支與合併紀錄各花 0.03 到 0.06 秒，`status` 最慢 0.42 秒。

### D3 合併的步驟

直接接得上去的，照下面六步。接不上去的在第 1 步之後先產生合併紀錄，見「目標有新 commit 時」。

1. 重新讀取。目前分支、目前 commit、目標的 commit 要跟彈窗顯示的一樣，沒有做到一半的動作，目標沒有在別的 worktree 使用，而且目標是目前 commit 的祖先。任何一項不成立就停，什麼都還沒動。
2. `update-ref -m "merge <分支>: Fast-forward" refs/heads/<目標> <目前 commit> <目標舊 commit>`。帶著舊值，途中被改過就會失敗。訊息寫成 git 自己的格式，之後用 `git reflog` 查得到。
3. 再讀一次目前分支與 commit。跟彈窗顯示的不一樣時，把目標移回舊的 commit，回報分支有變動。
4. `switch --no-guess <目標>`。兩邊的內容相同，所以不會改動檔案。
5. `switch` 回報失敗時先看目前分支：已經是目標就算成功（使用者的 `post-checkout` 程式失敗也會讓它回報失敗）。不是的話用 `update-ref` 把目標移回舊的 commit，回報合併失敗。
6. 有勾選刪除時 `branch -D <分支>`。前面已經確認它的 commit 都在目標裡，所以用 `-D`：`-d` 對推過的分支會改跟遠端比較。失敗時回報「合併完成、分支沒刪掉」。

2026-12-25 用 git 2.54 在暫存 repo 實測過：有未 commit 與已暫存的修改時，檔案的內容、修改時間與暫存狀態都不變；帶錯舊值時第 2 步失敗且沒有改動。

替代做法是 `switch dev` 再 `merge --ff-only`。它會先把檔案換成舊的、再換回新的，未 commit 的修改也可能讓第一步就失敗。

**目標有新 commit 時**

1. 目標不是目前 commit 的祖先，跑 `merge-tree --write-tree -z --name-only --no-messages <目標 commit> <目前 commit>`。結束碼 0 是沒有衝突，輸出為合併後的 tree；1 是有衝突，後面接衝突的檔案；其他都算檢查不出來（git 2.38 以前沒有這個參數、兩條分支沒有共同來源）。不是 0 就停，什麼都還沒動。
2. `commit-tree <tree> -p <目標 commit> -p <目前 commit> -m "Merge branch '<分支>' into <目標>"`，得到新的 commit。
3. 接上面的第 2 到 6 步，只是目標移到新的 commit，reflog 的訊息是 `merge <分支>: Merge made by the 'ort' strategy.`。
4. `switch` 帶 `--no-overwrite-ignore`。git 預設會直接蓋掉被 `.gitignore` 忽略的同名檔案，彈窗寫著沒有衝突，使用者不會知道。
5. `switch` 拒絕時照第 5 步把目標移回去，原因分兩種：未 commit 的修改重疊（`Your local changes to the following files would be overwritten by checkout:`）請使用者先 commit；不在 git 裡的檔案重疊（`The following untracked working tree files would be overwritten by checkout:`、`… would be removed by checkout:`、`Updating the following directories would lose untracked files in them:`）請使用者先移走。被忽略的檔案沒辦法 commit，所以不能寫同一句。
6. `switch` 結束後，不論成功或其他原因的失敗，都重讀一次 `status`，跟合併前比較多了哪些檔案，只算目標帶進來的（`diff --name-only`）。合併前的那次在移動分支之前讀，不拉長核對目前分支到 `switch` 之間的空檔。git 寫不進檔案時只印錯誤、仍以 0 結束，所以不看結束碼。成功而有多出來的檔案，回報新的一種結果 `update-files`：跟 `delete-branch` 一樣不擋下一步，分支不刪。讀不到 `status` 時也不刪分支。失敗而有多出來的檔案，在原因後面接上提醒。子模組不會跟著更新，也由這裡提醒。只有直接接上去的合併不用查，它不更新檔案。

彈窗的事前檢查只跑第 1 步，由 gateway 的 `previewMerge` 提供，傳兩個 commit 的編號，不傳分支名稱。選了目標、而且目標有新 commit 時才查，不替每條分支都查。結果跟兩個 commit 的編號綁在一起，任何一個變了就重查，晚到的結果丟掉。按下 Merge 時會再查一次，不相信彈窗的結果。

2026-12-26 在暫存 repo 用 git 2.54 與 macOS 內建的 2.39 實測過 `merge-tree`。未 commit 的修改重疊時 `switch` 失敗且檔案不變；沒有重疊時修改與暫存狀態都保留。

`commit-tree` 不執行 `pre-merge-commit`、`commit-msg` 這些程式，也不簽章。要執行就得用 `git merge`，會回到上面那個先換舊檔案的做法。

### D4 推送

- 任何分支都能推送。沒推過、又不是合併目標時，`Push` 收在「⋯」裡。
- 推過的：`push --porcelain <遠端> refs/heads/<本地>:<對應的遠端分支>`。沒推過的加上 `-u`，兩邊同名，遠端為 `origin`，沒有就用第一個。完整寫出兩邊，不受使用者的 `push.default` 影響，也不會一次推多條。
- 目的地的遠端分支名稱跟本地不同時，狀態列寫出來（`2 commits to push to team/dev`）。
- 另帶 `--no-follow-tags`、`--no-recurse-submodules`，確保只推這一條分支。環境另加 `GCM_INTERACTIVE=never`、`GIT_ASKPASS`（空字串）、`SSH_ASKPASS=false`、`SSH_ASKPASS_REQUIRE=force`，需要輸入密碼時直接失敗。不改 `GIT_SSH_COMMAND`，以免蓋掉使用者的 ssh 設定。
- 推送與合併都帶上登入 shell 的 `PATH`，使用者的 `pre-push` 程式才找得到 node。
- 逾時後遠端可能其實已經收到，所以失敗後一律重新讀取，不直接相信舊狀態。

失敗原因的分類，由上往下第一個符合的：

| 輸出 | 畫面上的原因 |
|---|---|
| `--porcelain` 的 `!` 那一行含 `fetch first` 或 `non-fast-forward` | `The remote has new commits.` |
| `could not read Username for`、`could not read Password for`、`Permission denied (`（後面接 `os error` 的不算，那是其他程式印的）、`Permission denied, please try again`、`Authentication failed for` | `Could not sign in to <遠端>.` |
| `unable to access '…':` 後面接 `Could not resolve host`、`Could not resolve proxy`、`Failed to connect to`、`Connection timed out`、`Connection refused`、`Operation timed out`、`Resolving timed out`；`RPC failed; curl 6`、`7`、`28`；`ssh: Could not resolve hostname`、`ssh: connect to host`；`Connection timed out during banner exchange`、`Connection to … port … timed out`；`errno=` 接 `Connection refused`、`Connection timed out`、`Operation timed out`、`Network is unreachable`、`No route to host` | `Could not reach <遠端>.` |
| 超過時間上限 | `It did not finish within 5 minutes.` |
| 其他 | 第一行 `error:` 或 `fatal:` 的內容，都沒有就寫 `git reported an error.` |

比對的是 git、ssh、curl 自己的句型，因為 `pre-push` 程式的輸出也在同一段裡。

輸出離開 `actions.ts` 之前，先把網址裡的帳號密碼換成 `***`：`://` 之後到同一段文字最後一個 `@` 都換掉。密碼含 `/`、`?`、`#` 時，curl 與 ssh 會把帳號或密碼的片段當成主機或 port 印出來，所以主機跟網址不同的那一段也換掉。

### D5 狀態存在 `stores/git.ts`，以專案路徑為鍵

- 每個專案有 `state`、`running`、`failure`。切換專案不清掉別的專案的 `running` 與 `failure`。移除專案時清掉。
- 重讀用一個進行中加一個排隊，多個原因同時發生只多跑一次。`running` 期間不重讀，結束後讀一次。
- 觸發點：`App.vue` 的 `onMounted`、`syncFromWatcher()`、`onFocus()`，與 `projects.ts` 的 `adopt()`。`onFocus()` 對其他資料有 3 秒的間隔限制，git 狀態不受限，每次切回都重讀。都不等它完成。
- 刪除分支失敗與有檔案沒更新，都不擋下一步。
- 失敗時記下當時的分支與 commit、領先與落後的數字。重讀後任一個不同就清掉失敗。
- 合併目標存在 `localStorage`，以專案路徑為鍵，跟右欄的收起狀態同一種做法，不動設定檔。讀寫失敗時只留在記憶體。`projects.ts` 移除專案時一起清掉。
- 刪除分支失敗標成「不擋下一步」，主要按鈕照常由 `rules.ts` 決定。

### D6 右欄

- `ChangeDetails.vue` 是沒有底色的一欄，裡面兩張卡片：狀態與進度一張、`GitSection.vue` 一張，相隔 10px。上面那張撐滿剩下的高度，Git 固定在底部。沒有打開 change 時只剩 Git，在最上面。
- 「⋯」選單在下面那張時往上打開，只剩 Git 時往下打開。
- `view.ts` 的 `detailsVisible` 改名為 `asideVisible`：打開 change 時看有沒有收起；`No active changes` 時看 Git 區有沒有東西可放（不是 git repo、沒有安裝 git 時為 `false`；第一次讀取期間為 `true`）。載入中、openspec 無法執行、不是 openspec 專案、還沒有專案時維持沒有右欄。
- `ChangesPage.vue` 的 `No active changes` 改成跟打開 change 時一樣的左右兩欄，內容區自己捲動。`Not live` 移到內容區的右上角。
- `ToastStack.vue` 改用 `asideVisible`。

### D7 錯誤彈窗共用

`ToastDetails.vue` 改名為 `ErrorDetails.vue`，參數改成 `title`、`detail`、`project`、`branch`、`copyText`，提示與 Git 各自準備內容。提示那邊的畫面與焦點行為不變，按鈕文字兩邊一起改成 `Copy`（決策 10）。Git 的文字由 `src/utils/ask-claude.ts` 新增的函式產生，四種情況：動作失敗、合併會有衝突或檢查不出來、本地與遠端各有新 commit、做到一半。

### D8 合併彈窗

用原生 `<dialog>` 與 `showModal()`，跟錯誤彈窗同一套外觀與關閉方式。打開期間狀態更新時重新計算內容；目前分支變了或出現做到一半的動作就關閉。目標是空的或正在檢查衝突時 Merge 停用；檢查期間寫 `Checking for conflicts…`。衝突的檔案列在說明下面，太多時清單自己捲動。選單依名稱排序。

### D9 web 版的端點

`GET /api/git`、`POST /api/git/merge-preview`、`POST /api/git/merge`、`POST /api/git/push`。三個 `POST` 只收 `application/json`，並檢查專案路徑在清單內、分支名稱存在於剛讀到的本地分支。分支名稱一律以 `refs/heads/` 開頭或放在 `--` 之後的位置，開頭是 `-` 的名稱不會變成參數。`merge-preview` 的兩個 commit 編號只收 40 或 64 個十六進位字元。

`server/middleware/local-only.ts` 擋在所有端點前面：`Host` 只收 `localhost`、`127.0.0.1`、`[::1]`（任何埠）；帶 `Origin` 的請求只收 5173 與 3210 的 `localhost`、`127.0.0.1`。沒帶 `Origin` 的照收。

## 對照 prototype

網址 `http://127.0.0.1:4455/changes.html#v=l6&l=f&r=2&m=b&n=1&q=a&k=real`（`q=a` 是兩張卡片的版本，`k=real` 讀測試專案），開法、截圖方式與測試專案的指令稿沿用 `.claude/debug/changes-page-reference/README.md`。跟上一筆不同的是，這次不能藏起 `.gfx`。

prototype 的 Git 區讀的是使用者真實的專案。要用固定內容比，把 prototype 複製到暫存資料夾，改掉 `server.mjs` 的 `PORT`，以另一個 `HOME` 啟動，`config.json` 只放測試專案。不改原本的 prototype，也不對使用者的專案按任何按鈕。

| # | 畫面 | 怎麼打開 |
|---|---|---|
| 1 | 開發分支，可以合併 | 測試專案在 `feat/x`，沒有未 commit 的檔案 |
| 2 | 長期分支，可以推送 | 測試專案在 `dev`，領先遠端 2 個 |
| 3 | 都做完了 | 測試專案在 `dev`，跟遠端相同 |
| 4 | 推送失敗 | 網址加 `x=push` |
| 5 | 完整的錯誤輸出 | 畫面 4 按 `Show details` |
| 6 | 合併彈窗，接得上去 | 畫面 1 按 `Merge` |
| 7 | 合併彈窗，有衝突 | `dev` 另有 commit，改了同一行 |
| 8 | 「⋯」展開 | 畫面 4 按「⋯」，只比選單的外觀與每一項的樣式 |
| 9 | 合併有衝突 | 測試專案停在有衝突的合併 |
| 10 | 沒有進行中的 change | `s=none` 與 `s=onlyp` |
| 11 | 右欄收起時的紅點 | 畫面 4 收起右欄 |

每一種比 1280×800 與 900×600。位置、寬高、間距相差 2px 以內，字級、字重、顏色相同。右欄的元素量它離主區右緣多遠。

**跟 prototype 刻意不同的地方**

| 地方 | prototype | App | 原因 |
|---|---|---|---|
| Commit | 有，未 commit 時是主要按鈕 | 沒有，只寫檔案數 | 使用者決定 14，下一筆 change |
| History、Fetch | 有 | 沒有 | 使用者決定 8、14，另一筆 change |
| Update | 有 | 沒有 | 使用者決定 4 |
| `Simulated`、`Reset` | 有 | 沒有 | 只有 prototype 需要 |
| `Delete branch` | 內容已在主線時出現 | 沒有 | 預設 3，使用者同意 |
| Merge 按鈕的文字 | `Merge into dev` | `Merge` | 使用者決定 9 |
| `Merge into another branch`、`Push this branch` | 在「⋯」裡 | 「⋯」裡寫 `Merge`、`Push` | 使用者決定 9 |
| 複製按鈕 | `Copy for Claude` | `Copy` | 使用者決定 10 |
| 複製的文字 | 中文 | 英文 | 預設 4，使用者同意 |
| 目標有新 commit | 一律給 `Copy for Claude` | 沒有衝突時按鈕是 `Merge`；有衝突時多列出檔案 | 使用者決定 12 |
| 沒有新 commit 的分支 | `Already in dev` | `No new commits yet` | 剛開的分支寫「已經在 dev 裡」會誤會。使用者同意 |
| 本地與遠端各有新 commit | 沒有按鈕 | `Copy` | 使用者決定 13 |
| 圓形按鈕、彈窗的外觀 | prototype 自己的樣式 | App 共用的樣式。`Cancel`、`Close` 與合併彈窗的關閉鈕照 prototype（2026-12-26 使用者要求） | 跟上一筆相同的理由；位置與順序仍照 prototype |

使用者看過並排圖後同意保留的（2026-12-26）：

| 地方 | prototype | App |
|---|---|---|
| 合併彈窗的標題 | 17px | 16px，跟錯誤彈窗同一個字級 |
| 合併彈窗的下拉框 | 圓角 7px，瀏覽器內建箭頭 | 圓角 8px，自己的箭頭，離右邊 10px |
| 「⋯」選單 | 滑過底色 `#36363c`、每一筆圓角 9px | `#303035`、10px，跟切換選單共用 |
| `No active changes` 那一段 | 沒有圖示，標題 17px、說明 14px，Parked 圖示黃色 | 共用的說明元件：收件匣圖示、標題 15px、說明 13px，Parked 圖示灰色 |
| 右欄放不下時 | 整個右欄捲動 | `Progress` 變矮，Git 區固定 |
| 側欄寬 | 236px | 224px |
| 右欄收起後的開關 | 只有圖示 | 箭頭圖示加 `Details`；900px 寬時只有圖示 |
| 跟這次無關的部分 | 有 `Ask`，沒有 `specs` 分頁，寫幾分鐘前 | 有 `Add project`、`Settings`、`specs` 分頁，寫時間 |
| 900×600 的 Parked 清單 | 固定 620px，右半被右欄蓋住 | 縮在右欄左邊，文字截短 |
| 複製分支名稱後的打勾 | 灰色 | 綠色 |
| 錯誤彈窗裡 git 的輸出 | 寫死的範例 | git 真正印出的內容，比較長 |
| 複製分支、關閉失敗訊息的小按鈕 | 滑過底色圓角 6px | 8px |
| 右欄展開時開關的底色 | 白 13% | 白 14% |

這兩張表以外的差異都要修到對齊。覺得還有別的地方應該不同時，先問使用者。

## Risks / Trade-offs

- [第一次改動使用者的 repo，寫錯會動到真的分支] → 步驟都帶舊值；測試用真的 git 在暫存資料夾跑，不只用假的執行方式；驗收前不在使用者的專案上按 Merge 或 Push。
- [任何分支都能合併，使用者可能選錯目標或在主線上按 Merge] → 使用者決定 9 接受。每次都有彈窗確認，合併不動遠端，推過的分支預設不刪。
- [合併時最後一次核對目前分支之後、`switch` 之前，別的程式在目前分支加了 commit，那個 commit 的檔案會從資料夾消失] → 空檔只有啟動一個指令的時間。commit 還在原本的分支上，切回去就拿得回來。
- [目標有新 commit 的合併會更新檔案，`switch` 途中超過 60 秒被中止、或 Git LFS 這類程式失敗時，資料夾可能只換了一部分] → 分支會移回原位，未 commit 的修改不會被蓋掉，訊息寫出有幾個檔案可能已經是目標的內容。
- [桌面版逾時直接終止 git，會留下 `.git/index.lock`，之後的 git 指令都會失敗] → 先送 SIGTERM 讓 git 自己清掉，5 秒後還沒結束才強制終止。
- [核對目前分支的那一刻，外部工具剛好切到目標] → 仍把目標移回去。這時資料夾是舊的還是新的分不出來，空檔只有啟動一個指令的時間，內容都還在 commit 裡。
- [合併後的內容沒有跑過測試] → 沒有衝突不代表能動。App 不自動推送，使用者可以先檢查。
- [遠端有新的 commit 時，合併完才在推送發現] → 使用者決定 4 接受。推送失敗不改動任何東西，並給出下一步。
- [specrun 在前景時，別的視窗只做了 commit、沒動 `openspec/`，Git 區不會更新] → 切回視窗會重讀；按下按鈕時也會先重新讀取。
- [推送逾時只終止 git，使用者的 `pre-push` 程式可能還在執行] → 接受，之後的重讀會反映真正的結果。
- [從 `origin/dev` 開出 `feat/x`，而本地沒有 `dev` 時，Push 會推到 `origin/dev`] → 狀態列與按鈕的說明都寫出目的地。本地有 `dev`，而且它沒設定對應或對應到 `origin/dev` 時不會發生。

## Migration Plan

不改既有的設定檔與資料。退版時直接回到上一版，沒有要還原的東西。
