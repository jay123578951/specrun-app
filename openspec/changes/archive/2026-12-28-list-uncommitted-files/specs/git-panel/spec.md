# Spec Delta

## ADDED Requirements

### Requirement: 從 Git 區查看未 commit 的檔案
Git 區寫出未 commit 的檔案數時，那一行 SHALL 可以按，並以底線表示。按下 SHALL 先重新讀取狀態，再打開標題為 `Uncommitted files` 的彈窗，列出這些檔案。彈窗 MUST NOT 有會改動 git 的動作。讀完時那一行已經不在，MUST NOT 打開彈窗，直接顯示最新的狀態。讀取期間又按下 `Merge` 或 `Push`，或先按它們再按這一行時，SHALL 只打開後按的那一個；再按同一行 MUST NOT 重新讀取第二次。合併或推送進行中 SHALL 仍能按，這時列出的是最近一次讀到的檔案。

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
- **THEN** 沒有 `Merge` 與 `Push`，按下 `2 uncommitted` 仍能看到這 2 個檔案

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
