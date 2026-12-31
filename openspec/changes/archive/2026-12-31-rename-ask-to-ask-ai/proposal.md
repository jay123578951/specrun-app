# Proposal

## Why

`Ask` 讓 AI 讀使用者的專案，再回答功能是怎麼設計的。但左側選單上只有一個對話框加問號的圖示和 `Ask` 這個字，看起來像「說明」或「客服」，看不出是問 AI，也看不出能問什麼。

## What Changes

- 名稱從 `Ask` 改成 `Ask AI`。左側選單與 Ask 頁左上角的標題一起改。
- 圖示換成星星，後面有一塊淡色的底，跟下面的專案分得出來。
- 滑鼠停在上面或用鍵盤選到時，名稱下面出現 `About your projects`。高度固定，下面的專案不會移動。
- 整項有底色時，圖示自己的底會消失，不會疊成兩層。

**不變的**

- 點了換到 Ask 頁、沒有專案時不列出、右側的轉圈與圓點。
- 輸入框的送出按鈕名稱仍是 `Ask`，因為它說的是動作。
- 輸入框上方的 `Ask about any project`。

**不在這次範圍**

- 直接在左側選單輸入問題。
- Ask 頁的其他部分。

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `page-navigation`：「側欄的 Ask」與「側欄的 Ask 顯示查詢狀態」改名，前者加上圖示與底色的規則；新增「Ask AI 的說明」
- `ask`：「Ask 頁的版面」的頁名
- `project-intros`：「補介紹不影響正在問的問題」提到的名稱

## Impact

- `src/components/AppSidebar.vue`、`AskHistory.vue`
- `docs/ui-structure-decisions.md`（只在本機，不在 repo 裡）裡指這個名稱的地方
- 不新增套件，不改 Ask 的資料與流程
