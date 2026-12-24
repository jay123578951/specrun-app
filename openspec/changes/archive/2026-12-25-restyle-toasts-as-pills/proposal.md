# Proposal

## Why

操作沒成功時，右下角會跳出一則提示（toast），6 秒後自己消失。有附錯誤原因的那幾種，原因只顯示一行，太長就切掉，還沒看完就不見了，也沒有辦法複製。它的外觀是一個固定寬度的方框，就算只有一句話也占同樣的寬度。

## What Changes

- **樣式改成膠囊**：圖示、文字和關閉鈕排成一行，寬度跟著文字變，文字太長才換行。失敗用紅色三角形，單純告知用灰色的 i，都不加底色。
- **位置改到主區正下方中間**，不再放右下角。Settings 開著時仍然看得到。
- **有附錯誤原因的提示留到使用者關掉**。只有一句話的照舊 6 秒消失，滑鼠停在上面或鍵盤移到上面時先不消失。
- **有附錯誤原因的提示多一個 `Show details`**，按下用彈窗顯示完整原因，裡面有 `Copy for Claude`，複製一段可以直接貼給 Claude 查原因的文字。
- **同一件事不重複出現**：同一則再發生一次會取代舊的那一則；最多同時三則；同一個操作之後成功了，先前的失敗提示自動收掉；換專案時全部清掉。
- **第一次載入 change 就失敗時不再跳提示**，因為主區中間已經寫了原因和 `Try again`。

會用到提示的 16 個地方、什麼情況下出現、文字寫什麼，都照舊。

不在這次範圍：

- Changes 頁的新版面，以及右欄的 Git 與它的失敗訊息，各自另開 change
- openspec 無法執行的橫幅、沒有內容或讀取失敗的畫面、Settings 裡就地顯示的結果、詳情標題旁的 `Not refreshed`
- 成功時跳提示。複製成功仍是按鈕圖示變打勾

## 交付條件

提示與彈窗的畫面以 prototype 的最終版本為準：`/Users/zhouchengru/Desktop/specrun-ask-prototype`，網址 `changes.html#v=l6&l=f&r=2&m=b&n=1`。

交付前要把 App 與 prototype 的每一種提示並排比過。除了 design「跟 prototype 刻意不同的地方」列出的項目，其餘都要對齊。沒對齊，或使用者還沒看過並排圖說可以之前，不算完成，也不能封存。

## Capabilities

### New Capabilities

- `toast-notices`：提示的外觀、位置、停留多久、查看完整原因、複製給 Claude，以及多則提示同時存在時的規則。

### Modified Capabilities

- `change-list`：手動重新整理失敗的提示不再一律自動消失；第一次載入就失敗時不再另外跳提示。
- `park-mechanism`：Park 或 Restore 失敗的提示不再一律自動消失。
- `visual-language`：提示上的 `Show details` 是加底線的文字，不畫按鈕底；單純告知的提示改用灰色圖示，所以強調色的用途拿掉「一般通知」。

## Impact

- `src/components/ToastStack.vue`：外觀、位置、停留與進出場
- 新元件：顯示完整原因的彈窗
- `src/stores/changes.ts`：提示的停留時間、取代、上限與收掉的規則；第一次載入失敗時不發提示
- `src/stores/projects.ts`、`src/stores/detail.ts`：換專案時清掉提示；勾選成功後收掉先前的失敗提示
- `src/components/MarkdownView.vue`：任務內容重新顯示後，鍵盤焦點留在同一項任務
- `src/styles/tokens.css` 與 `docs/ui-structure-decisions.md`：提示的底色與相關說明
- 不影響資料讀寫、gateway、Tauri 設定，也不新增套件
