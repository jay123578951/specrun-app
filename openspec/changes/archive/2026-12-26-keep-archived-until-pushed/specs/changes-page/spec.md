# Spec Delta

## ADDED Requirements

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
- **WHEN** 使用者把 `dev` 推上 `origin`，而且沒有正在看 `add-report`
- **THEN** `add-report` 從 Changes 頁消失，Archived 頁仍列出它

#### Scenario: 推了開發分支
- **WHEN** `add-report` 的 commit 隨 `feat/add-report` 推上遠端，還沒合併進 `dev`
- **THEN** 視為已經推上遠端

#### Scenario: 專案沒有遠端
- **WHEN** 專案沒有設定遠端，封存的 `add-report` 已經 commit
- **THEN** 它不再是還沒推的封存

#### Scenario: 累積好幾筆
- **WHEN** 使用者封存並 commit 了 3 筆，都還沒推
- **THEN** 3 筆都留在 Changes 頁；一次推送後同時消失，正在看的那一筆除外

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

## MODIFIED Requirements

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
其他 change 新增、修改、封存或順序改變時，系統 MUST NOT 換掉正在看的那一筆，只更新切換按鈕與選單。畫面停在「沒有進行中的 change」時出現第一筆進行中的 change 或還沒推的封存，SHALL 自動打開它。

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
- **WHEN** 使用者正在看還沒推的 `add-report`，按下 Git 區的 `Push` 且推送成功
- **THEN** 主區仍是 `add-report`，內容與捲動位置不變

### Requirement: 正在看的那一筆離開進行中之後
正在看的那一筆被封存之後，主區 SHALL 留在同一筆，分頁與捲動位置不變，名稱旁標示 `Archived`。判斷出它是被封存之前 MUST NOT 先換到別筆。就算封存、commit、推送在 App 讀到之前已經全部做完，也 SHALL 留在同一筆，等使用者換到別筆、離開 Changes 頁、切換專案或重開 App 才不再顯示。專案用不了 git 時例外，照刪除處理。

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
- **WHEN** 使用者看著 `add-report`，Claude Code 在旁邊的視窗把它封存、commit、合併並推送，使用者切回 App
- **THEN** 主區仍是 `add-report`，名稱旁標示 `Archived`；使用者換到別筆後，它不再出現在切換選單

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
- **WHEN** 正在看的 `add-report` 已經推上遠端，另有 2 筆還沒推的封存，沒有進行中的 change
- **THEN** 按鈕寫著 `3 archived`，包含正在看的那一筆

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
選單 SHALL 依序分為 `Active`、`Archived, not committed`、`Archived, not pushed`、`Archived`、`Parked`，沒有項目的組不顯示。`Archived` 只在正在看的那一筆已經推上遠端時出現，裡面只有那一筆。Active 與封存的各組依最近修改、Parked 依 park 時間，都是新的在前。每一筆 SHALL 有狀態圖示、名稱、進度數字與時間，第二行寫狀態與目前走到的分段；Parked 的第二行只寫分段。封存的 change 沒有第二行。分段還不知道時 SHALL 省略。正在看的那一筆 SHALL 以選中的底色標示。按下一筆 SHALL 換過去並收起選單。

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
- **WHEN** 使用者正在看的 `add-report` 已經推上遠端，從選單換到 `fix-login`
- **THEN** 主區換成 `fix-login`，再展開選單時沒有 `add-report`

#### Scenario: 封存的進度數字
- **WHEN** 選單裡有一筆 8/8 與一筆 7/8 的封存
- **THEN** `8/8` 為綠色，與做完的進行中 change 相同；`7/8` 為灰色

#### Scenario: 封存清單還沒讀回來
- **WHEN** 正在看的 `add-report` 剛被封存，git 已讀到、封存清單還沒讀回來
- **THEN** 它依 git 的狀態列在 `Archived, not committed` 或 `Archived, not pushed`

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
- **WHEN** 唯一一筆封存的 change 已經推上遠端，使用者切到 Specs 頁再回來
- **THEN** 內容區顯示 `No active changes`，右欄只有 Git 區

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
