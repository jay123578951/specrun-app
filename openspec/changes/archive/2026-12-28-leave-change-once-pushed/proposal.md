# Proposal

## Why

正在看的 change 封存、commit、合併、推送全部做完之後，還留在 Changes 頁，要等使用者自己離開才消失。使用者會困惑這筆還要自己做什麼。封存後留著，是為了讓人把 git 的事做完；事情都做完了，就沒有理由再留。

## What Changes

**推上遠端後馬上換走**

- 正在看的封存推上遠端後，主區換到進行中與還沒推的封存之中最近修改的一筆。一筆都沒有時顯示 `No active changes`，Git 區還在。
- 在 App 裡按 `Push`，推完就換。在 Claude Code 或終端機推，切回 App 視窗時換。
- 專案沒有遠端時，封存並 commit 後就換走。

**底部的提示**

- 換走時底部出現一則提示，例如 `add-report pushed`，說明畫面為什麼換了。沒有遠端的專案寫 `add-report committed`。
- 在別的頁面時不出現提示。

**切換選單**

- 拿掉 `Archived` 這一組。它只放「正在看、而且已經推上去」的那一筆，之後不會再有。

**不變的**

- 「推上任何一條遠端分支就算」。App 不檢查有沒有合併，也不檢查分支刪了沒。
- 還沒封存的 change 不論 commit 或推送幾次都留著。propose 後先 commit、開發到一半先推，都不受影響。
- 還沒 commit、還沒推、推送失敗、讀不到 git 時，封存的 change 照舊留著。

**不在這次範圍**

- Git 區的按鈕與文字：由 `line-up-git-buttons` 處理。
- 讓使用者替每個專案指定主線。

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `changes-page`：新增「推上遠端後換走」與「換走時的提示」；改正在看的那一筆什麼時候會換、切換按鈕、切換選單、沒有進行中的 change，以及還沒推的封存什麼時候消失

## Impact

- `src/stores/detail.ts`：讀到正在看的封存已經推上去時換走
- `src/components/ChangeSwitcher.vue`：拿掉 `Archived` 這一組
- `docs/ui-structure-decisions.md`（只在本機，不在 repo 裡）
- 推翻 `keep-archived-until-pushed` 的決策 3「推完後，等使用者換走或離開才消失」
- 不新增套件，不改 Rust，不改讀取 git 的指令，也不增加連到遠端的時機
