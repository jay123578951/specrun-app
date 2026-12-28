# Spec Delta

## ADDED Requirements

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

### Requirement: 成功的提示
使用者在 App 裡合併成功時 SHALL 出現一則 `Merged into <目標>`，推送成功時 SHALL 出現一則 `Pushed to <遠端>/<分支>`，兩者都是成功的提示（見 `toast-notices`）。推送讓正在看的 change 換走時 SHALL 只留換走的那一則（見 `changes-page`）。合併成功但分支沒有刪掉或有檔案不同時 MUST NOT 出現成功的提示，改為失敗的提示（見「失敗的提示」）。結束時目前專案已經換成別的，MUST NOT 出現提示。App 以外的工具合併或推送時 MUST NOT 出現這兩種提示。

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
- **THEN** 同一則提示換成 `Pushed to origin/feat/x` 並重新計時，不會多出一則；合併與推送的提示各自一則

### Requirement: 失敗的提示
使用者在 App 裡合併或推送失敗時，SHALL 出現一則失敗的提示（見 `toast-notices`），文字與 Git 區那則訊息的標題相同；合併成功但分支沒有刪掉或有檔案不同也算。提示 MUST NOT 附原因或 `Show details`，所以 6 秒後 SHALL 自己消失，Git 區的訊息照舊留著。不論右欄有沒有收起、目前在哪一頁都 SHALL 出現；結束時目前專案已經換成別的，MUST NOT 出現。同一種動作有新的結果時，SHALL 換掉上一次結果的提示，成功與失敗的 MUST NOT 同時出現。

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

## MODIFIED Requirements

### Requirement: Git 區只提供合併與推送
Git 區 SHALL 只提供合併與推送兩種會改動 git 的動作，且只在使用者於彈窗裡確認後執行。Git 區 MUST NOT 自行 commit、fetch、pull、rebase、暫存或丟棄修改，MUST NOT 強制推送，MUST NOT 刪除遠端的分支。除了推送，Git 區 MUST NOT 主動連到遠端；partial clone 缺少合併需要的檔案內容、或專案使用 Git LFS 時，使用者按下 Merge 之後 MAY 由 git 自己補抓。讀取狀態 MUST NOT 改動 repo。

#### Scenario: 只是看著畫面
- **WHEN** 使用者打開 App、切換專案、切回視窗，沒有按下 Git 區的按鈕
- **THEN** repo 的分支、暫存的檔案與工作區都沒有改變，也沒有連到遠端

#### Scenario: 遠端有新的 commit
- **WHEN** 電腦上的紀錄顯示 `origin/dev` 比本地 `dev` 多 4 個 commit，本地沒有新的
- **THEN** 狀態寫 `4 new commits on origin/dev`，沒有 `Push`

### Requirement: 按鈕排成一排
Git 區 SHALL 把目前做得了的動作排成一排，依序為 `Merge`、`Push`，兩顆外觀相同，MUST NOT 特別標出其中一顆，MUST NOT 收進選單：

- 有另一條本地分支時 SHALL 有 `Merge`。
- 專案有遠端，而且目前分支有 commit 還沒推時，SHALL 有 `Push`；沒推過的分支看的是有沒有不在任何遠端分支裡的 commit。遠端同時有新的 commit 時也一樣。只有別條分支有 commit 還沒推時 MUST NOT 有 `Push`。

按鈕的文字 MUST NOT 帶分支名稱。App MUST NOT 依分支名稱或過去的合併紀錄決定出現哪些按鈕。視窗寬 1180px 以下時按鈕 SHALL 只有文字，並維持在同一行。

#### Scenario: 沒推過的分支
- **WHEN** 目前在沒推過的 `feat/x`，有 1 個新的 commit，本地另有 `dev`，專案有遠端
- **THEN** 有 `Merge` 與 `Push` 兩顆

#### Scenario: 剛開的分支
- **WHEN** 從推過的 `main` 開出 `feat/x`，還沒有新的 commit，有 3 個檔案還沒 commit
- **THEN** 狀態為 `3 uncommitted`，只有 `Merge`；commit 之後才有 `Push`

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
- **WHEN** 視窗寬 900px，有 `Merge` 與 `Push`
- **THEN** 兩顆只有文字，排在同一行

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

### Requirement: 動作進行中
合併或推送進行中，執行中的那顆按鈕 SHALL 變成轉動的圖示與 `Merging…` 或 `Pushing…`，視窗窄時也有圖示。另一顆 SHALL 留在原位但不能按，同一個專案的 Git 區 MUST NOT 能再按任何會改動 git 的動作。兩顆的顏色都 SHALL 變淡。出現哪些按鈕 SHALL 以按下當時為準，直到動作結束；期間讀到合併做到一半或有衝突時，狀態照實寫，`Copy` 等動作結束才出現。`History` SHALL 仍能按。使用者 SHALL 仍能操作 App 的其他部分，包含切換專案；切走之後動作 SHALL 繼續，結果記在原本的專案。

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

### Requirement: 失敗的訊息寫在 Git 區
合併或推送失敗時，Git 區 SHALL 顯示失敗的動作、一句原因、`Show details`、`Copy` 與關閉鈕，並同時出現一則提示（見「失敗的提示」）。`Show details` SHALL 以彈窗顯示 git 的完整輸出。推送的不是目前分支時，訊息 SHALL 寫出是哪一條；讀不到 git 時不知道目前在哪一條分支，標題 MAY 不寫。訊息 SHALL 留到使用者關閉、同一個動作成功，或目前分支、commit、領先或落後遠端的數字已經改變；推送別條分支失敗時，看的是那一條的 commit 與數字，以及目前分支有沒有換；那一條沒有設定對應時 MUST NOT 看同名遠端分支的數字，因為平常的讀取不替別條分支找同名的遠端分支。再試一次進行中時 SHALL 先收起訊息，再次失敗才出現。重新讀取失敗時 SHALL 保留訊息。移除專案時 SHALL 一起清掉。成功時 Git 區 MUST NOT 顯示訊息，改用提示（見「成功的提示」）。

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

### Requirement: 失敗後的下一步
失敗的訊息裡 SHALL 有 `Copy`，放在 `Show details` 旁邊；`Merge` 與 `Push` SHALL 照目前的狀態顯示，不因為失敗而換掉，再試一次就是再按同一顆，並重新在彈窗確認。`Copy` 與複製的文字 MUST NOT 指定要貼給哪一個工具。複製的文字 SHALL 為英文，包含專案路徑、分支、失敗的動作、git 的完整輸出，以及先說明原因、等確認再動手的要求。因為遠端有新 commit 而推送失敗時，複製的文字 SHALL 改為寫明兩邊各有對方沒有的 commit，並要求先 fetch 那個遠端，再把遠端的那條分支合併進目前分支，有衝突先給使用者看，不推送；推送的不是目前分支時，SHALL 另外寫明目前在哪一條分支，做完要切回來；讀不到 git 時 MAY 不寫這一句。`Show details` 的彈窗裡的 `Copy` SHALL 複製同一段文字。失敗的訊息還在、專案又合併做到一半或有衝突時，兩個 `Copy` SHALL 都在：訊息裡的複製那次失敗，按鈕複製目前的衝突。訊息裡與彈窗裡的 `Copy` 複製成功 SHALL 在原位顯示打勾與 `Copied`；複製失敗 MUST NOT 顯示成功。系統 MUST NOT 自行把內容傳到任何地方。遠端網址裡的帳號密碼 MUST NOT 出現在畫面或複製的文字裡。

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
