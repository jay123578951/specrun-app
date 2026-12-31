# Design

## Context

- `SettingsModal.vue` 是外框、分頁與焦點的處理。`Updates` 由 `SettingsUpdates.vue` 加 `SettingsAppUpdate.vue` 組成，`Connection` 是 `SettingsConnection.vue`，`AI tools` 是 `SettingsAiTools.vue` 包著 `AiToolList.vue`。
- `AiToolList.vue` 也用在 `AskComposer.vue`、`GitCommitDialog.vue`、`ProjectIntrosDialog.vue`。
- `stores/settings.ts` 的 `mode` 是畫面上選的模式，切到手動時先於 server 改變。`status` 把「使用者輸入的路徑驗證失敗」跟「生效的執行檔不能用」合成同一個狀態。
- 工具名稱只存在 `api/ai-tools.ts` 的 `AI_TOOLS`，畫面都用 `toolOf(id).name`。Ask 的紀錄存的是 id，所以以前問過的題目也會換成新的名稱。
- 解析結果在 App 執行期間只算一次，打開 Settings 不會重新偵測，所以重新偵測的動作不能拿掉。

## Goals / Non-Goals

**Goals:** 換排法、分類與工具名稱。檢查新版、驗證、更新流程檔、登入的資料流程照舊。

**Non-Goals:** 不改 `api/` 的 gateway 與回傳的資料，只加工具的名稱。不做切換分類的動畫。不記住上次停在哪一類。

## 決策清單

### 使用者決定的

prototype 在 `~/Desktop/specrun-改版對比/設定視窗/`，`定案紀錄.md` 有完整的尺寸與顏色。

| # | 決策點 | 結論 | 理由 |
|---|---|---|---|
| 1 | 分類放哪裡 | 左邊，盒子寬 720 | 對照的五個產品都放左邊，多一類就是往下多一列。沒有選的：留在上面（再多兩三類就太擠）、不分類一頁捲到底（展開其他專案時下面會被推得很遠） |
| 2 | 改路徑 | 一顆 `Change` | 平常幾乎不會改。沒有選的：兩個圓點一直看得到 |
| 3 | 左邊的底色 | 比右邊深 | 一眼分得出清單和內容。沒有選的：同色加一條線 |
| 4 | 每組設定 | 淡底色 | 看得出哪幾項是一起的。沒有選的：只有細線 |
| 5 | AI 工具的名稱 | `Claude`、`OpenAI` | 登入用的是帳號，不是 Claude Code 或 Codex |
| 6 | AI 工具的標誌 | 不放 | Anthropic 要書面同意，OpenAI 的規範前後不一致 |
| 7 | 按下 `Change` 後 | 右邊換成只有改路徑的一頁 | 驗收時決定。原本輸入欄、原因、說明與三顆按鈕都擠在 `Version` 與 `Status` 中間。沒有選的：留在原位，按鈕收成一排（上下還是夾著兩項） |
| 8 | 失敗與需要動手時的文字 | 名稱下面只寫狀態，原因、提示與指令隔開一段接在下面，按鈕在右邊，字體只用一種 | 驗收時決定。原本同一件事拆成好幾句，字體換了兩三種。沒有選的：把指令收進按鈕，滑過才看得到。openspec 的升級指令也照這樣直接寫出來，拿掉 `Copy command` 與提示框 |
| 9 | 指令框裡的複製按鈕 | 圓角的方形 | 使用者決定，只有這一種；其他只有圖示的按鈕仍是圓形 |

### 看現有規格與程式就能定的

| 決策點 | 結論 | 依據 |
|---|---|---|
| 終端機裡找不到工具時的文字 | 寫 `Claude Code`、`Codex` | `terminal-handoff` 規格；下一行就是安裝指令 |
| 還沒套用的路徑 | 換分類時留著，關掉 Settings 就清掉 | 現有做法 |
| 打開資料夾的按鈕不能用時 | 照舊看得到、按不了、說得出原因 | `app-settings`「開啟所在位置不可用時的呈現」 |

### 我填的預設，待使用者審閱

1. Ask、commit、專案介紹的彈窗裡的工具清單，跟 Settings 用同一個新樣子（兩行一項、淡底色）。兩個工具都沒有其他說明時，清單比現在高約 37px。prototype 沒有畫這三處。
2. 其他專案都沒有落後時寫 `None behind CLI`。prototype 寫 `All up to date or not set up`，遇到找不到資料夾或版本較新的專案時不正確。
3. 還沒取得結果時，三項的值都寫 `—`。
4. 手動指定的路徑失效時，仍顯示那個路徑，`Use auto-detect` 在按下 `Change` 之後出現。

## Decisions

### D1 元件的拆法

```
SettingsModal          外框、左邊的分類、捲動、焦點
  SettingsOpenspec     Version、Location、Status
  SettingsProjects     說明、Current project、Other projects
  SettingsAiTools      說明、標題與 Check again、AiToolList
  SettingsAbout        Specrun、Environment
SettingsRow            一項：名稱、說明在左，值與按鈕在右，下面可以接內容
SettingsGroup          一塊淡底色，裡面的項目以細線隔開
```

`SettingsUpdates.vue`、`SettingsConnection.vue`、`SettingsAppUpdate.vue` 拿掉。`WorkflowFileRow.vue` 與 `AiToolList.vue` 用 `SettingsRow`、`SettingsGroup` 排版。

沒有採用：在各頁直接寫 utility。每一項的排法要相同，散在四個檔案容易走樣。

### D2 路徑的狀態

`stores/settings.ts`：

- 拿掉 `mode` 與 `useManual()`，改成 `editingPath`。模式直接讀 `settings.value.mode`，它就是生效中的模式。
- 按 `Change` 設 `editingPath = true`，草稿重設成生效的路徑。`Cancel`、套用成功、偵測完成時設回 `false`。`open()` 也設回 `false`。
- `status` 只看生效的執行檔：`unknown`、`ok`、`failed`。輸入的路徑失敗時的訊息留在 `applyError`，畫在輸入欄下面。
- `open()` 不再收參數，一律停在 `openspec`。原本用三份清單判斷停在哪一頁的程式一起拿掉。

`editingPath` 為 `true` 時，`SettingsOpenspec` 只畫改路徑的一頁，不畫三項；`SettingsModal` 的標題寫 `Location`。回到三項後，焦點回到 `Change`；`Detect again` 因為找到執行檔而消失時也是。打開這一頁時焦點在輸入欄並全選。

偵測或驗證進行中，這一項的按鈕與輸入欄都不能用，按下的那一顆出現轉圈。

### D3 左邊的分類

- 沿用現有的 `role="tablist"`，加上 `aria-orientation="vertical"`，方向鍵換成 ↑↓。只有目前的分類在 Tab 順序裡。
- `SettingsTab` 改成 `'openspec' | 'projects' | 'ai-tools' | 'about'`。
- 圖示是 lucide 的 `terminal`、`folder`、`sparkles`、`info`。
- 警示：`cliBroken` 給 `openspec`，`liveRefreshMissing` 給 `About`。`connectionAlert` 拿掉。
- 視窗寬 688px 以下（盒子窄於 620px）只留圖示，用 `@media`，不用程式量。名稱用 `title` 顯示，文字留給輔助工具。

### D4 路徑的寫法

新增 `utils/short-path.ts`，輸入完整路徑、個人資料夾與字數上限，回傳顯示的文字：

1. 開頭是個人資料夾時換成 `~`。
2. 超過上限時，留下開頭兩段與最後兩段，中間寫 `…`；還是太長就只留最後一段。

個人資料夾從診斷資訊的設定檔位置推算：取 `/Library/Application Support/` 前面那一段。推算不出來時不換成 `~`。這樣不用改 gateway，兩種形態的結果也相同。

完整路徑放在 `title`，並用只給輔助工具讀的文字唸出來，畫面上的短路徑對輔助工具隱藏。

沒有採用：用 CSS 省略。CSS 只能省略最後面，而最後面才是分得出來的部分。

### D5 工具名稱

`AI_TOOLS` 的 `name` 改成 `Claude`、`OpenAI`，另加 `product`：`Claude Code`、`Codex`。

| 用 `name` | 用 `product` |
|---|---|
| 工具清單、Ask 的查詢過程與失敗、commit 彈窗、專案介紹的失敗原因、執行失敗的原因 | `To install … , run this in your terminal:`、複製安裝指令的按鈕說明、終端機裡的 `… was not found.` |

### D6 樣式

| 用途 | 值 |
|---|---|
| `settings-selected` | `#333338`，左邊選中的分類 |
| `settings-group` | 白 3.8%，每組的底色 |
| `settings-divider` | 白 6.5%，每一項之間的線 |
| 左邊的底色／滑過 | `panel`／`row-hover` |
| `Settings` 字樣、沒選中的圖示 | `side-icon` |
| 指令的底色 | `reason` |

| 項目 | 值（px） |
|---|---|
| 盒子 | 寬 90%、最寬 720；高 520、最高 88%；圓角 14 |
| 左邊 | 寬 184；留白上 22、左右 10；每列高 34、圓角 8、內距 10、間隔 2；字 14；圖示 16，跟文字相距 10 |
| 左邊只留圖示時 | 寬 54 |
| 右邊的標題列 | 高 56；左 26、右 18；字 19 粗 600；關閉鈕 32 |
| 右邊的內容 | 上 12、左右 26、下 26；上緣淡出 12 |
| 每組 | 圓角 12、左右內距 16；上面的小標題字 13 粗 600，距離 8；組與組之間 22 |
| 每一項 | 最小高 60、上下 10；名稱 14 粗 500；說明 13 `text-3`；值 13 `text-2` |
| 按鈕 | `btn` 高 32；打開資料夾與複製指令的圓鈕 28；`Check again` 高 26，滑過的底色白 10% |

| 改路徑的一頁 | 說明 13 `text-3`、行高 1.55，跟下面距離 16；一塊淡底色，上下內距 16；輸入欄佔滿、高 32；原因跟輸入欄距離 8；按鈕那一排跟上面距離 12，重新偵測靠左，`Cancel` 與 `Verify & apply` 靠右 |
| 某一項下面的提示 | 跟狀態隔 18（該項的下內距 10 加 8），下面留 16；字 13、行高 1.5；圖示 16，跟文字相距 8；原因與提示相距 4；提示與指令框相距 8 |
| 指令框 | 圓角 8，內距 4、左 12；複製按鈕 28、圓角 6 |

狀態顏色照 `visual-language`，不新增。每組的底色疊在 `surface` 上是 `#2a2a2e` 左右，`text-3`、`done`、`attention`、`error` 在上面算過都不低於 4.5:1，最低的是 `error` 4.76。

### D7 新的文字

| 位置 | 文字 |
|---|---|
| `Status` 的說明 | `Specrun runs openspec to read your changes and specs` |
| `Location` 的說明 | `Found automatically`、`Set by you`、`Not found` |
| `Version`，openspec 不能用時 | `Unknown until openspec works` |
| `Version`，低於 1.14 | `The Archived page and update checks need 1.14 or later` |
| `Version`，有升級指令 | `To upgrade openspec, run this in your terminal:` |
| `Projects` 的說明 | `Workflow files are what openspec adds to each project for your AI tool. Update them after you upgrade openspec.` |
| 沒有專案 | `No projects added yet`，說明 `Add a project from the bottom of the sidebar` |
| 目前專案不在清單 | `Not in your project list`，說明 `Add it from the sidebar to see its workflow files` |
| 沒有目前專案 | `No project selected` |
| Live refresh 的說明 | `Updates the screen when project files change` |

寫在名稱下面的狀態不加句號，兩句連在一起的除外。

## 對照 prototype

打開 `prototype.html`，用畫面上方的按鈕換情況。先截好基準圖放在 `.claude/debug/settings-reference/`（不進版本控制）。

| # | 分類 | 情況 |
|---|---|---|
| 1 | openspec | 正常、有新版、檢查新版中、查不到新版、版本太舊、自己輸入路徑、找不到 openspec |
| 2 | openspec | 按下 `Change` 後、驗證失敗、有升級指令 |
| 3 | Projects | 有幾個落後（收起與展開）、都是最新、專案很多、更新失敗、讀取中、沒有專案、目前專案不在清單 |
| 4 | AI tools | 登入一個、兩個都登入、都沒登入、檢查中、等瀏覽器登入、沒安裝、登入失敗、檢查失敗 |
| 5 | About | 已是最新、有新版、下載中、等重新開啟、更新失敗、查不到新版、Live refresh 沒接上、沒有選專案 |
| 6 | 視窗 640 × 480 | 每個分類各一種，加上找不到 openspec |

位置、寬高、間距相差 1px 以內，字級、字重、顏色相同。滑過分類、按鈕時的顏色也要量。

**驗收後改過的畫面**：1-2、1-7、2-1、2-2、2-3、2-4、2-5、3-5、4-6、4-7、4-8、5-5 不再照 `prototype.html`，改照同資料夾的 `改路徑的排法.html`（B）與 `一堆文字的重排.html`（定案）。做法與標準不變。

**repo 是公開的。** 測試專案一律用 `project-1` 這類編號名稱，使用者的路徑不能寫進程式、測試、規格或 commit。

**跟 prototype 刻意不同的地方**

| 地方 | prototype | App | 原因 |
|---|---|---|---|
| 其他專案都沒有落後 | `All up to date or not set up` | `None behind CLI` | 見「我填的預設」2 |
| 下載中 | `Downloading 0.9.0… 42%` | 後面多出已下載的大小 | 現有規格 |
| 沒有選專案 | 沒有打開資料夾的按鈕 | 按鈕看得到、按不了 | 現有規格：不能直接隱藏 |
| 背後的畫面 | 一張截圖 | 真的主區 | 只是示意 |
| 同一組按鈕的距離 | 8px；`What's new` 與 `Update` 為 12px；找不到 openspec 時 `Detect again` 與 `Change` 約 24px | 6px，旁邊的按鈕與版本號會跟著左右位移 | `visual-language` 規定同一組按鈕相距 6px，prototype 定案後才加入 |
| 灰底按鈕的文字 | `#f4f4f6` | 平常 `text-2`，滑過 `text` | `visual-language` 規定每一頁與 Settings 相同，prototype 定案後才加入 |
| 按鈕下方的陰影 | `0 1px 3px` 黑 35%，圓形按鈕黑 45% | `0 1px 2px` 黑 16%，圓形按鈕黑 20% | 定案紀錄寫「按鈕沿用 `btn`」。prototype 定案後，每一頁的 `btn` 與圓形按鈕一起把陰影調淡，prototype 用的是調淡之前的值 |
| 視窗矮時的盒子高度、展開很長的專案清單 | 視窗高 480 時盒子高 457.6；清單很長時左邊與標題跟著變高，內容捲不動 | 盒子高 422.4（視窗的 88%）；左邊與標題不動，只有右邊的內容捲動 | prototype 的版面算錯。定案紀錄與 D6 寫最高 88%，`app-settings` 規定只有右邊的內容捲動 |
| 停用中的按鈕，滑鼠移上去 | `Check again` 出現底色、文字變亮；`Waiting for browser…` 與停用的 `Log in` 文字是 `#f4f4f6` | 底色與文字都不變，文字維持 `text-2` | `visual-language` 規定停用的按鈕移上去與按下不能有任何變化，prototype 定案後才加入 |

這張表以外的差異都要修到對齊。覺得還有別的地方應該不同時，先問使用者。

另外三處的工具清單沒有 prototype，截圖給使用者看過才算完成。

## Risks / Trade-offs

- [`OpenAI` 看不出用的是 Codex] → 使用者已知道並決定。安裝說明與終端機仍寫 `Codex`。
- [從側欄打開 Settings 不再第一眼看到 Specrun 與流程檔的更新] → Specrun 有新版時側欄有更新卡片；流程檔要換到 `Projects` 才看得到。
- [左邊只有四類，下半部是空的] → 使用者已知道並接受。
- [`SettingsModal.test.ts` 有 1,500 多行，大半依照分頁的名稱與文字] → 依新的元件拆成幾個測試檔，逐條對照規格的情境搬過去，不只改到會過。
- [圓點、上緣淡出在桌面版的 WebKit 可能跟 Chrome 不同] → 完成前用桌面版看過。
