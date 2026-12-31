# changes-page Specification

## Purpose

Changes 頁直接顯示一筆 change 的內容，不必先從清單點開。規範一進來打開哪一筆、標題列與切換選單、右欄的狀態與進度、沒有進行中的 change 時的畫面，以及內容怎麼保持最新。

## Requirements

### Requirement: 一進來就打開一筆
有進行中的 change 或還沒推的封存時，Changes 頁 SHALL 直接顯示其中一筆的內容，MUST NOT 先顯示清單。App 啟動與切換專案後 SHALL 打開兩者之中最近修改的那一筆；時間相同時以進行中的優先。封存本身不算修改。MUST NOT 先打開一筆，再因為晚讀到還沒推的封存而換掉；等超過 3 秒時 SHALL 先打開進行中的，之後不再換。從別頁回來時 SHALL 打開離開前的那一筆，分頁與捲動位置維持不變。從別頁的連結跳轉過來時 SHALL 打開連結指的那一筆。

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
- **WHEN** 使用者看著 `add-report` 時切到 Specs 頁，期間 `add-report` 被封存、還沒推，之後回到 Changes 頁
- **THEN** 主區仍是 `add-report`，名稱旁標示 `Archived`，不出現錯誤

#### Scenario: 離開期間推上去了
- **WHEN** 使用者看著還沒推的 `add-report` 時切到 Specs 頁，期間它被推上遠端，之後回到 Changes 頁
- **THEN** 主區顯示最近修改的那一筆，沒有時顯示 `No active changes`

#### Scenario: 封存後開始做下一筆
- **WHEN** `add-report` 封存後還沒推，使用者接著修改了 `fix-login`，再重開 App
- **THEN** 主區顯示 `fix-login`，切換選單列出 `add-report`

#### Scenario: 封存後就重開 App
- **WHEN** `add-report` 是最後修改的 change，封存後還沒推，使用者重開 App
- **THEN** 主區顯示 `add-report`

#### Scenario: 只剩還沒推的封存
- **WHEN** 專案沒有進行中的 change，有 1 筆還沒推的封存與 2 筆 Parked，使用者開啟 App
- **THEN** 主區顯示那一筆封存，不是 `No active changes`

#### Scenario: 只剩封存而且讀得很慢
- **WHEN** 專案沒有進行中的 change、有 1 筆還沒推的封存，使用者開啟 App，超過 3 秒還沒讀到它
- **THEN** 先顯示 `No active changes`，讀到之後自動打開那一筆

#### Scenario: 切回來時先確認推了沒
- **WHEN** 使用者看著還沒推的 `add-report` 切到 Specs 頁，再回到 Changes 頁
- **THEN** 讀完 git 之前主區為載入中的畫面，不先畫出內容；還沒推就回到同一筆、同一個分頁與捲動位置。等超過 3 秒或讀取失敗時留在 `add-report`

#### Scenario: 切回來時換成別筆
- **WHEN** 使用者看著 `add-report` 捲到一半後離開，回到 Changes 頁時主區換成 `fix-login`
- **THEN** `fix-login` 從最上面開始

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

名稱本來就以日期開頭的 change，openspec 封存時不會再加一次日期，封存資料夾與 change 同名。這種資料夾 SHALL 同樣認作它的封存，本文件裡的「封存」與「同名的封存」都包含它；封存後畫面上的名稱去掉日期，搬回進行中後 SHALL 恢復完整名稱。

封存的資料夾被搬回進行中時，SHALL 先認與封存資料夾同名的 change，沒有才認去掉日期後同名的。一般的封存沒有去掉日期就搬回時，同樣 SHALL 留在同一筆，名稱為搬回後的資料夾名稱。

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

#### Scenario: 名稱以日期開頭的 change 被封存
- **WHEN** 使用者看著 `2026-05-28-typhoon-layer`，外部工具封存了它，另有 `fix-login` 進行中
- **THEN** 主區仍是同一筆，分頁與捲動位置不變，名稱變成 `typhoon-layer`，旁邊標示 `Archived`，中途沒有出現 `fix-login`

#### Scenario: 名稱以日期開頭的 change 搬回進行中
- **WHEN** 使用者看著還沒推的封存 `typhoon-layer`，它的資料夾 `2026-05-28-typhoon-layer` 被搬回進行中
- **THEN** 主區仍是同一筆，名稱變回 `2026-05-28-typhoon-layer`，任務可以勾選

#### Scenario: 連結指的 change 剛被封存
- **WHEN** 使用者點 Roadmap 裡指向 `2026-05-28-typhoon-layer` 的連結，它剛被封存、還沒推
- **THEN** Changes 頁打開那一筆封存，不出現找不到的提示

### Requirement: 標題列
主區最上面 SHALL 為一排，MUST NOT 隨內容捲動。左邊由左到右為名稱、切換按鈕、分頁；右邊為批次勾選（有的時候）、複製名稱、Park 或 Restore（封存的沒有）、右欄的開關。MUST NOT 顯示頁名。內容區 MUST NOT 在內文上方重複名稱。分頁依 `artifact-view` 列出，包含 `specs`。

#### Scenario: 打開一筆
- **WHEN** 使用者打開有 proposal、design、specs、tasks 的 `add-report`
- **THEN** 最上面一排左起為 `add-report` 與四個分頁，右邊為複製、Park、右欄的開關三顆圓形按鈕；內容區第一行就是內文

#### Scenario: 往下捲
- **WHEN** 使用者把內文往下捲
- **THEN** 標題列留在原位，內文在它下方捲動

#### Scenario: 沒有進行中的 change 時打開 Parked
- **WHEN** 沒有進行中的 change，也沒有還沒推的封存，使用者打開一筆 Parked
- **THEN** 名稱左邊多一顆關閉鈕，按下回到「沒有進行中的 change」的畫面

#### Scenario: 打開還沒推的封存
- **WHEN** 使用者打開還沒推的 `add-report`
- **THEN** 名稱左邊沒有關閉鈕，右邊為複製與右欄的開關兩顆按鈕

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
- **WHEN** 選單展開中，其他 change 都被刪除，只剩一筆
- **THEN** 選單收起，切換按鈕消失

### Requirement: 切換選單的內容
選單 SHALL 依序分為 `Active`、`Archived, not committed`、`Archived, not pushed`、`Parked`，沒有項目的組不顯示。Active 與封存的各組依最近修改、Parked 依 park 時間，都是新的在前。封存清單還沒列出正在看的那一筆時，它 SHALL 排在那一組的最上面。每一筆 SHALL 有狀態圖示、名稱、進度數字與時間，第二行寫狀態與目前走到的分段；Parked 的第二行只寫分段。封存的 change 沒有第二行。分段還不知道時 SHALL 省略。還沒勾任何一項時 MUST NOT 寫分段，Parked 這時 SHALL 沒有第二行。正在看的那一筆 SHALL 以選中的底色標示。按下一筆 SHALL 換過去並收起選單。

#### Scenario: 展開
- **WHEN** `add-report` 完成 22/37、走到「前端：提報」這一段，使用者展開選單
- **THEN** 該筆第一行為名稱、`22/37` 與時間，第二行為 `In progress` 與「前端：提報」

#### Scenario: 還沒勾任何一項
- **WHEN** 進行中的 `fix-login` 為 0/8，Parked 的 `add-search` 為 0/5，使用者展開選單
- **THEN** `fix-login` 的第二行只有 `Not started`，`add-search` 只有一行，兩筆都不寫分段名稱

#### Scenario: 做到一半的 Parked
- **WHEN** Parked 的 `add-search` 為 2/5、走到「後端」這一段，使用者展開選單
- **THEN** 它的第二行為「後端」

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

### Requirement: Park 與 Restore 的按鈕
標題列 SHALL 有一顆按鈕，進行中的 change 為 Park，Parked 為 Restore；封存的 change MUST NOT 有，選單裡也沒有。選單裡的每一筆在滑鼠移上去或鍵盤聚焦時 SHALL 也出現同一顆按鈕，按下 MUST NOT 換到那一筆，也 MUST NOT 收起選單。搬移進行中，被搬移的那一筆 SHALL 顯示進行中的圖示。不能按的時候 SHALL 呈現停用的樣子並說明原因。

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

#### Scenario: 封存的 change
- **WHEN** 使用者看著還沒推的封存，並展開切換選單
- **THEN** 標題列與選單裡的那一筆都沒有 Park 或 Restore

### Requirement: 沒有進行中的 change
沒有進行中的 change、沒有還沒推的封存，也沒有打開任何一筆時，主區 SHALL 顯示 `No active changes` 與建立方式的說明，MUST NOT 顯示標題列。MUST NOT 有右欄。Git 區那張卡片（見 `git-panel`）SHALL 在說明的正下方，跟標題、說明左右置中排成一組，標題上方 MUST NOT 有圖示，不受右欄收起的影響。卡片變高或變矮時，標題與說明 MUST NOT 移動。專案不是 git repo 或沒有安裝 git 時 MUST NOT 有卡片，標題上方 SHALL 有收件匣圖示，整組在主區中間。有 Parked 時 SHALL 在最下方列出，每一筆可以打開，也可以直接 Restore，MUST NOT 自動打開。放不下時 SHALL 整組一起捲動。說明文字 MUST NOT 提到拖曳。

#### Scenario: 有 Parked
- **WHEN** 沒有進行中的 change，有 1 筆 Parked
- **THEN** 主區由上到下為 `No active changes` 與說明、Git 區的卡片、Parked；Parked 列出那一筆的圖示、名稱、摘要、進度與時間

#### Scenario: 什麼都沒有
- **WHEN** 專案沒有任何進行中或 Parked 的 change
- **THEN** 主區只有 `No active changes`、說明與 Git 區的卡片，沒有 Parked 這個標題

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
- **THEN** Git 區的卡片出現在中間；之後打開一筆 change 時沒有右欄，維持收起

#### Scenario: 專案沒有 git
- **WHEN** 沒有進行中的 change，專案不是 git repo
- **THEN** 主區只有收件匣圖示、`No active changes` 與說明，沒有卡片也沒有右欄

#### Scenario: 推完之後
- **WHEN** 使用者正在看唯一一筆封存的 change，沒有進行中的，按下 Git 區的 `Push` 且推送成功
- **THEN** 主區換成 `No active changes`，Git 區的卡片從右欄換到中間，焦點留在 Git 區

#### Scenario: 卡片變高
- **WHEN** 使用者在這個畫面推送失敗，卡片多出失敗的訊息
- **THEN** 標題、說明與卡片的上緣都停在原位，卡片往下變高，Parked 跟著往下移

#### Scenario: 彈窗開著時換位置
- **WHEN** 使用者在這個畫面打開 commit 的彈窗並改了訊息，右欄沒有收起，這時外部工具建立了一筆 change
- **THEN** 主區打開那一筆，卡片換到右欄，彈窗仍開著，改過的訊息還在

#### Scenario: 還沒讀到 git
- **WHEN** 等超過 3 秒還沒讀到 git，主區先顯示 `No active changes`
- **THEN** 卡片在中間，寫 `Loading…`；讀到之後換成內容，標題不移動

#### Scenario: git 讀取失敗
- **WHEN** 沒有進行中的 change，專案是 git repo，讀取 git 失敗
- **THEN** 卡片留在中間，寫出讀取失敗的訊息

#### Scenario: 放不下
- **WHEN** 有 8 筆 Parked，視窗放不下全部
- **THEN** 標題、說明、卡片與 Parked 一起捲動，捲到底看得到最後一筆

#### Scenario: 捲到底之後離開再回來
- **WHEN** 使用者在這個畫面捲到底，打開一筆 Parked，再按 Esc 回來
- **THEN** 畫面從最上面開始，看得到標題

### Requirement: 右欄的狀態與更新時間
內容右側 SHALL 有一塊右欄，最上面為 `Status` 與 `Updated`。狀態 SHALL 為狀態圖示加文字：沒有任務為 `Planning`，還沒勾任何一項為 `Not started`，做到一半為 `In progress`，全部勾完為 `All tasks done`，Parked 為 `Parked`，封存的為 `Archived`。封存的 change 不論任務有沒有做完，文字都 SHALL 為 `Archived`，由圖示表示進度；`Updated` 為封存前最後修改的時間。Parked 的第二行 SHALL 改為 `Parked` 與 park 時間。時間格式依 `change-list`。右欄 MUST NOT 隨內文捲動。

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

#### Scenario: 還沒推的封存
- **WHEN** 使用者打開 37/37 完成、還沒推的封存
- **THEN** `Status` 為綠色打勾與 `Archived`，下一行為 `Updated` 與時間

#### Scenario: 沒做完就封存
- **WHEN** 使用者打開 32/33 完成、還沒推的封存
- **THEN** `Status` 為橘色扇形圖示與 `Archived`，`Progress` 照實際進度顯示

### Requirement: 右欄的進度
右欄 SHALL 有 `Progress`，以 tasks 檔案的 `##` 標題為分段，標題開頭的編號省略，沒有任務的分段不計。SHALL 寫出目前在第幾段（`Section 8 of 11`），並以一條分成各段的橫條表示走到哪一段：做完的為綠色，目前這段不論完成多少都整格為黃色，後面的分段依完成比例填黃色，一項都沒做的只有未完成的底色。勾了任何一項之後，目前這段 SHALL 為第一個還沒做完的分段。還沒勾任何一項時 SHALL 沒有目前這段：橫條每一格都只有未完成的底色，旁邊只寫共有幾段（`3 sections`）。進行中、Parked 與封存的 change 都 SHALL 照這個規則。MUST NOT 列出個別任務。沒有任務時 SHALL 只顯示 `No tasks yet`。

#### Scenario: 還沒勾任何一項
- **WHEN** 使用者打開 0/8、共 3 段的 change
- **THEN** `Status` 為 `Not started`，`Progress` 旁寫 `3 sections`，橫條 3 格都只有未完成的底色，沒有黃色

#### Scenario: 還沒勾任何一項，只有一段
- **WHEN** 使用者打開 0/4、只有 1 段的 change
- **THEN** `Progress` 旁寫 `1 section`

#### Scenario: 還沒勾任何一項的 Parked 與封存
- **WHEN** 使用者打開 0/8、共 3 段的 Parked，或同樣進度、還沒推的封存
- **THEN** `Progress` 旁寫 `3 sections`，橫條 3 格都只有未完成的底色

#### Scenario: 勾了第一項
- **WHEN** 共 3 段、還沒勾任何一項，使用者勾了第 1 段 3 項中的 1 項
- **THEN** 橫條第 1 格整格變黃，旁邊改寫 `Section 1 of 3`

#### Scenario: 一次勾完第 1 段
- **WHEN** 共 3 段、還沒勾任何一項，外部工具一次勾完第 1 段
- **THEN** 橫條第 1 格為綠色、第 2 格整格為黃色，旁邊寫 `Section 2 of 3`

#### Scenario: 先勾了後面的分段
- **WHEN** 共 3 段、還沒勾任何一項，外部工具勾了第 3 段的其中一項
- **THEN** 目前這段為第 1 段，旁邊寫 `Section 1 of 3`

#### Scenario: 取消唯一勾選的一項
- **WHEN** 共 3 段、只勾了 1 項，使用者取消那一項
- **THEN** 橫條回到每一格都只有未完成的底色，旁邊寫 `3 sections`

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
做完的分段 SHALL 收成一行 `7 sections done`，按下展開。下方 SHALL 列出目前這段與接下來的每一段，MUST NOT 收起其中任何一段。目前這段 SHALL 以黃色圓圈與較粗的字標示。還沒勾任何一項時 SHALL 從第 1 段列起，每一段都 SHALL 為灰色圓圈與一般字重。分段名稱 SHALL 照檔案原文（開頭的編號與 markdown 記號不顯示），放不下時換行。右欄高度不夠時 SHALL 只有這份清單自己捲動，MUST NOT 顯示捲軸。清單下方還有內容時，清單最底下 SHALL 逐漸淡出，樣子與左側的專案清單相同；捲到底時 MUST NOT 淡出，下方剩 1px 以內時 SHALL 視為捲到底。清單放不下時 SHALL 可以用鍵盤移到清單上捲動；內容只比清單高出 1px 以內時 SHALL 視為放得下。換到另一筆時，清單 SHALL 回到最上面。

#### Scenario: 中間的分段
- **WHEN** 11 段中做完 3 段
- **THEN** 由上到下為 `3 sections done`、第 4 到第 11 段，第 4 段為黃色圓圈與粗體

#### Scenario: 還沒勾任何一項
- **WHEN** 使用者打開共 6 段、還沒勾任何一項的 change
- **THEN** 由上到下為第 1 到第 6 段，6 段都是灰色圓圈與一般字重，沒有做完的那一行

#### Scenario: 清單放不下
- **WHEN** 視窗矮到清單放不下所有分段，使用者往下捲到最後一段
- **THEN** 捲動前清單最底下逐漸淡出；捲到底後最後一段是完整的亮度

#### Scenario: 清單放得下
- **WHEN** 所有分段都看得到
- **THEN** 清單沒有任何地方淡出

#### Scenario: 展開後放不下
- **WHEN** 清單原本放得下，使用者展開做完的分段後變成放不下
- **THEN** 下方還有內容時，清單最底下立即開始淡出；收起後不再淡出

#### Scenario: 用鍵盤捲動
- **WHEN** 清單放不下，使用者用 Tab 移到清單上，按 ↓
- **THEN** 清單往下捲，內文不動

#### Scenario: 換到另一筆
- **WHEN** 使用者展開做完的分段並把清單往下捲，再換到另一筆 change
- **THEN** 另一筆的分段為收起的狀態，清單在最上面

#### Scenario: Restore 之後
- **WHEN** 使用者看著 Parked 並展開了分段，按下 Restore 且搬移完成
- **THEN** 分段維持展開

### Requirement: 收起右欄
標題列最右邊的按鈕 SHALL 收起或展開右欄。收起後內容區 SHALL 用滿寬度。這個選擇 SHALL 對所有 change 與專案生效，重開 App 後仍保留；無法保留時 SHALL 為展開。展開時按鈕 SHALL 為箭頭朝右的面板圖示；收起時 SHALL 改為箭頭朝左的圖示。兩種狀態 SHALL 只差圖示，MUST NOT 顯示文字，大小與底色 SHALL 跟旁邊的按鈕相同。MUST NOT 以狀態顏色或強調色標示，唯一例外是 Git 失敗的紅點（見 `git-panel`）。

#### Scenario: 收起
- **WHEN** 使用者按下右欄的開關
- **THEN** 右欄消失，按鈕只換成箭頭朝左的圖示，大小與底色仍與旁邊的按鈕相同

#### Scenario: 重開 App
- **WHEN** 使用者收起右欄後關閉 App，再重新打開
- **THEN** 右欄仍是收起的，按鈕為箭頭朝左的圖示

#### Scenario: 第一次使用
- **WHEN** 使用者第一次開啟 App
- **THEN** 右欄是展開的

### Requirement: 標題列放不下時
標題列放不下時，SHALL 依序：名稱省略中間並保留最後一段、滑鼠停留時顯示全名；分頁在自己的範圍內橫向捲動。視窗寬 960px 以下時，`Check all` SHALL 只留圖示，仍提供說明文字。右邊的按鈕 MUST NOT 被擠出畫面。視窗寬 1180px 以下時右欄 SHALL 變窄。

#### Scenario: 名稱很長
- **WHEN** 使用者在 1280px 寬的視窗打開 `quarterly-summary-reports-stay-hidden-til-published`
- **THEN** 名稱維持一行，放不下時以 `-published` 結尾，四個分頁與右邊的按鈕都看得到

#### Scenario: 900px 寬
- **WHEN** 視窗寬 900px，使用者在 tasks 分頁且右欄已收起
- **THEN** `Check all` 與右欄的開關都只有圖示，沒有按鈕超出主區

### Requirement: Changes 頁的鍵盤操作
↑↓ SHALL 捲動內容，MUST NOT 換到另一筆。選單展開時 Esc SHALL 只收起選單。沒有進行中的 change 與還沒推的封存，而打開著 Parked 時，Esc SHALL 回到「沒有進行中的 change」的畫面。其他情況 Esc MUST NOT 有作用。Settings 開啟或焦點在輸入框時，這些按鍵 MUST NOT 作用在 Changes 頁。

#### Scenario: 捲動
- **WHEN** 有兩筆進行中，使用者按 ↓
- **THEN** 內文往下捲，仍是同一筆

#### Scenario: Esc 不會離開
- **WHEN** 使用者看著一筆進行中的 change，選單沒有展開，按下 Esc
- **THEN** 畫面沒有變化

#### Scenario: 焦點不在內容上
- **WHEN** 焦點在側欄的專案上，使用者按 ↓
- **THEN** 內文往下捲；焦點在右欄能捲動的分段清單時則由清單自己捲動

#### Scenario: 看著還沒推的封存
- **WHEN** 使用者看著還沒推的封存，選單沒有展開，按下 Esc
- **THEN** 畫面沒有變化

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
- **THEN** `Not live` 與 Refresh 出現在主區右上角，中間的標題與卡片不移動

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
看得到右欄時，提示（toast）SHALL 出現在內容區的底部中間，MUST NOT 蓋住右欄。沒有右欄（包含沒有進行中的 change）、停在其他三頁或 Settings 開啟時，SHALL 依整個主區置中。

#### Scenario: 右欄展開
- **WHEN** 右欄展開中，使用者點內文的外部連結而開啟失敗
- **THEN** 提示出現在右欄左邊的內容區底部中間，右欄完整看得到

#### Scenario: 卡片在中間
- **WHEN** 沒有進行中的 change，Git 區的卡片在中間，此時出現提示
- **THEN** 提示出現在整個主區的底部中間，跟卡片同一條中線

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

### Requirement: 怎麼判斷還沒推的封存
判斷 SHALL 只看 git 與磁碟上的檔案，MUST NOT 依賴封存時 App 是否開著，也 MUST NOT 主動連到遠端。只是在早就 commit 過的封存資料夾裡修改或新增檔案，MUST NOT 讓它回到 Changes 頁。

專案不是 git repo、沒有安裝 git、git 不管 `openspec/`，或 openspec 低於 1.14 時，SHALL 視為沒有還沒推的封存。之前讀到過、這次讀取失敗時，SHALL 保留上一次的結果。

#### Scenario: 重開 App
- **WHEN** `add-report` 封存後還沒推，使用者關閉 App 再打開
- **THEN** `add-report` 仍在 Changes 頁

#### Scenario: 改了以前的封存
- **WHEN** 使用者在早就推過的封存資料夾裡改了 `design.md`，並新增一個檔案
- **THEN** 它不會回到 Changes 頁

#### Scenario: 別人的封存
- **WHEN** 使用者拉回遠端的 commit，裡面有別人封存的 change
- **THEN** 它不會出現在 Changes 頁

#### Scenario: 沒有用 git
- **WHEN** 專案不是 git repo，使用者看著的 `add-report` 被封存
- **THEN** 主區換到最近修改的進行中 change，沒有時顯示 `No active changes`

#### Scenario: 這次讀取失敗
- **WHEN** 使用者看著還沒推的 `add-report`，切回視窗時 git 讀取失敗
- **THEN** 主區仍是 `add-report`，切換選單不變

#### Scenario: 換成太舊的 openspec
- **WHEN** 之前讀到過還沒推的封存，使用者把 openspec 換成低於 1.14 的版本
- **THEN** 切換選單不再列出封存的 change

### Requirement: 還沒推的封存只能看
還沒推的封存 SHALL 整份唯讀：任務不能勾選，沒有 `Check all`、Park 與 Restore。名稱 SHALL 去掉日期前綴。分頁 SHALL 與封存前相同，多份 delta spec 合在 `specs` 一個分頁。

#### Scenario: 任務不能勾
- **WHEN** 使用者在還沒推的封存的 tasks 分頁點擊勾選框
- **THEN** 勾選狀態不變，檔案沒有寫入

#### Scenario: delta spec 有好幾份
- **WHEN** 封存前的 `specs` 分頁有 2 份 delta spec
- **THEN** 封存後仍是一個 `specs` 分頁，內有同樣 2 份

#### Scenario: 還沒建立的分頁
- **WHEN** 使用者看著還沒建立 design 的 `add-report`，它被封存
- **THEN** `design` 分頁留在原位；重開 App 或從別處打開這筆封存時，只列有檔案的分頁，`specs` 排在 `proposal` 後面

### Requirement: 推上遠端後換走
App 讀到正在看的封存已經推上任何一條遠端分支時，主區 SHALL 換到進行中與還沒推的封存之中最近修改的一筆，從最上面開始；一筆都沒有時 SHALL 顯示 `No active changes`。專案沒有遠端時，封存並 commit 後 SHALL 同樣換走。在 App 或別的工具推送 SHALL 一樣處理；在別的工具推送時 MUST NOT 要求使用者切回 App 視窗。MUST NOT 要求它已經合併，也 MUST NOT 要求分支已經刪除。還不能確定推上去時 MUST NOT 換走。還沒封存的 change MUST NOT 因為推送而換走。

#### Scenario: 在 App 裡推送
- **WHEN** 使用者正在看還沒推的 `add-report`，另有 `fix-login` 進行中，按下 Git 區的 `Push` 且推送成功
- **THEN** 主區換成 `fix-login` 並從最上面開始，使用者不用再按任何東西

#### Scenario: 在別的工具推送
- **WHEN** 使用者正在看還沒推的 `add-report`，在終端機推送成功，再切回 App 視窗
- **THEN** 主區換成最近修改的那一筆

#### Scenario: 並排時推送
- **WHEN** App 與終端機並排，使用者正在看還沒推的 `add-report`，在終端機推送成功，沒有點 App
- **THEN** 約 1 秒後主區換成最近修改的那一筆，並出現 `add-report pushed`

#### Scenario: 分好幾次推送
- **WHEN** App 與終端機並排，使用者正在看還沒推的 `add-report`，另有還沒推的 `fix-login` 是最近修改的，在終端機先推 `add-report`，十幾秒後再推 `fix-login`
- **THEN** 主區先換到 `fix-login` 並出現 `add-report pushed`，之後再換到下一筆並出現 `fix-login pushed`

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
因為推上遠端而換走時，SHALL 出現一則成功的提示，寫出換走的那一筆，例如 `add-report pushed`。專案沒有遠端時 SHALL 寫 `add-report committed`。名稱 MUST NOT 含日期前綴。一次換走 SHALL 只有一則提示；在 App 裡推送或 commit 而換走時，SHALL 取代 `Pushed to origin/main` 或 `Committed to main` 那一則，MUST NOT 兩則同時出現。推送時不在 Changes 頁，或還在等封存清單時離開的，回來後 3 秒內讀到它已經推上去時 SHALL 直接顯示別筆，MUST NOT 出現提示。3 秒內沒讀到或讀不到 git 時先留在原本那一筆，之後換走 SHALL 照樣出現提示。

#### Scenario: 推送成功
- **WHEN** 使用者正在看的 `2026-12-26-add-report` 推上遠端，主區換成 `fix-login`
- **THEN** 內容區底部中間出現綠色打勾的 `add-report pushed`，6 秒後消失

#### Scenario: 在 App 裡推送
- **WHEN** 使用者正在看還沒推的 `add-report`，在 Git 區推送 `main` 成功，主區換成 `fix-login`
- **THEN** 畫面上只有一則 `add-report pushed`，沒有 `Pushed to origin/main`

#### Scenario: 一次推好幾筆
- **WHEN** 有 3 筆還沒推的封存，使用者正在看其中的 `add-report`，一次推送成功
- **THEN** 只有一則 `add-report pushed`

#### Scenario: 沒有別筆可看
- **WHEN** 使用者正在看唯一一筆封存的 `add-report`，沒有進行中的 change，推送成功
- **THEN** 主區為 `No active changes`，提示照樣出現在主區底部中間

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

#### Scenario: 動作還沒結束就讀到已經推上去
- **WHEN** 使用者正在看 `add-report`，App 裡的合併或推送還在進行，這時讀到它已經推上去
- **THEN** 主區先留在 `add-report`，動作結束後才換走並出現 `add-report pushed`

#### Scenario: 在 App 裡 commit
- **WHEN** 專案沒有設定遠端，使用者看著剛封存的 `add-report`，在 Git 區 commit 成功
- **THEN** 畫面上只有一則 `add-report committed`，沒有 `Committed to main`
