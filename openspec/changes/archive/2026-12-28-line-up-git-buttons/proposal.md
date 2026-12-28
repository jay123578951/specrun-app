# Proposal

## Why

Git 區一次只給一顆主要按鈕，其他做得了的收在「⋯」裡，等於 App 替使用者決定下一步。使用者要的是做得了什麼就看到什麼。下一筆 change 要加 `Commit`，先把按鈕的排法換好，那一筆只要多放一顆。

## What Changes

**按鈕**

- `Merge` 與 `Push` 排成一排，樣子相同。做得了的才出現，拿掉「⋯」。
- 視窗窄時按鈕只留文字，不放圖示。
- 遠端也有新 commit 時 `Push` 照樣出現。按了會真的推，被拒絕才說明原因。

**狀態**

- 一種狀態一行，只寫現況：`3 uncommitted`、`2 committed`、`4 new commits on origin/dev`。`committed` 是還沒推上遠端的數量。
- 不再寫跟合併有關的 `2 commits not in dev` 與 `No new commits yet`。

**失敗**

- `Copy` 放進失敗的訊息裡，在 `Show details` 旁邊。下面的按鈕不變，再試一次就是再按同一顆，拿掉 `Merge again` 與 `Push again`。
- 因為遠端有新 commit 而推不上去時，`Copy` 複製的是請 AI 先 fetch、再合併進來的話。

**History**

- `History` 按鈕移到專案名稱的右邊，跟會改動 git 的按鈕分開。

**不在這次範圍**

- `Commit` 按鈕與請 Claude 寫訊息：下一筆 change。
- 合併的彈窗、合併與推送怎麼執行：不變。
- 合併做到一半或有衝突時：照舊只有一顆亮底的 `Copy`。

## 交付條件

畫面以 prototype 為準：`/Users/zhouchengru/Desktop/specrun-ask-prototype`，網址 `changes.html#w=arch`。除了 design「跟 prototype 刻意不同的地方」，其餘都要對齊。不一樣的地方逐項跟使用者確認，還沒確認之前不算完成，也不能封存。

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `git-panel`：主要按鈕的規則換成「按鈕排成一排」與「狀態一種一行」。失敗後的下一步、進行中的樣子，以及其他提到主要按鈕與「⋯」的地方一起改。
- `branch-history`：`History` 按鈕的位置。
- `visual-language`：Git 區只剩合併做到一半時的 `Copy` 是亮底深字的按鈕。

## Impact

- `src/api/git/rules.ts`、`src/components/GitSection.vue`：按鈕與狀態的規則，拿掉選單
- `src/api/git/read.ts`：沒推過的分支多讀一個數字，有幾個 commit 還不在任何遠端
- `src/api/git/actions.ts`、`src/utils/ask-claude.ts`：推送被拒時記下原因的種類，決定複製哪一段文字
- 不新增套件，不改 Tauri 權限，不增加連到遠端的時機
