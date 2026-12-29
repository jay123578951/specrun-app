# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: Git 區只提供合併與推送`
- TO: `### Requirement: Git 區只提供 commit、合併與推送`

## MODIFIED Requirements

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

按鈕的文字 MUST NOT 帶分支名稱。App MUST NOT 依分支名稱或過去的合併紀錄決定出現哪些按鈕。視窗寬 1180px 以下時按鈕 SHALL 只有文字，並維持在同一行。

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
- **WHEN** 視窗寬 900px，有 `Commit`、`Merge` 與 `Push`
- **THEN** 三顆只有文字，排在同一行；`Commit` 變成 `Writing…` 時也一樣

#### Scenario: 主線上有檔案沒 commit
- **WHEN** 目前在推過的 `main`，只有這一條本地分支，有 2 個檔案還沒 commit，沒有 commit 還沒推
- **THEN** 只有 `Commit`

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
