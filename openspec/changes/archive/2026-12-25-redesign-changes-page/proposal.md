# Proposal

## Why

Changes 頁最大的一塊是清單，但一個專案多半只有 0～1 筆進行中的 change，清單撐不滿，要看內容還得再點一次。這次把最大的一塊改成直接顯示 change 的內容，清單收進標題旁的按鈕。

## What Changes

**一進來就看到內容**

- 打開 App 或切換專案後，直接顯示最近改過的那一筆進行中的 change。
- 去別頁再回來，接著看剛才那一筆，分頁與捲動位置都不變。
- 正在看的那一筆被封存、刪除或 Park 之後，換到最近改過的下一筆。按 Restore 之後留在同一筆。
- 沒有進行中的 change 時，顯示 `No active changes`，下面列出 Parked 的 change，不自動打開。

**標題列**

- 由左到右為名稱、切換按鈕、分頁、`Check all`、複製、Park／Restore、右欄的開關。`specs` 分頁保留。
- 切換按鈕只在有 2 筆以上時出現，寫著各筆的狀態圖示與筆數。滑鼠移上去展開選單，按一下固定住。
- 名稱只寫在標題列，內文上方不再重複一次大標題。

**右欄**

- 放狀態、更新時間、進度。進度只列 tasks.md 的分段，寫出現在走到哪一段、接下來是哪幾段。
- 可以收起來，重開 App 後仍維持收著。收起時按鈕的箭頭換方向，並加上 `Details` 這個字。

**更新內容**

- 平常沒有 Refresh。自動更新沒接上時，標題列出現 `Not live` 與 Refresh。
- 切回 specrun 視窗時自動重讀一次。

**拿掉的**

- **BREAKING** 不能再用拖曳 Park 或 Restore，改按標題列或選單裡的按鈕。
- **BREAKING** Changes 頁的 ↑↓ 改成捲動內容，不再換到另一筆。
- Changes 頁不再顯示建立時間。

**不在這次範圍**

- 提示（toast）的樣式：`restyle-toasts-as-pills`，要先做完那一筆再做這筆
- 側欄專案旁的數字換成狀態圖示、右欄的 Git：各自另開 change
- Specs、Archived、Roadmap 三頁：維持左邊清單、右邊詳情

## 交付條件

畫面以 prototype 的最終版本為準：`/Users/zhouchengru/Desktop/specrun-ask-prototype`，網址 `changes.html#v=l6&l=f&r=2&m=b&n=1`。

交付前要把 App 與 prototype 的每一種畫面並排比過。除了 design「跟 prototype 刻意不同的地方」列出的項目，其餘都要對齊。沒對齊，或使用者還沒看過並排圖說可以之前，不算完成，也不能封存。

## Capabilities

### New Capabilities

- `changes-page`：Changes 頁怎麼排、一進來打開哪一筆、怎麼換到另一筆、右欄寫什麼、沒有進行中的 change 時顯示什麼。

### Modified Capabilities

- `change-list`：刪掉拖曳的 5 條、分組與空狀態；清單只剩 Parked 那一份，另外三頁共用的規則不變。
- `artifact-view`：清單與詳情並排、開合、↑↓ 換另一筆，改成只適用另外三頁；刪掉建立時刻；`Check all` 在窄視窗只留圖示。
- `park-mechanism`：不能 Park 時的說明不再提到拖曳。
- `page-navigation`：Changes 頁沒有頁首；離開再回來會接著看剛才那一筆。
- `project-management`：切換專案後，主區顯示新專案最近改過的那一筆，而不是清單。
- `roadmap-view`：點了找不到的 change 連結時，Changes 頁照平常打開一筆。
- `visual-language`：Changes 頁一直是一塊面板；標題列的名稱維持一行；拿掉拖曳落點的顏色規則。
- `desktop-shell`：檢查清單與拖動視窗的說明不再提到拖曳 change。
- `archived-view`：不再要求跟 Changes 頁的版面相同。

## Impact

- 新元件：Changes 頁本身、標題旁的切換按鈕與選單、右欄
- `src/App.vue`：Changes 頁佔滿主區；鍵盤分派；切回視窗時重讀
- `src/stores/detail.ts`、`src/stores/view.ts`：打開哪一筆、離開頁面時保留
- `src/stores/changes.ts`：提供自動更新有沒有接上
- `src/api/normalize-parked.ts`、`src/api/types.ts`：Parked 的每一筆多帶「目前走到哪一段」，兩種執行形態共用
- 刪除：`ChangeList.vue`、`ArtifactPanel.vue`、`ParkedDropZone.vue`、`ChangeRow.vue` 與拖曳相關的樣式
- `docs/ui-structure-decisions.md`、`openspec/config.yaml` 的詞彙說明
- 不新增套件，不改 Tauri 權限，不改寫入檔案的方式
