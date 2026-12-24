# Spec Delta

## MODIFIED Requirements

### Requirement: 按鈕看得出是按鈕
面板工具列、頁首、提示訊息、Settings 與清單上的動作按鈕，靜止時 SHALL 就有比周圍亮的底色與一圈淡邊，MUST NOT 只有圖示或文字。只有圖示的按鈕 SHALL 為圓形，有文字的按鈕兩端 SHALL 為半圓。滑鼠移上去、按下、停用、鍵盤選取四種狀態 SHALL 分得出來，且 MUST NOT 改變按鈕佔用的空間或推動旁邊的內容。按鈕按下時 MAY 輕微縮小。

詳情的分頁 SHALL 也是兩端半圓的按鈕。Settings 更新落後流程檔的 Update SHALL 為亮底深字，是全 App 唯一的實心按鈕，因為它是那一區唯一需要使用者動手的事。

下列控制項不在此限：側欄的項目、toast 的關閉鈕與 `Show details`（加底線的文字）、側欄專案旁的移除鈕、展開或收合一段清單的整列。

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
- **THEN** `Show details` 為加底線的文字，沒有按鈕底色；它開啟的彈窗裡，`Close` 與 `Copy for Claude` 都有按鈕底色

### Requirement: 強調色的用途
藍綠強調色 SHALL 只用於：連結與可點的引用、鍵盤選取框、品牌記號，以及提示類圖示（有新版本、拆分表的「接下來」）。其他介面元素 MUST NOT 使用強調色，任務進度也不使用。

#### Scenario: 詳情面板的 tab
- **WHEN** 使用者在詳情面板切換到 design tab
- **THEN** 選中的標示為中性的灰或白，不是藍綠色

#### Scenario: 連結仍為強調色
- **WHEN** proposal 內文含一個外部連結
- **THEN** 該連結以藍綠色呈現，與一般內文分得出來

#### Scenario: 拖曳時的落點
- **WHEN** 使用者把一筆 change 拖往 Parked 群組
- **THEN** 落點的標示為灰色的底與虛線框，不使用藍綠色
