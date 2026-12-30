# Design

## Context

動機見 proposal.md。現況：

- `readSource()`（`src/api/ask/answer.ts`）在回答完成時檢查每個來源：在這次查的專案裡、不像密碼、真的是檔案。通過的才存成 `Source`，`notes` 帶 `line` 與 `endLine`。沒有讀檔案內容。
- `Source.path` 是在專案裡的位置，`project.path` 是專案清單上的路徑。
- 紀錄的 `version` 是 1，`parseNote()` 只留認得的欄位。
- `MarkdownView` 的 `offline` 已經做到不載入圖片、連結不能點。
- `ToastStack.vue` 只要 `openId` 不是 `null` 就把提示放在輸入框上方。
- `App.vue` 的 Esc 在 Settings 開著時整個讓位。

prototype 在 `/Users/zhouchengru/Desktop/specrun-ask-prototype`，畫面照網址 `/?c=a`，按任何一個來源就看得到。程式在 `src/app.js` 的 `Source`、`Tabs`、`Md`。

2026-12-30 查到的事：

| 查了什麼 | 結果 |
|---|---|
| prototype 的 37 個來源，過了 5 天 | 5 個來源的檔案動過（同一份規格，改了一百多行），引用的那一行都沒變也沒移動。2 個開發項檔案已經不在 |
| App 存下來的 8 個來源 | 2 個因為 change 封存找不到。7 個有行號，都是範圍，3 到 38 行 |
| 存引用的原文要多少空間 | 那一題多 17 KB，整題的紀錄原本 7.5 KB |
| 其他產品 | Swimm、Hypothesis 會跟著移動，GitLab、Swimm 在引用的內容變了才標成過期。沒找到 AI 問答工具會提醒的說明。GitHub 對整個檔案的留言一推送就過期，有使用者抱怨。Hypothesis 有人回報註解跳到很像的另一段 |

## Goals / Non-Goals

**Goals:** 網頁版與桌面版共用同一份規則。標示寧可不標也不標錯。其他頁的 Markdown 輸出不變。

**Non-Goals:** 不猜相似的段落。不保存引用的原文。打開之後檔案再改，畫面不自動更新，再按一次來源才重讀。不改要 AI 列來源的規則。

## 決策清單

### 使用者決定的

| # | 決策點 | 結論 | 理由 |
|---|---|---|---|
| 1 | 什麼時候做 | Ask 發布前 | 看得到依據，才知道回答能不能信 |
| 2 | 檔案改過時顯示什麼 | 現在的內容 | 點來源是想確認現在的設計 |
| 3 | 什麼時候提醒 | 引用的那一段變了才提醒，只在看原文時出現 | 檔案常改，每次都提醒就沒人看了。引用變了不代表回答錯了，所以對話裡不寫 |
| 4 | 怎麼判斷那一段變了 | 存內容算出來的代碼，不存原文 | 省空間，也不多存一份專案內容 |
| 5 | 引用好幾行時標多少 | 整段 | 看得出引用到哪裡為止 |
| 6 | 純文字的編號清單 | 保留編號 | 流程的順序是重點 |
| 7 | 程式碼與標示的配色（2026-12-30 驗收時） | 程式碼一律黑底，標示用清單選到的那種灰，行號調亮 | 藍色的底不像 App 裡的東西 |
| 8 | `.git` 裡的檔案（2026-12-30 驗收時） | 不打開，Park 過的 change 除外 | `.git/config` 的遠端網址有時含密碼 |

### 依現有做法決定的

| 決策點 | 結論 | 依據 |
|---|---|---|
| 原文放在哪裡 | 蓋掉回答，用分頁切換，一次一個檔案 | prototype |
| 看原文時的輸入框 | 不顯示，切回 `Answer` 才有 | prototype |
| `Answer` 分頁與關閉鈕的差別 | 前者留著來源的分頁，後者收掉 | prototype |
| 換到別題 | 收掉原文 | prototype |
| Esc 與離開 Ask 頁 | 收掉原文 | 其他頁的詳情 |
| 大小上限 | 2 MB | prototype |
| 複製檔案位置後的回饋 | 按鈕換成打勾，不跳提示 | `CopyNameButton` |

### 我填的預設，待使用者審閱

1. Park 之後也找得到檔案，跟封存一樣。
2. 看原文時追問的回答完成，畫面留在原文，不跳提示。
3. 原文不能顯示時，原因寫在原文的位置，不跳紅色提示。
4. 程式碼不依語法上色，跟 prototype 一樣。原文裡的 Mermaid 顯示成文字，跟 App 其他頁一樣。

### 刻意留給 Coder 的留白

- 底色的圓角，以跟 prototype 並排看起來一樣為準。

## Decisions

### D1 引用內容的代碼

`SourceNote` 多一個選填的 `mark?: string`。`readSource()` 有行號時用 `host.readText()` 讀檔，取 `line` 到 `endLine`（超過檔案結尾就到最後一行），算出代碼。

- 先把 `\r\n` 換成 `\n` 再切行，其他字元不動，差一個空白就算不同。
- 用同步的 53 位元字串雜湊，寫在 `src/api/ask/cited-lines.ts`，約 10 行。先算每一行的雜湊，再把引用那幾行的雜湊合起來算成代碼；直接對整段文字算，2 MB 的檔案要 164 毫秒，超過 100 毫秒的上限。行很短或一次引用上千行的 2 MB 檔案仍會超過，這種檔案少見，接受。這裡只比對內容，不防人造假。不用 `crypto.subtle`：它是非同步的，找移動後的位置時要對每一行各算一次。
- 讀不到、行號超出檔案或整段都是空白時不寫 `mark`，來源照樣留著，之後照舊題目的規則處理。
- 紀錄的 `version` 不變。`parseNote()` 認得 `mark`，沒有就是舊題目。

`findCitedLines(text, note)` 是純函式，回傳其中一種：

```
{ kind: 'none' }                       沒有行號
{ kind: 'found', start, end }          內容相同，給現在的位置
{ kind: 'changed', near }              找不到相同的內容，near 是原本的行號
{ kind: 'unknown', start, end }        沒有 mark，只能照行號
{ kind: 'out-of-range' }               沒有 mark，行號超出檔案
```

先比原本的位置，相同就用它。不同才從頭到尾逐行比對同樣長度的內容，取離原本行號最近的。範圍原本的行數由 `line` 與 `endLine` 算出；回答當時就超過檔案結尾的，`endLine` 存成實際的最後一行，行數才對得上。

`unknown` 時由畫面比較檔案的修改時間與 `askedAt + seconds × 1000`，晚於它才提醒。

不存原文：見上表的空間，而且專案內容不必多一份。代價是不能顯示「當時寫的是什麼」。

### D2 讀來源的檔案

gateway 多一個 `readAskSource(projectPath, path)`，兩種形態都呼叫 `src/api/ask/source-file.ts` 的同一個函式：

```
{ ok: true, path, fullPath, text, modifiedAt }     path 是現在在專案裡的位置
{ ok: false, reason }                              可以直接顯示的英文句子
```

順序，任一步不通過就停：

1. `projectPath` 在專案清單裡。
2. `path` 是專案裡的相對位置，不含 `..`，`isSecretInProject()` 為否。
3. 檔案不在時照 D3 找搬走後的位置。
4. 解開 symlink 後仍在專案資料夾裡，而且實際位置的 `isSecretInProject()` 也為否。`.git` 裡的檔案也照「像密碼」處理，`.git/specrun-app/parked/` 底下的除外。只在打開時檢查：回答的來源清單照舊會列出來。
5. 是檔案，大小不超過 2 MB。先查大小再讀。
6. 內容不含 `\0`。讀取時發現不是 UTF-8 也算不是文字檔。

前端傳來的路徑一律當成不可信的：紀錄檔在使用者的資料夾裡，可能被改過。所以每次讀都重新檢查，不因為回答時檢查過就省略。

伺服器用 `GET /api/ask/source?project=…&path=…`，由現有的 `local-only` middleware 擋掉其他網站。

桌面版沿用 `openProject()` 取得讀取權限。Tauri 的 fs plugin 讀不到 `.github` 這類 `.` 開頭的資料夾，這時照「沒有讀取權限」寫出原因。不為此放寬 `allow_path`。

### D3 找搬走後的檔案

只處理 `openspec/changes/<名稱>/<其餘>`，而且原本的位置沒有檔案時，依序找：

1. `openspec/changes/archive/` 裡 `splitDatePrefix()` 的名稱相同，或資料夾名稱跟 change 一樣的資料夾（change 名稱以日期開頭時，OpenSpec 封存不再加日期），日期由新到舊，第一個有 `<其餘>` 的。
2. `.git/specrun-app/parked/<名稱>/<其餘>`。

找到後照 D2 的 4 到 6 檢查。`changes/` 搬到 `archive/` 不改內容，所以代碼仍然對得上。

不改寫紀錄裡的路徑：change 可能再搬回來。

### D4 狀態

`src/stores/ask.ts` 多一個 `source`，`null` 代表沒有來源的分頁：

```
{ source, note, tab: 'answer' | 'source', content: { kind: 'loading' } | { kind: 'shown', … } | { kind: 'failed', reason } }
```

- 動作：`openSource(source, note, answeredAt)`、`showTab()`、`closeSource()`。
- `open()` 換到別題、`newQuestion()`、`leave()`、`remove()` 正在看的題目時收掉。送出與回答完成時不動。
- 讀取用遞增的編號，只認最後一次。收掉之後晚到的也丟掉。
- 只放在記憶體。

### D5 畫面的拆法

```
AskPage
 +-- 上方 48px       分頁，沒有來源時是空白，照樣可以拖動視窗
 +-- AskThread       看原文時藏起來，不移除
 +-- AskComposer     看原文時藏起來，不移除
 +-- AskSource       名稱、位置、關閉鈕、複製、提醒、內容
      +-- 程式碼，或 MarkdownView
```

- `AskThread` 用 `v-show` 藏。藏起來時不能照 `offsetTop` 捲動（都是 0），捲動位置要自己記下再放回，不靠瀏覽器保留。藏起來期間回答完成也一樣。
- 分頁用 `tablist`，左右鍵切換，樣式沿用 `tab-item`。
- `AskAnswer` 的來源名稱與說明改成按鈕。同一個檔案有好幾個引用時各自可以按。沒有說明也沒有行號的來源只有名稱可以按。
- Esc 由 `AskPage` 處理：看原文、Settings 與其他彈窗都沒開時才關。
- 焦點：打開後移到原文的捲動區，關閉後回到剛才按的按鈕。
- `ToastStack` 在看原文時用一般的位置，因為底部沒有輸入框。
- 分頁與標題的名稱用 `Source.name`，太長時截斷，滑鼠移上去看得到全名。

### D6 標示

**Markdown**：`renderMarkdown()` 多一個 `sourceLines` 選項。打開時，標題、段落、清單的項目、表格的每一列、程式碼區塊、引言與分隔線帶上 `data-lines="起-迄"`，取自 markdown-it 的 `token.map`。沒打開時輸出逐字不變。程式碼區塊上色後 markdown-it 直接用 shiki 的 `<pre>`，不會帶屬性，要另外處理。

`AskSource` 找出跟引用範圍有重疊的最內層元素，用一塊絕對定位的底色從第一個的上緣蓋到最後一個的下緣，放在文字後面。底色用 `--sr-selected`，跟清單選到的那一列相同，程式碼與 Markdown 都一樣。範圍內的 `<pre>` 維持黑底，由外圍 6px 看出它在範圍裡；行內程式碼換成 `--sr-control-row`，標示透得出來。不逐一加底色：段落之間會留下一條一條的空隙。視窗寬度改變時重算。

**程式碼**：內容區是 `--sr-bg` 的黑底，行號用 `--sr-text-3`。行號一欄、內容一欄，各自是一個 `<pre>`，行高固定為整數的 21px（WKWebView 把 21.25px 排成 21px，算出來的位置會一行一行偏掉），底色依行號算位置。不用一行一個元素：2 MB 的檔案可能有好幾萬行。

捲動：引用的開頭停在畫面上方三分之一。`changed` 捲到 `near`，不畫底色；`near` 超出檔案時停在結尾。

### D7 複製回答

`src/utils/copy-answer.ts`：

- `textOfList()` 遇到 `OL` 用 `start` 屬性加上第幾項，寫成 `3. `。`UL` 照舊是 `•`。
- `KEPT_ATTRIBUTES` 加上 `start`。
- 編號清單裡的待辦項目寫成 `1. ☑ …`。

## Risks / Trade-offs

- [AI 給的行號本來就不準] → 標示照 AI 給的位置。這筆只保證「回答當時的那幾行」，不檢查 AI 有沒有指對。
- [AI 讀檔到回答完成之間檔案被改] → 代碼算的是改過之後的內容。時間只有幾十秒，接受。
- [很短的引用到處都有，例如只有 `}` 一行] → 取離原本行號最近的，可能標到另一個一樣的地方。內容相同，影響小。
- [檔案只改了縮排或換了排版] → 會提醒已經改過。寧可多提醒，不標錯。
- [舊題目的檔案只是切換 git 分支，修改時間也會變] → 會出現「標示可能不準」。只影響這筆做好之前問的題目。
- [很大的 Markdown 檔排版時畫面停住] → 上限 2 MB。實作時用最大的真實規格量一次，超過 1 秒就回來談。量到的結果：最大的真實規格 725 KB、11,747 行，從按下來源到底色出現，Chrome 255 毫秒、WKWebView 272 毫秒（5 次的中位數）；接近 2 MB 的 Markdown 是 637 與 685 毫秒。都沒超過 1 秒。
