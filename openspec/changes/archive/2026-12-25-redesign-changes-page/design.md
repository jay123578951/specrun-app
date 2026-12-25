# Design

## Context

動機見 proposal.md。會影響做法的現況：

- 詳情開著哪一筆存在 `src/stores/detail.ts` 的 `changeName` 與 `isParked`，`null` 代表沒打開。那一筆不見時會呼叫 `close()`，共四個地方：兩個 `watch`（`changesLandSeq`、`parkedLandSeq`）、`syncWithChanges()`、`refresh()`；搬移失敗時也會。
- `src/stores/view.ts` 的 `show()` 換頁時一律 `detail.close()`。
- Park／Restore 按下後，`changes.ts` 先把那一筆畫在另一組（`moving`、`visibleChanges`、`visibleParked`），等真的資料回來才撤掉。這一套處理過好幾種資料先後到達的問題，有測試。
- 進行中的 change 內容要跑一次 openspec 才拿得到，約 1 秒。啟動時會逐筆先抓進快取。清單資料裡只有完成數與總數，沒有分段。
- `DetailPane.vue`、`ListPane.vue`、`ListRow.vue` 是四頁共用。
- 監看有沒有接上，只能從 `getDiagnostics().watching` 問到。桌面版接上之後就一直回報 `true`，中途失效不會知道。
- 畫面的依據是 prototype 的最終版本，怎麼對照見「對照 prototype」。標題列與選單的尺寸在 `public/changes.css` 的 `.sw`、`.grpx`、`.sw-m`，右欄在 `aside.lin-s`、`.fx9`、`.pg`、`.pb`、`.pl`、`.pd`。

## Goals / Non-Goals

**Goals:**

- 「現在該顯示哪一筆」只有一個函式決定，其他地方都呼叫它。
- Specs、Archived、Roadmap 三頁的畫面與程式行為不變。
- Park／Restore 的資料流程不重寫。

**Non-Goals:**

- 不刪資料層的 `createdAt`。畫面不再用到，但它有自己的規格與兩種執行形態的讀取程式，另外處理。
- 不修「桌面版不知道監看中途失效」，用切回視窗時重讀補上。
- 不替右欄的 Git 預留空格或介面。
- 不把目前看哪一筆存到磁碟，重開 App 一律從最近改過的開始。

## 對照 prototype

畫面以 prototype 的最終版本為準。寫每一個元件之前先打開對應的畫面看，不要只照規格的文字想像。規格沒寫到的間距、字級、顏色、動畫，照 prototype；規格與 prototype 說法不同、又不在下面的例外裡，停下來問使用者。

**怎麼打開**

- 執行 `/Users/zhouchengru/Desktop/specrun-ask-prototype/啟動.command`，已經在執行時直接開網頁。
- 網址是 `http://127.0.0.1:4455/changes.html#v=l6&l=f&r=2&m=b&n=1&s=<情況>`。只改網址 `#` 後面的部分時畫面不會換，要重新整理。
- 最上面 40px 那一排是試用版的切換按鈕，不算畫面。所以 prototype 的視窗高度要比 App 多 40px，兩邊才一樣大。
- 截圖時在瀏覽器暫時加上樣式，把 `.proto` 與 `.gfx`（Git 那一格）藏起來。只加在瀏覽器裡，不改 prototype 的檔案。

**要對照的畫面**

| # | 畫面 | `s=` | 另外的操作 |
|---|---|---|---|
| 1 | 一筆，做到一半 | `half` | |
| 2 | 一筆，還沒開始 | `todo` | |
| 3 | 一筆，還沒有任務 | `planning` | |
| 4 | 一筆，全部做完 | `done` | |
| 5 | 兩筆進行中，其中一筆名稱很長 | `two` | 也換到名稱長的那一筆 |
| 6 | 一筆進行中加 Parked | `onep` | |
| 7 | 選單展開 | `many` | 按一下切換按鈕；滑鼠再移到另一筆 |
| 8 | 做完的分段與其餘分段展開 | `three` | 各按一次展開 |
| 9 | 右欄收起 | `half` | 按右欄的開關 |
| 10 | 沒有進行中，有 Parked | `onlyp` | |
| 11 | 沒有進行中，正在看 Parked | `onlyp&sel=<Parked 那一筆的名稱>` | |
| 12 | 什麼都沒有 | `none` | |
| 13 | tasks 分頁 | `half` | 按 `tasks` |

每一種都比兩個大小：App 1280×800 與 900×600（prototype 為 1280×840 與 900×640）。

**用同樣的內容比**：prototype 的範例在它的 `data/change-samples.json`。用這份內容在暫存資料夾建測試專案，兩邊的名稱、任務數、分段才會一樣。這份內容取自使用者的其他專案，測試專案與截圖都只能留在暫存資料夾或 `.claude/debug/`，不能放進這個 repo 的版本控制。

**算對齊的標準**

- 有什麼、沒什麼、由左到右和由上到下的順序：完全相同。
- 位置、寬高、間距：相差 2px 以內。用程式量兩邊的位置，不用眼睛估。
- prototype 的側欄是 236px、App 是 224px，側欄不在這次範圍。所以左邊的元素量它離主區左緣多遠，右邊的元素量它離主區右緣多遠，不用視窗座標；中間內容區多出來的 12px 不算差異。
- 字級、字重、顏色：相同。
- 展開、收起、滑過、換到另一筆：實際操作兩邊，時間與方向相同。

**跟 prototype 刻意不同的地方**

| 地方 | prototype | App | 原因 |
|---|---|---|---|
| 右欄的 Git | 有 | 沒有，`Progress` 接在 `Updated` 下面 | 另開 change |
| 沒有進行中的 change 時的右欄 | 有，只放 Git | 沒有 | 同上 |
| 側欄的 Ask、專案旁的狀態圖示 | 有 | 沒有 | 不在這次範圍，側欄整塊不用比 |
| 分頁 | 三個 | 多 `specs` | 使用者決定 3 |
| tasks 分頁 | 不能勾 | 可以勾，標題列有 `Check all` | 保留現有功能 |
| 視窗窄時的名稱 | 可以縮到剩 `r…-screen` | 至少留約 90px，放不下的分頁橫向捲動 | 使用者決定 12 |
| 右欄的開關 | 收起與展開同一個圖示 | 圖示換方向，收起時加 `Details` | 使用者決定 6 |
| `Not live`、`Not refreshed` | 沒有 | 有 | prototype 沒做這個狀態 |
| 時間 | 一律寫多久以前 | 今天的寫時刻，例如 `16:38` | 沿用現有的時間規則 |
| 換到另一筆或另一個分頁 | 內容直接換掉 | 短淡入，跟另外三頁相同 | D3 決定共用 `content-fade.ts`，`artifact-view` 也這樣規定 |
| Parked 清單的圖示 | 黃色 | 灰色 | 沿用現有的狀態顏色 |
| 切換選單：Parked 的名稱 | 跟進行中的一樣亮 | 比進行中的暗 | 使用者決定 10 |
| 切換選單：正在看的與滑過的底色 | `#3b3b42`、`#36363c` | `#35353b`、`#303035` | 使用者決定 10；prototype 的底色上最淡的文字對比只有 4.33:1 |
| 切換選單：全部做完的 n/m | 灰色 | 綠色 | 使用者決定 10 |
| `No active changes` 的說明 | 只有文字 | 沿用現有的說明元件，上方有圖示 | 使用者決定沿用現有元件；位置仍照 prototype |
| 分頁、圓形按鈕、內文的外觀 | prototype 自己的樣式 | 跟另外三頁共用的樣式 | 四頁要一致；位置與順序仍照 prototype |

這張表以外的差異都要修到對齊。實作途中覺得還有別的地方應該不同，先問使用者，同意後才加進這張表。

## 決策清單

### 使用者決定的

| # | 決策點 | 結論 | 理由 |
|---|---|---|---|
| 1 | 版面 | 內容放在最大那塊，清單收進標題旁的按鈕（prototype 4E） | 一個專案多半只有 0～1 筆進行中，清單撐不滿 |
| 2 | 進度 | 做完的收成一行，列目前與接下來的分段（進度 2） | 不用捲就看得到走到哪；細項任務在 tasks 分頁看 |
| 3 | `specs` 分頁 | 保留 | prototype 沒有這一顆，但拿掉後 App 裡沒有別的地方能看這筆 change 的規格 |
| 4 | 從別頁回來 | 接著看剛才那一筆。切換專案或重開 App 時從最近改過的開始 | 多半只是離開查個東西；AI 正在改別筆時也不會被帶走 |
| 5 | 收起右欄 | 重開 App 後仍維持 | 會去收的人就是要寬一點的內文 |
| 6 | 收起時的按鈕 | 箭頭換方向加上 `Details`，不換顏色 | 收起會被記住，不熟的人會以為面板不見了。顏色只能引起注意，說明不了用途，也會跟狀態顏色混在一起 |
| 7 | ↑↓ | 改成捲動內容 | 清單不在畫面上，換到下一筆時看不出換去哪 |
| 8 | 拖曳 Park | 拿掉 | 兩組不再同時在主區，沒有地方可以拖過去 |
| 9 | 進度橫條目前那一格 | 整格黃色，不依完成比例 | 跟 prototype 一樣；剛開始、一項都沒勾的分段也看得出走到這裡 |
| 10 | 切換選單的顏色 | 照 App 現有的顏色規則，不照 prototype | 另外三頁與 Parked 清單都是這套顏色，同一種狀態在哪裡看都一樣 |
| 11 | 沒有進行中、有 2 筆以上 Parked、正在看其中一筆時，切換按鈕的字 | 寫 Parked 的總筆數，例如 `2 parked` | 按下去能換的就是這幾筆，寫 `0 active` 跟選單的內容對不上 |
| 12 | 視窗窄時的標題列 | 名稱至少留得下 `repla…-screen` 這樣的長度，放不下的分頁橫向捲動 | 縮到剩一個字就認不出在看哪一筆；分頁被切掉還能捲出來 |

### 討論時提出、使用者同意照著寫的

1. 切回視窗時重讀一次，因為桌面版不知道監看中途失效。
2. `Check all` 在標題列、複製的左邊，只在 tasks 分頁，窄時只留圖示。
3. 正在看的那一筆被封存或 Park，換到下一筆進行中的，沒有就顯示 `No active changes`。
4. Restore 之後留在同一筆。
5. 不顯示建立時間，只留更新時間。

### 我填的預設，待使用者審閱

1. `Not refreshed` 原本寫在名稱下方那一行，新版沒有那一行，改放標題列、旁邊附 Refresh，跟 `Not live` 同一個位置。兩者同時成立時只寫 `Not refreshed`。
2. 從別頁回來時，捲動位置也維持不變。
3. Parked 的時間不再加 `parked ` 前綴（prototype 就是這樣），因為上方已經有 `Parked` 標題。
4. 右欄收起的選擇對所有專案共用，不分專案各記一份。

## Decisions

### D1 由 `reselect()` 決定現在顯示哪一筆

`detail.ts` 新增 `reselect()`，`watch` 五個來源：`changesLandSeq`、`parkedLandSeq`、`moving`、`firstLoadPending`、`moveResult`。搬移結果與它放在同一個 `watch`，否則 Restore 失敗可能先被當成「不見了」而跳去別筆。原本四處 `close()` 都改成呼叫它。規則由上往下，第一個成立的就停：

| 情況 | 做什麼 |
|---|---|
| 清單還沒載入、或 `blockingError` 有值 | 不動 |
| 正在看的那一筆還在搬移 | 不動 |
| 還在它原本那一組 | 不動 |
| 正在看 Parked，而它現在在進行中 | `isParked` 改成 `false`，保留畫面上的內容，背景重新取得 |
| 正在看的 Parked 不見了，而進行中的清單還沒重讀成功 | 不動，等進行中的清單讀回來再決定 |
| 有進行中的 change | 打開第一筆（CLI 的順序就是最近修改在前） |
| 都不是 | `close()`，畫面變成「沒有進行中的 change」 |

- 搬移失敗而使用者已經從新的那一組點開它：在既有的 `moveResult` 監看裡把 `isParked` 改回去再載入。不走上表，否則 Restore 失敗會被當成「進行中的不見了」而跳去別筆。
- Restore 成功時不能先清空 `detail`，否則內容會閃一下佔位的文字行。

替代做法是在 `ChangesPage.vue` 用 `computed` 算出「使用者選的，沒有就第一筆」，像 prototype 那樣。但 `detail.ts` 的載入、快取、寫入都以 `changeName` 為準，畫面另外算一份會變成兩個來源。

### D2 離開 Changes 頁時不關閉

- `view.ts` 的 `show()` 不再呼叫 `detail.close()`。換到 Changes 時：有連結指定的就打開它；找不到就發提示；最後都呼叫 `reselect()`，並對原本那一筆呼叫 `load()`，因為離開期間沒有更新。
- 離開期間 `syncWithChanges()` 只呼叫 `reselect()`，不重新取得內容，避免每次檔案變動都多跑一次 openspec。
- 捲動位置：`ChangesPage.vue` 卸載時把 `scrollTop` 存進 `detail.ts`，掛載時同一筆、同一個分頁才還原。不用 `KeepAlive`，元素離開文件後捲動位置一樣會歸零。
- 切換專案走既有的 `resetForProject()`，清單回來後由 `reselect()` 打開第一筆。

### D3 元件怎麼分

```
App.vue
  +-- ChangesPage.vue                 (new) page states, header, content, right column
  |     +-- ChangeSwitcher.vue        (new) name, status icons, menu
  |     +-- ArtifactTabs.vue          (unchanged)
  |     +-- ParkButton.vue            (new) moved out of ChangeRow.vue
  |     +-- ArtifactBody.vue          (new) moved out of ArtifactPanel.vue
  |     +-- ChangeDetails.vue         (new) Status, Updated, Progress
  |     +-- NoActiveChanges.vue       (new) no active change: notice and Parked list
  +-- SpecsView / ArchivedView / RoadmapView + their panels   (unchanged)
```

- `DetailPane.vue` 換內容時的淡入抽成 `src/utils/content-fade.ts`，`ChangesPage.vue` 與它共用。不讓 `DetailPane.vue` 同時支援兩種版面，兩者的標題列與寬度規則差太多。
- 刪除 `ChangeList.vue`、`ArtifactPanel.vue`、`ParkedDropZone.vue`、`ChangeRow.vue`，`StateNotice.vue` 的 `target`，`interactions.css` 的 `.card-dragging` 與 `.card-returning`。
- `App.vue` 的外層：Changes 頁一塊佔滿；其他三頁照舊。

### D4 分段從哪裡來

- 新增純函式 `src/utils/task-sections.ts`：`taskSections(source)` 回傳每段的標題、完成數、總數；`currentSection(sections)` 回傳第一個沒做完的。任務行的判斷用既有的 `task-line.ts`，兩邊才不會對「什麼算任務」有不同答案。
- 右欄的進度讀 `detail` 裡的 tasks 內容，勾選時畫面立即跟著走。tasks 有多個檔案時依序接起來算。
- 右欄的 `Status` 用清單資料的完成數，跟切換按鈕、選單一致。勾選後它要等清單重讀，比進度慢約 1 秒，這是現有行為。
- 選單裡 Parked 的分段：`normalize-parked.ts` 已經讀過 tasks 內容，順手在 `ParkedSummary` 加 `currentSection: string | null`，web 與桌面版都不用改讀檔。
- 選單裡進行中的分段：從 `detail.ts` 的快取算。展開選單時，只對「清單的 `lastModified` 比快取新」的那幾筆在背景重抓，一次一筆。快取沒有就先不寫分段。

替代做法是讓清單資料直接帶分段。但 `openspec-gateway` 規定清單只能額外讀 `proposal.md`，為了選單的一行字去放寬那條規則不划算。

### D5 切換選單

- 一般的絕對定位元素，放在標題列裡，層級 `z-popover`。面板的裁切移到內容區那一層，選單才不會被切掉。
- 展開狀態分成 `hover` 與 `pinned`。滑鼠停 120ms 展開、離開 200ms 收起，只對 `pointerType === 'mouse'` 生效；按一下是 `pinned`。
- 按鈕與選單之間的空隙用透明的 `::before` 補滿，滑鼠移過去才不會中斷。
- 按鈕用 `aria-expanded` 與 `aria-controls`，選單內是一般按鈕，用 Tab 移動。Esc 關閉後焦點回到按鈕。
- 名稱的省略沿用 `splitName()`。

### D6 右欄的收起

- `view.ts` 新增 `detailsCollapsed`，存在 `localStorage` 的 `specrun.details-collapsed.v1`，讀寫失敗就當作展開，做法比照 `detail.ts` 的快取。
- 不存進 App 設定檔：它只影響畫面，而設定檔的寫入要經過兩種執行形態各一份的程式。代價是瀏覽器版與桌面版各記各的。
- 圖示用 `i-lucide-panel-right-close`（展開時）與 `i-lucide-panel-right-open`（收起時）。收起時按鈕改用 `btn` 的外觀，高度同為 32px。
- 寬度 320px，視窗寬 1180px 以下為 270px。底色新增 `--sr-aside: #212125`，選單底色新增 `--sr-menu: #29292e`，進度條未完成的部分新增 `--sr-track: #3b3b42`。

### D7 `Not live` 的判斷

- `changes.ts` 新增 `live`（預設 `true`）與 `checkLive()`。`checkLive()` 問 `getDiagnostics()`；回報沒接上時，等 1.5 秒再問一次，兩次都沒接上才設成 `false`。監看是在背景接上的，只問一次會在啟動時閃一下 `Not live`。
- 呼叫時機：App 第一次載入完成後、切換專案的清單載入完成後、切回視窗時。取不到診斷（`null`）就維持原值。
- 等待期間換了專案就作廢，用既有的 `generation` 判斷。

### D8 切回視窗時重讀

`App.vue` 聽 `window` 的 `focus`，距離上次重讀不到 3 秒就略過。做的事跟收到變動通知相同，再加上 `loadParked()` 與 `checkLive()`。用 `focus` 而不用 `visibilitychange`：視窗只是被別的 App 蓋住時，後者不會觸發。

### D9 保留 Park 的先行顯示

`moving`、`visibleChanges`、`visibleParked`、`settleMove()` 都不動。從選單 Park 另一筆時，它立刻出現在另一組並轉圈。正在看的那一筆由 D1 的第二條擋住，等搬完才換。

考慮過拿掉這一層讓程式變少。但 Restore 之後要等 openspec 約 1 秒，沒有這層會看起來像沒按到。

### D10 提示的範圍

`restyle-toasts-as-pills` 把提示的外層固定在主區左右兩側之間。這裡讓外層的右邊界在「Changes 頁、右欄展開、Settings 沒開」時加上右欄的寬度。判斷寫成 `view.ts` 的 `detailsVisible`，`ChangesPage.vue` 與 `ToastStack.vue` 共用。

這筆要在 `restyle-toasts-as-pills` 封存之後才動工。兩筆都改了 `visual-language` 的「強調色的用途」，這一筆的版本已照前一筆拿掉「一般通知」；另外兩筆都會改 `ToastStack.vue` 與 `changes.ts`。

### D11 鍵盤

`App.vue` 的 `onKeydown` 在 Changes 頁：↑↓ 對內容區 `scrollBy` 80px，選單展開或焦點在分頁以外的可捲動清單時不處理；Esc 依序是收起選單、離開 Parked（只在沒有進行中的 change 時）。其他三頁的分派不變。

## Risks / Trade-offs

- [prototype 沒有版本紀錄，談右欄的 Git 時還會再改它] → 動工第一步先截下基準圖並記下檔案的指紋。之後指紋變了，以基準圖為準。
- [WKWebView 切換 App 時不一定送出 `window` 的 `focus`] → 桌面版實際切換視窗確認。沒有的話改聽 Tauri 視窗的焦點事件，`core:default` 權限已包含。
- [`detail.ts` 的關閉路徑全部改掉，容易漏掉某種資料先後順序] → D1 的表逐列寫測試，並保留現有搬移相關的測試案例，只改預期結果。
- [900px 寬時，標題列同時有名稱、切換按鈕、四個分頁、`Check all` 與三顆按鈕] → 名稱最少留 90px，其次由分頁橫向捲動。實際量過 900px 與 1280px 才算完成。
- [選單展開時背景重抓內容會跑 openspec] → 只抓比快取新的，一次一筆，沿用既有的排隊。
- [tasks.md 的程式碼區塊裡若有 `## ` 開頭的行，會被當成分段] → 沒有任務的分段本來就不計，影響很小，不處理。

## Migration Plan

沒有資料要搬。要退回時還原這一個 commit 即可，`localStorage` 多出來的那一項不影響舊版。
