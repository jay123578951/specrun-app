# Proposal

## Why

一項任務都沒勾時，右欄的 `Status` 寫 `Not started`，下面的 `Progress` 卻把第 1 段標成黃色，寫 `Section 1 of 3`，看起來像正在做。每一筆 change 從寫好 tasks 到勾第一項之前都會這樣。

同一份清單超過 4 段時，後面的收成 `1 more section`，要多按一次才看得到。實際的 change 很少多到需要收起來，常常是下面還空著一大片，卻少列了一兩段。

## What Changes

- 一項都沒勾時，`Progress` 沒有「目前這段」：橫條每一格都是灰底，每一段都是灰圈與一般字重，右上角只寫共有幾段（`3 sections`）。
- 切換選單的第二行在這時不寫分段：進行中的只寫 `Not started`，Parked 沒有第二行。
- `Progress` 的清單拿掉 `3 more sections`，目前這段與後面的分段全部列出。
- 視窗太矮、清單放不下時，清單底部跟左側的專案清單一樣逐漸淡出，表示下面還有內容。捲到底或放得下時不淡出，也不顯示捲軸。
- 視窗很矮時，`Progress` 的最少高度比現在多一行，淡出之後仍有兩行看得清楚。
- 進行中、Parked、封存的 change 都一樣。

**不變的**

- 勾了任何一項之後的樣子，包含整段一次勾完時那一格直接變綠。
- 全部做完、沒有任務時的樣子。
- `Status` 的文字與圖示。
- 做完的分段收成一行 `3 sections done`，按下展開。
- 左側專案清單淡出的樣子。

**不在這次範圍**

- 判斷 AI 是不是已經動手、只是還沒勾任務。

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `changes-page`：「右欄的進度」「進度列出的分段」「切換選單的內容」加上還沒勾任何一項時的樣子；「進度列出的分段」改成全部列出，放不下時底部淡出

## Impact

- `src/utils/task-sections.ts`、`src/components/ChangeDetails.vue`
- 判斷要不要淡出的程式從 `src/components/ProjectSwitcher.vue` 移到共用的檔案，兩份清單一起用
- 切換選單與 Parked 清單的資料用同一個判斷，會一起改變，不必改 `ChangeSwitcher.vue`
- `docs/ui-structure-decisions.md`（只在本機，不在 repo 裡）的右欄與切換選單兩段
- 不新增套件，不改 server 與讀寫檔案的方式
