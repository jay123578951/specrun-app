# Proposal

## Why

Ask 現在一題只能問一次，想接著問就要開新的問題重講一遍。流程類的回答只有文字，要自己在腦中拼出步驟；想把回答傳給別人，也只能自己選取文字。這筆補上這三件事，做完後 Ask 才跟前一筆 `add-ask-page` 一起發布。

## What Changes

**追問**

- 打開一題時，回答下方多了輸入框，可以接著問。以前問過的題目也可以。
- 每次追問都從 `Auto` 開始，由 AI 自己判斷要留在原本的專案，還是查別的。使用者自己選了專案才會限制範圍。
- App 只把前面的問答交給 AI，不教它怎麼看待。
- AI 還在查的時候可以先打下一題，查完才能送出。`Stop` 移到送出鈕的位置。

```
|              [ 標章申請的流程是怎麼設計的？ ]     |
| Looked up 8 places in 19s with Claude Code >     |
| [ds]                                             |
| 申請分成初審與複審...                            |
|                                                  |
| +----------------------------------------------+ |
| |       [Copy image] [Copy Mermaid] (enlarge)  | |
| |          [草稿] --> [初審] --> [複審]        | |
| +----------------------------------------------+ |
| Sources ...                                      |
| (Copy answer)                                    |
|                                                  |
|                         [ 複審的期限是幾天？ ]   |
| Looked up 1 place in 4s with Claude Code >       |
| 30 天...                                         |
| (Copy answer)                                    |
| +----------------------------------------------+ |
| | Ask a follow-up                              | |
| | (Auto v)                                 (^) | |
| +----------------------------------------------+ |
```

**流程圖**

- 適合用圖說明時，回答裡會有一張圖：流程、狀態變化、誰先呼叫誰、資料之間的關係。
- 圖可以放大。畫不出來時寫明，並顯示原始文字。
- 圖裡的外部圖片不載入，連結不能點。

**複製**

- 每個回答下方有 `Copy answer`，複製成沒有 Markdown 符號的文字。圖的位置換成一行說明。
- 圖上有 `Copy image`，複製成黑底的圖片，跟畫面上一樣；`Copy Mermaid` 複製原始文字。

**拿掉 `Ask again`**

- 沒有回答成功或停止的那一次，留著問題與原因。想再問就複製問題，在輸入框送出。

**要知道的事**

- 問到一半在 Settings 從 Claude Code 換成 Codex，再追問時，前面的問答也會交給 Codex。

**不在這次範圍**

- 點來源看原文、編輯專案介紹、帶到終端機接著談。
- 改掉或刪除對話中間的某一次問答。
- Specs、Changes 等其他頁裡的 Mermaid 仍然顯示成文字。
- 白底的圖、把圖存成檔案。

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `ask`：新增追問、流程圖、複製回答；移除 `Ask again`；`Stop` 換位置
- `toast-notices`：Ask 頁底部有輸入框時，提示出現在輸入框上方

## Impact

- 新增套件 `mermaid`（MIT）。只有回答裡有圖時才載入，不影響啟動速度。安裝檔會變大
- `src/api/ask/`：要傳給 AI 的內容、提問的格式、紀錄的排序
- `server/api/ask.post.ts` 與桌面版的 gateway：多收前面的問答
- `src/stores/ask.ts`、`src/components/Ask*.vue`、`src/components/ToastStack.vue`
- 新增畫圖、清理圖、轉成圖片的模組
- 紀錄的格式不變，不用轉換舊資料
- `openspec/config.yaml` 的詞彙墓碑加上 `Ask again`
- `docs/ui-structure-decisions.md`、`ROADMAP.md`（只在本機，不在 repo 裡）
