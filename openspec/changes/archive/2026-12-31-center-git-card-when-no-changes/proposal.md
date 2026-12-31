# Proposal

## Why

專案沒有進行中的 change 時，Changes 頁中間是一段文字，git 卡片卻在右上角。東西很少，又離得很遠，畫面不平衡，視線也會發散。中間最顯眼的文字沒有事情可做，真正能按的 `Commit`、`Merge`、`Push` 反而在角落。

## What Changes

**沒有進行中的 change 時**

- git 卡片從右上角移到中間，跟文字排成一組。由上到下是標題、說明、git 卡片、Parked 清單。
- 拿掉標題上方的收件匣圖示，標題和說明的文字不變。
- 標題的高度固定。commit 完按鈕變少，或 git 出錯多了幾行時，標題不會跟著移動。
- 視窗變窄時，中間的卡片不縮小，按鈕的圖示也留著。
- 底部的提示改成對整個主區置中，因為右邊已經沒有右欄。

**不變的**

- 打開 change 時的版面：git 卡片照舊在右欄。
- git 卡片的內容、按鈕、彈窗與 `History`。
- Parked 清單每一筆的內容與寬度。
- `Not live` 與 Refresh 留在右上角。
- 專案沒有用 git，或電腦沒有安裝 git 時：沒有卡片，畫面維持現在的樣子，圖示也留著。

**不在這次範圍**

- 卡片在右欄與中間之間換位置的動畫。
- 在這個畫面直接建立 change。
- `Not live` 出現之後，按 Refresh 重新接上自動更新。

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `changes-page`：「沒有進行中的 change」改成 git 卡片在中間；「提示不蓋住右欄」「自動更新沒接上時的提醒」「換走時的提示」改掉提到這個畫面有右欄的地方
- `git-panel`：「Git 區的位置與內容」加上在中間的情況；「按鈕排成一排」的窄視窗規則只適用於右欄

## Impact

- `src/components/ChangesPage.vue`、`NoActiveChanges.vue`、`ChangeDetails.vue`、`GitSection.vue`：版面
- `src/stores/view.ts`、`src/components/ToastStack.vue`：分清楚「有右欄」與「卡片在中間」
- `docs/ui-structure-decisions.md`（只在本機，不在 repo 裡）
- 推翻 `finish-change-from-git-panel` 的「沒有進行中的 change 時右欄留著，只放 Git」
- 不新增套件，不改讀取或寫入 git 的方式
