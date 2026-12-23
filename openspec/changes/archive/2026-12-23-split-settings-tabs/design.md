# Design

## Context

動機見 proposal.md。會影響做法的現況：

- `SettingsModal.vue` 一個檔案放了整個視窗：開關動畫、焦點管理、openspec 設定、流程檔一覽、診斷資訊。只有 specrun 區塊與流程檔的一列是獨立元件。
- 狀態集中在 `src/stores/settings.ts`。輸入中的路徑、檢查結果、流程檔的更新進度都在 store，元件卸載不會弄丟。
- `open()` 先把 `isOpen` 設成 true，之後才向後端問 openspec 能不能執行。打開的當下只能依賴已經知道的結果：上一次取得的解析結果（`close()` 後不清空），以及各頁清單的結果（`changes`、`specs`、`archived` 三個 store 的 `cliUnavailable`）。
- 焦點限制用 `focusable()` 列出視窗內可聚焦的元素，再把 Tab 從最後一個接回第一個。它目前會把 `tabindex="-1"` 的按鈕也算進去。
- 詳情的 `ArtifactTabs.vue` 帶有 `data-tauri-drag-region`，而規格要求 Settings 開啟時不能拖動視窗。
- 專案裡沒有自製的滑鼠停留說明元件，都用瀏覽器原生的 `title`。原生 `title` 在鍵盤移到按鈕上時不會出現。

## Goals / Non-Goals

**Goals:**

- 只改畫面的分法與文字。gateway、設定檔與檢查更新的流程照舊。
- 把 `SettingsModal.vue` 縮回「視窗本身」，兩頁內容各自成為元件。

**Non-Goals:**

- 不做通用的分頁元件或說明元件，兩者目前都只有 Settings 一處要用。
- 不改 `ArtifactTabs.vue`。

## 決策清單

討論時已收斂的決策。

### 使用者決定的

| # | 決策點 | 結論 | 理由 |
|---|---|---|---|
| 1 | 次要資訊怎麼放 | 放到第二個分頁 | 分頁名稱直接說明裡面有什麼。評估過在原地展開（第一眼有三個箭頭，要猜裡面是什麼，展開時內容會往下推）、點一行換到下一層（只有 openspec 一項有東西可設，多一層進出不划算）、搬到側欄（專案右側已經用來放移除鈕，太擠） |
| 2 | openspec 低於 1.14 時按 `Open settings` | 停在 `Updates` | 需要的版本寫在這頁。`Connection` 只會顯示綠色的 `Working`，會讓人以為沒有問題 |
| 3 | openspec 跑不動時 `Updates` 那一行 | `Not working` 加 `Fix connection` | 「openspec 跑不動」和「Connection」的關係不夠明顯，按鈕省掉猜測。原因只寫在 `Connection`，修的時候要對照著看 |

### 查現況得出的

| 決策點 | 結論 | 依據 |
|---|---|---|
| openspec 跑不動的提示，`Open settings` 停在哪 | `Connection` | 現有規格要求停在 CLI 路徑設定處 |
| 換分頁時的視窗大小 | 固定 | 詳情的分頁已規定切換時位置與大小不變 |
| 分頁的外觀與鍵盤操作 | 沿用詳情分頁 | 同一種操作在 App 裡只有一種樣子 |
| `Connection` 的版本字串 | 保留 `Working` 與版本 | 現有規格要求驗證成功時就地顯示版本 |
| 沒選專案時的警示圖示 | 不顯示 | 沒有專案時本來就沒有東西可監看，`Not connected` 是正常的 |

### 我填的預設，待使用者審閱

使用者還沒明確同意以下幾項，審閱時可以直接改：

1. 平常打開一律先看到 `Updates`，不記住上次停在哪一頁。
2. 打開當下已知 openspec 跑不動才停在 `Connection`。打開後才發現的，只出現警示圖示，不自動換頁。
3. 升級指令第一眼只留 `Copy command`，滑鼠停留或鍵盤移到按鈕上時顯示完整指令。
4. 流程檔沒有版本號時不顯示 `-`，流程檔區的灰色說明刪除。

## Decisions

### D1 元件怎麼拆

```
SettingsModal.vue          視窗、標題、關閉、焦點限制、分頁列
  SettingsUpdates.vue      Updates 的內容
    SettingsAppUpdate.vue  specrun 那一行（已有）
    openspec 那一行
    WorkflowFileRow.vue    流程檔的一列（已有）
  SettingsConnection.vue   Connection 的內容：路徑設定、診斷資訊
```

分頁列直接寫在 `SettingsModal.vue`，沿用 `uno.config.ts` 的 `tab-item`、`tab-current`、`tab-existing`。不重用 `ArtifactTabs.vue`：它帶有拖動視窗的屬性，會違反「Settings 開啟時不能拖動」，文字也直接取自檔案代號。為了一處共用而加三個參數不划算。

### D2 目前的分頁放在 store

`settings.ts` 新增 `tab: 'updates' | 'connection'`，`open(tab?)` 接受要停在哪一頁：

- 有指定就用指定的。
- 沒指定時，`cliBroken`（見 D3）為真，或三個清單 store 任一個的 `cliUnavailable` 為真，就停在 `connection`，否則停在 `updates`。

| 呼叫的地方 | 傳入 |
|---|---|
| 側欄 Settings | 不傳 |
| Changes、Specs、Archived 的 openspec 跑不動提示 | `'connection'` |
| Archived 的版本太舊提示 | `'updates'` |

不等 `refresh()` 回來再決定，否則畫面會先出現一頁再跳到另一頁。側欄的 `@click` 必須寫成 `settings.open()`，不能寫成 `settings.open`，後者會把滑鼠事件當成分頁傳進去。

### D3 警示圖示的條件

store 新增三個計算值：

- `cliBroken`：`settings` 已取得，而且缺少 `bin` 或 `version`。不用現有的 `status`，因為它會把「輸入的路徑驗證失敗」也算成失敗，那時原本的 openspec 仍可用。
- `liveRefreshMissing`：診斷已取得、`projectPath` 不是 null 且 `watching` 為 false。
- `connectionAlert`：`cliBroken` 或 `liveRefreshMissing`。

`Updates` 的 `Not working` 也讀 `cliBroken`。圖示用現有的 `i-lucide-triangle-alert text-error`，旁邊附輔助工具讀得到的文字。Live refresh 那一項在 `liveRefreshMissing` 時用同一個圖示。

### D4 只渲染目前的分頁

用 `v-if` 切換，不用 `v-show`。`focusable()` 會列出視窗內所有可聚焦元素，藏起來的那一頁若還在畫面結構裡，Tab 的接回點會落在看不見的按鈕上。需要保留的資料都在 store，卸載不會弄丟。

`focusable()` 同時要排除 `tabindex="-1"`。沒選中的分頁按鈕是 `-1`，若 `Updates` 沒有其他按鈕，它會被當成最後一個元素，Tab 就會離開 Settings。

切換分頁後把內容區捲回頂端。按 `Fix connection` 之後該按鈕會消失，所以把焦點移到 `Connection` 的分頁按鈕。

### D5 視窗固定高度

視窗從「隨內容增高」改成固定 520px，仍不超過視窗的 88%。視窗是置中的，高度一變，上方的分頁按鈕也會跟著上下移動。520px 以 `Connection` 自動偵測模式的內容能放得下為準，實作時量過再定。放不下時內容區捲動，沿用現有的捲軸與淡出。

### D6 `Copy command` 的完整指令

複製邏輯沿用 `CopyNameButton.vue` 的做法：成功後換成打勾，2.5 秒後恢復，剪貼簿被拒時不顯示成功。因為這顆有文字而且要顯示指令，另寫在 openspec 那一行，不改 `CopyNameButton.vue`。

完整指令放在按鈕下方的浮層，在滑鼠停留與鍵盤聚焦時顯示，並以 `aria-describedby` 連到按鈕。浮層與按鈕之間不留空隙，滑鼠可以移進去選取文字。浮層留在視窗範圍內，指令太長就換行。

## Risks / Trade-offs

- [視窗高度固定，`Updates` 內容少時底部會空一塊] → 換來分頁按鈕不移動。實作時截圖給使用者看，高度可以再調。
- [打開當下的判斷依賴上一次取得的解析結果與清單的結果，使用者剛在終端機修好 openspec 時仍會停在 `Connection`] → 那一頁會顯示 `Working`，沒有錯誤，只是多按一下。
- [在 Archived 以外的頁面，於 Settings 重新偵測失敗後，archived 清單會記下跑不動。使用者在終端機修好、只在 Changes 頁按 Refresh 時，從側欄打開 Settings 仍會停在 `Connection`，直到進過 Archived 頁、換專案，或在 Settings 重新偵測／套用成功。進過 Archived 頁或換專案之後，若 Settings 上次取得的結果仍是失敗，下一次打開還是停在 `Connection` 一次，原因同上一條] → 那一頁顯示 `Working`，多按一下就到。要自動重載清單會改到偵測流程，不在這次範圍（Non-Goals）。
- [浮層在會捲動的區域內，可能被裁掉] → openspec 是第二行，下方還有整區流程檔的空間。實作時用最長的指令（pnpm 全域安裝）確認。
- [現有測試約 50 個案例直接查整個視窗的內容] → 依內容所在的分頁先切過去再查，不刪除案例。
