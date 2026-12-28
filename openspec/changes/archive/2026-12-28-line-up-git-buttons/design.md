# Design

## Context

- 按鈕與狀態的規則集中在 `src/api/git/rules.ts` 的 `describeGitPanel()`，回傳一行狀態、一個主要按鈕與「⋯」的項目。`GitSection.vue` 照它畫。`actions.ts` 的 `notReady()` 也拿它的狀態文字當失敗的原因。
- 沒推過的分支目前只跟合併目標比較，不知道有幾個 commit 還沒推上遠端。
- 使用者看過並同意的排法在 prototype 的 `src/git.js`（`row2`）與 `public/changes.css`（`.fa.r2`、`.fh .hb`）。

## Goals / Non-Goals

**Goals:** 下一筆 change 加 `Commit` 時，只要在排成一排的最前面多一顆，不用再改排法。

**Non-Goals:** 不先放 `Commit` 的空位或停用的按鈕。不改合併的彈窗、合併與推送的執行方式。不改什麼時候重新讀取。

## 決策清單

### 使用者決定的

| # | 決策點 | 結論 | 理由 |
|---|---|---|---|
| 1 | 一次給幾顆按鈕 | 做得了什麼就給什麼，排成一排、同樣外觀，拿掉「⋯」 | App 不要替使用者預想下一步 |
| 2 | 狀態怎麼寫 | 一種一行，只寫現況，不寫跟合併有關的話 | 同上 |
| 3 | `History` 放哪裡 | 專案名稱右邊，照 prototype `w=arch` | 三顆會改動 git 的按鈕放得進一排 |
| 4 | 失敗時的 `Copy`（2026-12-28） | 放在失敗的訊息裡，按鈕不變 | 失敗後 `Push` 仍然可以按，複製的內容講的也是那則訊息 |
| 5 | 遠端也有新 commit 時的 `Push`（2026-12-28） | 照樣出現，按了真的推，失敗才說明 | 少了 `Push` 會讓人以為按鈕不見了。實測連一次遠端 0.5 到 2.3 秒，不值得另外定義一種「還不能推」的訊息；電腦上的紀錄也可能過期 |
| 6 | 跟 `Commit` 是不是同一筆（2026-12-28） | 分兩筆，這筆先做 | 這筆只改現有畫面，`Commit` 是全新的流程 |

### 我填的預設，待使用者審閱

1. 視窗寬 1180px 以下時按鈕只留文字，照 prototype。
2. 會推到不同名稱的遠端分支時，狀態多一行 `Pushes to origin/dev`。現在的狀態就有寫目的地，拿掉之後使用者可能沒發現會推進主線。
3. `Branch not deleted` 與 `Some files differ` 的訊息也有 `Copy`，跟其他失敗一樣。
4. 沒推過、也沒有新 commit 的分支照舊寫 `Nothing to commit`，不寫 `Everything is committed and pushed`，因為這條分支還沒推過，`Push` 也還在。

## Decisions

### D1 規則回傳按鈕清單與狀態清單

`describeGitPanel()` 改成回傳 `{ title, statusLines: string[], actions: GitAction[], blocked: boolean }`。`actions` 的順序就是畫面的順序。`blocked` 為真時畫面只放 `Copy`。

- 不再需要第二個參數（上次失敗的動作），因為失敗不影響按鈕。
- `Merge` 出現的條件沿用 `canMerge()`。`Push` 的條件為 `pushDestination()` 有值，而且沒推過或 `ahead > 0`。
- `notReady()` 把 `statusLines` 以 `  ·  ` 接起來當原因，文字跟現在相同。
- 平常不再需要跟合併目標比較，`readGitState()` 只在 `compareAll` 時比較。每次讀取少一次 `rev-list`。

### D2 沒推過的分支有幾個 commit 還沒推

`GitRepoState` 加上 `unpushedCount: number | null`，以 `rev-list --count HEAD --not --remotes --` 取得，跟判斷封存還沒推的指令用同一種範圍。只在專案有遠端、目前在分支上、有 commit、而且沒推過時讀；其他情況為 `null`。推過的分支繼續用對應遠端的 `ahead`。

不用「比哪一條遠端分支差最少」（prototype 的算法）：commit 分散在兩條遠端分支時會多算。

### D3 失敗的原因種類

`GitFailure` 加上選填的 `cause: 'remote-ahead'`，由 `pushReason()` 判斷遠端有新 commit 的同一處填入。畫面看它決定複製 `askGitDivergedText()` 或 `askGitFailureText()`，不比對給人看的英文句子。失敗訊息與 `Show details` 彈窗的 `Copy` 共用同一個函式，兩邊的文字才不會不同。

`askGitDivergedText()` 需要的遠端與分支，取自按下 `Push` 當時的目的地，跟失敗一起記下，不從重新讀取後的狀態推算。

### D4 畫面

- 按鈕用一般的 `btn`，高 30px，間距 6px；1180px 以下間距 4px、圖示不顯示。執行中的那一顆在窄視窗也顯示轉動的圖示。
- 執行期間按鈕的清單以按下當時的為準。合併到一半重新讀取時，正在轉的那顆不會消失。
- 不能按的那一顆用 `aria-disabled`，跟現在相同：原生 `disabled` 會讓鍵盤焦點掉到 `body`。
- 訊息裡的 `Copy` 是加底線的文字，樣式同 `Show details`，複製成功後變成打勾與 `Copied`。
- 「⋯」選單、`below` 屬性與只給它用的樣式一起刪掉。先確認切換選單沒有用到同一個樣式值。

### D5 同時有失敗訊息又做到一半

例如推送失敗後，使用者在終端機合併而發生衝突。失敗的訊息在目前分支、commit、領先或落後的數字改變時才會消失，合併的衝突不會改變這些，所以兩者會同時出現。這時兩個 `Copy` 都留著：訊息裡的講那次失敗，按鈕的講目前的衝突。

## 對照 prototype

開法、截圖方式與測試專案沿用 `.claude/debug/changes-page-reference/README.md`，網址 `changes.html#w=arch`。這個網址只有「剛封存、還沒 commit」一種假資料，其他狀態只比樣式與間距。

| # | 畫面 | 怎麼打開 |
|---|---|---|
| 1 | 標題列的 `History` | `w=arch` |
| 2 | 一種狀態一行 | `w=arch` 按 `Commit` 並送出後，會有兩行 |
| 3 | 按鈕排成一排 | `w=arch`，只比 `Merge` 與 `Push` |
| 4 | 失敗的訊息 | `v=l6&l=f&r=2&m=b&n=1&q=a&x=push` |
| 5 | 沒有進行中的 change | `v=l6&l=f&r=2&m=b&n=1&s=none`，只有 Git 那張卡片 |

每一種比 1280×800 與 900×600。位置、寬高、間距相差 2px 以內，字級、字重、顏色相同。

**跟 prototype 刻意不同的地方**

| 地方 | prototype | App | 原因 |
|---|---|---|---|
| `Commit` 按鈕 | 有 | 沒有 | 使用者決定 6 |
| 失敗訊息裡的 `Copy` | 沒有 | 有 | 使用者決定 4，prototype 還是舊的排法 |
| `Pushes to origin/dev` | 沒有 | 有 | 預設 2 |
| 沒推過、沒有新 commit 的分支 | `Everything is committed and pushed` | `Nothing to commit` | 預設 4 |
| `Simulated`、`Reset` | 有 | 沒有 | 只有 prototype 需要 |
| 面板打開時的 `History` 按鈕 | 沒有灰底 | 有灰底 | 使用者 2026-12-28 看過並排圖後同意保留 |
| 沒有進行中的 change 時的右欄 | 整欄底色，標題寫 `Git` | 一張卡片，標題是專案名稱 | 同上，prototype 這個畫面是舊的排法 |
| 舊排法畫面的狀態文字 | `2 commits to push`、`34 uncommitted files` | `2 committed`、`34 uncommitted` | 同上，使用者決定 2 |
| 推送失敗時的按鈕 | 亮底的 `Copy` 與「⋯」，`History` 在下面 | `Merge`、`Push`，`History` 在標題右邊 | 同上，使用者決定 1、3、4 |
| 900×600 推送失敗時的卡片位置 | 剛好放得下 | 低約 4px，右欄要捲 4px | 同上，規格要求 `Progress` 至少看得到約兩筆 |

這張表以外的差異都要修到對齊。覺得還有別的地方應該不同時，先問使用者。

## Risks / Trade-offs

- [沒有特別標出的按鈕，第一次用的人不知道該按哪一顆] → 使用者決定 1。狀態寫出有幾個還沒 commit、幾個還沒推，看得出現況。
- [從沒 fetch 過任何遠端分支的專案，`committed` 會是全部的 commit 數] → 這時確實沒有任何紀錄顯示推過，fetch 之後就會正確。
- [剛開的分支一直有 `Push`，可能推上一條空的分支] → 現在「⋯」裡就有，行為相同，只是變得看得見。
