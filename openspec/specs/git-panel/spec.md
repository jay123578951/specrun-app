# git-panel Specification

## Purpose
右欄的 Git 區說的是專案目前分支的下一步：把它合併到使用者選的分支，再推上去。它不是某一筆 change 的狀態。規範它顯示什麼、什麼時候能合併與推送、會動到什麼，以及失敗時怎麼呈現。

## Requirements

### Requirement: Git 區的位置與內容
Changes 頁的右欄 SHALL 分成兩張分開的卡片：上面是這筆 change 的 `Status`、`Updated` 與 `Progress`，下面是 Git 區。Git 區的標題 SHALL 為資料夾圖示與專案名稱，MUST NOT 寫 change 的名稱，內容依序為目前分支的名稱與複製鈕、一行狀態、按鈕。看哪一筆 change 都 SHALL 顯示同一份內容，因為它說的是整個專案的目前分支。沒有上面那張卡片時，Git 區 SHALL 在右欄最上面。分支名稱 SHALL 完整顯示，放不下時換行。右欄高度不夠時 Git 區 MUST NOT 被捲走，由 `Progress` 縮小；矮到連 Git 區與 `Progress` 的標題都放不下時，SHALL 改為整個右欄一起捲動，每一顆按鈕都仍然按得到。「⋯」的選單 SHALL 完整看得到，在下面那張卡片時往上打開。

#### Scenario: 開發分支
- **WHEN** 合併目標為 `dev`，目前在沒推過的 `feat/add-report`，有 2 個 commit 不在 `dev`，沒有未 commit 的檔案
- **THEN** Git 區顯示 `feat/add-report`、`2 commits not in dev` 與按鈕 `Merge`

#### Scenario: 還有檔案沒 commit
- **WHEN** 同上，另有 3 個檔案還沒 commit
- **THEN** 狀態為 `3 uncommitted files  ·  2 commits not in dev`

#### Scenario: 換到另一筆 change
- **WHEN** 使用者在 `ds` 專案從切換選單換到另一筆 change 或 Parked
- **THEN** 上面那張卡片換成那一筆的內容，下面標題為 `ds` 的卡片不變

#### Scenario: change 早就 commit 過
- **WHEN** 目前在 `dev`，看著的 change 已經 commit 也推上去了，使用者還沒開始改
- **THEN** 狀態為 `Everything is committed and pushed`，沒有主要按鈕；開始改檔案後狀態寫出未 commit 的檔案數

#### Scenario: 都做完了
- **WHEN** 目前在 `dev`，沒有未 commit 的檔案，也沒有還沒推的 commit
- **THEN** 顯示 `Everything is committed and pushed`，沒有主要按鈕

#### Scenario: 剛開的分支有檔案沒 commit
- **WHEN** 目前在 `feat/x`，沒有任何新 commit，有 1 個檔案還沒 commit
- **THEN** 狀態只寫 `1 uncommitted file`，不寫 `No new commits yet`

#### Scenario: 改名又改內容
- **WHEN** 一個已暫存的檔案同時改了名稱與內容
- **THEN** 算成 2 個未 commit 的檔案；只改名稱時算 1 個

#### Scenario: 視窗很矮
- **WHEN** 視窗矮到右欄放不下 Git 區與 `Progress`
- **THEN** 整個右欄可以捲動，Git 區的按鈕都按得到，`Progress` 至少看得到約兩筆

### Requirement: Git 區只提供合併與推送
Git 區 SHALL 只提供合併與推送兩種會改動 git 的動作，且只在使用者按下按鈕後執行。Git 區 MUST NOT 自行 commit、fetch、pull、rebase、暫存或丟棄修改，MUST NOT 強制推送，MUST NOT 刪除遠端的分支。除了推送，Git 區 MUST NOT 主動連到遠端；partial clone 缺少合併需要的檔案內容、或專案使用 Git LFS 時，使用者按下 Merge 之後 MAY 由 git 自己補抓。讀取狀態 MUST NOT 改動 repo。

#### Scenario: 只是看著畫面
- **WHEN** 使用者打開 App、切換專案、切回視窗，沒有按下 Git 區的按鈕
- **THEN** repo 的分支、暫存的檔案與工作區都沒有改變，也沒有連到遠端

#### Scenario: 遠端有新的 commit
- **WHEN** 電腦上的紀錄顯示 `origin/dev` 比本地 `dev` 多 4 個 commit，本地沒有新的
- **THEN** 狀態寫 `4 new commits on origin/dev`，沒有主要按鈕

### Requirement: 主要按鈕
Git 區一次 SHALL 最多有一個主要按鈕，由上往下取第一個符合的：

| 目前分支 | 主要按鈕 |
|---|---|
| 推過，本地與遠端各有對方沒有的 commit | `Copy` |
| 推過，有 commit 還沒推，遠端沒有新的 | `Push` |
| 沒推過，就是合併目標，或專案只有這一條本地分支 | 專案有遠端時為 `Push` |
| 沒推過，有 commit 不在合併目標，或還不知道合併目標 | `Merge` |

其他情況 SHALL 沒有主要按鈕。按鈕的文字 SHALL 固定為 `Merge` 與 `Push`，MUST NOT 帶分支名稱。

Merge 與 Push 不是主要按鈕時 SHALL 收進「⋯」：有另一條本地分支時有 `Merge`，沒推過而且專案有遠端時有 `Push`。兩個都沒有時 MUST NOT 出現「⋯」。App MUST NOT 依分支名稱或過去的合併紀錄決定哪些分支可以合併。

沒推過、狀態沒有其他內容時，專案有遠端 SHALL 寫 `Nothing to commit`。本地與遠端各有新 commit 時，複製的文字 SHALL 寫明兩邊各有對方沒有的 commit，並要求先 fetch 那個遠端，再把遠端的那條分支合併進目前分支，不推送。

#### Scenario: 沒推過的分支
- **WHEN** 目前在沒推過的 `feat/x`，有 1 個 commit 不在合併目標 `dev`，專案有遠端
- **THEN** 主要按鈕為 `Merge`，「⋯」裡有 `Push`

#### Scenario: 推過的分支
- **WHEN** 目前在推過的 `feat/x`，有 1 個 commit 還沒推
- **THEN** 主要按鈕為 `Push`，「⋯」裡有 `Merge`；推完後沒有主要按鈕，「⋯」仍有 `Merge`

#### Scenario: 剛開的分支
- **WHEN** 目前在沒推過的 `feat/x`，它沒有任何合併目標 `dev` 沒有的 commit
- **THEN** 狀態寫 `No new commits yet`，沒有主要按鈕，`Merge` 在「⋯」裡

#### Scenario: 主線用別的名稱
- **WHEN** 專案的主線叫 `trunk`，沒有遠端，也沒有合併過，目前在 `feat/x`
- **THEN** 主要按鈕為 `Merge`，按下後可以在彈窗選 `trunk`

#### Scenario: 還沒推過的合併目標
- **WHEN** 上次把 `feat/x` 合併進 `jay`，現在在 `jay`，它還沒推過，專案有遠端
- **THEN** 主要按鈕為 `Push`，狀態沒有其他內容時寫 `Nothing to commit`

#### Scenario: 專案沒有遠端
- **WHEN** 專案沒有設定任何遠端，只有 `main` 一條分支
- **THEN** 沒有 `Push`，也沒有「⋯」，狀態寫 `Everything is committed`

#### Scenario: 只有一條分支
- **WHEN** 專案只有 `feat/x` 一條本地分支，還沒推過，有遠端
- **THEN** 沒有 Merge，主要按鈕為 `Push`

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
每次按下 Merge SHALL 先重新讀取狀態再打開彈窗，MUST NOT 直接合併。彈窗 SHALL 有合併目標的選單，列出目前分支以外的所有本地分支；以及是否在合併後刪除目前分支的勾選框。選單 SHALL 預設為記住的合併目標；它就是目前分支時改用遠端的預設分支之中不是目前分支的第一條，再沒有就 SHALL 留空，選單顯示 `Choose a branch`，選了之後才能合併。打開期間重新讀取時 SHALL 保留使用者選的目標；選好的分支被刪掉時 SHALL 變回留空，MUST NOT 自動換成別條。勾選框在沒推過的分支 SHALL 預設勾選，推過的分支 SHALL 預設不勾選。選了目標而且有檔案還沒 commit 時 SHALL 寫明這些檔案不包含在內。重新讀取期間按下的那顆按鈕 SHALL 顯示進行中；從「⋯」按下時顯示在「⋯」上。讀完發現已經不能合併時 MUST NOT 打開彈窗，直接顯示最新的狀態。

#### Scenario: 打開彈窗
- **WHEN** 合併目標為 `dev`，使用者在沒推過的 `feat/x` 按下 `Merge`
- **THEN** 彈窗的目標為 `dev`，`Delete feat/x afterwards` 已勾選；`dev` 沒有其他新 commit 時寫 `No conflicts. dev just moves forward.`

#### Scenario: 還不知道目標
- **WHEN** 專案沒有遠端，也還沒選過，使用者按下 `Merge`
- **THEN** 目標是空的，彈窗的 Merge 不能按；選了一條分支後才能按

#### Scenario: 推過的分支
- **WHEN** 使用者在推過的 `develop` 從「⋯」按下 `Merge`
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

### Requirement: 執行合併
目標分支沒有目前分支缺少的 commit 時，合併 SHALL 讓目標直接移到目前分支的 commit，再切換到目標，MUST NOT 產生合併紀錄，MUST NOT 改動工作區的任何檔案。

目標分支有目前分支缺少的 commit、而且沒有衝突時，合併 SHALL 在目標上產生一筆合併紀錄，訊息固定為 `Merge branch '<目前分支>' into <目標>`，再切換到目標。原有的 commit MUST NOT 改寫。工作區只有目標帶進來的檔案會更新。

兩種情況下，未 commit 與已暫存的修改都 SHALL 原樣保留；不在 git 裡的檔案，包含被 `.gitignore` 忽略的，MUST NOT 被覆蓋或刪除。唯一的例外是使用者刪掉檔案但還沒暫存這次刪除、而目標的新 commit 改過同一個檔案：這時照 git 的行為，檔案會以目標的內容重新出現。無法切換到目標時，目標 SHALL 恢復到合併前的位置。

切換完成但目標帶進來的檔案跟目標的內容不同時（寫不進去、子模組停在舊版本、`post-checkout` 程式改過），SHALL 視為合併成功，並說明有幾個檔案不同，MUST NOT 刪除分支，主要按鈕照常。沒辦法確認檔案時 MUST NOT 刪除分支。切換途中失敗而資料夾裡已經有檔案換成目標的內容時，說明 SHALL 寫明，並提醒先檢查再 commit。兩種情況的 `Show details` 都 SHALL 列出這些檔案。每一步超過 60 秒 SHALL 視為失敗；桌面版另外最多等 5 秒讓 git 收尾。完成後 Git 區 SHALL 顯示目標分支。

#### Scenario: 合併後推送
- **WHEN** 使用者確認把 `feat/x` 合併進 `dev` 並刪除分支
- **THEN** 目前分支變成 `dev`，內容與 `feat/x` 相同，`feat/x` 已刪除，主要按鈕變成 `Push`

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
- **THEN** 目前分支為 `dev`，`feat/x` 仍在，訊息為 `Some files differ` 與 `feat/x is merged into dev, but 1 file here differs from dev. Check it before you commit.`，主要按鈕為 `Push`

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
使用者勾選刪除時，系統 SHALL 在合併成功後刪除本地的那條分支，且 MUST 先確認它的 commit 都已在目標裡。刪除失敗 MUST NOT 影響合併的結果：Git 區 SHALL 顯示目標分支與下一步，並說明只有刪除沒有完成。

#### Scenario: 刪除失敗
- **WHEN** 合併成功而刪除 `feat/x` 失敗
- **THEN** Git 區顯示 `dev`，主要按鈕為 `Push`，並說明 `feat/x` 已經合併、只是還沒刪掉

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
按下 Push SHALL 只推送目前分支，MUST NOT 再次要求確認。遠端有同名的分支時，即使沒有設定對應，也 SHALL 視為推過；多個遠端都有時以 `origin` 優先。已經對應到另一個可用的遠端分支時，SHALL 以那個對應為準。推過的分支 SHALL 推到它對應的遠端分支；沒推過的 SHALL 以同名推到 `origin`，沒有 `origin` 時推到第一個遠端，並記住這個對應。推送的目的地 SHALL 在滑鼠停留於按鈕時說明。需要登入時 SHALL 直接失敗，MUST NOT 停住等待輸入。超過 5 分鐘沒完成 SHALL 視為失敗。

#### Scenario: 推送主線
- **WHEN** `dev` 有 2 個 commit 還沒推，使用者按下 Push
- **THEN** 這 2 個 commit 推到 `origin/dev`，狀態變成 `Everything is committed and pushed`

#### Scenario: 第一次推送，有兩個遠端
- **WHEN** `main` 還沒推過，專案有 `team` 與 `origin` 兩個遠端，使用者按下 Push
- **THEN** `main` 推到 `origin/main`

#### Scenario: 對應到別條分支的遠端
- **WHEN** `feat/x` 從 `origin/dev` 開出來，git 因此把它對應到 `origin/dev`，本地也有對應到 `origin/dev` 的 `dev`
- **THEN** `feat/x` 視為沒推過，主要按鈕為 `Merge`；「⋯」裡的 `Push` 推到 `origin/feat/x`，MUST NOT 推到 `origin/dev`

#### Scenario: 遠端有新的 commit
- **WHEN** 遠端已有別人推的 commit，使用者按下 Push
- **THEN** 遠端與本地都沒有改變，Git 區說明遠端有新的 commit

#### Scenario: 推過但沒有設定對應
- **WHEN** 使用者在終端機執行 `git push origin feat/x`，沒有加 `-u`
- **THEN** `feat/x` 視為推過；有新 commit 時主要按鈕為 `Push`，推送後記住對應

#### Scenario: 本地的主線沒有設定對應
- **WHEN** `feat/x` 對應到 `origin/dev`，本地有 `dev` 但它沒有設定對應
- **THEN** `feat/x` 視為沒推過，不會推到 `origin/dev`

#### Scenario: 本地沒有那條主線
- **WHEN** `feat/x` 從 `origin/dev` 開出來，本地沒有 `dev`
- **THEN** `feat/x` 視為推過，主要按鈕為 `Push`，狀態與按鈕的說明都寫出會推到 `origin/dev`

### Requirement: 合併或 rebase 做到一半
合併、rebase、cherry-pick、revert 做到一半，或有檔案的衝突還沒解時，Git 區的主要按鈕 SHALL 為 `Copy`，MUST NOT 出現 Merge、Push 或「⋯」。狀態 SHALL 寫出哪一種動作在進行與有幾個檔案衝突。複製的文字 SHALL 列出衝突的檔案，並要求先說明再動手、不要推送。

#### Scenario: 合併有衝突
- **WHEN** 使用者在終端機合併，有 2 個檔案衝突
- **THEN** 狀態為 `Merge in progress  ·  2 files with conflicts`，主要按鈕為 `Copy`

#### Scenario: 衝突解完還沒結束
- **WHEN** rebase 做到一半，衝突都解完了
- **THEN** 狀態為 `Rebase in progress  ·  No conflicts left`，主要按鈕仍為 `Copy`

#### Scenario: 彈窗開著時發生
- **WHEN** 合併的彈窗開著，外部工具開始了一次有衝突的合併，使用者切回視窗
- **THEN** 彈窗關閉，Git 區顯示衝突的狀態

#### Scenario: 連續好幾個 commit
- **WHEN** 一次 cherry-pick 2 個 commit，第一個的衝突用 `git commit` 結束
- **THEN** 狀態仍為 `Cherry-pick in progress  ·  No conflicts left`，主要按鈕為 `Copy`

#### Scenario: 沒有動作在進行的衝突
- **WHEN** 取回 stash 後有 1 個檔案衝突
- **THEN** 狀態為 `1 file with conflicts`，主要按鈕為 `Copy`

#### Scenario: rebase 途中的分支名稱
- **WHEN** `feat/x` 的 rebase 做到一半
- **THEN** 分支名稱仍顯示 `feat/x`

#### Scenario: 套用修補檔做到一半
- **WHEN** `git am` 做到一半
- **THEN** 狀態寫 `Rebase in progress`

#### Scenario: bisect
- **WHEN** 使用者開始了 `git bisect`，還停在原本的分支上
- **THEN** 不視為做到一半，按鈕照常

### Requirement: 沒有分支或讀不到 git
下列情況 Git 區 SHALL 以一行文字說明，MUST NOT 出現主要按鈕與「⋯」：不在任何分支上（`Not on a branch`）、還沒有任何 commit（`No commits yet`）、不是 git repo（`Not a git repository.`）、沒有安裝 git（`Git is not installed.`）、讀取失敗（`Could not read git.`，附 `Show details`）。讀取失敗 MUST NOT 影響 Changes 頁的其他部分。`No commits yet` 後面不接未 commit 的檔案數。讀取超過 15 秒，或 git 因為資料夾擁有者不符等原因拒絕讀取時，SHALL 視為讀取失敗，`Show details` 的彈窗附 `Copy`。第一次讀取期間 SHALL 顯示 `Loading…`。macOS 尚未安裝開發工具時，MUST NOT 因讀取而跳出系統的安裝視窗。

#### Scenario: 不在分支上
- **WHEN** 使用者簽出了一個 commit，另有 1 個檔案沒 commit
- **THEN** 顯示該 commit 的短編號、`Not on a branch  ·  1 uncommitted file`，沒有主要按鈕

#### Scenario: 不是 git repo
- **WHEN** 專案沒有 git，使用者看著一筆進行中的 change
- **THEN** Git 區只有 `Not a git repository.`，`Progress` 照常

### Requirement: Git 區的更新時機
Git 區 SHALL 在啟動、切換專案、切回 App 視窗、openspec 檔案有變動，以及合併或推送結束後重新讀取。重新讀取期間 SHALL 保留原本的內容，MUST NOT 閃動。期間切換過專案時，晚到的結果 MUST NOT 顯示在新專案上。同時有多個原因要重讀時 SHALL 合併成一次。

#### Scenario: 在別處 commit
- **WHEN** 使用者在終端機完成 commit，再切回 specrun
- **THEN** 短暫延遲後未 commit 的檔案數更新，出現 `Merge`

#### Scenario: 停在 specrun 時封存
- **WHEN** specrun 在前景，Claude Code 在旁邊的視窗封存並 commit
- **THEN** Git 區隨 openspec 檔案的變動更新

### Requirement: 動作進行中
合併或推送進行中，主要按鈕 SHALL 變成轉動的圖示與 `Merging…` 或 `Pushing…`，同一個專案的 Git 區 MUST NOT 能再按任何動作。使用者 SHALL 仍能操作 App 的其他部分，包含切換專案；切走之後動作 SHALL 繼續，結果記在原本的專案。

#### Scenario: 推送途中切換專案
- **WHEN** 使用者在 `ds` 按下 Push 後立刻切到 `ui`
- **THEN** `ui` 的 Git 區照常可以使用；切回 `ds` 時看到推送的結果

#### Scenario: 連按兩下
- **WHEN** 使用者快速按兩下 Push
- **THEN** 只推送一次

### Requirement: 失敗的訊息寫在 Git 區
合併或推送失敗時，Git 區 SHALL 顯示失敗的動作、一句原因、`Show details` 與關閉鈕，MUST NOT 使用提示（toast）。`Show details` SHALL 以彈窗顯示 git 的完整輸出。訊息 SHALL 留到使用者關閉、同一個動作成功，或目前分支、commit、領先或落後遠端的數字已經改變。再試一次進行中時 SHALL 先收起訊息，再次失敗才出現。重新讀取失敗時 SHALL 保留訊息。移除專案時 SHALL 一起清掉。成功 MUST NOT 顯示訊息。

#### Scenario: 推送被拒
- **WHEN** 遠端有新的 commit 而推送失敗
- **THEN** Git 區顯示 `Push failed` 與 `The remote has new commits.`，按 `Show details` 看得到 git 的完整輸出

#### Scenario: 連不到遠端
- **WHEN** 沒有網路時按下 Push
- **THEN** 顯示 `Push failed` 與 `Could not reach origin.`

#### Scenario: 在別處解決了
- **WHEN** 推送失敗後，Claude 在終端機處理完並推上去，使用者切回 specrun
- **THEN** 失敗的訊息消失，狀態為 `Everything is committed and pushed`

#### Scenario: 只有刪除分支失敗
- **WHEN** 合併成功而刪除分支失敗
- **THEN** 訊息為 `Branch not deleted`，主要按鈕仍為 `Push`

#### Scenario: pre-push 程式擋下推送
- **WHEN** 專案的 `pre-push` 程式印出 `Test timed out in 5000ms.` 後失敗
- **THEN** 原因 MUST NOT 寫成連不到遠端或登入失敗，`Show details` 看得到程式印的內容

#### Scenario: 在別處 fetch
- **WHEN** 推送失敗後，使用者在終端機 `git fetch`，落後的數字改變
- **THEN** 失敗的訊息消失，狀態顯示最新的數字

### Requirement: 失敗後的下一步
合併或推送失敗時，主要按鈕 SHALL 換成 `Copy`，再試一次的動作 SHALL 收進「⋯」，寫成 `Merge again` 或 `Push again`；其他可以做的動作一起收在裡面，包含原本是主要按鈕的 `Push`。按鈕與複製的文字 MUST NOT 指定要貼給哪一個工具。複製的文字 SHALL 為英文，包含專案路徑、分支、失敗的動作、git 的完整輸出，以及先說明原因、等確認再動手的要求。複製成功 SHALL 在按鈕上顯示打勾與 `Copied`；複製失敗 MUST NOT 顯示成功。系統 MUST NOT 自行把內容傳到任何地方。遠端網址裡的帳號密碼 MUST NOT 出現在畫面或複製的文字裡。

#### Scenario: 複製
- **WHEN** 推送失敗後使用者按下 `Copy`
- **THEN** 剪貼簿內有專案路徑、`dev`、git 的完整輸出與先說明再等確認的要求，按鈕顯示 `Copied`

#### Scenario: 再試一次
- **WHEN** 網路恢復後，使用者從「⋯」按下 `Push again`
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

### Requirement: 看不到 Git 區時的失敗記號
非目前專案有還沒關閉的 Git 失敗時，側欄那個專案的右側 SHALL 有紅色的警示圖示，滑鼠停留時說明是哪一種失敗。目前專案有失敗而右欄收起時，右欄的開關 SHALL 有紅點，按鈕的說明 SHALL 寫出失敗。只有刪除分支失敗也 SHALL 有記號，說明為 `Branch not deleted`。開關的說明 SHALL 寫成 `Show details (Push failed)` 的形式。失敗的訊息消失後記號 SHALL 一起消失，再試一次進行中時也先收起。重開 App 後 MUST NOT 保留失敗與記號。

#### Scenario: 別的專案失敗
- **WHEN** 使用者在 `ds` 按下 Push 後切到 `ui`，`ds` 推送失敗
- **THEN** 側欄 `ds` 旁出現紅色警示圖示，切回 `ds` 後 Git 區有完整的訊息

#### Scenario: 右欄收起
- **WHEN** 右欄收起，目前專案的推送失敗
- **THEN** 右欄的開關上有紅點，展開後看得到訊息
