# Spec Delta

## ADDED Requirements

### Requirement: 推上遠端後換走
App 讀到正在看的封存已經推上任何一條遠端分支時，主區 SHALL 換到進行中與還沒推的封存之中最近修改的一筆，從最上面開始；一筆都沒有時 SHALL 顯示 `No active changes`。專案沒有遠端時，封存並 commit 後 SHALL 同樣換走。在 App 或別的工具推送 SHALL 一樣處理。MUST NOT 要求它已經合併，也 MUST NOT 要求分支已經刪除。還不能確定推上去時 MUST NOT 換走。還沒封存的 change MUST NOT 因為推送而換走。

#### Scenario: 在 App 裡推送
- **WHEN** 使用者正在看還沒推的 `add-report`，另有 `fix-login` 進行中，按下 Git 區的 `Push` 且推送成功
- **THEN** 主區換成 `fix-login` 並從最上面開始，使用者不用再按任何東西

#### Scenario: 在別的工具推送
- **WHEN** 使用者正在看還沒推的 `add-report`，在終端機推送成功，再切回 App 視窗
- **THEN** 主區換成最近修改的那一筆

#### Scenario: 只推了開發分支
- **WHEN** 使用者正在看還沒推的 `add-report`，把 `feat/add-report` 推上遠端，還沒合併進 `dev`
- **THEN** 主區換成最近修改的那一筆，Git 區仍是 `feat/add-report`，`Merge` 照樣能按

#### Scenario: 分支還沒刪
- **WHEN** `feat/add-report` 合併進 `dev` 後沒有刪除，使用者推送 `dev`
- **THEN** 正在看的 `add-report` 照樣換走

#### Scenario: 還沒封存就推送
- **WHEN** 使用者正在看進行中的 `add-report`，把寫好的 proposal 或做到一半的程式碼 commit 並推上遠端
- **THEN** 主區仍是 `add-report`，捲動位置不變

#### Scenario: 推送失敗
- **WHEN** 使用者正在看還沒推的 `add-report`，按下 `Push` 而推送失敗
- **THEN** 主區仍是 `add-report`

#### Scenario: 讀不到 git
- **WHEN** 使用者在終端機推送後切回 App，這次 git 讀取失敗
- **THEN** 主區仍是 `add-report`，下一次讀到它已經推上去時才換走

#### Scenario: 下一筆的資料還在讀
- **WHEN** 正在看的 `add-report` 已推上去，另有一筆剛封存、還沒推，封存清單還沒讀回來
- **THEN** 主區先留在 `add-report`，讀完後直接換到最近修改的那一筆，中途不出現載入中的畫面或別筆。超過 3 秒時換到已經讀到的之中最近修改的一筆

#### Scenario: 等待時自己換走
- **WHEN** 正在看的 `add-report` 已推上去、還在等封存清單，使用者從選單換到 `fix-login`
- **THEN** 主區留在 `fix-login`，之後讀完也不再換

#### Scenario: 沒有遠端
- **WHEN** 專案沒有設定遠端，使用者正在看的 `add-report` 已封存，在終端機 commit 後切回 App
- **THEN** 主區換成最近修改的那一筆

### Requirement: 換走時的提示
因為推上遠端而換走時，SHALL 出現一則單純告知的提示，寫出換走的那一筆，例如 `add-report pushed`。專案沒有遠端時 SHALL 寫 `add-report committed`。名稱 MUST NOT 含日期前綴。一次換走 SHALL 只有一則提示。推送時不在 Changes 頁，或還在等封存清單時離開的，回來後 3 秒內讀到它已經推上去時 SHALL 直接顯示別筆，MUST NOT 出現提示。3 秒內沒讀到或讀不到 git 時先留在原本那一筆，之後換走 SHALL 照樣出現提示。

#### Scenario: 推送成功
- **WHEN** 使用者正在看的 `2026-12-26-add-report` 推上遠端，主區換成 `fix-login`
- **THEN** 內容區底部中間出現灰色資訊圖示的 `add-report pushed`，6 秒後消失

#### Scenario: 一次推好幾筆
- **WHEN** 有 3 筆還沒推的封存，使用者正在看其中的 `add-report`，一次推送成功
- **THEN** 只有一則 `add-report pushed`

#### Scenario: 沒有別筆可看
- **WHEN** 使用者正在看唯一一筆封存的 `add-report`，沒有進行中的 change，推送成功
- **THEN** 主區為 `No active changes`，提示照樣出現，不蓋住右欄

#### Scenario: 專案沒有遠端
- **WHEN** 專案沒有設定遠端，正在看的 `add-report` 封存並 commit 後換走
- **THEN** 提示為 `add-report committed`

#### Scenario: 人在別的頁面
- **WHEN** 使用者看著還沒推的 `add-report` 切到 Specs 頁，期間它被推上遠端，之後回到 Changes 頁
- **THEN** 主區為最近修改的那一筆，沒有提示

#### Scenario: 回來時讀得很慢
- **WHEN** 使用者從 Specs 頁回到 Changes 頁，等超過 3 秒而先留在 `add-report`，之後才讀到它已經推上去
- **THEN** 這時主區換到最近修改的那一筆，並出現 `add-report pushed`

#### Scenario: 回來時讀不到 git
- **WHEN** 使用者看著還沒推的 `add-report` 切到 Specs 頁，期間它被推上遠端，回到 Changes 頁時 git 讀取失敗，下一次才讀到
- **THEN** 主區先留在 `add-report`，讀到時換到最近修改的那一筆，並出現 `add-report pushed`

#### Scenario: 等待時離開 Changes 頁
- **WHEN** 正在看的 `add-report` 已推上去、還在等封存清單，使用者切到 Specs 頁再回來
- **THEN** 主區換到最近修改的那一筆，沒有提示

## MODIFIED Requirements

### Requirement: 正在看的那一筆不會自己換掉
其他 change 新增、修改、封存或順序改變時，系統 MUST NOT 換掉正在看的那一筆，只更新切換按鈕與選單。正在看的那一筆自己推上遠端時，依「推上遠端後換走」。畫面停在「沒有進行中的 change」時出現第一筆進行中的 change 或還沒推的封存，SHALL 自動打開它。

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

#### Scenario: 別的 change 被封存
- **WHEN** 使用者看著 `fix-login`，外部工具封存了 `add-report`
- **THEN** 主區仍是 `fix-login`，切換選單把 `add-report` 移到 `Archived, not committed`

#### Scenario: 正在看的被推上去
- **WHEN** 使用者正在看還沒推的 `add-report`，另有 `fix-login` 進行中，按下 Git 區的 `Push` 且推送成功
- **THEN** 主區換成 `fix-login`，並出現 `add-report pushed` 的提示

#### Scenario: 別的封存被推上去
- **WHEN** 使用者看著進行中的 `fix-login`，還沒推的 `add-report` 被推上遠端
- **THEN** 主區仍是 `fix-login`，捲動位置不變，切換選單不再列出 `add-report`，不出現提示

### Requirement: 正在看的那一筆離開進行中之後
正在看的那一筆被封存之後，主區 SHALL 留在同一筆，分頁與捲動位置不變，名稱旁標示 `Archived`。判斷出它是被封存之前 MUST NOT 先換到別筆。封存、commit、推送在 App 讀到之前已經全部做完時，SHALL 依「推上遠端後換走」。專案用不了 git 時 SHALL 照刪除處理。

正在看的那一筆被刪除或 Park 之後，主區 SHALL 換到進行中與還沒推的封存之中最近修改的一筆；一筆都沒有時 SHALL 顯示「沒有進行中的 change」。封存的資料夾消失時（例如切到沒有它的分支），SHALL 照刪除處理；被搬回進行中時 SHALL 留在同一筆，變成可以勾選任務。正在看的 Parked 被 Restore 之後 SHALL 留在同一筆，變成可以勾選任務。搬移還沒完成時 SHALL 停在原本那一筆，搬移失敗時 MUST NOT 換掉。

#### Scenario: 封存
- **WHEN** 使用者看著 `add-report`，外部工具封存了它，另有 `fix-login` 進行中
- **THEN** 主區仍是 `add-report`，分頁與捲動位置不變，名稱旁標示 `Archived`，Park 按鈕消失，中途沒有出現 `fix-login`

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

#### Scenario: 一口氣做完
- **WHEN** 使用者看著 `add-report`，另有 `fix-login` 進行中、沒有其他還沒推的封存，Claude Code 在旁邊的視窗把 `add-report` 封存、commit、合併並推送，使用者切回 App
- **THEN** 主區換成 `fix-login`，出現 `add-report pushed` 的提示，中途沒有出現 `Archived` 的標示

#### Scenario: 一口氣做完，另有還沒推的封存
- **WHEN** 使用者看著 `add-report`，另有一筆還沒推的封存、封存清單還沒讀回來，`add-report` 封存、commit、推送全部做完，使用者切回 App
- **THEN** 主區先留在 `add-report`，名稱旁標示 `Archived`；清單讀完或等滿 3 秒後換到最近修改的那一筆，並出現 `add-report pushed`

#### Scenario: 刪除
- **WHEN** 使用者看著 `add-report`，外部工具刪掉它的資料夾，另有 `fix-login` 進行中
- **THEN** 主區換成 `fix-login`，不出現錯誤

#### Scenario: 刪掉的 change 跟以前的封存同名
- **WHEN** 封存裡早就有另一筆同名的 `add-report`，使用者正在看的進行中 `add-report` 被刪掉
- **THEN** 照刪除處理，不打開以前封存的那一筆

#### Scenario: 切到別的分支
- **WHEN** 使用者看著還沒推的 `add-report`，在終端機切到沒有它的分支，那條分支上 `add-report` 還在進行中
- **THEN** 主區仍是 `add-report`，變回進行中，任務可以勾選

#### Scenario: 刪除前再確認一次
- **WHEN** 使用者看著 `add-report`，它從進行中消失，git 裡也看不到它的封存
- **THEN** 主區停在原本那一筆約 1.5 秒，再讀一次 git 仍沒有才照刪除處理

#### Scenario: 一直判斷不出來
- **WHEN** 使用者看著的 `add-report` 從進行中消失，而 git 讀取失敗
- **THEN** 主區停在原本那一筆，直到 git 讀取成功，沒有時間上限；超過 0.3 秒後任務不能勾選，Park 為停用的樣子並說明原因 `This change is no longer in openspec/changes`

#### Scenario: 判斷期間的切換選單
- **WHEN** 使用者看著的 `add-report` 剛從進行中消失、還沒判斷出是不是封存，另有 `fix-login` 進行中
- **THEN** 切換按鈕寫著 `1 active`，展開的選單不收起；選單裡暫時沒有 `add-report`

#### Scenario: openspec 太舊時被封存
- **WHEN** openspec 低於 1.14，使用者看著的 `add-report` 被封存
- **THEN** 主區先停在原本那一筆，確認版本太舊後照刪除處理

#### Scenario: 替補的不是同名的舊封存
- **WHEN** 使用者看著的 `add-report` 被刪除，另有一筆同名、還沒推的舊封存是最近修改的
- **THEN** 主區換到其他 change 之中最近修改的一筆，不打開那筆舊封存

### Requirement: 名稱旁的切換按鈕
進行中、封存與 Parked 合計 2 筆以上時，名稱旁 SHALL 有切換按鈕；只有 1 筆時 MUST NOT 出現。進行中有 2 筆以上時，按鈕 SHALL 顯示各筆的狀態圖示（最多 5 個）與進行中的筆數。其他情況 SHALL 以文字寫出一組的筆數，由上往下取第一個符合的：

| 情況 | 文字 |
|---|---|
| 有 1 筆進行中，正在看的不是它 | `1 active` |
| 除了正在看的，還有封存的 | 封存的總筆數，例如 `3 archived` |
| 其他 | Parked 的總筆數，例如 `2 parked` |

正在看的是 Parked 或封存的 change 時，名稱旁 SHALL 標示 `Parked` 或 `Archived`。標示 SHALL 為灰字，MUST NOT 有底色與外框；切換按鈕 SHALL 有比周圍亮的底色與外框。兩者相距 SHALL 為 8px。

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

#### Scenario: 看著封存的，另有一筆進行中
- **WHEN** 有 1 筆還沒推的封存與 1 筆進行中，使用者看著封存的那一筆
- **THEN** 名稱旁依序為灰字 `Archived` 與按鈕 `1 active`，只有後者看起來是按鈕

#### Scenario: 看著唯一一筆進行中的
- **WHEN** 有 1 筆進行中、3 筆還沒推的封存與 2 筆 Parked，使用者看著進行中的那一筆
- **THEN** 按鈕寫著 `3 archived`

#### Scenario: 只有封存的
- **WHEN** 沒有進行中的 change，有 3 筆還沒推的封存，使用者看著其中一筆
- **THEN** 按鈕寫著 `3 archived`

#### Scenario: 只有一筆封存的
- **WHEN** 專案只有 1 筆還沒推的封存，沒有進行中與 Parked
- **THEN** 名稱旁只有灰字 `Archived`，沒有切換按鈕

#### Scenario: 看著封存的，另有好幾筆進行中
- **WHEN** 有 3 筆進行中與 1 筆還沒推的封存，使用者看著封存的那一筆
- **THEN** 名稱左邊有它自己的狀態圖示，按鈕顯示 3 個進行中的圖示與 `3`

#### Scenario: 正在看的已經推上去
- **WHEN** 正在看的 `add-report` 已經推上遠端，另有 2 筆還沒推的封存、沒有進行中的 change，封存清單還在讀，主區還沒換走
- **THEN** 按鈕寫著 `3 archived`，包含正在看的那一筆；換走後寫著 `2 archived`

### Requirement: 切換選單的內容
選單 SHALL 依序分為 `Active`、`Archived, not committed`、`Archived, not pushed`、`Parked`，沒有項目的組不顯示。Active 與封存的各組依最近修改、Parked 依 park 時間，都是新的在前。封存清單還沒列出正在看的那一筆時，它 SHALL 排在那一組的最上面。每一筆 SHALL 有狀態圖示、名稱、進度數字與時間，第二行寫狀態與目前走到的分段；Parked 的第二行只寫分段。封存的 change 沒有第二行。分段還不知道時 SHALL 省略。正在看的那一筆 SHALL 以選中的底色標示。按下一筆 SHALL 換過去並收起選單。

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

#### Scenario: 四組都有
- **WHEN** 有 1 筆進行中、1 筆封存後還沒 commit、2 筆 commit 後還沒推、1 筆 Parked，使用者展開選單
- **THEN** 由上到下為 `Active` 1 筆、`Archived, not committed` 1 筆、`Archived, not pushed` 2 筆、`Parked` 1 筆

#### Scenario: 換走已經推上去的
- **WHEN** 使用者正在看的 `add-report` 推上遠端，主區換成 `fix-login`，使用者再展開選單
- **THEN** 選單裡沒有 `add-report`

#### Scenario: 封存的進度數字
- **WHEN** 選單裡有一筆 8/8 與一筆 7/8 的封存
- **THEN** `8/8` 為綠色，與做完的進行中 change 相同；`7/8` 為灰色

#### Scenario: 封存清單還沒讀回來
- **WHEN** 正在看的 `add-report` 剛被封存，git 已讀到、封存清單還沒讀回來
- **THEN** 它依 git 的狀態列在 `Archived, not committed` 或 `Archived, not pushed`，排在那一組的最上面

#### Scenario: 之後讀不到 git
- **WHEN** 正在看的 `add-report` 列在 `Archived, not pushed`，之後 git 讀取失敗
- **THEN** 它仍列在 `Archived, not pushed`

#### Scenario: 讀不到修改時間
- **WHEN** 封存的 change 讀不到最後修改時間
- **THEN** 時間寫 `time unknown`，排在同一組的最後

### Requirement: 沒有進行中的 change
沒有進行中的 change、沒有還沒推的封存，也沒有打開任何一筆時，主區 SHALL 顯示 `No active changes` 與建立方式的說明，MUST NOT 顯示標題列。右側 SHALL 保留右欄，只放 Git 區那張卡片（見 `git-panel`），不受右欄收起的影響；專案不是 git repo 或沒有安裝 git 時 MUST NOT 顯示右欄。有 Parked 時 SHALL 在下方列出，每一筆可以打開，也可以直接 Restore，MUST NOT 自動打開。說明文字 MUST NOT 提到拖曳。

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
- **WHEN** 使用者在 `feat/add-report` 封存並 commit 了唯一一筆 change，還沒推
- **THEN** 內容區仍是那一筆 change，右欄有它的狀態與 Git 區，Git 區的按鈕為 `Merge`

#### Scenario: 右欄原本是收起的
- **WHEN** 使用者收起右欄後，把最後一筆進行中的 change Park，也沒有還沒推的封存
- **THEN** 右欄顯示 Git 區；之後打開一筆 change 時右欄恢復收起

#### Scenario: 專案沒有 git
- **WHEN** 沒有進行中的 change，專案不是 git repo
- **THEN** 主區沒有右欄

#### Scenario: 推完之後
- **WHEN** 使用者正在看唯一一筆封存的 change，沒有進行中的，按下 Git 區的 `Push` 且推送成功
- **THEN** 內容區換成 `No active changes`，右欄只有 Git 區

### Requirement: 還沒推的封存留在 Changes 頁
封存的 change 在 git 裡還沒收尾時 SHALL 留在 Changes 頁，以下稱「還沒推的封存」。它是 `openspec/changes/archive/` 底下符合任一條件的資料夾：

- 還沒 commit：目前的 commit 裡沒有這個資料夾。
- 還沒推：已經 commit，但電腦上記錄的所有遠端分支都沒有它。專案沒有設定遠端時 MUST NOT 套用這一條。

側欄 Changes 的數量 MUST NOT 把它算進去。Archived 頁 SHALL 照常列出它。

#### Scenario: 剛封存
- **WHEN** `add-report` 封存後，資料夾還沒 commit
- **THEN** `add-report` 留在 Changes 頁，切換選單把它列在 `Archived, not committed`

#### Scenario: commit 之後
- **WHEN** 使用者在終端機把封存的 `add-report` commit，還沒推
- **THEN** 它仍留在 Changes 頁，改列在 `Archived, not pushed`

#### Scenario: 合併之後
- **WHEN** `feat/add-report` 合併進 `dev` 並刪除分支，`dev` 還沒推
- **THEN** `add-report` 仍留在 Changes 頁

#### Scenario: 推送之後
- **WHEN** 使用者把 `dev` 推上 `origin`
- **THEN** `add-report` 從 Changes 頁消失，Archived 頁仍列出它

#### Scenario: 推了開發分支
- **WHEN** `add-report` 的 commit 隨 `feat/add-report` 推上遠端，還沒合併進 `dev`
- **THEN** 視為已經推上遠端

#### Scenario: 專案沒有遠端
- **WHEN** 專案沒有設定遠端，封存的 `add-report` 已經 commit
- **THEN** 它不再是還沒推的封存

#### Scenario: 累積好幾筆
- **WHEN** 使用者封存並 commit 了 3 筆，都還沒推
- **THEN** 3 筆都留在 Changes 頁；一次推送後同時消失，包含正在看的那一筆

#### Scenario: 封存的資料夾已經搬走
- **WHEN** `add-report` 的封存已經 commit、還沒推，使用者把資料夾從 `archive/` 搬走或刪掉，這個變動還沒 commit
- **THEN** 它不再是還沒推的封存

#### Scenario: 搬回來之後又封存一次
- **WHEN** `add-report` 封存並推送後，使用者搬回進行中並推送，同一天再以同名資料夾封存並 commit
- **THEN** 它是還沒推的封存，直到有一條遠端分支有這個資料夾
