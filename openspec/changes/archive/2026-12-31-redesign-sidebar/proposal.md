# Proposal

## Why

左側選單的標題、專案、四頁、數字和底部的功能幾乎都是同一個灰，一眼看不出哪些能點。目前專案展開的四頁只往右縮一點，看起來像另外四個專案。專案一多，底部的 `Add project`、更新和 `Settings` 也會跟清單混在一起。

## What Changes

**專案與四頁**

- 用明暗分層。目前的專案和目前的頁最亮，其他專案次之，四頁再暗一階，不能點的標題和數字最暗。
- 四頁拿掉圖示，改用分支線接回專案的資料夾圖示。線的頂端是透明的，往下漸漸變清楚。
- 選中的灰底從分支線右邊開始，不再跟專案一樣寬。
- 專案之間多一點空隙，四頁的最後一頁和下一個專案拉開。
- 專案很多時，清單最底下逐漸淡出，看得出還能往下捲。

**用鍵盤切換專案**

- 切換後焦點留在剛按下的專案上。以前焦點會不見，按 Tab 要從頭開始。

**底部**

- `Add project` 和 `Settings` 排成一排。左邊是加號和文字，加號後面有淡色圓底；右邊只剩齒輪，滑過會說明是 `Settings`。

**有新版時**

- 更新從一行變成一張卡片，放在 `Add project` 上面，有圖示、標題、說明和一顆灰底按鈕。
- 下載中按鈕換成進度條。剛按下、還沒有百分比時，進度條是空的。
- 視窗高度低於 640px 時，卡片縮成一排，不擠掉專案清單。
- 更新的文字改了：`Update to 0.8.0` 改成 `New version`、`Specrun 0.8.0 is available`；`Restart to update` 改成 `Update ready`。

**不變的**

- 選單的寬度、品牌記號、視窗按鈕。
- 切換、加入、移除、拖曳排序專案的方式，以及移除前的確認。只有上面寫的焦點不同。
- 專案右側的狀態圖示、紅色警示和 `temp`。
- 檢查新版、下載、安裝和重新開啟的方式。Settings 裡的更新畫面。
- `Ask` 的名稱、圖示與狀態，由 `rename-ask-to-ask-ai` 處理。

**不在這次範圍**

- 收起或關掉更新卡片。
- 限制視窗最小能拉到多小。

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `visual-language`：新增「側欄的明暗」；「文字的對比下限」加上最暗的一階；「按鈕看得出是按鈕」寫明底部和更新卡片的按鈕不受限
- `page-navigation`：「四頁列在目前專案底下」改成沒有圖示、有分支線
- `change-list`：「側欄的組成」的底部改成一排；新增「專案清單放不下時淡出」
- `project-management`：新增「切換專案後的焦點」
- `app-update`：更新列改成更新卡片，跟著改的還有各種狀態的文字、沒有百分比時的樣子；新增「視窗很矮時的更新卡片」
- `app-settings`：「Specrun 區塊」裡的「更新列」改稱「更新卡片」，行為不變

## Impact

- `src/components/AppSidebar.vue`、`ProjectSwitcher.vue`、`PageNav.vue`、`AppUpdateRow.vue`（改名為 `AppUpdateCard.vue`）
- `src/styles/tokens.css`、`uno.config.ts`：新增三個顏色，改 `side-action`、`page-item`
- `README.md`：更新的說明
- `docs/ui-structure-decisions.md`（只在本機，不在 repo 裡）
- 不新增套件，不改更新的流程與資料
