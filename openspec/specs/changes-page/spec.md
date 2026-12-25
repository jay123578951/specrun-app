# changes-page Specification

## Purpose

Changes 頁直接顯示一筆 change 的內容，不必先從清單點開。規範一進來打開哪一筆、標題列與切換選單、右欄的狀態與進度、沒有進行中的 change 時的畫面，以及內容怎麼保持最新。

## Requirements

### Requirement: 一進來就打開一筆
有進行中的 change 時，Changes 頁 SHALL 直接顯示其中一筆的內容，MUST NOT 先顯示清單。App 啟動與切換專案後 SHALL 打開最近修改的那一筆。從別頁回來時 SHALL 打開離開前的那一筆，分頁與捲動位置維持不變。從別頁的連結跳轉過來時 SHALL 打開連結指的那一筆。

#### Scenario: 啟動 App
- **WHEN** 專案有 `fix-login` 與 `add-report` 兩筆進行中，`fix-login` 最近改過，使用者開啟 App
- **THEN** 主區直接顯示 `fix-login` 的 proposal

#### Scenario: 從別頁回來
- **WHEN** 使用者看 `add-report` 的 design 捲到一半，切到 Specs 頁，再點側欄的 Changes
- **THEN** 主區仍是 `add-report` 的 design，捲動位置與離開前相同，即使 `fix-login` 較晚改過

#### Scenario: 切換專案再切回來
- **WHEN** 使用者看著 `add-report`，切到另一個專案後再切回來
- **THEN** 主區顯示最近修改的 `fix-login`

#### Scenario: 離開期間被封存
- **WHEN** 使用者看著 `add-report` 時切到 Specs 頁，期間 `add-report` 被封存，之後回到 Changes 頁
- **THEN** 主區顯示最近修改的那一筆進行中的 change，不出現錯誤

### Requirement: 正在看的那一筆不會自己換掉
其他 change 新增、修改、封存或順序改變時，系統 MUST NOT 換掉正在看的那一筆，只更新切換按鈕與選單。畫面停在「沒有進行中的 change」時出現第一筆進行中的 change，SHALL 自動打開它。

#### Scenario: 別的 change 有更新
- **WHEN** 使用者看著 `add-report`，外部工具修改了 `fix-login` 的任務
- **THEN** 主區仍是 `add-report`，捲動位置不變，切換按鈕上 `fix-login` 的圖示更新

#### Scenario: 出現第一筆
- **WHEN** 畫面為 `No active changes`，外部工具建立了 `add-search`
- **THEN** 短暫延遲後主區顯示 `add-search`

#### Scenario: 看著 Parked 時出現第一筆
- **WHEN** 沒有進行中的 change，使用者正在看一筆 Parked，外部工具建立了 `add-search`
- **THEN** 主區仍是那一筆 Parked，切換按鈕寫著 `1 active`

#### Scenario: 唯一一筆正在 Park
- **WHEN** 沒有打開任何一筆，唯一進行中的 change 正在 Park、還沒搬完
- **THEN** 主區不打開它，搬完或失敗後才決定顯示什麼

### Requirement: 正在看的那一筆離開進行中之後
正在看的那一筆被封存、刪除或 Park 之後，主區 SHALL 換到最近修改的進行中 change；一筆都沒有時 SHALL 顯示「沒有進行中的 change」。正在看的 Parked 被 Restore 之後 SHALL 留在同一筆，變成可以勾選任務。搬移還沒完成時 SHALL 停在原本那一筆，搬移失敗時 MUST NOT 換掉。

#### Scenario: 封存
- **WHEN** 使用者看著 `add-report`，外部工具封存了它，另有 `fix-login` 進行中
- **THEN** 主區換成 `fix-login`，不出現錯誤

#### Scenario: Park 最後一筆
- **WHEN** 只有 `add-report` 一筆進行中，使用者按下 Park 且搬移完成
- **THEN** 主區顯示 `No active changes`，`add-report` 列在下方的 Parked

#### Scenario: Restore
- **WHEN** 使用者看著 Parked 的 `old-idea` 的 tasks 分頁，按下 Restore 且搬移完成
- **THEN** 主區仍是 `old-idea` 的 tasks 分頁，勾選框變成可以按

#### Scenario: Park 失敗
- **WHEN** 使用者對正在看的 `add-report` 按下 Park 而搬移失敗
- **THEN** 主區仍是 `add-report`，並出現搬移失敗的提示

#### Scenario: 搬移途中的標題列
- **WHEN** 使用者對正在看的 `add-report` 按下 Park，搬移還沒完成
- **THEN** 標題列已標示 `Parked`；搬移失敗時恢復原樣

#### Scenario: 進行中的清單讀取失敗
- **WHEN** 正在看的 Parked 已在 App 外被 Restore 或刪除，而進行中的清單這次讀取失敗
- **THEN** 主區仍是那一筆，等進行中的清單下一次讀取成功後才決定留下或換掉

### Requirement: 標題列
主區最上面 SHALL 為一排，MUST NOT 隨內容捲動。左邊由左到右為名稱、切換按鈕、分頁；右邊為批次勾選（有的時候）、複製名稱、Park 或 Restore、右欄的開關。MUST NOT 顯示頁名。內容區 MUST NOT 在內文上方重複名稱。分頁依 `artifact-view` 列出，包含 `specs`。

#### Scenario: 打開一筆
- **WHEN** 使用者打開有 proposal、design、specs、tasks 的 `add-report`
- **THEN** 最上面一排左起為 `add-report` 與四個分頁，右邊為複製、Park、右欄的開關三顆圓形按鈕；內容區第一行就是內文

#### Scenario: 往下捲
- **WHEN** 使用者把內文往下捲
- **THEN** 標題列留在原位，內文在它下方捲動

#### Scenario: 沒有進行中的 change 時打開 Parked
- **WHEN** 沒有進行中的 change，使用者打開一筆 Parked
- **THEN** 名稱左邊多一顆關閉鈕，按下回到「沒有進行中的 change」的畫面

### Requirement: 名稱旁的切換按鈕
進行中與 Parked 合計 2 筆以上時，名稱旁 SHALL 有切換按鈕；只有 1 筆時 MUST NOT 出現。進行中有 2 筆以上時，按鈕 SHALL 顯示各筆的狀態圖示（最多 5 個）與進行中的筆數。其他情況 SHALL 以文字寫出另一組的筆數，例如 `2 parked` 或 `1 active`；沒有進行中的 change 時寫 Parked 的總筆數。正在看的是 Parked 時，名稱旁 SHALL 標示 `Parked`。

#### Scenario: 三筆進行中
- **WHEN** 有 3 筆進行中與 1 筆 Parked，使用者看著其中一筆進行中的
- **THEN** 按鈕顯示 3 個狀態圖示與 `3`

#### Scenario: 很多筆進行中
- **WHEN** 有 7 筆進行中
- **THEN** 按鈕顯示 5 個狀態圖示與 `7`

#### Scenario: 一筆進行中加 Parked
- **WHEN** 有 1 筆進行中與 2 筆 Parked，使用者看著進行中的那一筆
- **THEN** 名稱左邊有它的狀態圖示，按鈕寫著 `2 parked`

#### Scenario: 只有 Parked
- **WHEN** 沒有進行中的 change，有 2 筆 Parked，使用者正在看其中一筆
- **THEN** 按鈕寫著 `2 parked`，不是 `0 active`

#### Scenario: 只有一筆
- **WHEN** 專案只有 1 筆進行中，沒有 Parked
- **THEN** 名稱旁沒有切換按鈕，名稱不能按

### Requirement: 切換選單的開合
滑鼠停在名稱或切換按鈕上 0.12 秒後 SHALL 展開選單，移開 0.2 秒後 SHALL 收起。按一下 SHALL 讓選單固定展開，再按一下、按 Esc 或點選單以外的地方才收起。鍵盤 SHALL 能打開選單並移到各筆。選單 SHALL 浮在內容上方，MUST NOT 推動內容。

#### Scenario: 滑過
- **WHEN** 使用者把滑鼠停在切換按鈕上再移到選單
- **THEN** 選單展開，移動途中不收起；滑鼠離開兩者後收起

#### Scenario: 快速經過
- **WHEN** 滑鼠在 0.12 秒內經過切換按鈕
- **THEN** 選單不展開

#### Scenario: 固定展開
- **WHEN** 使用者按一下切換按鈕，再把滑鼠移走
- **THEN** 選單維持展開，按 Esc 後收起，焦點回到切換按鈕

#### Scenario: 選到一筆之後的焦點
- **WHEN** 使用者用鍵盤在選單裡選了一筆
- **THEN** 選單收起，焦點回到切換按鈕

#### Scenario: 開著時只剩一筆
- **WHEN** 選單展開中，其他 change 都被封存，只剩一筆
- **THEN** 選單收起，切換按鈕消失

### Requirement: 切換選單的內容
選單 SHALL 分為 `Active` 與 `Parked` 兩組，沒有項目的組不顯示。Active 依最近修改、Parked 依 park 時間，都是新的在前。每一筆 SHALL 有狀態圖示、名稱、進度數字與時間，第二行寫狀態與目前走到的分段；Parked 的第二行只寫分段。分段還不知道時 SHALL 省略。正在看的那一筆 SHALL 以選中的底色標示。按下一筆 SHALL 換過去並收起選單。

#### Scenario: 展開
- **WHEN** `add-report` 完成 22/37、走到「前端：提報」這一段，使用者展開選單
- **THEN** 該筆第一行為名稱、`22/37` 與時間，第二行為 `In progress` 與「前端：提報」

#### Scenario: 換到另一筆
- **WHEN** 使用者在 design 分頁展開選單，按下也有 design 的 `fix-login`
- **THEN** 主區換成 `fix-login` 的 design 並從最上面開始，選單收起

#### Scenario: 選單很長
- **WHEN** 項目多到超過主區的高度
- **THEN** 選單自己捲動，不超出主區

#### Scenario: 按下正在看的那一筆
- **WHEN** 使用者在選單按下正在看的那一筆，包含它正在 Park 或 Restore 的時候
- **THEN** 選單收起，內容與捲動位置不變

#### Scenario: 還沒讀過內容的 change
- **WHEN** 使用者展開選單，其中一筆進行中的 change 從沒讀過內容
- **THEN** 該筆先不寫分段，系統在背景讀取，讀到後補上

### Requirement: Park 與 Restore 的按鈕
標題列 SHALL 有一顆按鈕，進行中的 change 為 Park，Parked 為 Restore。選單裡的每一筆在滑鼠移上去或鍵盤聚焦時 SHALL 也出現同一顆按鈕，按下 MUST NOT 換到那一筆，也 MUST NOT 收起選單。搬移進行中，被搬移的那一筆 SHALL 顯示進行中的圖示。不能按的時候 SHALL 呈現停用的樣子並說明原因。

#### Scenario: 從選單 Park 另一筆
- **WHEN** 使用者看著 `add-report`，在選單裡按下 `fix-login` 的 Park
- **THEN** `fix-login` 移到選單的 Parked 組，主區仍是 `add-report`，選單維持展開

#### Scenario: 專案不能 Park
- **WHEN** 專案沒有 `.git` 目錄
- **THEN** 標題列與選單裡的 Park 都是停用的樣子，滑鼠停留時說明原因

#### Scenario: 用鍵盤在選單裡 Park
- **WHEN** 使用者的焦點在選單某一筆的 Park 上並按下
- **THEN** 該筆移到另一組，焦點仍在同一筆的按鈕上

#### Scenario: 滑過展開後按下
- **WHEN** 選單是滑過展開的，使用者按下某一筆的 Park 或 Restore 後移開滑鼠
- **THEN** 選單維持展開，之後照固定展開的方式收起

### Requirement: 沒有進行中的 change
沒有進行中的 change，也沒有打開 Parked 時，主區 SHALL 顯示 `No active changes` 與建立方式的說明，MUST NOT 顯示標題列。右側 SHALL 保留右欄，只放 Git 區那張卡片（見 `git-panel`），不受右欄收起的影響；專案不是 git repo 或沒有安裝 git 時 MUST NOT 顯示右欄。有 Parked 時 SHALL 在下方列出，每一筆可以打開，也可以直接 Restore，MUST NOT 自動打開。說明文字 MUST NOT 提到拖曳。

#### Scenario: 有 Parked
- **WHEN** 沒有進行中的 change，有 1 筆 Parked
- **THEN** 主區顯示 `No active changes`，下方的 Parked 列出那一筆的圖示、名稱、摘要、進度與時間

#### Scenario: 什麼都沒有
- **WHEN** 專案沒有任何進行中或 Parked 的 change
- **THEN** 內容區只有 `No active changes` 與說明，沒有 Parked 這個標題

#### Scenario: 從這裡 Restore
- **WHEN** 使用者在這個畫面按下某一筆的 Restore 且搬移完成
- **THEN** 主區打開剛才 Restore 的那一筆

#### Scenario: Restore 途中
- **WHEN** 使用者在這個畫面按下某一筆的 Restore，搬移還沒完成
- **THEN** 該筆留在原位並顯示進行中的圖示，搬完才打開

#### Scenario: 封存之後
- **WHEN** 使用者在 `feat/add-report` 封存並 commit 了唯一一筆 change
- **THEN** 內容區顯示 `No active changes`，右欄只有 Git 區，按鈕為 `Merge`

#### Scenario: 右欄原本是收起的
- **WHEN** 使用者收起右欄後，最後一筆進行中的 change 被封存
- **THEN** 右欄顯示 Git 區；之後打開一筆 change 時右欄恢復收起

#### Scenario: 專案沒有 git
- **WHEN** 沒有進行中的 change，專案不是 git repo
- **THEN** 主區沒有右欄

### Requirement: 右欄的狀態與更新時間
內容右側 SHALL 有一塊右欄，最上面為 `Status` 與 `Updated`。狀態 SHALL 為狀態圖示加文字：沒有任務為 `Planning`，還沒勾任何一項為 `Not started`，做到一半為 `In progress`，全部勾完為 `All tasks done`，Parked 為 `Parked`。Parked 的第二行 SHALL 改為 `Parked` 與 park 時間。時間格式依 `change-list`。右欄 MUST NOT 隨內文捲動。

#### Scenario: 做到一半
- **WHEN** 使用者打開 22/37 完成、今日 16:38 改過的 change
- **THEN** 右欄顯示扇形圖示與 `In progress`，`Updated` 為 `16:38`

#### Scenario: Parked
- **WHEN** 使用者打開 9 天前 park 的 change
- **THEN** 右欄的 `Status` 為灰色圖示與 `Parked`，下一行為 `Parked` 與 `9d ago`

#### Scenario: 勾選任務後
- **WHEN** 使用者勾完最後一項任務
- **THEN** 右欄的狀態變成 `All tasks done`，與切換按鈕、選單上的圖示一致

#### Scenario: 清單裡查不到
- **WHEN** openspec 無法執行使清單清空，而畫面上仍有正在看的內容
- **THEN** 右欄不顯示 `Status` 與 `Updated`，`Progress` 照常

### Requirement: 右欄的進度
右欄 SHALL 有 `Progress`，以 tasks 檔案的 `##` 標題為分段，標題開頭的編號省略，沒有任務的分段不計。SHALL 寫出目前在第幾段（`Section 8 of 11`），並以一條分成各段的橫條表示走到哪一段：做完的為綠色，目前這段不論完成多少都整格為黃色，後面的分段依完成比例填黃色，一項都沒做的只有未完成的底色。目前這段 SHALL 為第一個還沒做完的分段。MUST NOT 列出個別任務。沒有任務時 SHALL 只顯示 `No tasks yet`。

#### Scenario: 走到第 8 段
- **WHEN** tasks.md 有 11 段，前 7 段做完，第 8 段做了一部分
- **THEN** 顯示 `Section 8 of 11`，橫條前 7 格為綠色，第 8 格整格為黃色，後 3 格一項都沒做，只有未完成的底色

#### Scenario: 後面的分段先做了一部分
- **WHEN** 目前在第 2 段，第 3 段的 4 項任務已經做了 2 項
- **THEN** 橫條第 2 格整格為黃色，第 3 格的左半為黃色

#### Scenario: 全部做完
- **WHEN** 4 段都做完
- **THEN** `Progress` 旁不寫第幾段，橫條全部為綠色，下方只有一行 `All 4 sections done`，按下展開各段

#### Scenario: 沒有分段
- **WHEN** tasks.md 有任務但沒有任何 `##` 標題
- **THEN** 視為一段，名稱為 `Tasks`

#### Scenario: 勾選後立即更新
- **WHEN** 使用者在 tasks 分頁勾完目前這段的最後一項
- **THEN** 進度立即移到下一段，不等檔案寫完

#### Scenario: 標題的編號
- **WHEN** 分段標題為 `1. 後端`、`2.1. 前端`、`3) 測試`、`4、文件`
- **THEN** 顯示為 `後端`、`前端`、`測試`、`文件`；`2.1 標題` 與 `3 retries on failure` 照原文顯示

#### Scenario: 標題含 markdown 記號
- **WHEN** 分段標題為 ``更新 `src/**/*.ts` 的**檢查** ``
- **THEN** 顯示為 `更新 src/**/*.ts 的檢查`；去掉記號後沒有文字時顯示標題原文

#### Scenario: 第一個標題之前的任務
- **WHEN** tasks.md 在第一個 `##` 標題之前就有任務
- **THEN** 這些任務自成第一段，名稱為 `Tasks`

#### Scenario: 內容還沒讀到
- **WHEN** 還沒有內容可以顯示（正在讀取，或讀取失敗）
- **THEN** 右欄沒有 `Progress`，不寫 `No tasks yet`

### Requirement: 進度列出的分段
做完的分段 SHALL 收成一行 `7 sections done`，按下展開。下方 SHALL 列出目前這段與接下來的分段，合計最多 4 段，其餘以 `3 more sections` 收起，按下展開。目前這段 SHALL 以黃色圓圈與較粗的字標示。分段名稱 SHALL 照檔案原文（開頭的編號與 markdown 記號不顯示），放不下時換行。右欄高度不夠時 SHALL 只有這份清單自己捲動。

#### Scenario: 中間的分段
- **WHEN** 11 段中做完 3 段
- **THEN** 由上到下為 `3 sections done`、第 4 到第 7 段、`4 more sections`，第 4 段為黃色圓圈與粗體

#### Scenario: 換到另一筆
- **WHEN** 使用者展開做完的分段後，換到另一筆 change
- **THEN** 另一筆的分段為收起的狀態

#### Scenario: Restore 之後
- **WHEN** 使用者看著 Parked 並展開了分段，按下 Restore 且搬移完成
- **THEN** 分段維持展開

### Requirement: 收起右欄
標題列最右邊的按鈕 SHALL 收起或展開右欄。收起後內容區 SHALL 用滿寬度。這個選擇 SHALL 對所有 change 與專案生效，重開 App 後仍保留；無法保留時 SHALL 為展開。展開時按鈕 SHALL 為箭頭朝右的面板圖示；收起時 SHALL 改為箭頭朝左的圖示並加上 `Details` 文字，MUST NOT 以狀態顏色或強調色標示，唯一例外是 Git 失敗的紅點（見 `git-panel`）。

#### Scenario: 收起
- **WHEN** 使用者按下右欄的開關
- **THEN** 右欄消失，按鈕變成箭頭朝左的圖示加 `Details`，底色與旁邊的按鈕相同

#### Scenario: 重開 App
- **WHEN** 使用者收起右欄後關閉 App，再重新打開
- **THEN** 右欄仍是收起的，按鈕上看得到 `Details`

#### Scenario: 第一次使用
- **WHEN** 使用者第一次開啟 App
- **THEN** 右欄是展開的

### Requirement: 標題列放不下時
標題列放不下時，SHALL 依序：名稱省略中間並保留最後一段、滑鼠停留時顯示全名；分頁在自己的範圍內橫向捲動。視窗寬 960px 以下時，`Check all` 與收起時的 `Details` SHALL 只留圖示，仍提供說明文字。右邊的按鈕 MUST NOT 被擠出畫面。視窗寬 1180px 以下時右欄 SHALL 變窄。

#### Scenario: 名稱很長
- **WHEN** 使用者在 1280px 寬的視窗打開 `quarterly-summary-reports-stay-hidden-til-published`
- **THEN** 名稱維持一行，放不下時以 `-published` 結尾，四個分頁與右邊的按鈕都看得到

#### Scenario: 900px 寬
- **WHEN** 視窗寬 900px，使用者在 tasks 分頁且右欄已收起
- **THEN** `Check all` 與右欄的開關都只有圖示，沒有按鈕超出主區

### Requirement: Changes 頁的鍵盤操作
↑↓ SHALL 捲動內容，MUST NOT 換到另一筆。選單展開時 Esc SHALL 只收起選單。沒有進行中的 change 而打開著 Parked 時，Esc SHALL 回到「沒有進行中的 change」的畫面。其他情況 Esc MUST NOT 有作用。Settings 開啟或焦點在輸入框時，這些按鍵 MUST NOT 作用在 Changes 頁。

#### Scenario: 捲動
- **WHEN** 有兩筆進行中，使用者按 ↓
- **THEN** 內文往下捲，仍是同一筆

#### Scenario: Esc 不會離開
- **WHEN** 使用者看著一筆進行中的 change，選單沒有展開，按下 Esc
- **THEN** 畫面沒有變化

#### Scenario: 焦點不在內容上
- **WHEN** 焦點在側欄的專案上，使用者按 ↓
- **THEN** 內文往下捲；焦點在右欄能捲動的分段清單時則由清單自己捲動

### Requirement: 自動更新沒接上時的提醒
自動更新正常時，Changes 頁 MUST NOT 顯示 Refresh。檔案變動通知沒有接上時，標題列右邊 SHALL 顯示 `Not live` 與 Refresh，滑鼠停留時說明畫面不會自己更新。重新取得內容失敗而畫面仍是舊內容時，SHALL 在同一個位置顯示 `Not refreshed` 與 Refresh。按下 Refresh SHALL 重新取得所有 change 與正在看的內容，過程中內容不清空。

#### Scenario: 平常
- **WHEN** 檔案變動通知已接上
- **THEN** 標題列沒有 `Not live`，也沒有 Refresh

#### Scenario: 沒接上
- **WHEN** 檔案變動通知建立失敗
- **THEN** 標題列出現 `Not live` 與 Refresh

#### Scenario: 啟動途中
- **WHEN** App 剛啟動，檔案變動通知還在建立
- **THEN** 不顯示 `Not live`；確定建立失敗後才出現

#### Scenario: 沒有標題列時
- **WHEN** 畫面為 `No active changes` 而檔案變動通知沒有接上
- **THEN** `Not live` 與 Refresh 出現在內容區右上角，不蓋住右欄

#### Scenario: 切換專案
- **WHEN** 標題列有 `Not live`，使用者切換到另一個專案
- **THEN** 提醒消失，確認新專案也沒接上後才再出現

#### Scenario: 按下 Refresh 時已恢復
- **WHEN** 標題列有 `Not live`，自動更新其實已恢復，使用者按下 Refresh
- **THEN** 重新取得所有內容，`Not live` 與 Refresh 消失

#### Scenario: 其他畫面
- **WHEN** 還沒有專案，或第一次載入失敗
- **THEN** 不顯示 `Not live`

### Requirement: 切回視窗時重新讀取
使用者從別的視窗切回 specrun 時，系統 SHALL 重新讀取目前專案的進行中與 Parked change，以及正在看的內容；停在 Roadmap 頁時 SHALL 一併重新讀取規劃檔。讀取期間與完成後 SHALL 保留既有內容與捲動位置，失敗時 MUST NOT 顯示提示。短時間內連續切換 MUST NOT 重複讀取。

#### Scenario: 漏掉通知
- **WHEN** 檔案變動通知中途失效，外部工具改了正在看的 proposal，使用者切回 specrun
- **THEN** 內容更新成最新的，捲動位置不變

#### Scenario: 連續切換
- **WHEN** 使用者在 2 秒內來回切換視窗三次
- **THEN** 只重新讀取一次

#### Scenario: 第一次載入途中
- **WHEN** 第一次載入還沒完成，使用者切換視窗再回來
- **THEN** 不另外重讀，等第一次載入完成

### Requirement: 載入中與讀取失敗的位置
第一次載入期間，主區 SHALL 顯示佔位的文字行，MUST NOT 顯示 `No active changes`。openspec 無法執行的橫幅 SHALL 在主區最上方，已載入的內容留在它下面。專案不是 openspec 專案、第一次載入失敗、還沒有專案時，說明 SHALL 在主區中間，MUST NOT 顯示標題列與右欄。單筆內容讀取失敗時 SHALL 只有內容區顯示說明，標題列與切換按鈕照常可用。

#### Scenario: 載入中
- **WHEN** App 剛開啟，資料還沒回來
- **THEN** 主區為佔位的文字行，資料到達後換成內容

#### Scenario: 單筆讀取失敗
- **WHEN** 使用者換到 `fix-login` 而讀取失敗，沒有先前的內容
- **THEN** 內容區顯示可重試的說明，使用者仍可從切換按鈕換到另一筆

#### Scenario: openspec 無法執行且沒有打開任何一筆
- **WHEN** openspec 無法執行，主區沒有正在看的內容
- **THEN** 主區只有橫幅，不寫 `No active changes`，也不列出 Parked

#### Scenario: 看到一半變成不是 openspec 專案
- **WHEN** 使用者正在看一筆，專案的 `openspec/` 被移走，之後使用者重新載入清單（例如標題列有 `Not live` 時按下 Refresh），得知它已不是 openspec 專案
- **THEN** 主區只有說明，沒有標題列、內容與右欄

### Requirement: 提示不蓋住右欄
看得到右欄時（包含沒有進行中的 change、只放 Git 的右欄），提示（toast）SHALL 出現在內容區的底部中間，MUST NOT 蓋住右欄。沒有右欄、停在其他三頁或 Settings 開啟時，SHALL 依整個主區置中。

#### Scenario: 右欄展開
- **WHEN** 右欄展開中，使用者點內文的外部連結而開啟失敗
- **THEN** 提示出現在右欄左邊的內容區底部中間，右欄完整看得到

#### Scenario: 只放 Git 的右欄
- **WHEN** 沒有進行中的 change，右欄只放 Git 區，此時出現提示
- **THEN** 提示出現在右欄左邊的內容區底部中間
