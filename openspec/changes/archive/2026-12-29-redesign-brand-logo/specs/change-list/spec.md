# Spec Delta

## MODIFIED Requirements

### Requirement: 側欄的組成
側欄由上到下 SHALL 為：品牌記號與 App 名、專案清單、貼在底部的 Add project 與 Settings。目前專案底下 SHALL 列出四頁的入口（見 `page-navigation`）。各段之間 MUST NOT 畫分隔線。專案清單太長時 SHALL 只有清單自己捲動，Add project 與 Settings 留在原位。Settings 是覆蓋層：點擊 SHALL 開啟 Settings，MUST NOT 改變目前的頁，該項也 MUST NOT 有目前頁的底色。

#### Scenario: 由上到下的順序
- **WHEN** 使用者開啟 App，側欄有兩個專案
- **THEN** 由上到下為品牌記號與 `Specrun`、`Projects` 標題、專案清單、貼底的 Add project、Settings；目前專案底下多出四頁

#### Scenario: Add project 的外觀
- **WHEN** 側欄呈現
- **THEN** Add project 與 Settings 的外觀相同，都是圖示加文字，沒有虛線框

#### Scenario: 專案很多
- **WHEN** 專案清單長到側欄放不下
- **THEN** 專案清單自己捲動，Add project 與 Settings 仍在底部

#### Scenario: 開啟 Settings
- **WHEN** 使用者在 Specs 頁點擊 Settings
- **THEN** Settings 開啟，主區仍為 Specs 頁，側欄目前頁的底色仍在 Specs
