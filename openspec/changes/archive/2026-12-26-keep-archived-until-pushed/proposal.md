# Proposal

## Why

正在看的 change 一封存，Changes 頁就換到另一筆，沒有別筆時變成 `No active changes`。但封存之後還要 commit、合併、推送，這件工作才算做完。這時主畫面是別筆的內容，右下角的 Git 區說的卻是剛封存的那一筆。

這種情況幾乎每次都會遇到。specrun-app 最近 60 天有 11 個封存 change 的 commit，全部都是先封存、再跟程式碼一起 commit。

## What Changes

- 封存後的 change 留在 Changes 頁，直到推上遠端。專案沒有遠端時，留到 commit。
- 用 git 判斷：封存的資料夾還沒 commit，或 commit 了但遠端還沒有。不另外記錄，所以在 Claude Code 或終端機封存、commit、推送都適用。
- 正在看的時候不會跳走。就算已經推上去，也等使用者換到別筆或離開 Changes 頁，才從 Changes 頁消失。
- 重開 App 或切換專案後，打開最近修改的那一筆，還沒推的封存也算進來。
- 切換選單多兩組：`Archived, not committed` 與 `Archived, not pushed`。
- 封存的 change 在 Changes 頁只能看：不能勾任務，沒有 Park。右欄的 `Status` 寫 `Archived`。
- 名稱旁的 `Archived` 與 `Parked` 改成灰字，沒有底色。切換按鈕加亮並加上外框，兩者的距離縮成 8px。一個是狀態，一個是按鈕。
- Archived 頁不變，封存的 change 一樣列在那裡。

不在這次範圍：

- `Commit` 按鈕、Git 區按鈕排成一排、狀態一種一行。這是下一筆 change。
- `History`。
- 側欄 `Changes` 的數字與其他專案的狀態圖示，仍然只算進行中的 change。

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `changes-page`：新增「還沒推的封存留在 Changes 頁」；改一進來打開哪一筆、正在看的那一筆什麼時候會換、關閉鈕、切換按鈕、切換選單、Park 按鈕、沒有進行中的 change、右欄的狀態、Esc
- `visual-language`：還沒推的封存做完時，圖示是綠色，不是 Archived 頁的灰色
- `artifact-view`：移除「檢視中 change 消失自動關閉」。它寫的是舊版清單與詳情並排的 Changes 頁，現在由 `changes-page` 規範
- `roadmap-view`：連到還沒推的封存時，直接打開它，不再說找不到

## Impact

- `src/api/git/`：讀取狀態時多回報哪些封存還沒 commit、還沒推。兩種執行形態共用同一份
- `src/api/normalize-archived.ts`、`src/api/types.ts`：封存清單多帶最後修改時間
- `src/stores/changes.ts`、`detail.ts`、`view.ts`、`src/App.vue`：多一組資料，與正在看哪一筆的規則
- `src/components/`：`ChangeSwitcher`、`ChangeDetails`、`ChangesPage`
- `docs/ui-structure-decisions.md`
- 沒有新的套件，不改 Rust
- 還沒推的封存存在時，多執行一次 `openspec list --archived --json`，`ds` 實測約 0.8 秒。沒有的時候不執行。需要 openspec 1.14 以上，較舊的版本維持現在的行為
- `view-branch-history` 也改了 `visual-language` 的「狀態顏色的意思」，後封存的那一筆要併入另一筆的內容
