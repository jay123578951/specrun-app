# Proposal

## Why

使用者手上有好幾個專案，想知道「某個專案的某個功能是怎麼設計的」時，要先找到那個專案，再開終端機問 AI。這筆讓使用者在 App 裡直接問，AI 自己找到專案、讀規格與程式碼，再回答。

## What Changes

**側欄多一個 `Ask`**

- 放在 `Projects` 上方，不屬於任何一個專案。點了之後，主區左邊是問過的問題，右邊是回答。
- 還在查的時候，`Ask` 會顯示進行中。答完而使用者在別的頁，`Ask` 會有一個圓點，不跳提示。

```
+-----------+--------------------+--------------------------------------+
| Specrun   | Ask       [New]    | 會員申請的流程是怎麼設計的？         |
|           |                    |                                      |
| ? Ask     | 會員申請的流程…    | Looked up 8 places in 19s            |
|           |   ds          2h   | with Claude Code                  >  |
| Projects  |                    |                                      |
|  ui       | 消防栓報修送出…    | [ds]                                 |
|  ds       |   hydrant-desk 1d  | 申請分成初審與複審，由…              |
|   Changes |                    |                                      |
|   Specs   | 案件簽核是怎麼…    | ## 步驟                              |
|   ...     |   case-desk…   3d  | 1. …                                 |
|           |                    |                                      |
|           |                    | Sources                              |
| Settings  |                    |   badge-application  審核規則    ds  |
+-----------+--------------------+--------------------------------------+
```

**提問**

- 直接打字送出，AI 從全部專案裡判斷要查哪一個。也可以自己指定一個或多個專案。
- 每一題都從查全部開始，不沿用上一題指定的專案。
- 可以同時問好幾題。

**等待與回答**

- 查詢時即時列出讀了哪個檔案、搜尋了什麼，可以隨時停止。最多等 5 分鐘。
- 回答分成結論、補充內容（文字、清單、表格）與來源清單，並寫出查了哪個專案。
- 沒有回答成功時寫出原因，按 `Ask again` 重問。
- 問過的問題會留著，重開 App 還在。刪除前要先確認。

**還沒登入 AI 工具時**

- 按下送出後，輸入框上方列出 Claude Code 與 Codex，可以登入或選擇。已經打的字會留著。

**AI 讀得到的範圍**

- 只能讀這次要查的專案，不能修改任何檔案、不能連網路。
- 檔名像密碼或金鑰的檔案不能讀。
- 內容只傳給使用者在 Settings 選的那一家。

**不在這次範圍**

- 下一筆：流程圖、追問、複製回答。這筆不單獨發布，等下一筆做完一起發布。
- 更後面：點來源看原文、編輯專案介紹、帶到終端機接著談。
- 在 App 裡選模型。用哪個模型跟著使用者在 Claude Code 或 Codex 裡的設定。
- 使用者自己加「不准讀的檔案」。
- 調整或收起左邊的問題清單。

## Capabilities

### New Capabilities

- `ask`：向 AI 詢問專案的設計。包含提問、指定專案、查詢過程、回答與來源、問過的問題，以及 AI 能讀的範圍

### Modified Capabilities

- `page-navigation`：側欄在專案清單上方多一個 `Ask`
- `ai-tools`：除了 Settings 與 commit 的彈窗，Ask 頁也會檢查登入狀態、登入與選擇
- `desktop-shell`：執行外部指令時，可以邊執行邊收到輸出

## Impact

- 新增 `src/api/ask/`（專案的簡短說明、要傳給 AI 的內容、解析查詢過程與回答、讀寫紀錄）、`src/stores/ask.ts`、Ask 頁的元件
- `src/api/ai-tools.ts`：每個工具多一份「可以讀檔」的執行方式。寫 commit 訊息的執行方式不變
- `src/api/types.ts` 與兩個 gateway、`src/api/desktop/`、`server/utils/`、`server/api/ask/`
- `src/stores/view.ts`、`src/App.vue`、`src/components/AppSidebar.vue`
- `src/markdown/render.ts`：顯示回答時不載入圖片，連結不能點
- `src-tauri/src/lib.rs`：外部指令可以逐行傳回輸出
- App 的設定資料夾多一個 `ask` 資料夾，放問過的問題
- `docs/ui-structure-decisions.md`（只在本機，不在 repo 裡）
- 網頁版與桌面版都支援，不新增套件
