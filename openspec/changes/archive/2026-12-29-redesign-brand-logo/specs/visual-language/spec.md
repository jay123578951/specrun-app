# Spec Delta

## MODIFIED Requirements

### Requirement: 強調色的用途
藍綠強調色 SHALL 只用於：連結與可點的引用、鍵盤選取框，以及提示類圖示（有新版本、拆分表的「接下來」）。其他介面元素 MUST NOT 使用強調色，任務進度也不使用。

品牌記號 SHALL 使用自己的藍與橘，MUST NOT 使用強調色。這組藍與橘 MUST NOT 用在品牌記號以外的介面元素。

#### Scenario: 詳情面板的 tab
- **WHEN** 使用者在詳情面板切換到 design tab
- **THEN** 選中的標示為中性的灰或白，不是藍綠色

#### Scenario: 連結仍為強調色
- **WHEN** proposal 內文含一個外部連結
- **THEN** 該連結以藍綠色呈現，與一般內文分得出來

#### Scenario: 拖曳時的落點
- **WHEN** 使用者在側欄拖曳專案調整順序
- **THEN** 拖曳中的專案與它將落下的位置都不使用藍綠色

#### Scenario: 記號旁邊的狀態圖示
- **WHEN** 側欄同時看得到品牌記號與專案旁黃色的進行中圖示
- **THEN** 記號的橘只出現在企鵝身上，狀態圖示的顏色不變
