# git-panel Specification

## Purpose
Git 區說的是專案目前分支的狀況與做得了的動作：合併到使用者選的分支、推送。它不是某一筆 change 的狀態。規範它顯示什麼、什麼時候能合併與推送、會動到什麼，以及失敗時怎麼呈現。

## Requirements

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

### Requirement: Git 區只提供 commit、合併與推送
Git 區 SHALL 只提供 commit、合併與推送三種會改動 git 的動作，且只在使用者於彈窗裡確認後執行。Git 區 MUST NOT 自行 fetch、pull、rebase、暫存或丟棄修改，MUST NOT 強制推送，MUST NOT 刪除遠端的分支。除了推送，Git 區 MUST NOT 主動連到遠端；commit 時專案自己的檢查程式做的事不在此限；partial clone 缺少合併需要的檔案內容、或專案使用 Git LFS 時，使用者按下 Merge 之後 MAY 由 git 自己補抓。讀取狀態 MUST NOT 改動 repo。

#### Scenario: 只是看著畫面
- **WHEN** 使用者打開 App、切換專案、切回視窗，沒有按下 Git 區的按鈕
- **THEN** repo 的分支、暫存的檔案與工作區都沒有改變，也沒有連到遠端

#### Scenario: 遠端有新的 commit
- **WHEN** 電腦上的紀錄顯示 `origin/dev` 比本地 `dev` 多 4 個 commit，本地沒有新的
- **THEN** 狀態寫 `4 new commits on origin/dev`，沒有 `Push`

#### Scenario: 打開 commit 的彈窗
- **WHEN** 使用者按下 `Commit`，等 AI 寫完後按 `Cancel`
- **THEN** repo 的分支、暫存的檔案與工作區都沒有改變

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

### Requirement: 狀態一種一行
Git 區的狀態 SHALL 只寫現況，MUST NOT 寫跟合併有關的比較。有的才寫，一種一行，依序為：

| 狀態 | 文字 |
|---|---|
| 有檔案還沒 commit | `3 uncommitted` |
| 有 commit 還沒推上遠端 | `2 committed` |
| 遠端有本地沒有的 commit | `4 new commits on origin/dev` |
| 會推到不同名稱的遠端分支，而且有 commit 還沒推 | `Pushes to origin/dev` |

`committed` 的數量，推過的分支 SHALL 為比它對應的遠端分支多的 commit；沒推過的 SHALL 為不在任何遠端分支裡的 commit。專案沒有遠端時 MUST NOT 寫這一行。

#### Scenario: 三種都有
- **WHEN** 目前在 `dev`，有 3 個檔案沒 commit、2 個 commit 還沒推，`origin/dev` 有 4 個新的 commit
- **THEN** 狀態依序為 `3 uncommitted`、`2 committed`、`4 new commits on origin/dev` 三行

#### Scenario: 沒推過的分支從主線開出來
- **WHEN** `feat/x` 從已經推過的 `dev` 開出來，多了 2 個 commit，還沒推過
- **THEN** 狀態為 `2 committed`，不把 `dev` 原有的 commit 算進去

#### Scenario: 合併後還沒推
- **WHEN** 使用者把有 2 個 commit 的 `feat/x` 合併進跟遠端相同的 `dev`
- **THEN** 目前分支為 `dev`，狀態為 `2 committed`

#### Scenario: 都推上去了
- **WHEN** 推過的分支沒有未 commit 的檔案，也沒有還沒推的 commit，遠端也沒有新的
- **THEN** 狀態只有 `Everything is committed and pushed`

#### Scenario: 剛開的分支
- **WHEN** 沒推過的 `feat/x` 沒有未 commit 的檔案，也沒有新的 commit，專案有遠端
- **THEN** 狀態只有 `Nothing to commit`

#### Scenario: 專案沒有遠端
- **WHEN** 專案沒有設定任何遠端，也沒有未 commit 的檔案
- **THEN** 狀態只有 `Everything is committed`

### Requirement: 記住合併目標
每個專案的合併目標 SHALL 為使用者最近一次在合併的彈窗選的分支，並各自記住，重開 App 後仍保留。使用者按下彈窗裡的 `Merge` 或 `Copy` 時 SHALL 記住當下的選擇；按 `Cancel` 或關閉彈窗 MUST NOT 記住。無法保留時 SHALL 只在這次執行期間有效。移除專案時 SHALL 一起清掉。

還沒選過，或記住的分支已經不在本地時，合併目標 SHALL 為遠端的預設分支之中本地有的那一條，多個遠端時以 `origin` 優先；都沒有時 SHALL 視為還不知道。

#### Scenario: 第一次選
- **WHEN** `ds` 還沒選過，遠端的預設分支是 `main`，使用者在 `feat/a` 打開彈窗，把 `main` 換成 `jay` 後合併
- **THEN** 之後在 `ds` 的其他分支打開彈窗，預設都是 `jay`；重開 App 後也是

#### Scenario: 換目標
- **WHEN** 記住的是 `jay`，使用者在彈窗換成 `develop` 後合併
- **THEN** 下次打開彈窗時預設為 `develop`

#### Scenario: 取消不記
- **WHEN** 記住的是 `jay`，使用者在彈窗換成 `develop` 後按 Cancel
- **THEN** 下次打開彈窗時預設仍為 `jay`

#### Scenario: 每個專案各自記
- **WHEN** 使用者在 `ds` 選了 `jay`，再切到 `ui`
- **THEN** `ui` 的合併目標不受影響

#### Scenario: 記住的分支被刪掉
- **WHEN** 記住的 `jay` 已經從本地刪除，遠端的預設分支是 `main`
- **THEN** 合併目標變成 `main`

### Requirement: 合併的彈窗
每次按下 Merge SHALL 先重新讀取狀態再打開彈窗，MUST NOT 直接合併。彈窗 SHALL 有合併目標的選單，列出目前分支以外的所有本地分支；以及是否在合併後刪除目前分支的勾選框。選單 SHALL 預設為記住的合併目標；它就是目前分支時改用遠端的預設分支之中不是目前分支的第一條，再沒有就 SHALL 留空，選單顯示 `Choose a branch`，選了之後才能合併。打開期間重新讀取時 SHALL 保留使用者選的目標；選好的分支被刪掉時 SHALL 變回留空，MUST NOT 自動換成別條。勾選框在沒推過的分支 SHALL 預設勾選，推過的分支 SHALL 預設不勾選。選了目標而且有檔案還沒 commit 時 SHALL 寫明這些檔案不包含在內。重新讀取期間 `Merge` SHALL 顯示進行中，`Push` 仍能按；`Merge` 與 `Push` 先後都按過時，SHALL 只打開後按的那一個彈窗。讀完發現已經不能合併時 MUST NOT 打開彈窗，直接顯示最新的狀態。

#### Scenario: 打開彈窗
- **WHEN** 合併目標為 `dev`，使用者在沒推過的 `feat/x` 按下 `Merge`
- **THEN** 彈窗的目標為 `dev`，`Delete feat/x afterwards` 已勾選；`dev` 沒有其他新 commit 時寫 `No conflicts. dev just moves forward.`

#### Scenario: 還不知道目標
- **WHEN** 專案沒有遠端，也還沒選過，使用者按下 `Merge`
- **THEN** 目標是空的，彈窗的 Merge 不能按；選了一條分支後才能按

#### Scenario: 推過的分支
- **WHEN** 使用者在推過的 `develop` 按下 `Merge`
- **THEN** 彈窗打開，`Delete develop afterwards` 沒有勾選

#### Scenario: 有檔案沒 commit
- **WHEN** 有 3 個檔案還沒 commit
- **THEN** 彈窗寫明這 3 個檔案不會包含在內，Merge 仍然可以按

#### Scenario: 取消
- **WHEN** 使用者按 Cancel、按 Esc 或點彈窗以外的地方
- **THEN** 彈窗關閉，repo 沒有改變，焦點回到打開它的按鈕

#### Scenario: 目標已經有全部內容
- **WHEN** 使用者把目標換成已經包含這條分支所有 commit 的分支
- **THEN** 彈窗寫 `<目標> already has everything on this branch.`，沒有 Merge，只能關閉

#### Scenario: 讀取期間改按 Push
- **WHEN** 使用者按下 `Merge`，還在重新讀取時又按下 `Push`
- **THEN** 只打開推送的彈窗，合併的彈窗不打開，還沒有推送任何東西

### Requirement: 推送的彈窗
按下 `Push` SHALL 先重新讀取狀態再打開彈窗，MUST NOT 直接推送，不論目前是哪一條分支、是不是剛失敗過。讀取期間按鈕 SHALL 顯示進行中；讀完發現目前分支已經沒有東西可以推時 MUST NOT 打開彈窗，直接顯示最新的狀態。

彈窗 SHALL 有要推哪一條本地分支的選單，列出有 commit 還沒推的分支與各自的數量，目前分支排第一，其餘依名稱排列。選單 SHALL 預設為目前分支。彈窗 SHALL 寫明選到的分支會推到哪裡、有幾個 commit；遠端還沒有那條分支時 SHALL 寫明會多出一條；選到的是目前分支而且有檔案還沒 commit 時 SHALL 寫明這些檔案不包含在內。目的地 MUST NOT 能改。

打開期間重新讀取時 SHALL 保留使用者選的分支並更新數量。選好的分支已經沒有東西可以推時，選單 SHALL 變回 `Choose a branch`，`Push` 不能按，MUST NOT 自動換成別條；每一條都沒有東西可以推、目前不在分支上、合併做到一半或有衝突時，彈窗 SHALL 關閉。按下彈窗裡的 `Push` SHALL 立刻關閉彈窗並開始推送。打開時焦點 MUST NOT 在 `Push` 上。

#### Scenario: 推送主線
- **WHEN** 目前在 `main`，有 2 個 commit 還沒推、8 個檔案還沒 commit，使用者按下 `Push`
- **THEN** 彈窗選好 `main`，寫 `Pushes to origin/main.`、`2 commits will be pushed.` 與 `Your 8 uncommitted files will not be included.`，還沒有推送任何東西

#### Scenario: 遠端還沒有這條分支
- **WHEN** 目前在沒推過的 `feat/x`，有 1 個新 commit，使用者按下 `Push`
- **THEN** 彈窗寫 `Pushes to origin/feat/x.`、`1 commit will be pushed.` 與 `This creates a new branch on origin.`

#### Scenario: 選別條分支
- **WHEN** 目前在有新 commit 的 `feat/x`，本地的 `main` 有 2 個 commit 還沒推，使用者在選單選 `main` 並按下 `Push`
- **THEN** `main` 推到 `origin/main`，目前分支仍是 `feat/x`，工作區的檔案沒有改變，`feat/x` 沒有推上去

#### Scenario: 沒有東西可以推的分支
- **WHEN** 本地另有 `main` 與 `fix/y`，`main` 都推完了，`fix/y` 沒推過也沒有新的 commit，使用者在 `feat/x` 打開彈窗
- **THEN** 選單只有 `feat/x`

#### Scenario: 取消
- **WHEN** 使用者按 Cancel、按關閉鈕、按 Esc 或點彈窗以外的地方
- **THEN** 彈窗關閉，沒有推送，焦點回到 `Push`

#### Scenario: 確認後
- **WHEN** 使用者按下彈窗裡的 `Push`
- **THEN** 彈窗馬上關閉，Git 區的 `Push` 變成 `Pushing…`

#### Scenario: 彈窗開著時在別處推完
- **WHEN** 彈窗開著並選好 `main`，使用者在終端機推送 `main` 再切回視窗，目前分支 `feat/x` 還有 commit 沒推
- **THEN** 選單顯示 `Choose a branch`，沒有 `main`，`Push` 不能按

#### Scenario: 彈窗開著時多了 commit
- **WHEN** 彈窗寫 `2 commits will be pushed.`，外部工具在同一條分支加了新的 commit，App 還沒讀到，使用者按下 `Push`
- **THEN** 不推送，Git 區寫 `The branches changed. Check the latest status, then try again.`，並顯示最新的狀態

#### Scenario: 關閉時按鈕已經不在
- **WHEN** 彈窗開著時，目前分支在終端機被推完，`Push` 因此消失，之後彈窗自動關閉或使用者按 Cancel
- **THEN** 焦點留在 Git 區；合併的彈窗與 `Show details` 的彈窗關閉時，原本的按鈕已經不在也一樣

#### Scenario: 選好的分支推完後又有新的 commit
- **WHEN** 選單因為 `main` 已經推完而顯示 `Choose a branch`，之後 `main` 又多了 1 個 commit
- **THEN** 選單列出 `main`，但仍顯示 `Choose a branch`，等使用者自己選

#### Scenario: 彈窗開著時換了目前分支
- **WHEN** 彈窗開著並選好 `main`，使用者在終端機從 `feat/x` 切到也有 commit 還沒推的 `fix/y`
- **THEN** 彈窗不關閉，仍選著 `main`，選單改由 `fix/y` 排第一

#### Scenario: 彈窗開著時讀不到 git
- **WHEN** 彈窗開著，重新讀取狀態時失敗
- **THEN** 彈窗關閉，沒有推送，Git 區寫明讀不到

### Requirement: 執行合併
目標分支沒有目前分支缺少的 commit 時，合併 SHALL 讓目標直接移到目前分支的 commit，再切換到目標，MUST NOT 產生合併紀錄，MUST NOT 改動工作區的任何檔案。

目標分支有目前分支缺少的 commit、而且沒有衝突時，合併 SHALL 在目標上產生一筆合併紀錄，訊息固定為 `Merge branch '<目前分支>' into <目標>`，再切換到目標。原有的 commit MUST NOT 改寫。工作區只有目標帶進來的檔案會更新。

兩種情況下，未 commit 與已暫存的修改都 SHALL 原樣保留；不在 git 裡的檔案，包含被 `.gitignore` 忽略的，MUST NOT 被覆蓋或刪除。唯一的例外是使用者刪掉檔案但還沒暫存這次刪除、而目標的新 commit 改過同一個檔案：這時照 git 的行為，檔案會以目標的內容重新出現。無法切換到目標時，目標 SHALL 恢復到合併前的位置。

切換完成但目標帶進來的檔案跟目標的內容不同時（寫不進去、子模組停在舊版本、`post-checkout` 程式改過），SHALL 視為合併成功，並說明有幾個檔案不同，MUST NOT 刪除分支，按鈕照常。沒辦法確認檔案時 MUST NOT 刪除分支。切換途中失敗而資料夾裡已經有檔案換成目標的內容時，說明 SHALL 寫明，並提醒先檢查再 commit。兩種情況的 `Show details` 都 SHALL 列出這些檔案。每一步超過 60 秒 SHALL 視為失敗；桌面版另外最多等 5 秒讓 git 收尾。完成後 Git 區 SHALL 顯示目標分支。

#### Scenario: 合併後推送
- **WHEN** 使用者確認把 `feat/x` 合併進 `dev` 並刪除分支
- **THEN** 目前分支變成 `dev`，內容與 `feat/x` 相同，`feat/x` 已刪除，有 `Push`

#### Scenario: 兩邊都有新 commit
- **WHEN** `feat/x` 有 `dev` 沒有的 2 個 commit，`dev` 有 `feat/x` 沒有的 1 個 commit，兩邊改的檔案不同，使用者確認合併
- **THEN** `dev` 多一筆 `Merge branch 'feat/x' into dev`，同時有兩邊的內容，原本 3 個 commit 的編號不變，目前分支為 `dev`

#### Scenario: 未 commit 的修改跟目標重疊
- **WHEN** 兩邊都有新 commit、沒有衝突，但使用者還沒 commit 的 `a.ts` 也被 `dev` 的新 commit 改過，使用者確認合併
- **THEN** 不合併，`dev` 回到原位，仍在 `feat/x`，`a.ts` 的內容不變，Git 區寫 `Your uncommitted changes overlap with files from dev. Commit them first, then try again.`

#### Scenario: 被忽略的檔案跟目標重疊
- **WHEN** `.env` 被 `.gitignore` 忽略，`dev` 的新 commit 加了同名的 `.env`，使用者確認合併
- **THEN** 不合併，`dev` 回到原位，`.env` 的內容不變，Git 區寫 `dev would overwrite or remove files here that are not in git. Move them first, then try again.`，`Show details` 看得到檔名

#### Scenario: 還沒加入 git 的檔案跟目標重疊
- **WHEN** 使用者有還沒加入 git 的 `new.ts`，`dev` 的新 commit 也加了 `new.ts`；或 `dev` 把使用者放了這類檔案的資料夾換成同名檔案；或使用者用 `git rm --cached` 把檔案移出 git 但留在資料夾裡，`dev` 也刪了它
- **THEN** 同上，檔案都還在

#### Scenario: 有檔案沒更新
- **WHEN** 合併切換到 `dev` 時，`dev` 帶進來的 1 個檔案因為資料夾唯讀而寫不進去
- **THEN** 目前分支為 `dev`，`feat/x` 仍在，訊息為 `Some files differ` 與 `feat/x is merged into dev, but 1 file here differs from dev. Check it before you commit.`，有 `Push`

#### Scenario: 換到一半失敗
- **WHEN** 切換到 `dev` 途中失敗，資料夾裡已經有 2 個檔案換成 `dev` 的內容
- **THEN** `dev` 回到原位，仍在 `feat/x`，訊息為 `Merge failed`，原因後面接 `2 files here may already be from dev. Check them before you commit.`

#### Scenario: 沒辦法確認檔案
- **WHEN** 合併切換到 `dev` 之後讀不到檔案的狀態，使用者勾選了刪除分支
- **THEN** 保留 `feat/x`，寫 `feat/x is merged into dev. It was kept because the files here could not be checked.`

#### Scenario: 按下 Merge 後才發現不能合併
- **WHEN** 彈窗判斷沒有衝突，按下 Merge 後再檢查一次卻有衝突，或檢查不出來
- **THEN** 不合併，Git 區寫 `dev and feat/x have conflicts.` 或 `Could not check dev for conflicts.`

#### Scenario: 未 commit 的修改跟目標沒有重疊
- **WHEN** 兩邊都有新 commit、沒有衝突，使用者有 2 個還沒 commit 的檔案，`dev` 的新 commit 沒有改到它們
- **THEN** 合併完成，這 2 個檔案的內容與暫存狀態不變

#### Scenario: 未 commit 的修改
- **WHEN** 合併時有 2 個改過的檔案，其中 1 個已暫存
- **THEN** 合併後兩個檔案的內容、修改時間與暫存狀態都和合併前相同

#### Scenario: 目標在另一個資料夾打開
- **WHEN** `dev` 正在同一個 repo 的另一個 worktree 使用
- **THEN** 不合併，`dev` 的位置不變，Git 區寫 `dev is open in another folder: <路徑>`

#### Scenario: 確認前狀態變了
- **WHEN** 彈窗開著時，外部工具在 `dev` 或 `feat/x` 加了新的 commit，使用者按下 Merge
- **THEN** 不合併，Git 區寫 `The branches changed. Check the latest status, then try again.`，並顯示最新的狀態

#### Scenario: 合併途中多了 commit
- **WHEN** 合併進行中、還沒切換到 `dev` 時，外部工具在 `feat/x` 加了 commit
- **THEN** 不合併，`dev` 回到原位，仍在 `feat/x`，新 commit 的檔案都還在

#### Scenario: 移不回原位
- **WHEN** 無法切換到 `dev`，`dev` 也移不回原本的位置
- **THEN** Git 區寫 `dev was moved to <短編號> and could not be moved back.`

### Requirement: 合併後刪除分支
使用者勾選刪除時，系統 SHALL 在合併成功後刪除本地的那條分支，且 MUST 先確認它的 commit 都已在目標裡。刪除失敗 MUST NOT 影響合併的結果：Git 區 SHALL 顯示目標分支與它做得了的按鈕，並說明只有刪除沒有完成。

#### Scenario: 刪除失敗
- **WHEN** 合併成功而刪除 `feat/x` 失敗
- **THEN** Git 區顯示 `dev`，有 `Push`，並說明 `feat/x` 已經合併、只是還沒刪掉

#### Scenario: 不刪除
- **WHEN** 使用者取消勾選後合併
- **THEN** 目前分支變成 `dev`，`feat/x` 仍在

#### Scenario: 途中多了 commit
- **WHEN** 合併完成、刪除之前，`feat/x` 又多了 commit
- **THEN** 保留 `feat/x`，說明它因為有較新的 commit 而留下

#### Scenario: 已經被別人刪掉
- **WHEN** 合併完成時 `feat/x` 已經不在了
- **THEN** 視為刪除成功，不顯示訊息

### Requirement: 目標有這條分支沒有的 commit
目標分支有目前分支沒有的 commit 時，彈窗 SHALL 先檢查會不會有衝突，檢查 MUST NOT 改動任何分支、暫存的檔案與工作區。檢查會照專案的 git 設定，包含使用者自己設定的合併程式。檢查期間 SHALL 寫 `Checking for conflicts…`，Merge 不能按。換目標或分支有新的 commit 時 SHALL 重新檢查，MUST NOT 顯示上一次的結果。

- 沒有衝突：SHALL 寫明會多一筆合併紀錄，按鈕為 Merge。
- 有衝突：MUST NOT 合併。彈窗 SHALL 列出有衝突的檔案，並提供一段請人或 AI 工具處理合併的文字與 `Copy`，取代 Merge 按鈕。這段文字 SHALL 也列出這些檔案。
- 檢查不出來（git 版本太舊、兩條分支沒有共同的來源、檢查失敗或逾時）：MUST NOT 合併，SHALL 說明目標有這條分支沒有的 commit，並提供同樣的文字與 `Copy`，不列檔案。

檢查的結果出來時 SHALL 讓螢幕報讀軟體唸出來。

#### Scenario: 沒有衝突
- **WHEN** `dev` 有 1 個 `feat/x` 沒有的 commit，兩邊改的地方不重疊，使用者打開合併的彈窗
- **THEN** 彈窗寫 `No conflicts. This adds a merge commit to dev.`，按鈕為 Merge

#### Scenario: 有衝突
- **WHEN** `dev` 與 `feat/x` 改了 `src/a.ts` 的同一行，使用者打開合併的彈窗
- **THEN** 彈窗寫 `dev and this branch have conflicts in 1 file. Copy this request to get it merged.`（2 個以上寫 `files` 與 `them`）並列出 `src/a.ts`，按鈕為 `Copy`，沒有 Merge；複製的文字也有 `src/a.ts`

#### Scenario: 檢查不出來
- **WHEN** 使用者的 git 不支援事先檢查衝突，`dev` 有 `feat/x` 沒有的 commit
- **THEN** 彈窗寫 `dev has commits this branch does not. Copy this request to get it merged.`，按鈕為 `Copy`

#### Scenario: 換一個目標
- **WHEN** `dev` 有衝突，使用者在同一個彈窗把目標換成可以直接接上去的 `main`
- **THEN** 按鈕變回 Merge，衝突的檔案不再顯示

#### Scenario: 只是檢查
- **WHEN** 使用者打開彈窗、看完檢查的結果後按 Cancel
- **THEN** 所有分支的位置、暫存的檔案與工作區都沒有改變

### Requirement: 推送
在彈窗確認後 SHALL 只推送選到的那一條本地分支，MUST NOT 切換分支或改動工作區。推送前 SHALL 再確認一次那條分支的 commit 與目的地跟彈窗上的相同，不同時 MUST NOT 推送。遠端有同名的分支時，即使沒有設定對應，也 SHALL 視為推過；多個遠端都有時以 `origin` 優先。已經對應到另一個可用的遠端分支時，SHALL 以那個對應為準。推過的分支 SHALL 推到它對應的遠端分支；沒推過的 SHALL 以同名推到 `origin`，沒有 `origin` 時推到第一個遠端，並記住這個對應。推送的目的地 SHALL 在彈窗寫明。需要登入時 SHALL 直接失敗，MUST NOT 停住等待輸入。超過 5 分鐘沒完成 SHALL 視為失敗。

#### Scenario: 推送主線
- **WHEN** 目前在 `dev`，有 2 個 commit 還沒推，使用者按下 `Push` 並在彈窗確認
- **THEN** 這 2 個 commit 推到 `origin/dev`，狀態變成 `Everything is committed and pushed`

#### Scenario: 第一次推送，有兩個遠端
- **WHEN** `main` 還沒推過，專案有 `team` 與 `origin` 兩個遠端，使用者推送它
- **THEN** `main` 推到 `origin/main`

#### Scenario: 對應到別條分支的遠端
- **WHEN** `feat/x` 從 `origin/dev` 開出來，git 因此把它對應到 `origin/dev`，本地也有對應到 `origin/dev` 的 `dev`
- **THEN** `feat/x` 視為沒推過，`Push` 推到 `origin/feat/x`，MUST NOT 推到 `origin/dev`

#### Scenario: 遠端有新的 commit
- **WHEN** 遠端已有別人推的 commit，使用者推送
- **THEN** 遠端與本地都沒有改變，Git 區說明遠端有新的 commit

#### Scenario: 推過但沒有設定對應
- **WHEN** 使用者在終端機執行 `git push origin feat/x`，沒有加 `-u`
- **THEN** `feat/x` 視為推過；有新 commit 時有 `Push`，推送後記住對應

#### Scenario: 本地的主線沒有設定對應
- **WHEN** `feat/x` 對應到 `origin/dev`，本地有 `dev` 但它沒有設定對應
- **THEN** `feat/x` 視為沒推過，不會推到 `origin/dev`

#### Scenario: 本地沒有那條主線
- **WHEN** `feat/x` 從 `origin/dev` 開出來，本地沒有 `dev`
- **THEN** `feat/x` 視為推過；有新 commit 時有 `Push`，狀態多一行 `Pushes to origin/dev`，彈窗也寫出會推到 `origin/dev`

#### Scenario: 按下時已經沒有東西可以推
- **WHEN** 彈窗開著並選好沒推過的 `feat/x`，它的 commit 已經從別條分支進了遠端，App 還沒讀到，使用者按下 `Push`
- **THEN** 不推送，遠端沒有多出 `feat/x`，Git 區寫 `The branches changed. Check the latest status, then try again.`

### Requirement: 合併或 rebase 做到一半
合併、rebase、cherry-pick、revert 做到一半，或有檔案的衝突還沒解時，Git 區 SHALL 只有一顆按鈕 `Copy`，MUST NOT 出現 Commit、Merge 或 Push；App 自己的 commit、合併或推送還在進行時例外，見「動作進行中」。狀態 SHALL 寫出哪一種動作在進行與有幾個檔案衝突，各自一行。複製的文字 SHALL 列出衝突的檔案，並要求先說明再動手、不要推送。視窗寬 1180px 以下時這顆 `Copy` 也 SHALL 只有文字，複製成功時只有文字變成 `Copied`，沒有打勾。

#### Scenario: 合併有衝突
- **WHEN** 使用者在終端機合併，有 2 個檔案衝突
- **THEN** 狀態為 `Merge in progress` 與 `2 files with conflicts` 兩行，只有 `Copy`

#### Scenario: 視窗窄時複製
- **WHEN** 視窗寬 900px，合併有衝突，使用者按下 `Copy`
- **THEN** 按鈕沒有圖示，文字變成 `Copied`

#### Scenario: 衝突解完還沒結束
- **WHEN** rebase 做到一半，衝突都解完了
- **THEN** 狀態為 `Rebase in progress` 與 `No conflicts left` 兩行，仍然只有 `Copy`

#### Scenario: 彈窗開著時發生
- **WHEN** 合併的彈窗開著，外部工具開始了一次有衝突的合併，使用者切回視窗
- **THEN** 彈窗關閉，Git 區顯示衝突的狀態

#### Scenario: 連續好幾個 commit
- **WHEN** 一次 cherry-pick 2 個 commit，第一個的衝突用 `git commit` 結束
- **THEN** 狀態仍為 `Cherry-pick in progress` 與 `No conflicts left` 兩行，只有 `Copy`

#### Scenario: 沒有動作在進行的衝突
- **WHEN** 取回 stash 後有 1 個檔案衝突
- **THEN** 狀態為 `1 file with conflicts`，只有 `Copy`

#### Scenario: rebase 途中的分支名稱
- **WHEN** `feat/x` 的 rebase 做到一半
- **THEN** 分支名稱仍顯示 `feat/x`

#### Scenario: 套用修補檔做到一半
- **WHEN** `git am` 做到一半
- **THEN** 狀態寫 `Rebase in progress`

#### Scenario: bisect
- **WHEN** 使用者開始了 `git bisect`，還停在原本的分支上
- **THEN** 不視為做到一半，按鈕照常

#### Scenario: 已經寫好 commit 訊息
- **WHEN** 按鈕為 `Review` 時，使用者在終端機合併而有衝突，之後取消那次合併
- **THEN** 有衝突時只有 `Copy`；取消後恢復成 `Review`，訊息還在

### Requirement: 沒有分支或讀不到 git
下列情況 Git 區 SHALL 以一行文字說明，MUST NOT 出現 Commit、Merge 或 Push：不在任何分支上（`Not on a branch`）、還沒有任何 commit（`No commits yet`）、不是 git repo（`Not a git repository.`）、沒有安裝 git（`Git is not installed.`）、讀取失敗（`Could not read git.`，附 `Show details`）。讀取失敗 MUST NOT 影響 Changes 頁的其他部分。`No commits yet` 之外不寫未 commit 的檔案數；`Not on a branch` 下面 SHALL 另起一行寫。讀取超過 15 秒，或 git 因為資料夾擁有者不符等原因拒絕讀取時，SHALL 視為讀取失敗，`Show details` 的彈窗附 `Copy`。第一次讀取期間 SHALL 顯示 `Loading…`。macOS 尚未安裝開發工具時，MUST NOT 因讀取而跳出系統的安裝視窗。

#### Scenario: 不在分支上
- **WHEN** 使用者簽出了一個 commit，另有 1 個檔案沒 commit
- **THEN** 顯示該 commit 的短編號、`Not on a branch` 與 `1 uncommitted` 兩行，沒有 Commit、Merge 或 Push

#### Scenario: 不是 git repo
- **WHEN** 專案沒有 git，使用者看著一筆進行中的 change
- **THEN** Git 區只有 `Not a git repository.`，`Progress` 照常

### Requirement: Git 區的更新時機
Git 區 SHALL 在啟動、切換專案、切回 App 視窗、openspec 檔案有變動，以及 commit、合併或推送結束後重新讀取。重新讀取期間 SHALL 保留原本的內容，MUST NOT 閃動。期間切換過專案時，晚到的結果 MUST NOT 顯示在新專案上。同時有多個原因要重讀時 SHALL 合併成一次。

#### Scenario: 在別處 commit
- **WHEN** 使用者在終端機完成 commit，再切回 specrun
- **THEN** 短暫延遲後未 commit 的檔案數減少，`committed` 的數字增加

#### Scenario: 停在 specrun 時封存
- **WHEN** specrun 在前景，Claude Code 在旁邊的視窗封存並 commit
- **THEN** Git 區隨 openspec 檔案的變動更新

### Requirement: git 動作後自動更新
在別的工具對目前專案 commit、合併、推送、切換分支、刪除分支或抓取遠端之後，Git 區 SHALL 於短暫延遲後自動更新，MUST NOT 要求使用者切回 App 視窗。更新的方式與「Git 區的更新時機」相同，MUST NOT 閃動，捲動位置與鍵盤焦點 MUST NOT 改變。App 自己的合併或推送進行中時，MUST NOT 因此中途改變畫面。只修改檔案而沒有執行 git 時 SHALL NOT 保證立即更新。收不到 git 的變動時 SHALL 維持切回視窗時更新，MUST NOT 顯示錯誤或 `Not live`。

#### Scenario: 並排時 commit
- **WHEN** App 與終端機並排，Git 區寫著有 3 個檔案還沒 commit，使用者在終端機把它們 commit
- **THEN** 不用點 App，約 1 秒後 Git 區不再寫有檔案還沒 commit

#### Scenario: 並排時推送
- **WHEN** App 與終端機並排，使用者在終端機推送目前分支
- **THEN** 約 1 秒後 Git 區寫著 `Everything is committed and pushed`

#### Scenario: 並排時切換分支
- **WHEN** App 與終端機並排，使用者在終端機從 `dev` 切到 `feat/x`
- **THEN** 約 1 秒後 Git 區的分支名稱變成 `feat/x`

#### Scenario: 只改了程式碼
- **WHEN** App 與終端機並排，外部工具改了 3 個 `src/` 底下的檔案，沒有執行 git，也沒有動到 openspec 檔案
- **THEN** 還沒 commit 的檔案數可以維持不變，切回 App 後更新

#### Scenario: 合併的彈窗開著
- **WHEN** 合併的彈窗開著、已選好目標 `dev`，使用者在終端機完成一次 commit
- **THEN** 彈窗留著，選好的目標仍是 `dev`

#### Scenario: App 自己在推送
- **WHEN** 使用者按下 Git 區的 `Push`，推送還在進行
- **THEN** 畫面維持 `Pushing…` 到推送結束，中途不出現別的狀態

#### Scenario: 收不到變動
- **WHEN** App 無法留意這個專案的 `.git`，使用者在終端機 commit
- **THEN** 畫面沒有錯誤，也沒有 `Not live`；切回 App 後 Git 區更新

### Requirement: 動作進行中
commit、合併或推送進行中，執行中的那顆按鈕 SHALL 變成轉動的圖示與 `Committing…`、`Merging…` 或 `Pushing…`，視窗窄時也有圖示。其他顆 SHALL 留在原位但不能按，同一個專案的 Git 區 MUST NOT 能再按任何會改動 git 的動作。每一顆的顏色都 SHALL 變淡。出現哪些按鈕 SHALL 以按下當時為準，直到動作結束；期間讀到合併做到一半或有衝突時，狀態照實寫，`Copy` 等動作結束才出現。`History` SHALL 仍能按。AI 正在寫 commit 訊息不算進行中，`Merge` 與 `Push` SHALL 仍能按。使用者 SHALL 仍能操作 App 的其他部分，包含切換專案；切走之後動作 SHALL 繼續，結果記在原本的專案。

#### Scenario: 推送途中切換專案
- **WHEN** 使用者在 `ds` 的彈窗按下 `Push` 後立刻切到 `ui`
- **THEN** `ui` 的 Git 區照常可以使用；切回 `ds` 時看到推送的結果

#### Scenario: 連按兩下
- **WHEN** 使用者在彈窗裡快速按兩下 `Push`
- **THEN** 只推送一次

#### Scenario: 另一顆按鈕
- **WHEN** Git 區有 `Merge` 與 `Push`，使用者在彈窗確認推送
- **THEN** `Push` 變成 `Pushing…`，`Merge` 留在原位、按了沒有反應，兩顆的顏色都變淡；完成後照最新的狀態顯示

#### Scenario: 合併途中讀到做到一半的狀態
- **WHEN** 使用者確認合併之前 Git 區已經開始重新讀取，合併進行中才讀完，結果是 `Merge in progress`
- **THEN** `Merging…` 仍在原位，沒有 `Copy`；動作結束後仍然做到一半時才換成 `Copy`

#### Scenario: 寫訊息的時候推送
- **WHEN** 按鈕為 `Writing…`，使用者按下 `Push` 並在彈窗確認
- **THEN** 照常推送，AI 繼續寫

#### Scenario: commit 途中
- **WHEN** 使用者在彈窗確認 commit，專案的檢查程式還在執行
- **THEN** 按鈕為 `Committing…`，`Merge` 與 `Push` 留在原位、按了沒有反應

### Requirement: 成功的提示
使用者在 App 裡 commit 成功時 SHALL 出現一則 `Committed to <分支>`，合併成功時 SHALL 出現一則 `Merged into <目標>`，推送成功時 SHALL 出現一則 `Pushed to <遠端>/<分支>`，都是成功的提示（見 `toast-notices`）。推送或 commit 讓正在看的 change 換走時 SHALL 只留換走的那一則（見 `changes-page`）。合併成功但分支沒有刪掉或有檔案不同時 MUST NOT 出現成功的提示，改為失敗的提示（見「失敗的提示」）。結束時目前專案已經換成別的，MUST NOT 出現提示。App 以外的工具 commit、合併或推送時 MUST NOT 出現這些提示。

#### Scenario: 合併成功
- **WHEN** 使用者把 `feat/x` 合併進 `main` 並刪除分支，兩件都成功
- **THEN** 出現綠色打勾的 `Merged into main`，6 秒後消失，Git 區沒有訊息

#### Scenario: 推送成功
- **WHEN** 使用者在 Changes 頁看著還沒封存的 change，推送 `main` 成功
- **THEN** 出現綠色打勾的 `Pushed to origin/main`

#### Scenario: 分支沒有刪掉
- **WHEN** 合併成功而刪除 `feat/x` 失敗
- **THEN** 沒有 `Merged into main`，出現紅色警示圖示的 `Branch not deleted`，Git 區也顯示 `Branch not deleted` 的訊息

#### Scenario: 切到別的專案
- **WHEN** 使用者在 `ds` 按下推送後立刻切到 `ui`，之後推送成功
- **THEN** 沒有提示；切回 `ds` 時狀態為 `Everything is committed and pushed`

#### Scenario: 在終端機推送
- **WHEN** 使用者在終端機推送 `main`，再切回 App
- **THEN** 沒有 `Pushed to origin/main`

#### Scenario: 連續推送兩條分支
- **WHEN** `Pushed to origin/main` 還在畫面上，使用者又推送 `feat/x` 成功
- **THEN** 同一則提示換成 `Pushed to origin/feat/x` 並重新計時，不會多出一則；commit、合併與推送的提示各自一則

#### Scenario: commit 成功
- **WHEN** 使用者在 `main` commit 成功
- **THEN** 出現綠色打勾的 `Committed to main`，6 秒後消失，Git 區沒有訊息

#### Scenario: commit 讓正在看的 change 換走
- **WHEN** 專案沒有設定遠端，使用者看著剛封存的 `add-report`，在 App 裡 commit 成功
- **THEN** 只有 `add-report committed` 一則提示，沒有 `Committed to main`

### Requirement: 失敗的提示
使用者在 App 裡 commit、合併或推送失敗時，SHALL 出現一則失敗的提示（見 `toast-notices`），文字與 Git 區那則訊息的標題相同；合併成功但分支沒有刪掉或有檔案不同也算。提示 MUST NOT 附原因或 `Show details`，所以 6 秒後 SHALL 自己消失，Git 區的訊息照舊留著。不論右欄有沒有收起、目前在哪一頁都 SHALL 出現；結束時目前專案已經換成別的，MUST NOT 出現。同一種動作有新的結果時，SHALL 換掉上一次結果的提示，成功與失敗的 MUST NOT 同時出現。

#### Scenario: 推送失敗
- **WHEN** 使用者推送目前分支被拒
- **THEN** 出現紅色警示圖示的 `Push failed`，6 秒後消失；Git 區的 `Push failed` 與原因仍在

#### Scenario: 推送別條分支失敗
- **WHEN** 目前在 `feat/x`，使用者推送 `main` 被拒
- **THEN** 提示寫 `Push failed for main`

#### Scenario: 不在 Changes 頁
- **WHEN** 使用者按下推送後立刻切到 Specs 頁，之後推送失敗
- **THEN** Specs 頁上出現 `Push failed`

#### Scenario: 失敗後馬上再試
- **WHEN** `Push failed` 的提示還在，使用者再推一次而且成功
- **THEN** 提示換成綠色打勾的 `Pushed to origin/main`，`Push failed` 不再出現

#### Scenario: 切到別的專案
- **WHEN** 使用者在 `ds` 按下推送後立刻切到 `ui`，之後推送失敗
- **THEN** 沒有提示，側欄 `ds` 旁出現紅色警示圖示

#### Scenario: commit 失敗
- **WHEN** 專案的檢查程式沒過
- **THEN** 出現紅色警示圖示的 `Commit failed`，6 秒後消失

#### Scenario: AI 沒寫成
- **WHEN** AI 沒有寫成訊息，彈窗已經關閉
- **THEN** 沒有提示，按鈕為 `Review`

### Requirement: 失敗的訊息寫在 Git 區
commit、合併或推送失敗時，Git 區 SHALL 顯示失敗的動作、一句原因、`Show details`、`Copy` 與關閉鈕，並同時出現一則提示（見「失敗的提示」）。`Show details` SHALL 以彈窗顯示 git 的完整輸出。推送的不是目前分支時，訊息 SHALL 寫出是哪一條；讀不到 git 時不知道目前在哪一條分支，標題 MAY 不寫。訊息 SHALL 留到使用者關閉、同一個動作成功，或目前分支、commit、領先或落後遠端的數字已經改變；推送別條分支失敗時，看的是那一條的 commit 與數字，以及目前分支有沒有換；那一條沒有設定對應時 MUST NOT 看同名遠端分支的數字，因為平常的讀取不替別條分支找同名的遠端分支。再試一次進行中時 SHALL 先收起訊息，再次失敗才出現。重新讀取失敗時 SHALL 保留訊息。移除專案時 SHALL 一起清掉。成功時 Git 區 MUST NOT 顯示訊息，改用提示（見「成功的提示」）。

#### Scenario: 推送被拒
- **WHEN** 遠端有新的 commit 而推送失敗
- **THEN** Git 區顯示 `Push failed` 與 `The remote has new commits.`，按 `Show details` 看得到 git 的完整輸出

#### Scenario: 推送別條分支失敗
- **WHEN** 目前在 `feat/x`，使用者在彈窗選 `main` 推送而被拒
- **THEN** Git 區顯示 `Push failed for main` 與 `The remote has new commits.`

#### Scenario: 連不到遠端
- **WHEN** 沒有網路時推送
- **THEN** 顯示 `Push failed` 與 `Could not reach origin.`

#### Scenario: 在別處解決了
- **WHEN** 推送失敗後，Claude 在終端機處理完並推上去，使用者切回 specrun
- **THEN** 失敗的訊息消失，狀態為 `Everything is committed and pushed`

#### Scenario: 只有刪除分支失敗
- **WHEN** 合併成功而刪除分支失敗
- **THEN** 訊息為 `Branch not deleted`，`Push` 照常可以按

#### Scenario: pre-push 程式擋下推送
- **WHEN** 專案的 `pre-push` 程式印出 `Test timed out in 5000ms.` 後失敗
- **THEN** 原因 MUST NOT 寫成連不到遠端或登入失敗，`Show details` 看得到程式印的內容

#### Scenario: 在別處 fetch
- **WHEN** 推送失敗後，使用者在終端機 `git fetch`，落後的數字改變
- **THEN** 失敗的訊息消失，狀態顯示最新的數字

#### Scenario: 別條分支沒有設定對應
- **WHEN** 推送別條分支 `main` 失敗，遠端有同名的 `main` 但本地沒有設定對應，使用者之後在終端機 `git fetch`，或不加 `-u` 推上去
- **THEN** 失敗的訊息不會自己消失，要按關閉鈕

#### Scenario: 推送別條分支失敗後讀不到 git
- **WHEN** 推送 `main` 失敗的訊息還在，之後重新讀取狀態失敗
- **THEN** 訊息留著，標題為 `Push failed`，不寫分支；讀得到之後恢復成 `Push failed for main`

#### Scenario: 檢查程式擋下 commit
- **WHEN** 專案的 `pre-commit` 程式印出 lint 的錯誤後失敗
- **THEN** 顯示 `Commit failed` 與一句原因，`Show details` 看得到程式印的內容

#### Scenario: 沒有設定名字與 email
- **WHEN** git 沒有設定使用者的名字與 email，使用者 commit
- **THEN** 顯示 `Commit failed`，原因寫出 git 還不知道使用者的名字與 email

### Requirement: 失敗後的下一步
失敗的訊息裡 SHALL 有 `Copy`，放在 `Show details` 旁邊；`Commit`、`Merge` 與 `Push` SHALL 照目前的狀態顯示，不因為失敗而換掉，再試一次就是再按同一顆，並重新在彈窗確認。`Copy` 與複製的文字 MUST NOT 指定要貼給哪一個工具。複製的文字 SHALL 為英文，包含專案路徑、分支、失敗的動作、git 的完整輸出，以及先說明原因、等確認再動手的要求。因為遠端有新 commit 而推送失敗時，複製的文字 SHALL 改為寫明兩邊各有對方沒有的 commit，並要求先 fetch 那個遠端，再把遠端的那條分支合併進目前分支，有衝突先給使用者看，不推送；推送的不是目前分支時，SHALL 另外寫明目前在哪一條分支，做完要切回來；讀不到 git 時 MAY 不寫這一句。`Show details` 的彈窗裡的 `Copy` SHALL 複製同一段文字。失敗的訊息還在、專案又合併做到一半或有衝突時，兩個 `Copy` SHALL 都在：訊息裡的複製那次失敗，按鈕複製目前的衝突。訊息裡與彈窗裡的 `Copy` 複製成功 SHALL 在原位顯示打勾與 `Copied`；複製失敗 MUST NOT 顯示成功。系統 MUST NOT 自行把失敗的內容傳到任何地方。遠端網址裡的帳號密碼 MUST NOT 出現在畫面或複製的文字裡。

#### Scenario: 複製
- **WHEN** 因為連不到遠端而推送失敗，使用者按下訊息裡的 `Copy`
- **THEN** 剪貼簿內有專案路徑、`dev`、git 的完整輸出與先說明再等確認的要求，`Copy` 變成 `Copied`

#### Scenario: 再試一次
- **WHEN** 網路恢復後，使用者再按一次 `Push` 並在彈窗確認
- **THEN** 重新推送，成功後失敗的訊息消失

#### Scenario: 網址帶有密碼
- **WHEN** 遠端網址為 `https://user:secret@example.com/x.git` 而推送失敗
- **THEN** 畫面與複製的文字都看不到 `secret`

#### Scenario: 密碼含有斜線
- **WHEN** 遠端網址為 `https://user:se/cret@example.com/x.git` 而推送失敗
- **THEN** 畫面與複製的文字都看不到 `se/cret` 的任何一段

#### Scenario: 經過代理伺服器
- **WHEN** 推送經過代理伺服器而連不上
- **THEN** 代理伺服器的位址也會被遮住

#### Scenario: 遠端有新的 commit
- **WHEN** `dev` 有 2 個 commit 還沒推，`origin/dev` 有 4 個本地沒有的，使用者推送被拒，再按 `Copy`
- **THEN** 剪貼簿的文字寫明 `dev` 與 `origin/dev` 各有對方沒有的 commit，要求先 fetch `origin` 再合併，不推送；`Merge` 與 `Push` 仍在原位

#### Scenario: 別條分支的遠端有新的 commit
- **WHEN** 目前在 `feat/x`，使用者推送 `main` 因為遠端有新的 commit 而被拒，再按 `Copy`
- **THEN** 剪貼簿的文字要求把 `origin/main` 合併進 `main`，並寫明目前在 `feat/x`、做完要切回來

#### Scenario: 失敗的訊息還在時發生衝突
- **WHEN** 推送失敗的訊息還在，Git 區讀到專案有 1 個檔案衝突
- **THEN** 訊息裡的 `Copy` 複製推送失敗的內容，下面亮底的 `Copy` 複製衝突的內容

#### Scenario: commit 失敗後複製
- **WHEN** commit 被檢查程式擋下，使用者按下訊息裡的 `Copy`
- **THEN** 剪貼簿內有專案路徑、目前分支、程式印的內容與先說明再等確認的要求

#### Scenario: commit 完成但暫存的紀錄沒有更新
- **WHEN** Git 區顯示 `Some files look changed`，使用者按下訊息裡的 `Copy`
- **THEN** 剪貼簿的文字寫明已經 commit 到目前分支，但 git 仍把其中一些檔案顯示為有修改

### Requirement: 看不到 Git 區時的失敗記號
非目前專案有還沒關閉的 Git 失敗時，側欄那個專案的右側 SHALL 有紅色的警示圖示，滑鼠停留時說明是哪一種失敗。目前專案有失敗而右欄收起時，右欄的開關 SHALL 有紅點，按鈕的說明 SHALL 寫出失敗。只有刪除分支失敗也 SHALL 有記號，說明為 `Branch not deleted`。開關的說明 SHALL 寫成 `Show details (Push failed)` 的形式。失敗的訊息消失後記號 SHALL 一起消失，再試一次進行中時也先收起。重開 App 後 MUST NOT 保留失敗與記號。

#### Scenario: 別的專案失敗
- **WHEN** 使用者在 `ds` 按下 Push 後切到 `ui`，`ds` 推送失敗
- **THEN** 側欄 `ds` 旁出現紅色警示圖示，切回 `ds` 後 Git 區有完整的訊息

#### Scenario: 右欄收起
- **WHEN** 右欄收起，目前專案的推送失敗
- **THEN** 右欄的開關上有紅點，展開後看得到訊息

### Requirement: 從 Git 區查看未 commit 的檔案
Git 區寫出未 commit 的檔案數時，那一行 SHALL 可以按，並以底線表示。按下 SHALL 先重新讀取狀態，再打開標題為 `Uncommitted files` 的彈窗，列出這些檔案。彈窗 MUST NOT 有會改動 git 的動作。讀完時那一行已經不在，MUST NOT 打開彈窗，直接顯示最新的狀態。讀取期間又按下 `Commit`、`Merge` 或 `Push`，或先按它們再按這一行時，SHALL 只打開後按的那一個；再按同一行 MUST NOT 重新讀取第二次。commit、合併或推送進行中 SHALL 仍能按，這時列出的是最近一次讀到的檔案。

#### Scenario: 打開
- **WHEN** 有 3 個檔案還沒 commit，使用者按下 `3 uncommitted`
- **THEN** 跳出 `Uncommitted files`，寫 `3 files` 並列出這 3 個檔案，repo 沒有改變

#### Scenario: 畫面上的數字是舊的
- **WHEN** Git 區寫 `3 uncommitted`，使用者在別處又改了 2 個檔案，App 還沒讀到，使用者按下這一行
- **THEN** 彈窗列出 5 個檔案，Git 區變成 `5 uncommitted`

#### Scenario: 已經都 commit 了
- **WHEN** Git 區寫 `3 uncommitted`，但使用者已經在終端機全部 commit，App 還沒讀到，使用者按下這一行
- **THEN** 不打開彈窗，Git 區顯示最新的狀態，焦點留在 Git 區

#### Scenario: 沒有東西可以推
- **WHEN** 目前在推過的 `main`，只有這一條本地分支，沒有 commit 還沒推，有 2 個檔案還沒 commit
- **THEN** 只有 `Commit`，按下 `2 uncommitted` 仍能看到這 2 個檔案

#### Scenario: 不在分支上
- **WHEN** 使用者簽出了一個 commit，另有 1 個檔案沒 commit
- **THEN** `1 uncommitted` 可以按，彈窗寫 `1 file`

#### Scenario: 推送進行中
- **WHEN** 推送正在進行，使用者按下 `3 uncommitted`
- **THEN** 彈窗打開並列出檔案，推送繼續進行

#### Scenario: 讀取期間改按 Push
- **WHEN** 使用者按下 `3 uncommitted`，還在重新讀取時又按下 `Push`
- **THEN** 只打開推送的彈窗

#### Scenario: 讀取期間再按一次同一行
- **WHEN** 使用者按下 `3 uncommitted`，還在重新讀取時又按一次
- **THEN** 只讀取一次，讀完打開一個 `Uncommitted files` 彈窗

#### Scenario: 讀不到 git
- **WHEN** 使用者按下 `3 uncommitted`，重新讀取時失敗
- **THEN** 不打開彈窗，Git 區寫 `Could not read git.`

### Requirement: 未 commit 檔案的彈窗開著時
`Uncommitted files` 彈窗開著時重新讀取到不同的檔案，清單與數量 SHALL 跟著更新。Git 區不再寫未 commit 的檔案數時，彈窗 SHALL 自動關閉。按關閉鈕、按 Esc 或點彈窗以外的地方 SHALL 關閉彈窗。關閉後焦點 SHALL 回到打開它的那一行；那一行已經不在時 SHALL 留在 Git 區。

#### Scenario: commit 了一部分
- **WHEN** 彈窗列出 5 個檔案，使用者在終端機 commit 其中 2 個，再切回 App
- **THEN** 彈窗寫 `3 files`，只列剩下的 3 個

#### Scenario: 全部 commit 完
- **WHEN** 彈窗開著，使用者在終端機把檔案全部 commit，再切回 App
- **THEN** 彈窗關閉，焦點留在 Git 區

#### Scenario: 出現衝突
- **WHEN** 彈窗開著，使用者在終端機合併時遇到衝突，再切回 App
- **THEN** 彈窗關閉，Git 區寫 `Merge in progress` 與有衝突的檔案數

#### Scenario: 關閉
- **WHEN** 使用者按 Esc
- **THEN** 彈窗關閉，焦點回到 `3 uncommitted`；開著期間數字變過也一樣

### Requirement: 在推送與合併的彈窗裡展開檔案
推送與合併的彈窗寫明未 commit 的檔案不包含在內時，那句話 SHALL 自己一行、可以按，並有箭頭表示收起或展開。按下 SHALL 在這句話下面列出這些檔案，再按一次 SHALL 收起。每次打開彈窗時 SHALL 是收起的。展開期間重新讀取時 SHALL 維持展開，並更新內容。彈窗沒有關閉時，那句話消失後又出現 SHALL 維持消失前的展開或收起。那句話或清單因為重新讀取而消失時，原本停在上面的焦點 SHALL 留在彈窗裡。檔案很多時 SHALL 只有清單自己捲動，彈窗的按鈕 MUST NOT 被擠出畫面。展開或收起 MUST NOT 影響能不能推送或合併。

#### Scenario: 推送前確認
- **WHEN** 目前在 `main`，有 8 個檔案還沒 commit，使用者在推送的彈窗按下 `Your 8 uncommitted files will not be included.`
- **THEN** 這句話下面列出 8 個檔案，還沒有推送任何東西，`Push` 仍然可以按

#### Scenario: 合併前確認
- **WHEN** 有 3 個檔案還沒 commit，使用者在合併的彈窗選了目標，並按下那句話
- **THEN** 這句話下面列出 3 個檔案，原本的說明與勾選框不變

#### Scenario: 合併有衝突
- **WHEN** 合併的彈窗列出有衝突的檔案，另有 3 個檔案還沒 commit，使用者按下那句話
- **THEN** 有衝突的檔案與未 commit 的檔案分開列出，`Copy` 仍然可以按

#### Scenario: 再打開一次
- **WHEN** 使用者展開檔案後按 `Cancel`，再按一次 `Push`
- **THEN** 檔案是收起的

#### Scenario: 選別條分支
- **WHEN** 使用者在推送的彈窗展開檔案後，把分支換成不是目前分支的 `fix/y`
- **THEN** 那句話與檔案都不出現

#### Scenario: 換回目前的分支
- **WHEN** 使用者在推送的彈窗展開檔案，把分支換成 `fix/y`，再換回目前分支
- **THEN** 那句話出現，檔案仍是展開的

#### Scenario: 開著時全部 commit 完
- **WHEN** 使用者在推送或合併的彈窗展開檔案，焦點停在那句話或清單上，在終端機把檔案全部 commit，再切回 App
- **THEN** 那句話與檔案消失，彈窗仍開著，焦點留在彈窗裡，按 Esc 關閉這個彈窗

#### Scenario: 檔案很多
- **WHEN** 有 102 個檔案還沒 commit，使用者在推送的彈窗展開檔案
- **THEN** 只有清單可以捲動，`Cancel` 與 `Push` 一直看得到

### Requirement: 未 commit 檔案的清單
清單 SHALL 列出 Git 區計算的每一個未 commit 的檔案，照路徑排列。每個檔案 SHALL 寫記號、檔名與所在的資料夾，樣子與 `History` 的檔案清單相同，MUST NOT 寫增減的行數或內容。記號 SHALL 為 `A` 新增、`M` 修改、`D` 刪除、`T` 換了類型、`R` 改了名稱或位置。資料夾裡有另一個 git repo 時，SHALL 把那個資料夾列成一筆，名稱以 `/` 結尾。超過 300 個時 SHALL 只列前 300 個，並寫出還有幾個。按下檔案 MUST NOT 有任何動作。

#### Scenario: 每一種記號
- **WHEN** 使用者改了 `a.ts`、刪了 `b.ts`、新增還沒加入 git 的 `c.ts`，並用 `git mv` 把 `d.ts` 改名為 `e.ts`
- **THEN** 依序列出 `M a.ts`、`D b.ts`、`A c.ts`、`R e.ts`，數量為 4

#### Scenario: 改了名稱的檔案
- **WHEN** 使用者用 `git mv` 把 `src/old.ts` 改名為 `src/new.ts`，滑鼠停在這個檔案上
- **THEN** 清單寫 `new.ts`，提示文字寫出原本與現在的路徑

#### Scenario: 移出 git 但留在資料夾裡
- **WHEN** 使用者用 `git rm --cached` 移出 `a.ts`，檔案還在資料夾裡，也沒有被忽略
- **THEN** Git 區寫 `2 uncommitted`，清單列出 `D a.ts` 與 `A a.ts` 兩個

#### Scenario: 資料夾裡有另一個 repo
- **WHEN** `vendor/nested` 是另一個 git repo，沒有加入目前的 repo，也沒有被忽略
- **THEN** 清單列出一筆 `A nested/`，資料夾寫 `vendor`

#### Scenario: 超過 300 個
- **WHEN** 有 312 個檔案還沒 commit
- **THEN** 數量寫 `312 files`，列出前 300 個，最後寫 `and 12 more`
