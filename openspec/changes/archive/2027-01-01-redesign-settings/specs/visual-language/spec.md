# Spec Delta

## MODIFIED Requirements

### Requirement: 按鈕看得出是按鈕
面板工具列、頁首、提示訊息、Settings 與清單上的動作按鈕，靜止時 SHALL 就有比周圍亮的底色與一圈淡邊，MUST NOT 只有圖示或文字。只有圖示的按鈕 SHALL 為圓形，終端機指令框裡的複製按鈕除外，它 SHALL 為圓角的方形；有文字的按鈕兩端 SHALL 為半圓。滑鼠移上去、按下、停用、鍵盤選取四種狀態 SHALL 分得出來，且 MUST NOT 改變按鈕佔用的空間或推動旁邊的內容。按鈕按下時 MAY 輕微縮小。

滑鼠移上去時底色 SHALL 亮一階，文字或圖示 SHALL 一起變亮；按下時底色 SHALL 再亮一階。停用的按鈕 SHALL 變淡，滑鼠移上去與按下 MUST NOT 有任何變化。只有圖示的按鈕正在轉圈時 MUST NOT 變淡，因為轉圈已經說明它在忙。同一種按鈕在每一頁與 Settings 的文字亮度 SHALL 相同。亮底深字與紅字的按鈕只換底色，文字不變。

同一組按鈕彼此相距 SHALL 為 6px，視窗窄到放不進一行時 MAY 縮成 4px。會一次改很多東西的按鈕跟其他按鈕 SHALL 相距 20px。

鍵盤選取的外框 SHALL 只在最近一次操作是鍵盤時出現，由程式移動焦點時也一樣，按鈕以外的控制項也照這條。最近一次操作是滑鼠時 MUST NOT 出現，焦點仍 SHALL 移到該去的地方。單獨按修飾鍵，或按帶 Cmd、Ctrl 的組合鍵，不算鍵盤操作。文字輸入框不受這條限制，用滑鼠點選時 MAY 有外框。控制項整個看得到時，外框的四邊也 SHALL 完整，MUST NOT 被可捲動的區塊切掉。

詳情的分頁 SHALL 也是兩端半圓的按鈕。亮底深字的實心按鈕 SHALL 只用於那一區唯一需要使用者動手的事：Settings 更新落後流程檔的 Update、Changes 頁 Git 區在合併做到一半或有衝突時的 `Copy`，合併的彈窗裡的 Merge 或 `Copy`、推送的彈窗裡的 `Push`，以及 commit 的彈窗裡的 `Commit`。

下列控制項不在此限：側欄的項目（包含底部的 Add project 與 Settings，靜止時沒有整顆的底色，移上去才有）、側欄更新卡片的按鈕（有底色，沒有淡邊）、toast 的關閉鈕與 `Show details`（加底線的文字）、Git 區失敗訊息的關閉鈕、`Show details` 與 `Copy`（加底線的文字）、側欄專案旁的移除鈕、展開或收合一段清單的整列、Git 區的 `History`、Settings 左邊的分類（目前的那一個有底色，其他移上去才有）、Settings 的 `Check again`、錯誤原因彈窗的 `Close` 與合併彈窗的 `Cancel`（靜止時只有文字，移上去才有底色）。

#### Scenario: 詳情面板的圖示按鈕
- **WHEN** 使用者開啟詳情，滑鼠不在任何按鈕上
- **THEN** 收合與複製按鈕都是圓形、有灰底與淡邊

#### Scenario: 卡片上的按鈕
- **WHEN** 滑鼠移到一筆 change 上，複製與 Park 按鈕浮現
- **THEN** 兩顆按鈕的底色比該筆當時的底色亮，看得出按鈕的範圍

#### Scenario: 停用的按鈕
- **WHEN** Git 區正在推送，滑鼠移到不能按的 `Merge`
- **THEN** `Merge` 維持變淡的樣子，底色與文字都不變

#### Scenario: 選中的那一筆上的按鈕
- **WHEN** 滑鼠移到詳情開啟中的那一筆
- **THEN** 按鈕的底色仍比選中的灰底亮，看得出按鈕的範圍

#### Scenario: 分頁是按鈕
- **WHEN** 使用者打開有 proposal、specs、design、tasks 的 change
- **THEN** 四個分頁都是兩端半圓的按鈕，目前的那一個底色最亮、文字為白色

#### Scenario: 提示上的 Show details
- **WHEN** 出現一則附有錯誤原因的 toast
- **THEN** `Show details` 為加底線的文字，沒有按鈕底色；它開啟的彈窗裡，`Copy` 有按鈕底色，`Close` 只有文字，滑鼠移上去才出現底色

#### Scenario: 用滑鼠開關彈窗
- **WHEN** 使用者用滑鼠按 `Merge`，再用滑鼠關閉彈窗
- **THEN** 焦點先在彈窗的關閉鈕、再回到 `Merge`，兩處都沒有外框；彈窗開著時改按 Tab，選到的控制項出現外框

#### Scenario: 彈窗裡的選單
- **WHEN** 使用者在合併的彈窗裡用鍵盤選到合併目標的選單
- **THEN** 外框四邊都看得到

#### Scenario: Git 區的按鈕
- **WHEN** Git 區有 `Merge` 與 `Push`，之後使用者在終端機合併而發生衝突
- **THEN** 原本兩顆外觀相同，都不是亮底深字；發生衝突後只剩一顆亮底深字的 `Copy`

### Requirement: 等寬字體只用於程式文字
用來指認一樣東西的名稱與一般說明 SHALL 使用一般介面字體，包含 change、spec、專案、分支的名稱，以及檔名、資料夾、檔案路徑與版本號。輸入檔案路徑的格子、還沒有值時代替的 `—` SHALL 跟檔案路徑相同。程式碼、文件裡以反引號標示的文字、指令、commit 編號與錯誤訊息原文 SHALL 使用等寬字體，檔案前面表示新增、修改、刪除的字母也是。檔案路徑或版本號出現在這些內容裡時 SHALL 跟著那段內容使用等寬字體。Settings 與 AI 工具清單裡的失敗原因 SHALL 使用一般介面字體，因為它跟狀態與提示寫在一起。數量與進度數字 SHALL 使用一般介面字體，並維持等寬數字以便上下對齊。

#### Scenario: change 名稱
- **WHEN** 使用者檢視 Changes 清單與某筆 change 的詳情面板
- **THEN** 兩處的 change 名稱都是一般介面字體

#### Scenario: Settings 的路徑
- **WHEN** 使用者開啟 Settings
- **THEN** openspec 執行檔、目前專案與設定檔的路徑，以及版本號都是一般介面字體，更新指令是等寬字體

#### Scenario: 改動的檔案
- **WHEN** 使用者在 History 點開一筆 commit，或合併的彈窗列出有衝突的檔案
- **THEN** 兩處的檔名與資料夾都是一般介面字體，commit 編號是等寬字體

#### Scenario: 錯誤原文裡的路徑
- **WHEN** `Show details` 的錯誤原文寫到一個檔案路徑
- **THEN** 整段原文都是等寬字體，包含那個路徑

#### Scenario: Settings 裡的失敗原因
- **WHEN** Settings 顯示更新專案失敗的原因，或 commit 的彈窗裡的工具清單顯示登入失敗的原因
- **THEN** 原因是一般介面字體；終端機指令仍是等寬字體
