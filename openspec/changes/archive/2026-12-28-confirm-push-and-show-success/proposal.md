# Proposal

## Why

使用者試用 Git 區時，想說試試看按了 `Push`，就直接推上去一條空的分支，畫面也沒有說發生了什麼。推上去之後別人看得到，要復原比合併麻煩，但合併有彈窗、推送沒有。合併成功後也沒有提示，不知道到底有沒有成功；唯一會出現的 `add-report pushed` 又是灰色圖示，看不出來是成功。

## What Changes

**推送先跳彈窗**

- 按 `Push` 先跳彈窗，按彈窗裡的 `Push` 才真的推。彈窗馬上關掉，按鈕變成 `Pushing…`，跟合併一樣。
- 彈窗可以選要推哪一條本地分支，預設是目前分支。只列有 commit 可以推的。推別條分支時不會切換過去。
- 彈窗寫明推到哪裡、有幾個 commit、幾個檔案不包含在內。遠端還沒有這條分支時，寫明會多出一條。
- 目的地不能改。

**沒有東西可以推就沒有 `Push`**

- 沒推過而且沒有新 commit 的分支不再有 `Push`，跟推過的分支規則相同。按鈕只看目前分支，不看別條有沒有東西可以推。

**成功的提示**

- 合併成功跳 `Merged into main`，推送成功跳 `Pushed to origin/main`，都是綠色打勾，6 秒後消失。
- `add-report pushed` 與 `add-report committed` 也改成綠色打勾。一次推送只有一則提示：畫面會換到下一筆 change 時，只留 `add-report pushed`。
- 灰色圖示留給沒出錯、也沒有完成什麼的告知，例如專案已經在清單裡。
- 失敗的訊息照舊留在 Git 區。推的是別條分支時，寫出是哪一條。

**失敗的提示**

- 合併或推送失敗時，畫面下方同時跳一則紅色警示的提示，例如 `Push failed for main`，6 秒後消失。原因與 `Copy` 仍在 Git 區。合併成功但分支沒刪掉或有檔案沒更新也算。

**推翻之前的決定**

- `finish-change-from-git-panel` 的「推送不再確認」、「成功不顯示訊息」與「失敗不使用提示」。
- `line-up-git-buttons` 的「沒推過的分支一律有 `Push`」。

**不在這次範圍**

- `Commit` 按鈕。
- 選擇推到遠端的哪一條分支、一次推好幾條。
- 在終端機合併或推送時跳出 `Merged`、`Pushed` 的提示。

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `git-panel`：新增推送的彈窗、成功的提示與失敗的提示；`Push` 出現的條件、推送、讀取期間改按另一顆、失敗的訊息一起改
- `toast-notices`：提示多一種成功的樣子
- `changes-page`：換走時的提示改成成功的樣子，而且跟推送的提示只留一則

## Impact

- `src/components/GitSection.vue`、`src/components/GitMergeDialog.vue`，新增推送的彈窗與兩個彈窗共用的外框
- `src/api/git/read.ts`、`rules.ts`、`actions.ts`、`types.ts`：讀取每條分支有幾個 commit 可以推、推送不限於目前分支
- `src/stores/git.ts`、`src/stores/changes.ts`、`src/stores/detail.ts`、`src/components/ToastStack.vue`：成功的提示
- `server/api/git/`、`src/api/web-gateway.ts`、`src/api/desktop/git.ts`：多傳一個讀取的選項
- 不新增套件，不改 Rust，不增加連到遠端的時機
