# Design

## Context

Changes 頁的資料來自 `openspec list --json`，封存的 change 不在裡面，所以一封存就從 `changes.changes` 消失，`detail.ts` 的 `reselect()` 隨即換到別筆。Git 區另外讀 git 的狀態（`stores/git.ts` → `readGitState`），兩邊目前沒有關聯。

已經有可以沿用的部分：

- `getArchivedDetail(dir)`：直接讀封存資料夾的檔案，兩種執行形態都有。
- `listArchived()`：`openspec list --archived --json`，有完成數、總數，CLI 也回報 `lastModified`，目前沒有讀它。
- 監看範圍是 `openspec/changes/**`，封存會觸發重讀。Push、Merge 完成後 `stores/git.ts` 會重讀 git。

使用者看過並同意的畫面：prototype `http://127.0.0.1:4455/changes.html#w=arch` 與 `#w=two`。

## Goals / Non-Goals

**Goals**
- 從封存到推送，主畫面與 Git 區說的是同一件工作。
- 正在看的時候不會自己跳走，中途也不閃過別筆。
- 沒有還沒推的封存時，不變慢、不多執行 openspec。

**Non-Goals**
- 不改 Git 區的按鈕與文字，也不加 `Commit`、`History`。prototype 右下角已經是下一筆的樣子，這次不照它做。
- 不改 Archived 頁。
- 不追蹤其他專案的封存。

## Decisions

### D1 已經談定的決策

| # | 決策點 | 結論 | 理由 |
|---|---|---|---|
| 1 | 留多久 | 留到推上任何一個遠端；沒有遠端時留到 commit | 使用者每次都先封存再 commit。原本提的「commit 後就可以消失」在 prototype 試過，合併與推送時畫面已經跳到別筆，推翻 |
| 2 | 怎麼判斷 | 看 git，不另外記錄 | 在 Claude Code 或終端機封存、commit、推送都適用，重開 App 也在 |
| 3 | 什麼時候消失 | 推完後，等使用者換走或離開才消失 | 畫面不在使用者看的時候跳走 |
| 4 | 重開 App、切換專案 | 打開最近修改的那一筆，還沒推的封存也算 | `ds` 的 37 次推送有 22 次一次推兩筆以上，最多 10 筆。一律先開封存的，會蓋住正在做的那一筆 |
| 5 | 標籤 | `Archived`、`Parked` 是灰字，切換按鈕加亮加外框，相距 8px | 一個是狀態，一個是按鈕，原本長得一樣 |
| 6 | 側欄的數字與圖示 | 只算進行中的 | 維持現況，使用者知道這時會看到 `0` |
| 7 | 圖示顏色 | 做完為綠色 | prototype 就是綠色。Archived 頁的灰色表示沒有動靜，這裡還沒收尾 |
| 8 | 拆成兩筆 | 這一筆先做，再做 `Commit` | commit 的彈窗預設用畫面上這一筆 |

另一個考慮過的做法是把 Git 區移到側欄，讓它不屬於任何一筆 change。沒選，因為 commit 時對照不到 proposal，側欄也會變擠。

### D2 從 git 找出還沒推的封存

在 `src/api/git/` 的 `readRepo` 加上，兩種執行形態共用。`GitRepoState` 多兩個欄位：

- `openArchives: { dir: string, stage: 'uncommitted' | 'unpushed' }[]`
- `archiveDirs: string[]`：目前的 commit 與工作區裡所有封存資料夾的名稱，給 D4 比對用

做法：

1. `git ls-tree --name-only -z HEAD -- openspec/changes/archive/`：已經 commit 的資料夾。還沒有任何 commit 時當成空的。
2. `status` 的結果裡，路徑在 `openspec/changes/archive/<dir>/` 底下、`<dir>` 不在第 1 步裡的，就是還沒 commit。改名的項目用新的路徑。只算資料夾，直接放在 `archive/` 的檔案不算。
3. 有遠端時執行 `git log HEAD --not --remotes --no-renames --diff-filter=A --diff-merges=first-parent --format= --name-only -z -- openspec/changes/archive/`，取出資料夾名稱。去掉已經不在第 1 步裡的。要加 `--diff-merges=first-parent`（git 2.31 起），因為 `git log` 預設不列合併 commit 的檔案差異，`merge --no-commit` 之後封存再 commit 的那一筆會漏掉。
4. 第 3 步剩下的每一筆執行 `git rev-list -1 --remotes -- <dir>`。沒有結果就是還沒推。有結果只代表遠端的歷史碰過它（可能後來又搬回進行中），所以再用 `git ls-tree -d <遠端分支最新的 commit> -- <dir>...` 查各條遠端分支，任何一條目前有它才去掉。這一步排除「在以前的封存裡新增檔案」，也處理 squash 後 commit 編號不同的情況。
   - 指向同一個 commit 的分支只查一次，新的分支先查，一次最多同時 8 個 `git`，全部找到就停。
   - 某個資料夾在所有遠端分支上都沒有時（例如搬回進行中後又封存），每次讀取 git 狀態都會查完所有遠端分支。

都加 `--no-optional-locks`。專案資料夾可能是 repo 的子資料夾：`status` 與 `log` 印的是相對於 repo 根目錄的路徑，`ls-tree` 是相對於目前資料夾，要用 `rev-parse --show-prefix` 對齊。

在暫存 repo 試過：封存後未暫存、已暫存（git 顯示為改名）、commit 後、推送後、在舊封存加檔案，結果都對。`ds` 有 538 筆封存，第 1、3、4 步各約 10ms。

git 早於 2.31 不認得 `--diff-merges=first-parent`：有遠端的專案第 3 步每次都失敗，兩個欄位一直是 `null`。這時 Changes 頁不會列出還沒推的封存，而且正在看的 change 被刪除或封存後，畫面會停在它原本的內容，要使用者自己換到別筆、切換專案或重開 App 才消失。不另外處理：App 的合併本來就需要 git 2.38（`merge-tree --write-tree`）。

這幾步失敗 MUST NOT 讓整個 Git 區變成讀取失敗：兩個欄位改為 `null`，表示不知道，使用端保留上一次的結果。

### D3 進度與時間

`openArchives` 不是空的時候才呼叫 `listArchived()`，取完成數、總數與 `lastModified`。`ArchivedSummary` 新增 `lastModified`，Archived 頁不使用。

- 不自己解析 `tasks.md`：`openspec-gateway` 規定封存清單的進度來自 CLI。
- 呼叫失敗時沿用上一次的結果，沒有就當成沒有還沒推的封存。版本低於 1.14 時一律當成沒有，之前讀到的也清掉。
- `lastModified` 是檔案的修改時間，封存只是搬資料夾，不會改它。所以在修改 A 之後改過 B、再封存 A、再重開 App，會先看到 B。這種順序少見，使用者從選單換一次就好，不為它增加一個讀取封存時間的 Rust 指令。

`stores/changes.ts` 新增 `archived`（`ArchivedSummary` 加 `stage`），跟 `parked` 一樣放在這裡。它由 git 狀態的 `openArchives` 推動更新，用 `generation` 擋掉切換專案後晚到的結果。

### D4 正在看哪一筆

`detail.ts` 的 `isParked: boolean` 改成 `source: 'active' | 'parked' | 'archived'`，封存的另外記 `archiveDir`。`isParked` 留成 computed，減少其他檔案的改動。

正在看的進行中 change 從清單消失時：

1. 先不換。等這次通知引起的 git 讀取回來。
2. `archiveDirs` 多了一個去掉日期前綴後同名的資料夾：它被封存了，改成 `archived`，畫面留著原本的內容，背景重讀。`openArchives` 有沒有它都一樣，所以一口氣推完也留得住。
3. 沒有多出來：照刪除處理。只看「多出來的」，才不會把以前同名的封存當成它。
4. git 不能用：照刪除處理，跟現在一樣。git 讀取失敗或逾時：留在原地，等下一次讀到。

正在看封存的那一筆時：

- 從 `openArchives` 消失但資料夾還在（推上去了）：不動。記成「離開後不留」。
- 資料夾不在了：同名的 change 出現在進行中就改回 `active`，否則照刪除處理。
- `resume()`（從別頁回來）與切換專案時，不在 `openArchives` 裡就換到別筆。`resume()` 先重讀 git 再決定，期間顯示載入中的畫面，上限 3 秒，逾時就留在原本那一筆。從連結跳轉過來時不等，打開連結指的那一筆。
- 連結指的那一筆只在 git 的 `openArchives` 裡、封存清單還沒列出來時，先留著目標，清單讀完（不論成敗）再決定。期間顯示載入中的畫面。
- 第 1 步等超過 0.3 秒還判斷不出來時，任務改為唯讀，Park 呈現停用。

選「最近修改的」抽成一個函式，給啟動、刪除、離開後回來共用。

`cache` 只放進行中的 change，封存的跟 Parked 一樣不進快取。`prefetch()` 會清掉不在進行中的快取，不影響正在看的內容。

### D5 啟動時不先開一筆再換掉

`App.vue` 掛載與切換專案時，git 讀取與 `store.load()` 同時開始。`reselect()` 等下列條件才選：清單已載入，而且 git 已讀完；`openArchives` 不是空的時候再等 `listArchived()`。期間維持現有的佔位畫面。上限 3 秒，超過就先開進行中的，之後不再換。

沒有還沒推的封存時，git 約 0.1 秒就讀完，比 openspec 快，不會多等。

### D6 內容與分頁

`getArchivedDetail` 把每份 delta spec 列成一個分頁（`specs/<capability-path>`），進行中的 change 則是一個 `specs` 分頁。Changes 頁使用時把 `specs/` 開頭的合成一個 `specs`，放在 `proposal` 後面（CLI 對 spec-driven 回報的順序是 proposal、specs、design、tasks，封存資料夾列出的順序不同）。正在看的那一筆被封存時，分頁順序與還沒建立的分頁沿用畫面上原本的，這樣封存那一刻分頁不會變。Archived 頁不套用。

### D7 畫面

| 地方 | 做法 |
|---|---|
| 標籤 | `ChangeSwitcher.vue`：灰字 13.5px、`text-text-3`、沒有底色；`Parked` 一起改 |
| 切換按鈕 | 底色 `control-hover`、內側 1px 淡邊、文字 `text-text`；左邊不再多留 4px，元素間距 8px |
| 圖示 | `StatusIcon` 新增 `kind="unpushed"`：做完用 `text-done`，沒做完跟 `archived` 一樣用 `text-attention` |
| 選單 | 組名與順序照規格，封存的那幾筆只有一行 |
| 右欄 | `Status` 寫 `Archived` |

**對照 prototype**：1280×800 與 900×600 各比四種：剛封存、剛封存且另有一筆進行中、選單展開、正在看 Parked（標籤與按鈕）。前三種用 `w=arch` 與 `w=two`，Parked 沒有 prototype，只看標籤與按鈕的樣式跟封存的相同。位置、寬高、間距相差 2px 以內，字級、字重、顏色相同。右下角的 Git 卡片不比。

## Risks / Trade-offs

- **剛封存時 CLI 清單比 git 先回來** → 中間不換畫面，等 git 回來才決定。測試要涵蓋兩種先後。
- **封存搬檔案到一半就收到通知** → 進行中已經沒有它、封存資料夾也還沒出現，會被當成刪除。監看有 400ms 合併，而且 `mv` 是一次完成；`openspec archive` 逐檔複製時，等下一次通知前先留在原地一次，仍沒有才照刪除處理。
- **使用者一直不推** → 封存的會越積越多。選單自己會捲動，推一次就全部消失。
- **推了開發分支但還沒合併** → 視為已經推上去，離開後就不在 Changes 頁。這是決策 1 的定義；使用者平常只推主分支。
- **遠端紀錄過期** → 只看電腦上的紀錄，要等下次 fetch 才更新。App 自己的 Push 會更新它。
- **`view-branch-history` 也改「狀態顏色的意思」** → 後封存的要併入另一筆的內容，列在任務 6.3。

## Migration Plan

沒有資料要搬。`detail.v*` 的快取格式不變。

## Open Questions

無。
