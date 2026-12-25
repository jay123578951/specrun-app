# Proposal

## Why

側欄每個專案旁邊的數字只說得出有幾筆 change，看不出做到哪裡。換成狀態圖示後，不用點進去就知道哪個專案還沒開始、做到一半、已經做完。

## What Changes

- 非目前專案那一行的數字改成狀態圖示：每筆進行中的 change 一個，最近修改的在前，最多三個。
- 沒有進行中的 change，或取不到資料時，那一格空白。
- 切回 specrun 視窗時也會更新這些圖示。現在只有啟動與切換專案時更新。
- 目前專案不變：專案那一行沒有圖示，底下的 `Changes` 照樣顯示數字。

**不在這次範圍**

- 右欄的 Git：`finish-change-from-git-panel`。兩筆互相獨立，先做哪一筆都可以。
- 側欄的寬度、排序、移除與拖曳。

## 交付條件

做完要跟 prototype 比對樣式（`/Users/zhouchengru/Desktop/specrun-ask-prototype`，網址見 design）。不一樣的地方逐項跟使用者確認，還沒確認之前不算完成，也不能封存。

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `project-management`：「每專案徽章弱一致」由數字改成狀態圖示，並在切回視窗時更新。
- `visual-language`：「狀態圖示」的使用位置加上側欄。

## Impact

- `src/api/types.ts`：`ProjectEntry.badge` 由筆數改成各筆的完成數與總數
- `src/api/desktop/projects.ts`、`server/utils/projects-snapshot.ts`：從同一次 `openspec list --json` 多取進度，兩邊共用同一個解析函式
- `src/stores/projects.ts`、`src/App.vue`：切回視窗時更新
- `src/components/ProjectSwitcher.vue`：畫面
- 不新增套件，不多跑 openspec 指令（切回視窗那一次除外），不寫入任何檔案
