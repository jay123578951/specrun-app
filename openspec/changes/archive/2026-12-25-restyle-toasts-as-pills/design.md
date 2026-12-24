# Design

## Context

動機見 proposal.md。會影響做法的現況：

- 提示的資料與計時都在 `src/stores/changes.ts`：`toasts`、`notify(message, detail?)`、`notifyInfo(message)`、`dismissToast(id)`。每一則在出現時就 `setTimeout` 6 秒，之後沒有辦法暫停。其他 store 與元件共 14 處直接呼叫 `useChangesStore().notify` 或 `notifyInfo`，另外 2 處在 `changes.ts` 自己裡面。
- 有附錯誤原因（`detail`）的只有四種：重新整理、Park／Restore、勾選任務、App 打開時讀取專案清單。
- `ToastStack.vue` 用 `Teleport` 放在 `body`，層級 `z-toast` 高於 Settings 的 `z-modal`，因為 Settings 裡也會觸發提示。
- `App.vue` 與 `SettingsModal.vue` 都在 `window` 上聽 `keydown`：前者用 Esc 關詳情、用 ↑↓ 換項目，後者用 Esc 關 Settings、並限制 Tab 的範圍。
- `load()` 遇到 `call-failed` 時一律先發提示，清單是空的才另外設 `blockingError`，所以第一次載入失敗會同時出現兩個地方。
- jsdom 30.1.0 的 `HTMLDialogElement` 沒有實作 `showModal()`。

外觀的參考是桌面 prototype 的「膠囊」版本，使用者看過三種之後選定。

## Goals / Non-Goals

**Goals:**

- 呼叫端只有需要「成功後收掉」的三處要多傳一個參數，其餘不動。
- 停留、取代、上限、收掉的規則都在 store，用假時鐘就測得到。

**Non-Goals:**

- 不把提示搬到獨立的 store。會動到 14 處呼叫與 10 個測試檔，對使用者沒有差別。
- 不做通用的彈窗元件，也不改 Settings 的焦點管理。
- 不處理新版面的右欄。那一筆 change 要自己把提示的範圍縮到右欄左邊。

## 對照 prototype

提示與彈窗以 prototype 的最終版本為準。寫元件之前先打開對應的畫面看。規格沒寫到的間距、字級、顏色、動畫，照 prototype；規格與 prototype 說法不同、又不在下面的例外裡，停下來問使用者。

**怎麼打開**

- 執行 `/Users/zhouchengru/Desktop/specrun-ask-prototype/啟動.command`，已經在執行時直接開網頁。
- 網址是 `http://127.0.0.1:4455/changes.html#v=l6&l=f&r=2&m=b&n=1&s=half&y=<哪一種>`。只改網址 `#` 後面的部分時畫面不會換，要重新整理。
- 打開後先按標題列最右邊的按鈕收起右欄。App 這時還沒有右欄，收起之後兩邊的提示才會用同一個範圍置中。
- 一句話的提示 6 秒後會消失。要量的時候把滑鼠停在上面。
- 最上面 40px 那一排是試用版的切換按鈕，不算畫面，所以 prototype 的視窗高度要多 40px。

**要對照的畫面**

| # | 畫面 | `y=` | 另外的操作 |
|---|---|---|---|
| 1 | 一句話的失敗 | `link` | |
| 2 | 單純告知 | `dup` | |
| 3 | 換成兩行的長文字 | `gone` | |
| 4 | 有附原因 | `refresh` | |
| 5 | 有附原因，文字較長 | `task` | |
| 6 | 三則同時 | `all` | |
| 7 | 完整原因的彈窗 | `refresh` | 按 `Show details` |
| 8 | 彈窗按了複製之後 | `refresh` | 按 `Show details`，再按 `Copy for Claude` |

每一種都比兩個大小：App 1280×800 與 900×600（prototype 為 1280×840 與 900×640）。App 用同樣的文字觸發。

只比提示與彈窗本身，背後的頁面不用比。prototype 的側欄是 236px、App 是 224px，所以左右位置要用「離主區水平中線多遠」來比，不用視窗座標。

**算對齊的標準**

- 有什麼、沒什麼、排列順序：完全相同。
- 寬高、間距、離底部的距離：相差 2px 以內。用程式量兩邊，不用眼睛估。
- 字級、字重、顏色、圓角、陰影：相同。
- 出現、消失、滑鼠停留、打開與關閉彈窗：實際操作兩邊，時間與方向相同。

**跟 prototype 刻意不同的地方**

| 地方 | prototype | App | 原因 |
|---|---|---|---|
| 右欄展開時的位置 | 避開右欄 | 依整個主區置中 | App 還沒有右欄，由 `redesign-changes-page` 處理 |
| 複製的文字 | 中文 | 英文 | 跟 App 介面一致，見「我填的預設」2 |
| `Copied` 停留的時間 | 1.8 秒 | 2.5 秒 | 沿用 App 現有的複製按鈕 |
| 彈窗裡的按鈕 | prototype 自己的樣式 | App 共用的按鈕樣式 | 全 App 要一致；位置與順序仍照 prototype |
| Git 失敗的訊息 | 有 | 沒有 | 另開 change |

這張表以外的差異都要修到對齊。實作途中覺得還有別的地方應該不同，先問使用者，同意後才加進這張表。

## 決策清單

### 使用者決定的

| # | 決策點 | 結論 | 理由 |
|---|---|---|---|
| 1 | 失敗寫在哪裡 | 統一從同一個位置出現 | 這些失敗不常發生，畫面會退回原樣，不值得在每個地方都留位置 |
| 2 | 樣式 | 膠囊 | 16 種提示有 12 種只有一句話。評估過卡片（一則蓋住約四行內容）、底部橫條（出現時內容區會變矮） |

### 討論時提出、使用者沒有反對的

1. 位置在主區底部中間。
2. 有附原因的留到關掉；一句話的 6 秒消失，滑鼠停著不消失。
3. `Show details` 用彈窗，裡面有 `Copy for Claude`。
4. 第一次載入失敗不重複跳。
5. 同一則不疊加、最多三則、換專案清掉。

### 我填的預設，待使用者審閱

1. 同一個操作之後成功時，先前的失敗提示自動收掉。提示改成留到關掉之後，不收會留下已經過時的訊息。
2. `Copy for Claude` 複製的文字用英文，跟 App 介面一致。prototype 裡是中文。
3. 鍵盤移到提示上時也不消失，跟滑鼠一樣。

## Decisions

### D1 提示的資料與規則留在 `changes.ts`

`Toast` 新增 `source?: string`，`notify(message, detail?, source?)` 接受第三個參數。`source` 用來認出「同一個操作、同一個對象」：

| 呼叫的地方 | `source` |
|---|---|
| 重新整理失敗 | `refresh` |
| Park／Restore 失敗 | `move:<change 名稱>` |
| 勾選任務失敗 | `task:<change 名稱>` |
| 其他 | 不傳 |

- **取代**：新的一則與既有的一則 `message` 和 `source` 都相同時，先移除舊的再加到最後面。
- **上限**：加入後超過三則就移除最前面的。
- **收掉**：新增 `resolveToasts(source)`，移除 `source` 相同的提示。`load()` 與 `loadSilently()` 成功時收 `refresh`；`runParkAction()` 成功時收 `move:<名稱>`；`detail.ts` 的 `writeToggle()` 成功時收 `task:<名稱>`。
- **換專案**：新增 `clearToasts()`。`projects.ts` 的 `adopt()` 確認目前專案真的換了之後、重新載入之前呼叫。重複加入專案的告知是在 `adopt()` 之後才發出，不會被清掉。

替代做法是呼叫端自己記住提示的 id 再關掉。那樣要在三個地方各存一份狀態，換專案時還要一起清。

### D2 計時由 store 管，可以暫停

store 用一個 `Map` 記每一則的計時器，只有沒附 `detail` 的才計時。新增 `holdToasts()`（停掉全部計時器）與 `releaseToasts()`（對還在的、沒附 `detail` 的重新計 6 秒）。暫停期間新出現的提示不計時，等放開時一起開始。每次移除提示都要清掉對應的計時器。

元件負責判斷何時暫停：滑鼠在任一則提示上，或焦點在提示內，兩者有一個成立就暫停。使用者按關閉鈕時，那一則連同焦點一起消失，瀏覽器不保證送出離開事件，所以每次提示數量減少後都要重新檢查一次，否則剩下的提示會一直停在暫停。

### D3 完整原因的彈窗用原生 `<dialog>`

新元件 `ToastDetails.vue`，用 `showModal()` 開啟。焦點限制、關閉後焦點歸還、擋住背後的操作都由瀏覽器處理，不用再寫一份 Settings 那樣的 Tab 環繞。它在瀏覽器的最上層，Settings 開著時也不會被蓋住。

- 在 `<dialog>` 上停止 `keydown` 往外傳。不停的話，Esc 會傳到 `window`，把背後的詳情或 Settings 一起關掉。
- 點彈窗以外的地方：事件的目標是 `<dialog>` 本身時才關閉，所以內容要包在一層裡面，`<dialog>` 自己不留內距。
- 彈窗自己留一份提示的內容。打開期間該則提示可能因為自動重新載入成功而被收掉，彈窗要維持顯示。這時 `Show details` 已經不在，關閉後焦點沒有地方可回，不處理。
- 原因用 `<pre>` 顯示並換行，外層限制高度，只有這一塊捲動。
- jsdom 沒有 `showModal()`，測試要補一個最小的替身。Esc、焦點限制與歸還只能在真的瀏覽器裡確認。

替代做法是照 `SettingsModal.vue` 手寫。專案裡就會有兩份焦點限制，而且 Settings 開著時兩份會互相搶 Tab。

### D4 外觀與位置

- 外層：`fixed`，左邊界是側欄的寬度 224px、右邊界 8px，跟 `App.vue` 的主區對齊，內容水平置中、離底 28px。外層不接滑鼠事件，只有膠囊本身接，才不會擋住背後的清單。
- 膠囊：單行高 42px，圓角 21px，最寬 560px。圓角在 `uno.config.ts` 新增一階，不用 `rounded-full`，否則換成兩行時兩端會變得很圓、文字離邊太近。
- 底色新增 `--sr-toast: #35353b`。原本的 `surface` 跟主區太接近，膠囊沒有外框時看不清楚邊界。色碼跟 `selected` 相同但用途不同，所以另取名稱。
- `Show details` 是加底線的文字，點擊範圍用 `::before` 上下撐到 44px。
- 進出場照 prototype：出現時由下往上 8px 並淡入，200ms；消失時只淡出，150ms，沒有位移。減少動態沿用 `.sr-motion` 的處理。
- 失敗用 `role="alert"`，單純告知用 `role="status"`。

### D5 第一次載入失敗只留主區的畫面

`load()` 遇到 `call-failed` 時分成兩種：清單先前載入成功、而且 Active 或 Parked 有內容就發提示，其他情況設 `blockingError`，不再兩個都做。只看有沒有內容不夠：首次載入時 Parked 可能比 change 清單先到。

### D6 `Copy for Claude` 的內容

```
In the project at /Users/me/code/ds, specrun showed this error:

Refresh failed.

Details:
"openspec list --json" did not finish within 15000ms.

Explain the cause and suggest a fix. Wait for my confirmation before changing anything.
```

沒有目前專案時，第一句改成 `specrun showed this error:`。組字放在獨立的函式，方便測試，之後 Git 那一筆也用得到。複製的回饋沿用 `CopyNameButton.vue` 的做法：成功才打勾，2.5 秒後恢復，剪貼簿被拒時不顯示成功。

## Risks / Trade-offs

- [有附原因的提示會一直留著，蓋住主區底部的一小段內容] → 只有四種會這樣，都有關閉鈕，再試一次成功也會自動收掉。
- [第四則會擠掉最舊的一則，被擠掉的可能是還沒看的失敗] → 同時有四種不同的失敗很少見，保留最新的比較有用。
- [主區的左右邊界寫死在提示元件裡，側欄寬度改了要一起改] → 兩處各加一行註解指向對方。
- [彈窗的鍵盤行為無法用單元測試涵蓋] → tasks 4.1 在真的瀏覽器裡走一遍，桌面版另外看一次。
