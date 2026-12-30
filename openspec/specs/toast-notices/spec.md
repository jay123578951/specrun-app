# toast-notices Specification

## Purpose
操作完成了、沒有成功，或有一件事需要讓使用者知道時，用一則不打斷操作的提示告知。規範提示（toast）的外觀、位置、停留多久、怎麼看完整原因，以及多則提示同時存在時的規則。

## Requirements

### Requirement: 提示的外觀與位置

提示 SHALL 為兩端圓弧的膠囊，圖示、文字與關閉鈕排在同一行，寬度隨文字改變。文字超過寬度上限時 SHALL 換行並完整顯示，MUST NOT 截斷。提示 SHALL 出現在主區底部的水平中間；Ask 頁打開一題、底部有輸入框時，SHALL 改為出現在輸入框上方，MUST NOT 蓋住輸入框，輸入框上方列出工具清單時 SHALL 出現在清單上方；Settings 開啟時 SHALL 疊在 Settings 之上。提示分成三種，底色 SHALL 相同，圖示 SHALL 不同：使用者要做的事完成了是成功，用綠色打勾；沒有做成是失敗，用紅色警示圖示；沒出錯、也沒有完成什麼是單純告知，用灰色資訊圖示。完成的事 MUST NOT 使用灰色資訊圖示。

#### Scenario: 只有一句話的失敗

- **WHEN** 使用者點 proposal 裡的外部連結而開啟失敗
- **THEN** 主區底部中間出現一個單行的膠囊，由左到右為紅色警示圖示、`Could not open this link.`、關閉鈕

#### Scenario: 單純告知

- **WHEN** 使用者加入一個已經在清單裡的專案
- **THEN** 出現的膠囊使用灰色資訊圖示，底色與失敗的提示相同

#### Scenario: 成功
- **WHEN** 使用者推送 `main` 成功
- **THEN** 出現的膠囊使用綠色打勾，文字為 `Pushed to origin/main`，底色與其他提示相同

#### Scenario: 名稱很長

- **WHEN** 要跳去的 change 名為 `2026-09-08-badge-save-gate-and-case-visibility` 而且找不到
- **THEN** 膠囊換成兩行，名稱與後面的說明都完整顯示

#### Scenario: Settings 開著

- **WHEN** Settings 開啟中，使用者按下開啟所在位置而失敗
- **THEN** 提示出現在 Settings 之上，看得到也關得掉

#### Scenario: 視窗很窄

- **WHEN** 視窗寬度為 900px 且提示文字超過一行
- **THEN** 膠囊縮窄並換行，不超出主區左右兩側

#### Scenario: Ask 頁的輸入框
- **WHEN** 使用者在 Ask 頁打開一題，按下 `Copy image` 成功
- **THEN** 提示出現在輸入框上方，輸入框與它的按鈕都看得到也按得到

### Requirement: 提示停留多久

沒有附錯誤原因的提示 SHALL 在 6 秒後自己消失。附有錯誤原因的提示 MUST NOT 因時間而消失，SHALL 停留到使用者關閉，或依「收掉過時的提示」收掉。每一則提示 SHALL 有關閉鈕，按下立即消失。

#### Scenario: 一句話的提示

- **WHEN** 出現 `Could not open this link.`，使用者沒有任何動作
- **THEN** 6 秒後提示消失

#### Scenario: 有附原因的提示

- **WHEN** 手動重新整理失敗，提示附有 `"openspec list --json" did not finish within 15000ms.` 這個原因，使用者 1 分鐘沒有任何動作
- **THEN** 提示仍在畫面上

#### Scenario: 手動關閉

- **WHEN** 使用者按下提示上的關閉鈕
- **THEN** 該則提示立即消失，其他提示不受影響

### Requirement: 正在看的提示不消失

滑鼠停在任一則提示上，或鍵盤焦點在提示內的按鈕上時，所有提示 MUST NOT 自己消失。滑鼠與焦點都離開後，會自己消失的提示 SHALL 重新計時 6 秒。完整原因的彈窗開著時，不算停在提示上，會自己消失的提示 SHALL 照樣計時。彈窗關閉後焦點回到 `Show details`，不論當初用滑鼠還是鍵盤打開，都 SHALL 視為停在提示上。正在淡出的提示 MUST NOT 接受點擊。

#### Scenario: 滑鼠停在上面

- **WHEN** 一句話的提示出現 3 秒後，使用者把滑鼠移到上面並停留 10 秒
- **THEN** 提示一直都在；滑鼠移開後再過 6 秒才消失

#### Scenario: 鍵盤焦點在上面

- **WHEN** 使用者用 Tab 移到提示的關閉鈕並停留 10 秒
- **THEN** 提示一直都在，焦點不會因為提示消失而遺失

#### Scenario: 彈窗開著

- **WHEN** 完整原因的彈窗開著，畫面上另有一則 `Could not open this link.`，滑鼠不在任何提示上
- **THEN** `Could not open this link.` 照樣在 6 秒後消失

#### Scenario: 用滑鼠關掉彈窗之後

- **WHEN** 使用者用滑鼠按 `Show details` 再關閉彈窗，之後出現一則 `Could not open this link.`
- **THEN** 該則提示一直都在；使用者點別的地方之後，再過 6 秒才消失

### Requirement: 查看完整的錯誤原因

附有錯誤原因的提示 SHALL 在文字後面顯示 `Show details`；沒有附原因的 MUST NOT 顯示。按下 SHALL 開啟一個彈窗，呈現提示的文字、目前專案的名稱，以及未經截斷的完整原因。作為彈窗標題時，文字結尾的句點 SHALL 省略。原因太長時 SHALL 只有原因那一區捲動。

#### Scenario: 打開完整原因

- **WHEN** 重新整理失敗的提示出現，使用者按下 `Show details`
- **THEN** 彈窗的標題為 `Refresh failed`，旁邊是目前專案的名稱，下面是完整的錯誤原因，換行照原文

#### Scenario: 沒有附原因

- **WHEN** 出現 `Could not open this link.`
- **THEN** 提示上沒有 `Show details`

#### Scenario: 原因很長

- **WHEN** 錯誤原因有 200 行
- **THEN** 彈窗不超出視窗，標題與按鈕固定，只有原因那一區可以捲動

### Requirement: 關閉完整原因的彈窗

按 `Close`、按關閉鈕、按 Esc、點彈窗以外的地方，四種方式 SHALL 都能關閉彈窗。按 Esc MUST NOT 同時關閉背後的詳情或 Settings。彈窗開啟期間鍵盤焦點 SHALL 留在彈窗內，關閉後 SHALL 回到 `Show details`。關閉彈窗 MUST NOT 關閉提示本身。

#### Scenario: Esc 不影響背後的詳情

- **WHEN** 詳情開啟中，使用者打開完整原因的彈窗後按 Esc
- **THEN** 彈窗關閉，詳情仍開著，提示仍在畫面上

#### Scenario: Esc 不影響背後的 Settings

- **WHEN** Settings 開啟中，使用者打開完整原因的彈窗後按 Esc
- **THEN** 彈窗關閉，Settings 仍開著

#### Scenario: 焦點回到原處

- **WHEN** 使用者用鍵盤按下 `Show details`，再按 `Close`
- **THEN** 焦點回到同一則提示的 `Show details`

### Requirement: 複製錯誤內容

完整原因的彈窗 SHALL 有 `Copy`，按下 SHALL 複製一段英文文字，內容包含目前專案的路徑、提示的文字、完整的錯誤原因，以及先說明原因與修法、等使用者確認再動手的要求。按鈕與複製的文字 MUST NOT 指定要貼給哪一個工具。複製成功 SHALL 在按鈕上顯示打勾與 `Copied`，MUST NOT 另外跳提示；複製失敗 MUST NOT 顯示成功。系統 MUST NOT 自行把內容傳到任何地方。

#### Scenario: 複製成功

- **WHEN** 使用者在 ds 專案重新整理失敗的彈窗裡按下 `Copy`
- **THEN** 剪貼簿內有 ds 的路徑、`Refresh failed.`、完整原因，以及先說明再等確認的要求；按鈕顯示 `Copied`，2.5 秒後恢復

#### Scenario: 剪貼簿不能用

- **WHEN** 系統拒絕寫入剪貼簿
- **THEN** 按鈕不顯示 `Copied`

#### Scenario: 沒有目前專案

- **WHEN** App 打開時專案清單讀取失敗，使用者在該則提示的彈窗裡按下 `Copy`
- **THEN** 複製的文字沒有專案路徑那一行，其餘內容照常

### Requirement: 多則提示同時存在

提示 SHALL 由上到下依出現順序排列，新的在最下面，最多同時三則；出現第四則時 SHALL 移除最舊的一則。同一個操作對同一個對象再次出現相同文字的提示時，SHALL 取代原本那一則，MUST NOT 疊成兩則。

#### Scenario: 連續失敗兩次

- **WHEN** 重新整理失敗的提示還在，使用者再按一次重新整理又失敗
- **THEN** 畫面上只有一則 `Refresh failed.`，按 `Show details` 看到的是第二次的原因

#### Scenario: 第四則

- **WHEN** 畫面上已有三則不同的提示，又發生第四種失敗
- **THEN** 最早出現的那一則消失，畫面上是較新的三則

### Requirement: 收掉過時的提示

重新整理 change 清單、Park 或 Restore、勾選任務的失敗提示出現後，同一個操作對同一個對象成功時，系統 SHALL 收掉先前那一則；自動重新載入 change 清單成功時，SHALL 視同重新整理成功。勾選任務的「同一個對象」SHALL 以整筆 change 為準，不分是哪一項任務。目前專案換成另一個時，系統 SHALL 收掉換之前的所有提示；換之前送出的 Park、Restore 或勾選任務在換之後才失敗時，SHALL 照常出現提示。重新整理失敗之後，下一次改成 openspec 無法執行或目標不是 openspec 專案時，先前那一則 SHALL 保留，直到使用者關閉或之後載入成功。

#### Scenario: 再試一次成功

- **WHEN** 重新整理失敗的提示還在，使用者再按一次重新整理而且成功
- **THEN** 提示自動消失

#### Scenario: 檔案變動帶來的重新載入

- **WHEN** 重新整理失敗的提示還在，之後檔案有變動，清單自動重新載入成功
- **THEN** 提示自動消失

#### Scenario: 別的 change 成功

- **WHEN** Park `add-login` 失敗的提示還在，使用者改為 Park `fix-header` 而且成功
- **THEN** `add-login` 的失敗提示仍在畫面上

#### Scenario: 換專案

- **WHEN** ds 專案的 `Refresh failed.` 還在，使用者切換到 ui 專案
- **THEN** 該則提示消失

#### Scenario: 同一筆 change 的另一項任務成功

- **WHEN** `add-login` 的任務 1.1 勾選失敗的提示還在，使用者勾選同一筆的任務 1.2 而且成功
- **THEN** 1.1 的失敗提示消失

#### Scenario: 換專案之後，舊專案的操作才失敗

- **WHEN** 使用者在 ds 專案按下 Park，還沒有結果就切換到 ui 專案，之後那次 Park 失敗
- **THEN** 失敗提示出現在 ui 專案的畫面上

#### Scenario: 換專案失敗

- **WHEN** 使用者切換專案而失敗，目前專案沒有改變
- **THEN** 原有的提示保留，並出現切換失敗的提示

### Requirement: 提示能被輔助工具讀到

失敗的提示出現時 SHALL 立即由螢幕閱讀器讀出，成功與單純告知的提示 SHALL 等目前的朗讀結束再讀出。提示出現時 MUST NOT 搶走鍵盤焦點。焦點在任務的 checkbox 上而任務內容重新顯示時，焦點 SHALL 留在同一項任務上；檔案被外部改動而認不出同一項任務時，MUST NOT 把焦點放到別項任務。使用者的系統設定為減少動態效果時，提示的進出場 SHALL 只有淡入淡出，沒有位移。

#### Scenario: 不搶焦點

- **WHEN** 使用者用鍵盤勾選任務而寫入失敗
- **THEN** 失敗提示出現並被讀出，焦點仍在原本的 checkbox 上

#### Scenario: 上方多了一項任務

- **WHEN** 焦點在任務 1.2 的 checkbox 上，外部在它上面插入一項任務
- **THEN** 重新顯示後焦點仍在 1.2，按空白鍵勾選的是 1.2

#### Scenario: 該項任務被外部刪掉

- **WHEN** 焦點在任務 1.2 的 checkbox 上，外部把 1.2 刪掉
- **THEN** 重新顯示後焦點不在任何 checkbox 上，按空白鍵不會勾選任何任務

#### Scenario: 減少動態效果

- **WHEN** 系統設定為減少動態效果，出現一則提示
- **THEN** 提示在原位淡入，沒有由下往上移動
