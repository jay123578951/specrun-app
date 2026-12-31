# branch-history Specification

## Purpose
History 面板讓使用者不離開 specrun 就看得到各分支的狀況：有哪些分支、從哪裡分出去、誰在什麼時候做了什麼。規範它怎麼打開、畫什麼，以及什麼時候去遠端拿最新的。

## Requirements

### Requirement: 打開與收起 History
專案目前簽出的位置或任何一條本地分支有 commit 時，Git 區的標題右側 SHALL 有 `History` 按鈕，不論下面有哪些按鈕、有沒有動作在進行。按下 SHALL 從右側滑出面板，浮在主區上方，MUST NOT 推動底下的內容。按關閉鈕或按 Esc SHALL 收起，焦點回到 `History` 按鈕。面板 MAY 蓋住 `History` 按鈕；用鍵盤把焦點移回這顆按鈕再按一次，也 SHALL 收起。切換專案或換到別頁時 SHALL 收起。面板開著時 SHALL 仍能操作側欄，`History` 按鈕 SHALL 有灰底，表示已經打開。打開時焦點 SHALL 放在面板上，不用先點面板就能按 Esc。收起時 `History` 按鈕不在畫面上的話，焦點 SHALL 回到 `Details` 按鈕，也沒有的話回到主區。

#### Scenario: 打開
- **WHEN** 使用者按下 Git 區的 `History`
- **THEN** 面板從右側滑出，標題為 `History`，顯示 `My branches` 的樹狀圖，`History` 按鈕變成有灰底

#### Scenario: 逐層收起
- **WHEN** 面板右側正顯示一筆 commit 的內容，使用者按兩次 Esc
- **THEN** 第一次收起 commit 的內容，第二次收起面板

#### Scenario: 切換專案
- **WHEN** 面板開著，使用者在側欄點另一個專案
- **THEN** 面板收起，畫面切換到那個專案

#### Scenario: 合併做到一半
- **WHEN** Git 區因為衝突只有 `Copy`
- **THEN** `History` 仍在，可以打開

#### Scenario: 右欄在面板開著時消失
- **WHEN** 使用者收起過 `Details`，專案沒有進行中的 change，面板開著時多出一筆 change
- **THEN** 右欄收起，面板、展開的部分與正在看的 commit 都維持；收起面板後焦點在 `Details` 按鈕

#### Scenario: 還沒有 commit
- **WHEN** 專案的 git 沒有任何 commit，或不是 git repo
- **THEN** 沒有 `History` 按鈕

### Requirement: History 只能看
History 面板 MUST NOT 提供合併、切換、建立或刪除分支的動作，MUST NOT 改動本地的分支、暫存的檔案與工作區。面板唯一會寫入 repo 的動作 SHALL 為 fetch，且只更新電腦上記錄的遠端分支與標籤。例外：partial clone 缺少一筆 commit 的檔案內容時，使用者點開它之後 MAY 由 git 自己補抓。

#### Scenario: 看完關閉
- **WHEN** 使用者打開面板、切換 `All`、展開 commit、點開一筆 commit 後關閉
- **THEN** 目前分支、本地各分支的位置與工作區都沒有改變

#### Scenario: partial clone
- **WHEN** 專案是用 `--filter=blob:none` clone 的，使用者點開一筆還沒下載過檔案內容的 commit
- **THEN** git 向遠端補抓後，右側照常顯示檔案與增減的行數；連不到遠端時顯示 `Could not read this commit.`

### Requirement: 樹狀圖一格一條分支
樹狀圖 SHALL 為每一條分支的最新 commit 畫一格，由新到舊排列，寫出分支名稱、commit 訊息的第一行、作者與多久前，並以線條連接共同的來源。作者是使用者自己時 SHALL 省略。清單窄到放不下時 SHALL 先省略作者，讓名稱與訊息有位置，其他時候 MUST NOT 因為視窗窄而省略。目前分支 SHALL 在最左邊那條線，名稱以實心底色標示。多條分支停在同一筆 commit 時 SHALL 放在同一格。標籤 SHALL 顯示在它所在的那一格。「使用者自己」SHALL 以 git 設定的 `user.name` 跟完整的作者名稱比對。顯示作者時 SHALL 省略網域前綴，例如 `DESKTOP\amy` 寫成 `amy`。合併的 commit SHALL 只畫線接到它的第一個上一筆。

#### Scenario: 三條自己的分支
- **WHEN** `ds` 有 `jay`、`develop`、`main` 三條本地分支，目前在 `jay`，三條依序往前
- **THEN** 由上到下為 `jay`、`develop`、`main` 三格，在同一條線上，`jay` 為實心底色

#### Scenario: 分出去的分支
- **WHEN** 別人的分支從 `jay` 較早的 commit 分出去
- **THEN** 它畫在另一條線上，線條接回分出去的那一筆 commit

#### Scenario: 同一筆 commit
- **WHEN** `develop` 與 `origin/yachu` 停在同一筆 commit
- **THEN** 兩個名稱在同一格

#### Scenario: 簽出單一 commit
- **WHEN** 目前簽出的是單一 commit，不在任何分支上
- **THEN** 那一筆自己有一格、在最左邊那條線，沒有分支名稱

#### Scenario: 合併的線
- **WHEN** 使用者展開後看得到一筆合併的 commit 與它帶進來的 commit
- **THEN** 帶進來的在另一條線上，跟合併的那一筆之間沒有線相連

#### Scenario: 視窗窄
- **WHEN** 視窗寬 900px，使用者打開面板並按下 `All`，沒有點開 commit
- **THEN** 別人的分支仍寫出作者；點開一筆 commit、清單變窄後才省略

#### Scenario: 名稱很長
- **WHEN** 面板變窄，分支名稱放不下
- **THEN** 名稱以刪節號縮短，滑鼠停留時顯示全名

### Requirement: 中間的 commit 收成數字
兩格之間的 commit SHALL 收成一行並寫出數量，例如 `81 commits`。按下 SHALL 由新到舊展開最近的 20 筆，還有剩的 SHALL 再收成一行。數量 SHALL 包含合併進來的 commit，MUST NOT 包含已經畫出來的，同一筆 MUST NOT 算在兩行裡。展開 SHALL 出現數量裡的 commit，包含合併進來的。剩下的分在不同線上時，每條線 SHALL 各收成一行。往下接不到別的格、而且收著的已經是最早的 commit 時，SHALL 寫成 `32 earlier commits`。畫面上有展開的 commit 時 SHALL 有一顆按鈕能全部收回。沒有分支名稱的 commit MUST NOT 在沒有展開時畫出來，分出去的那一筆與目前簽出的那一筆除外。

#### Scenario: 展開
- **WHEN** 使用者按下 `81 commits`
- **THEN** 出現 20 筆 commit 的訊息、編號與時間，下方為剩下的數量

#### Scenario: 展開合併進來的
- **WHEN** 兩格之間有 3 筆 commit，其中 1 筆是合併進來的，使用者按下 `3 commits`
- **THEN** 3 筆都出現，沒有剩下數量的那一行

#### Scenario: 合併進來的分支有自己一格
- **WHEN** 合併進來的分支還留著名稱，自己有一格
- **THEN** 它的 commit 不算在合併那一格下面的數量裡

#### Scenario: 收回
- **WHEN** 使用者展開兩處後按下 `Fold commits`
- **THEN** 兩處都收回成數字

#### Scenario: 換看法
- **WHEN** 使用者展開後從 `My branches` 換到 `All`
- **THEN** 捲回最上面，展開的部分仍看得到

### Requirement: My branches 與 All
面板上方 SHALL 能切換 `My branches` 與 `All`，每次打開 SHALL 為 `My branches`。`My branches` SHALL 只包含本地分支與它們對應的遠端分支；`All` SHALL 包含所有本地與遠端分支。遠端分支與對應的本地分支停在同一筆時，SHALL 只寫本地的名稱；停在不同筆時 SHALL 各自顯示，遠端的名稱以外框標示。「對應的遠端分支」SHALL 以本地分支在 git 設定的對應為準，沒有設定而只是同名的 SHALL 算別人的。多條本地分支對應同一條遠端時，只要有一條停在同一筆，就 SHALL 省略遠端的名稱。「別人的新進度」SHALL 看該分支最新 commit 的時間，不看作者。

#### Scenario: 本地比遠端新
- **WHEN** 本地 `dev` 比 `origin/dev` 多 2 個 commit
- **THEN** `My branches` 有 `dev` 與 `origin/dev` 兩格，中間為 `1 commit`

#### Scenario: 別人有新進度
- **WHEN** 兩週內有 3 條別人的分支有自己還沒有的 commit
- **THEN** `All` 旁邊寫著 `3`，滑鼠停留時列出是哪三條、各有幾個新的 commit

#### Scenario: 只有同名、沒有設定對應
- **WHEN** 本地 `feat/x` 沒有設定對應的遠端，遠端有 `origin/feat/x`
- **THEN** `My branches` 沒有 `origin/feat/x`，`All` 才有

#### Scenario: 很多分支
- **WHEN** 專案有 50 條分支，使用者按下 `All`
- **THEN** 50 條都畫得出來，捲動順暢，線條太多時 MUST NOT 把文字擠到看不見

### Requirement: 複製分支名稱與編號
滑鼠移到分支名稱上或鍵盤聚焦時 SHALL 出現複製圖示，按下名稱 SHALL 複製完整的名稱。滑鼠移到一筆 commit 上或鍵盤聚焦時 SHALL 顯示 7 碼的編號，按下 SHALL 複製完整編號。複製成功 SHALL 在原處顯示打勾，MUST NOT 跳提示，也 MUST NOT 打開那一筆 commit。複製失敗 MUST NOT 顯示打勾。

#### Scenario: 複製分支名稱
- **WHEN** 使用者按下 `origin/feat/data-query-class-status`
- **THEN** 剪貼簿為完整的名稱，圖示短暫變成打勾

#### Scenario: 複製編號
- **WHEN** 使用者按下畫面上的 `e5c0b27`
- **THEN** 剪貼簿為 40 碼的完整編號

### Requirement: 看一筆 commit 的內容
按下樹狀圖的一筆 commit SHALL 在面板右側顯示：完整訊息、作者、日期、編號、上一筆 commit，以及改動的檔案與各自增減的行數。按下上一筆 SHALL 換到那一筆，並在樹狀圖捲到它。合併的 commit SHALL 顯示這次合併帶進來的檔案。檔案超過 300 個時 SHALL 只列前 300 個並寫出還有幾個。再按同一筆 SHALL 收起。上一筆不在 `My branches` 裡時 SHALL 換到 `All` 再捲過去；上一筆超出讀到的範圍時 SHALL 只換右側的內容。第一筆 commit 的上一筆 SHALL 寫 `None, first commit`。二進位檔 SHALL 不寫增減的行數。

#### Scenario: 一般的 commit
- **WHEN** 使用者按下 `jay` 那一格
- **THEN** 右側顯示完整訊息、作者、日期、編號與檔案清單，樹狀圖上那一格為選中的底色

#### Scenario: 合併的 commit
- **WHEN** 使用者按下一筆合併的 commit
- **THEN** 列出兩個以上的上一筆，檔案的標題為 `Brought in`

#### Scenario: 上一筆還收著
- **WHEN** 使用者按下的上一筆收在 `81 commits` 裡
- **THEN** 樹狀圖顯示那一筆並捲到它，右側換成它的內容

#### Scenario: 上一筆不在 My branches
- **WHEN** 使用者在 `My branches` 按下的上一筆只有別人的分支走得到
- **THEN** 換到 `All`，捲到那一筆，右側換成它的內容

#### Scenario: 讀不到
- **WHEN** 這筆 commit 已經不存在
- **THEN** 右側顯示 `Could not read this commit.`，樹狀圖照常可用

#### Scenario: 編號為 64 碼的專案
- **WHEN** 專案以 SHA-256 建立，使用者按下一筆 commit
- **THEN** 右側照常顯示內容，編號顯示前 7 碼

### Requirement: 打開時自動拿最新的
打開面板時，距離上次 fetch 超過 10 分鐘 SHALL 在背景 fetch 一次，10 分鐘內 MUST NOT 自動 fetch。上次的時間 SHALL 依 git 在專案裡留下的紀錄，其他程式拿的也算。自動 fetch 失敗也 SHALL 算一次，10 分鐘內 MUST NOT 自動重試。面板 SHALL 先顯示現有的內容，MUST NOT 等 fetch 完成。面板沒有打開時 MUST NOT 自動 fetch。樹狀圖讀不到、或正在合併與推送時，SHALL 略過這一次自動 fetch。

#### Scenario: 剛拿過
- **WHEN** Sourcetree 在 4 分鐘前 fetch 過，使用者打開面板
- **THEN** 不連到遠端，上方寫 `Fetched 4m ago`

#### Scenario: 很久沒拿
- **WHEN** 上次 fetch 是 2 小時前，使用者打開面板
- **THEN** 樹狀圖立刻顯示現有的內容，上方為 `Fetching…`，完成後寫 `Fetched just now`

#### Scenario: 連續開關
- **WHEN** 使用者在 1 分鐘內開關面板五次
- **THEN** 最多自動 fetch 一次

#### Scenario: 沒有網路時連續開關
- **WHEN** 自動 fetch 失敗後，使用者在 1 分鐘內再打開面板
- **THEN** 不自動重試，上方仍寫著上次沒拿到

#### Scenario: 途中關掉面板
- **WHEN** fetch 還沒完成，使用者關掉面板
- **THEN** fetch 繼續，完成後 Git 區的狀態更新

### Requirement: 自己按 Fetch
專案有遠端時，面板上方 SHALL 一直有 `Fetch` 按鈕，按下 SHALL 立刻 fetch，不受 10 分鐘限制。進行中，以及正在合併或推送時，按鈕 SHALL 留著但不能按。旁邊 SHALL 寫出上次 fetch 是多久前，不知道時 SHALL 省略。沒有設定遠端時 MUST NOT 顯示按鈕與時間。

#### Scenario: 有新的
- **WHEN** 使用者按下 `Fetch`，遠端有新的分支與 commit
- **THEN** 樹狀圖補上新的內容，捲動位置與展開的部分不變

#### Scenario: 沒有新的
- **WHEN** 使用者按下 `Fetch`，遠端沒有新東西
- **THEN** 時間變成 `Fetched just now`，樹狀圖不變

### Requirement: Fetch 的範圍
Fetch SHALL 包含專案設定的所有遠端，MUST NOT 改動本地分支與工作區，MUST NOT 刪除遠端已經不存在的分支紀錄，不受使用者的 git 設定影響。需要登入時 SHALL 直接失敗，MUST NOT 停住等待輸入。每個遠端超過 60 秒 SHALL 視為失敗。一個遠端失敗 MUST NOT 影響其他遠端的結果。使用者把遠端設定成直接寫入本地分支時，SHALL 改成只更新電腦上記錄的遠端分支與標籤；讀不到這個設定時，那個遠端 SHALL 算失敗。

#### Scenario: 遠端設定成直接寫入本地分支
- **WHEN** 遠端的 fetch 設定為 `+refs/heads/*:refs/heads/*`，本地有還沒推的 commit，使用者按下 `Fetch`
- **THEN** 本地分支不變，遠端的新內容出現在 `origin/` 開頭的名稱

#### Scenario: 兩個遠端
- **WHEN** 專案有 `gitlab` 與 `origin`，`gitlab` 連不到
- **THEN** `origin` 的新內容照常出現，上方寫 `Could not fetch gitlab`

#### Scenario: 遠端刪掉的分支
- **WHEN** 別人在遠端刪掉一條分支，使用者按下 `Fetch`
- **THEN** 那條分支仍在樹狀圖上

### Requirement: Fetch 失敗
Fetch 失敗時，面板上方 SHALL 寫出是哪個遠端，並提供 `Show details` 與 `Try again`，MUST NOT 使用提示（toast），MUST NOT 影響 Git 區的按鈕。樹狀圖 SHALL 保留原本的內容。下一次成功後訊息 SHALL 消失。遠端網址裡的帳號密碼 MUST NOT 出現在畫面上。知道上次 fetch 的時間時，SHALL 跟失敗的訊息同時顯示。再試一次進行中 SHALL 只寫 `Fetching…`。其他程式 fetch 成功時，訊息 SHALL 留到 App 自己成功為止。沒有遠端名稱可寫時 SHALL 寫 `Could not fetch`；好幾個遠端失敗時，`Show details` 的每一段 SHALL 寫出是哪個遠端。

#### Scenario: 沒有網路
- **WHEN** 沒有網路時打開面板而自動 fetch 失敗
- **THEN** 樹狀圖照常顯示，上方寫 `Could not fetch origin`，按 `Show details` 看得到 git 的完整輸出

#### Scenario: 兩個遠端都失敗
- **WHEN** `origin` 與 `gitlab` 都連不到，使用者按下 `Fetch`
- **THEN** 上方寫 `Could not fetch gitlab, origin`，`Show details` 分兩段，各自寫出遠端名稱與 git 的輸出

#### Scenario: 再試一次
- **WHEN** 網路恢復後使用者按下 `Try again` 而成功
- **THEN** 失敗的訊息消失，寫 `Fetched just now`

### Requirement: 面板的更新與讀取失敗
面板開著時，切回 App 視窗、openspec 檔案有變動、在別的工具做了 git 動作、fetch 結束後、在 Git 區合併或推送之後 SHALL 重新讀取，內容沒變時 MUST NOT 閃動，有變時捲動位置與展開的部分 SHALL 維持。第一次讀取期間 SHALL 顯示 `Loading…`。讀取失敗而沒有先前的內容時 SHALL 顯示 `Could not read git.` 與 `Try again`。commit 超過 10,000 筆時 SHALL 只讀最近的 10,000 筆，並在最下方寫 `Only the latest 10,000 commits are listed.`，指到更早 commit 的分支與標籤 SHALL 不畫。

#### Scenario: 在別處合併
- **WHEN** 面板開著，使用者在終端機合併並刪掉 `feat/x`，再切回 specrun
- **THEN** `feat/x` 從樹狀圖消失，`dev` 移到新的位置

#### Scenario: 並排時 commit
- **WHEN** 面板開著，App 與終端機並排，使用者在終端機完成 commit，沒有點 App
- **THEN** 約 1 秒後樹狀圖出現新的 commit，捲動位置與展開的部分不變

#### Scenario: 原本最新的 commit 沒有分支名稱了
- **WHEN** 面板開著、展開過中間的 commit，使用者在終端機 commit 一筆新的，原本最新的那一筆不再有分支名稱
- **THEN** 原本最新的那一筆收進只寫數量的那一行，先前展開過的 commit 仍然展開

#### Scenario: 正在看的 commit 不見了
- **WHEN** 重新讀取後，正在看的 commit 已不屬於任何分支
- **THEN** 右側的內容留著，直到使用者關閉
