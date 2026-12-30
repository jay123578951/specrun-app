# Design

## Context

動機見 proposal.md。現況：

- 紀錄的 `turns` 是陣列，`parseRecord()` 已經接受好幾次問答。但 `src/stores/ask.ts`、`AskTurn.vue`、`AskHistory.vue` 與 `newestFirst()` 都只看 `turns[0]`。
- `buildAskPrompt()` 要求 AI 不畫圖，也沒有地方放前面的問答。
- `renderMarkdown()` 是非同步的，輸出一段 HTML，由 `MarkdownView.vue` 用 `v-html` 放進畫面。
- 執行 AI 時不留對話紀錄（Claude Code 的 `--no-session-persistence`、Codex 的 `--ephemeral`）。
- App 沒有設定 CSP，畫面上任何外部圖片都會被載入。

prototype 在 `/Users/zhouchengru/Desktop/specrun-ask-prototype`，畫面照網址 `/?c=a`，結論在它的 README「Ask 定案」。複製的程式在 `src/copy.js`。prototype 還有 `Ask again`，正式版沒有。

2026-12-29 用 mermaid 13.0.0 實測：

| 測試 | 結果 |
|---|---|
| 流程、狀態、順序、資料關係四種圖 | 輸出都是純 SVG 文字，沒有 `foreignObject` |
| `securityLevel: 'strict'`，節點用 `A@{ img: "https://…" }` | **放進畫面後連到外部網站** |
| 只呼叫 `render()`，沒有放進畫面 | 沒有連線，也沒有動到畫面 |
| 解析 SVG，拿掉 `image` 與 `a`，再放進畫面 | 沒有連線，圖的其他部分正常 |
| 把 4 張真實的圖轉成 PNG（Chromium） | 都成功 |
| 把 1 張轉成 PNG（macOS 的 WebKit，跟桌面版同一個核心） | 成功，中文字型正確。沒有測剪貼簿 |
| 文字與圖放在同一次複製（`text/html` 帶圖） | 剪貼簿裡的圖完整，使用者實際貼上時沒有圖 |

## Goals / Non-Goals

**Goals:** 網頁版與桌面版共用同一份邏輯。紀錄不用轉換。AI 給的圖一律當成不可信的內容處理。

**Non-Goals:** 不沿用工具自己的對話紀錄。不改 AI 讀取範圍的限制（`read-limits.ts`）。不改其他頁的 Markdown 輸出。不加 CSP。

## 決策清單

### 使用者決定的

| # | 決策點 | 結論 | 理由 |
|---|---|---|---|
| 1 | 追問查哪些專案 | 一律從 `Auto` 開始，AI 自己判斷 | 下一題可能範圍更廣，或上一題沒拿到要的答案。限制在同一個專案就查不出去 |
| 2 | 追問傳什麼給 AI | 前面的問答原文、查了哪些專案、有沒有指定。不教 AI 怎麼看待 | App 只傳話，AI 拿到這些就有條件判斷 |
| 3 | 複製回答 | 文字與圖分開複製 | 使用者實測合在一起時貼不出圖，App 也無法得知 |
| 4 | 圖片的顏色 | 黑底，跟畫面上一樣 | 貼到哪裡都看得清楚 |
| 5 | 圖上的按鈕 | `Copy image`、`Copy Mermaid`、放大，兩顆複製寫出名稱 | 只放圖示看不出是複製 |
| 6 | `Ask again` | 拿掉 | 有了輸入框，自己複製問題再送出就夠了 |
| 7 | 放大後怎麼關 | 右上角有關閉按鈕，點任何地方與 Esc 也能關 | 使用者看畫面時不確定怎麼關 |

### 依現有做法決定的

| 決策點 | 結論 | 依據 |
|---|---|---|
| 查詢中的輸入框 | 可以打字，不能送出，`Stop` 在送出鈕的位置 | prototype |
| 圖畫不出來 | 寫明並顯示原始文字 | prototype |
| 清單的標題、時間、專案 | 標題是第一個問題，時間與專案照最後一次 | prototype |
| 刪除 | 刪掉整題 | prototype |
| 每一題各自留著打的字 | 是，連同選好的專案。按 `New question` 時新問題的字留著，專案回到 `Auto` | 現有規格「打的字還在」 |
| 前面的內容傳多少 | 全部，不設上限 | prototype 的 8 次問答各 48 到 861 個字，Codex 一次收 1,048,576 個字 |

### 我填的預設，待使用者審閱

1. 圖的位置那一行說明，回答含有中文字時寫中文，其他寫英文。
2. 失敗與停止的那一次也交給 AI，只有問題，寫明沒有回答。
3. 中途換一家時，前面的問答會交給新的那一家。proposal 有寫明。
4. 其他頁裡的 Mermaid 仍然顯示成文字。

### 刻意留給 Coder 的留白

- 圖的顏色怎麼設定（mermaid 的 `themeVariables` 或 CSS），以跟 prototype 並排看起來一樣為準。

## Decisions

### D1 追問由 App 帶著前面的問答

`AskRequest` 多一個 `earlier`：

```
EarlierTurn = {
  question: string
  scope: 'auto' | string[]      // 使用者指定的專案名稱
  projects: string[]            // 查了哪些專案的名稱
  answer: string | null         // 結論與補充內容，沒有回答時是 null
}
```

store 從紀錄組出來，`askRequestOf()` 檢查格式，不合格就拒絕。第一次提問時是空陣列。

`buildAskPrompt()` 在專案清單之後、問題之前，每一次放一個 `earlier` 區塊，用現有的 `<block-N>` 包起來。說明只有一句：這些是同一段對話裡先前的問答，由舊到新。MUST NOT 加任何要 AI 怎麼做的句子。現有的規則（怎麼找、怎麼寫、回答的格式）第一次與追問完全相同。

前面的問答也要：

- 算進挑選 `block-N` 編號的檢查，裡面出現結尾標記時才不會提早結束。
- 經過 `protectInput()`，`$名稱` 才不會被 Codex 當成 skill。

不沿用工具自己的對話紀錄（prototype 的做法）：換一家就接不下去，以前的題目也沒有紀錄可以接，而且工具會把問答另存一份在使用者的資料夾。代價是前面沒寫進回答的細節要重新讀檔。

### D2 紀錄與狀態

- `AskRecord` 的格式與 `version` 不變。
- 共用兩個函式取得第一次與最後一次，取代各處的 `turns[0]`。清單標題用第一次，其餘都用最後一次。`newestFirst()` 改用最後一次的時間。
- store 的 `submit()` 同時處理新問題與追問：`openId` 是 `null` 時建立新的一題，否則接在那一題後面。確認用哪一家的期間使用者換到別題時，仍然送到原本那一題。
- 只有最後一次可能是 `running`。更新動作與結果時改寫最後一次，之前的不動。
- `draft` 與 `chosenPaths` 改成每一題一份，用 `openId ?? 'new'` 當鍵，只放在記憶體。刪除題目時一併移除。
- 移除 `askAgain()`、`canAskAgain()`。`lackingTool` 與 `listsTools` 保留，工具清單改放在輸入框上方。
- 送出、停止、結束時照舊各存一次。

### D3 畫面的拆法

```
AskPage
 +-- AskHistory
 +-- AskThread              一題：捲動區
 |    +-- AskTurn (每一次)   問題、查詢過程、原因
 |         +-- AskAnswer    專案、結論、補充內容、來源、Copy answer
 |              +-- AskDiagram
 +-- AskComposer            新問題與追問共用
```

- `AskComposer` 在新問題時置中、有標題；追問時貼在底部，提示文字是 `Ask a follow-up`。兩種是同一個元件，用屬性切換，輸入法與高度的處理只有一份。
- 查詢中，送出鈕換成 `Stop`。送出鈕換掉時焦點不能掉到 `body`。
- 捲動：打開一題或送出追問時，最後一次的問題捲到最上面。回答完成時不捲。
- 焦點：停止、完成、失敗時留在輸入框。

### D4 補充內容裡的圖

`AskAnswer` 用 markdown-it 的 token 找出最外層、語言是 `mermaid` 的程式碼區塊，把補充內容切成「文字、圖、文字」幾段。文字交給 `MarkdownView`，圖交給新的 `AskDiagram.vue`。沒有照格式的回答整段都在補充內容，所以也適用。

不在 `renderMarkdown()` 裡產生圖的 HTML：按鈕、放大、畫不出來的狀態要用事件委派接回來，而且會影響其他頁。清單裡的 Mermaid 不處理，照樣顯示成程式碼。

`mermaid` 用 `import()` 在第一次遇到圖時才載入。

- `initialize()`：`startOnLoad: false`、`securityLevel: 'strict'`、深色的配色、IBM Plex Sans TC。
- 畫之前先等字型載入，不然文字的寬度會量錯。
- 每張圖用不同的 id。
- 畫好之前保留一塊固定高度的空白。
- 圖的上方留 52px 給按鈕，按鈕底色不透明。

### D5 圖放進畫面之前先清乾淨

`src/markdown/clean-svg.ts`，輸入 mermaid 的 SVG 字串，輸出可以放進畫面的 SVG 元素：

1. 用 `DOMParser` 以 `image/svg+xml` 解析。解析出來的文件不會載入任何東西。
2. 只留允許的元素與屬性，其他全部拿掉。不用「列出不准的」，漏一個就會連出去。
3. `a` 換成它的內容。`href` 只留 `#` 開頭的。
4. `style` 屬性與 `fill` 這類屬性裡的 `url(…)` 只留 `url(#…)`，CSS 函式也只留認得的那幾個。含有 `@import` 的整段拿掉。`<style>` 元素整個不留：mermaid 13 的輸出沒有它，而畫面裡的 `<style>` 會套到整個 App。
5. 清完才放進畫面。放大與複製都用清過的那一份。

mermaid 的 `render()` 不會動到畫面（v13 的文件與實測都是），所以清理一定發生在瀏覽器載入之前。升級 mermaid 主要版本時要重跑這組測試。

### D6 複製

放在 `src/utils/`，從 prototype 的 `copy.js` 與 `copyForPeople` 整理：

- **圖片**：複製一份 SVG，把算好的樣式寫進每個元素，包進用到的字型，畫到 canvas，輸出 PNG。只包字型裡有用到那些字的檔案。倍率 2，最長邊不超過 4096。
- WebKit 第一次畫的時候，SVG 裡的字型可能還沒準備好，所以等 120 毫秒再畫一次。
- `navigator.clipboard.write()` 要在按下的當下呼叫，圖片用 Promise 交給 `ClipboardItem`。先等圖片好了再呼叫，WebKit 會拒絕。
- **回答**：從畫好的 HTML 取出內容，拿掉所有屬性，同時放 `text/html` 與 `text/plain`。`text/plain` 的清單前面加 `•`。

2026-12-29 用獨立的 Tauri 小視窗實測（macOS 15.7.7，網址跟正式版一樣是 `tauri://localhost`）：按下按鈕後，1040×180、含中文字型的 PNG 放得進剪貼簿，使用者貼得出來，中文字正常。圖片在按下後約 1.2 秒才準備好，WebKit 仍然接受，所以不需要由 Rust 寫入剪貼簿。更久沒有測過。

### D7 提示的位置

`ToastStack.vue` 在 Ask 頁打開一題，而且 Settings 沒有開著時，往上移到輸入框上方。輸入框會隨文字變高，所以高度要跟著量，不能寫死。

### D8 要 AI 畫圖的規則

以 prototype 的 `RULES` 為底，寫成英文：

- 回答講到下面四種內容時一定畫一張，問題沒有要求畫圖也一樣。2026-12-30 用真的 Codex 實測：原本寫「圖比文字更能說明時才畫」，問流程與資料關係各一題都沒有圖。
- 有先後步驟或分岔用 `flowchart TD`；狀態變化用 `stateDiagram-v2`；誰先呼叫誰用 `sequenceDiagram`；資料之間的關係用 `erDiagram`。
- 最多一張，節點不超過 10 個。節點文字與線上的文字都要短。
- 節點文字用雙引號包起來。狀態圖裡非英文的狀態寫成 `state "名稱" as s1`。
- 不設定顏色，不放圖片與連結。
- 簡單的事實與比較不畫。文字不重複圖已經講過的。

## Risks / Trade-offs

- [兩家畫的圖可能畫不出來，或該畫的時候沒有畫] → 2026-12-30 用真的 Claude Code 與 Codex 在 `specrun-app` 試過，共 10 題。照 D8 現在的規則，兩家問流程都畫了圖，問簡單的事實都沒有畫。畫出來的圖都顯示得出來，追問也都知道前面的內容。之後畫不出來時有原始文字可以看。
- [mermaid 用新的方法載入外部內容] → D5 只留允許的元素，加上真的瀏覽器測試。
- [安裝檔變大] → 只在有圖時載入，不影響啟動。2026-12-29 實測 `pnpm build` 的前端輸出：
  - mermaid 全部在另外的檔案。JS 與 CSS 合計從 1,846,573 增加到約 4,479,356 位元組（約多 2.6 MB，gzip 後約多 1 MB）。整個 `dist` 從 16,020,181 到 18,652,964 位元組。
  - 主要的 `index.js` 從 754,174 到 768,134 位元組，多的 14 KB 是這次自己寫的圖與複製的程式，裡面沒有 mermaid。`index.css` 從 487,316 到 490,771。
- [前面的回答有錯，AI 照著錯下去] → 使用者決定由 AI 自己判斷。
- [問了非常多次之後超過 AI 一次能收的量] → 工具會回報錯誤，照「沒有回答成功」顯示，使用者可以開新的問題。
- [網頁版與桌面版同時對同一題追問] → 一題一個檔案，後存的會蓋掉先存的。只有兩邊同時開著才會發生，接受。
