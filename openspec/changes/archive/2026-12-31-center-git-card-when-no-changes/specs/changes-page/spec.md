# Spec Delta

## MODIFIED Requirements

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

### Requirement: 提示不蓋住右欄
看得到右欄時，提示（toast）SHALL 出現在內容區的底部中間，MUST NOT 蓋住右欄。沒有右欄（包含沒有進行中的 change）、停在其他三頁或 Settings 開啟時，SHALL 依整個主區置中。

#### Scenario: 右欄展開
- **WHEN** 右欄展開中，使用者點內文的外部連結而開啟失敗
- **THEN** 提示出現在右欄左邊的內容區底部中間，右欄完整看得到

#### Scenario: 只放 Git 的右欄
- **WHEN** 沒有進行中的 change，Git 區的卡片在中間，此時出現提示
- **THEN** 提示出現在整個主區的底部中間，跟卡片同一條中線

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
