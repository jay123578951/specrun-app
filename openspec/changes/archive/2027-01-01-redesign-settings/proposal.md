# Proposal

## Why

openspec 的版本在 `Updates`，路徑和能不能用在 `Connection`。同一個東西拆成兩頁，壞掉時還要多一顆按鈕把人帶過去。三個分頁各有各的排法，`Updates` 與 `AI tools` 下半部將近一半是空的，`Connection` 卻快滿了。

## What Changes

**視窗的排法**

- 分類從上面的分頁改到左邊，盒子從 560 變寬到 720。換分類時大小不變。
- 分類改成 `openspec`、`Projects`、`AI tools`、`About`。`Updates` 和 `Connection` 拿掉。
- 每一項都是名稱和說明在左，目前的值和按鈕在右。相關的幾項放在同一塊淡底色上。
- 失敗時名稱下面仍只寫狀態，原因、提示與指令隔開一段接在下面，同一件事只講一次。
- 用 ↑↓ 切換分類，←→ 不再作用。
- 視窗很窄時，左邊只留圖示。

**openspec**

- 版本、路徑、能不能用放在同一頁。`Fix connection` 拿掉。
- 找不到 openspec 時，原因排在最上面。
- 改路徑從兩個圓點換成一顆 `Change`，按了換到只有改路徑的一頁。
- 從側欄或任何提示打開 Settings，都停在 `openspec`。

**Projects、About**

- 流程檔一覽自己一頁。
- Specrun 的版本與更新、Live refresh、目前專案、設定檔位置放在 `About`。

**AI tools**

- 畫面上的名稱從 `Claude Code`、`Codex` 改成 `Claude`、`OpenAI`，Ask、commit 和專案介紹的彈窗一起換。安裝說明仍寫 `Claude Code` 與 `Codex`，因為裝的是工具。
- `Check again` 移到標題右邊。還不能選的工具，圓點變淡。
- Ask、commit 和專案介紹的彈窗裡的工具清單是同一份，會一起換成新的樣子。

**路徑**

- 個人資料夾寫成 `~`。太長時省略中間，不再省略最後面。

**不變的**

- 檢查新版、更新、驗證路徑、登入的方式。
- 開關 Settings 的動畫、Esc、點盒子外面關閉。
- 工具名稱只用文字，不放標誌。Anthropic 要書面同意才能用。

**不在這次範圍**

- 新的設定項目、搜尋設定。
- 顯示 AI 工具的版本，或登入的是哪個帳號。
- 其他頁面的路徑寫法。

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `app-settings`：三個分頁改成四個分類，跟著改的有打開時停在哪裡、切換方式、警示圖示、路徑的兩種模式、驗證結果、流程檔一覽、Specrun 區塊；新增每一項的排法、路徑的寫法、視窗很窄時的樣子
- `ai-tools`：畫面上的名稱、還不能選的圓點、安裝說明
- `ask`：查詢過程與回答寫出的工具名稱
- `visual-language`：「按鈕看得出是按鈕」寫明左邊的分類與 `Check again` 不受限，指令框裡的複製按鈕是方形；「等寬字體只用於程式文字」寫明 Settings 與 AI 工具清單的失敗原因用一般字體

## Impact

- `src/components/`：`SettingsModal.vue`、`SettingsAiTools.vue`、`AiToolList.vue`、`WorkflowFileRow.vue`；`SettingsUpdates.vue`、`SettingsConnection.vue`、`SettingsAppUpdate.vue` 依新的分類重新拆成三個；開啟 Settings 的地方
- `src/stores/settings.ts`、`src/api/ai-tools.ts`、`src/api/terminals.ts`
- `src/styles/tokens.css`、`uno.config.ts`：新增三個顏色
- `README.md`：三處提到 `Updates` 分頁的說明
- `docs/ui-structure-decisions.md`（只在本機，不在 repo 裡）
- 不新增套件，不改 server 與 Tauri 的程式
