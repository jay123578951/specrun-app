# Spec Delta

## MODIFIED Requirements

### Requirement: Git 區的位置與內容
打開一筆 change 時，Changes 頁的右欄 SHALL 分成兩張分開的卡片：上面是這筆 change 的 `Status`、`Updated` 與 `Progress`，下面是 Git 區。Git 區的標題 SHALL 為資料夾圖示與專案名稱，MUST NOT 寫 change 的名稱，標題右側 SHALL 為 `History`（見 `branch-history`）。內容依序為目前分支的名稱與複製鈕、狀態、按鈕。看哪一筆 change 都 SHALL 顯示同一份內容，因為它說的是整個專案的目前分支。打開著 change 而沒有上面那張卡片時，Git 區 SHALL 在右欄最上面。沒有進行中的 change 時，Git 區 SHALL 在主區中間（見 `changes-page`），內容相同，寬度 MUST NOT 隨視窗變窄。分支名稱 SHALL 完整顯示，放不下時換行。右欄高度不夠時 Git 區 MUST NOT 被捲走，由 `Progress` 縮小；矮到連 Git 區與 `Progress` 的標題都放不下時，SHALL 改為整個右欄一起捲動，每一顆按鈕都仍然按得到。

#### Scenario: 開發分支
- **WHEN** 目前在沒推過的 `feat/add-report`，有 2 個 commit 還不在任何遠端，沒有未 commit 的檔案，本地另有 `dev`
- **THEN** Git 區顯示 `feat/add-report`、`2 committed` 與按鈕 `Merge`、`Push`

#### Scenario: 還有檔案沒 commit
- **WHEN** 同上，另有 3 個檔案還沒 commit
- **THEN** 狀態為兩行，依序是 `3 uncommitted` 與 `2 committed`

#### Scenario: 換到另一筆 change
- **WHEN** 使用者在 `ds` 專案從切換選單換到另一筆 change 或 Parked
- **THEN** 上面那張卡片換成那一筆的內容，下面標題為 `ds` 的卡片不變

#### Scenario: change 早就 commit 過
- **WHEN** 目前在 `dev`，看著的 change 已經 commit 也推上去了，使用者還沒開始改
- **THEN** 狀態為 `Everything is committed and pushed`，沒有 `Push`；開始改檔案後狀態寫出未 commit 的檔案數

#### Scenario: 都做完了
- **WHEN** 目前在 `dev`，沒有未 commit 的檔案，也沒有還沒推的 commit
- **THEN** 顯示 `Everything is committed and pushed`，沒有 `Push`

#### Scenario: 剛開的分支有檔案沒 commit
- **WHEN** 目前在 `feat/x`，沒有任何新 commit，有 1 個檔案還沒 commit
- **THEN** 狀態只有 `1 uncommitted` 一行

#### Scenario: 改名又改內容
- **WHEN** 一個已暫存的檔案同時改了名稱與內容
- **THEN** 算成 2 個未 commit 的檔案；只改名稱時算 1 個

#### Scenario: 視窗很矮
- **WHEN** 視窗矮到右欄放不下 Git 區與 `Progress`
- **THEN** 整個右欄可以捲動，Git 區的按鈕都按得到，`Progress` 至少看得到約兩筆

#### Scenario: 沒有進行中的 change
- **WHEN** 畫面為 `No active changes`，目前在 `dev`，有 21 個檔案還沒 commit
- **THEN** 主區中間的卡片寫 `dev` 與 `21 uncommitted`，按鈕與打開 change 時相同

### Requirement: 按鈕排成一排
Git 區 SHALL 把目前做得了的動作排成一排，依序為 `Commit`、`Merge`、`Push`，外觀都相同，MUST NOT 特別標出其中一顆，MUST NOT 收進選單：

- 目前在分支上，而且有檔案還沒 commit 時，SHALL 有 `Commit`，不論是哪一條分支。已經開始寫的訊息會讓它的文字變成 `Writing…` 或 `Review`，見 `git-commit`。
- 有另一條本地分支時 SHALL 有 `Merge`。
- 專案有遠端，而且目前分支有 commit 還沒推時，SHALL 有 `Push`；沒推過的分支看的是有沒有不在任何遠端分支裡的 commit。遠端同時有新的 commit 時也一樣。只有別條分支有 commit 還沒推時 MUST NOT 有 `Push`。

按鈕的文字 MUST NOT 帶分支名稱。App MUST NOT 依分支名稱或過去的合併紀錄決定出現哪些按鈕。Git 區在右欄而視窗寬 1180px 以下時，按鈕 SHALL 只有文字。Git 區在主區中間時，按鈕 SHALL 一直有圖示。兩種位置的按鈕都 SHALL 維持在同一行。

#### Scenario: 沒推過的分支
- **WHEN** 目前在沒推過的 `feat/x`，有 1 個新的 commit，本地另有 `dev`，專案有遠端
- **THEN** 有 `Merge` 與 `Push` 兩顆

#### Scenario: 剛開的分支
- **WHEN** 從推過的 `main` 開出 `feat/x`，還沒有新的 commit，有 3 個檔案還沒 commit
- **THEN** 狀態為 `3 uncommitted`，有 `Commit` 與 `Merge`；都 commit 之後變成 `Merge` 與 `Push`

#### Scenario: 只有別條分支沒推
- **WHEN** 目前在都推完的 `main`，本地的 `fix/y` 有 1 個 commit 還沒推
- **THEN** 沒有 `Push`

#### Scenario: 推過的分支
- **WHEN** 目前在推過的 `feat/x`，本地另有 `dev`，有 1 個 commit 還沒推
- **THEN** 有 `Merge` 與 `Push`；推完後只剩 `Merge`

#### Scenario: 兩邊各有新的 commit
- **WHEN** `dev` 有 2 個 commit 還沒推，電腦上的紀錄顯示 `origin/dev` 有 4 個本地沒有的
- **THEN** `Push` 照樣出現，在彈窗確認後真的推送，被拒絕才顯示失敗的訊息

#### Scenario: 主線用別的名稱
- **WHEN** 專案的主線叫 `trunk`，沒有遠端，也沒有合併過，目前在 `feat/x`
- **THEN** 只有 `Merge`，按下後可以在彈窗選 `trunk`

#### Scenario: 只有一條分支
- **WHEN** 專案只有 `feat/x` 一條本地分支，還沒推過，有新的 commit，有遠端
- **THEN** 只有 `Push`

#### Scenario: 沒有做得了的動作
- **WHEN** 專案沒有遠端，只有 `main` 一條分支
- **THEN** 沒有按鈕，狀態下面不留空白的一排

#### Scenario: 視窗窄
- **WHEN** 打開著一筆 change，視窗寬 900px，有 `Commit`、`Merge` 與 `Push`
- **THEN** 三顆只有文字，排在同一行；`Commit` 變成 `Writing…` 時也一樣

#### Scenario: 主線上有檔案沒 commit
- **WHEN** 目前在推過的 `main`，只有這一條本地分支，有 2 個檔案還沒 commit，沒有 commit 還沒推
- **THEN** 只有 `Commit`

#### Scenario: 視窗窄而卡片在中間
- **WHEN** 畫面為 `No active changes`，視窗寬 900px，有 `Commit`、`Merge` 與 `Push`
- **THEN** 三顆都有圖示與文字，排在同一行；`Commit` 變成 `Writing…` 或 `Committing…` 時也一樣
