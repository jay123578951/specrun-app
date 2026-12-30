# Proposal

## Why

在 Ask 看懂設計之後，下一步常常是「那我想改這裡」。Ask 只能讀不能改，所以要換到終端機。現在的 `Copy answer` 是給人看的版本，沒有問題，也沒有來源的位置。使用者要自己開終端機、切到專案資料夾，再把事情重講一遍。

## What Changes

**回答下方多一顆 `Continue in <終端機>`**

- 每一次成功的回答都有，以前問過的也有。
- 按一次就打開，不用先填或先選任何東西。

```
| Sources                                                   |
|   badge-application   [審核規則]                      ds  |
|                                                           |
| (Copy answer) (Continue in Rex | v)                       |
+-----------------------------------+-----------+-----------+
                                    | * Rex     |
                                    |   Ghostty |
                                    |   iTerm   |
                                    |   Terminal|
                                    +-----------+
```

**直接打開終端機**

- 按 `Continue in Rex`，Rex 會在那個專案的資料夾打開 AI 工具，內容已經帶過去，AI 馬上開始讀。
- 按旁邊的箭頭換終端機，選一次就記住。第一次是 macOS 內建的 Terminal。
- 只列 App 支援而且這台電腦有裝的：Rex、Ghostty、iTerm、Terminal。
- 打不開時跳紅色提示，寫出原因。

**帶過去的內容**

- 這次的問題、回答，以及來源的檔案位置。
- 追問過的題目，前面的問題與回答也一起帶，到按下的那一次為止。
- 請 AI 先核對來源，再問使用者接下來想做什麼，使用者開口之前不要修改檔案。

**要知道的事**

- 終端機裡是一段新的對話，用使用者自己的設定與權限執行，可以修改檔案。Ask 只能讀的限制在那邊不適用。
- 會用到使用者的額度。

**不在這次範圍**

- 名單以外的終端機，以及 Claude Code、Codex 以外的工具。
- 從終端機把結果帶回 Ask。
- 在 Settings 選終端機。
- macOS 以外的系統。
- 打開前補充一段話、選資料夾，以及給 AI 用的複製。做出來之後使用者覺得太複雜，驗收時拿掉。

## Capabilities

### New Capabilities

- `terminal-handoff`：把 Ask 的一次問答帶到終端機接著談。包含帶過去的內容、選終端機、打開，以及打不開時的處理

### Modified Capabilities

無。

## Impact

- `src/api/`：新增終端機的名單、偵測與打開方法，以及帶過去的內容怎麼組成
- 兩個 gateway 與本機伺服器：多了查詢有哪些終端機、記住選擇、打開終端機
- 設定檔 `config.json` 多一個欄位，記住選過的終端機。舊的設定檔照樣讀得出來
- `src/stores/ask.ts`、`AskAnswer.vue`、`AskTurn.vue`、`AskThread.vue`，以及新的元件
- 沒有新增套件
- `docs/ui-structure-decisions.md`（只在本機，不在 repo 裡）
