# Spec Delta

## ADDED Requirements

### Requirement: 側欄的明暗
側欄 SHALL 用明暗分出能不能點與層次，由亮到暗為：

| 明暗 | 用在哪裡 |
|------|---------|
| 最亮 | 目前的專案、目前的頁、停在 Ask 頁時的 Ask |
| 次亮 | 其他專案的名稱、不在 Ask 頁時的 Ask |
| 較暗 | 目前專案底下的其他三頁、Add project、Settings、沒有專案時的 `No projects yet.` |
| 最暗 | 不能點的文字：`Projects` 標題、四頁的數量、暫時項的標記 |

`Projects` 標題、四頁的數量與暫時項的標記 MUST NOT 跟任何可以點的項目一樣亮。其他專案的圖示 SHALL 比名稱暗。滑鼠移到可以點的項目時，名稱與圖示 SHALL 一起變亮並出現底色；移到不能點的文字時 MUST NOT 有變化。

#### Scenario: 標題不像可以點
- **WHEN** 使用者看著側欄，滑鼠移到 `Projects` 標題
- **THEN** 標題比專案名稱暗、字也比較小，移上去沒有任何變化

#### Scenario: 專案與四頁
- **WHEN** 目前專案為 `demo`，主區在 Changes 頁，另有一個專案 `side`
- **THEN** `demo` 與 Changes 最亮，`side` 次之，Specs、Archived、Roadmap 再暗一階，它們的數量最暗

#### Scenario: 滑鼠移到其他專案
- **WHEN** 滑鼠移到 `side`
- **THEN** 名稱與資料夾圖示一起變亮，並出現很淡的底色

## MODIFIED Requirements

### Requirement: 按鈕看得出是按鈕
面板工具列、頁首、提示訊息、Settings 與清單上的動作按鈕，靜止時 SHALL 就有比周圍亮的底色與一圈淡邊，MUST NOT 只有圖示或文字。只有圖示的按鈕 SHALL 為圓形，有文字的按鈕兩端 SHALL 為半圓。滑鼠移上去、按下、停用、鍵盤選取四種狀態 SHALL 分得出來，且 MUST NOT 改變按鈕佔用的空間或推動旁邊的內容。按鈕按下時 MAY 輕微縮小。

鍵盤選取的外框 SHALL 只在最近一次操作是鍵盤時出現，由程式移動焦點時也一樣，按鈕以外的控制項也照這條。最近一次操作是滑鼠時 MUST NOT 出現，焦點仍 SHALL 移到該去的地方。單獨按修飾鍵，或按帶 Cmd、Ctrl 的組合鍵，不算鍵盤操作。文字輸入框不受這條限制，用滑鼠點選時 MAY 有外框。控制項整個看得到時，外框的四邊也 SHALL 完整，MUST NOT 被可捲動的區塊切掉。

詳情的分頁 SHALL 也是兩端半圓的按鈕。亮底深字的實心按鈕 SHALL 只用於那一區唯一需要使用者動手的事：Settings 更新落後流程檔的 Update、Changes 頁 Git 區在合併做到一半或有衝突時的 `Copy`，合併的彈窗裡的 Merge 或 `Copy`、推送的彈窗裡的 `Push`，以及 commit 的彈窗裡的 `Commit`。

下列控制項不在此限：側欄的項目（包含底部的 Add project 與 Settings，靜止時沒有整顆的底色，移上去才有）、側欄更新卡片的按鈕（有底色，沒有淡邊）、toast 的關閉鈕與 `Show details`（加底線的文字）、Git 區失敗訊息的關閉鈕、`Show details` 與 `Copy`（加底線的文字）、側欄專案旁的移除鈕、展開或收合一段清單的整列、Git 區的 `History`、錯誤原因彈窗的 `Close` 與合併彈窗的 `Cancel`（靜止時只有文字，移上去才有底色）。

#### Scenario: 詳情面板的圖示按鈕
- **WHEN** 使用者開啟詳情，滑鼠不在任何按鈕上
- **THEN** 收合與複製按鈕都是圓形、有灰底與淡邊

#### Scenario: 卡片上的按鈕
- **WHEN** 滑鼠移到一筆 change 上，複製與 Park 按鈕浮現
- **THEN** 兩顆按鈕的底色比該筆當時的底色亮，看得出按鈕的範圍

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

### Requirement: 文字的對比下限
主要、次要、最淡三階文字 SHALL 在主區、卡片、滑鼠移上去、選中這幾種底色上都達到 4.5:1 以上的對比。三階之間 SHALL 仍看得出深淺差別。以狀態顏色呈現的文字，SHALL 在它實際出現的底色上達到 4.5:1 以上。停用中的控制項不在此限。

側欄另有更暗的一階，SHALL 只用於不能點的文字，見「側欄的明暗」。它在側欄的底色上 SHALL 達到 4.5:1 以上；所在的項目有底色時，SHALL 換成對比足夠的一階。

#### Scenario: 最淡的文字在選中的底色上
- **WHEN** 某一筆以選中的灰底呈現
- **THEN** 該筆第二行的文字與底色的對比不低於 4.5:1

#### Scenario: 狀態文字在選中的底色上
- **WHEN** 正在看的 change 任務全部完成，使用者展開切換選單
- **THEN** 綠色的 n/m 與它底下的底色對比不低於 4.5:1

#### Scenario: 四頁的數量有底色時
- **WHEN** 使用者把滑鼠移到 Specs，或 Specs 是目前的頁
- **THEN** Specs 右側的數量比平常亮，與當時底色的對比不低於 4.5:1
