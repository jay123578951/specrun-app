# Spec Delta

## ADDED Requirements

### Requirement: 專案清單放不下時淡出
清單下方還有內容時，清單最底下 SHALL 逐漸淡出，捲到底時 MUST NOT 淡出。下方剩不到 1px 時 SHALL 視為捲到底。清單 MUST NOT 顯示捲軸。用鍵盤選到的項目 MUST NOT 停在淡出的範圍裡。

#### Scenario: 捲到底
- **WHEN** 清單放不下，使用者往下捲到最後一個專案
- **THEN** 捲動前清單最底下逐漸淡出；捲到底後最後一個專案是完整的亮度

#### Scenario: 放得下
- **WHEN** 所有專案都看得到
- **THEN** 清單沒有任何地方淡出

#### Scenario: 用鍵盤往下選
- **WHEN** 清單放不下，使用者用 Tab 選到畫面最底下的專案
- **THEN** 清單往上捲，該專案不在淡出的範圍裡

## MODIFIED Requirements

### Requirement: 側欄的組成
側欄由上到下 SHALL 為：品牌記號與 App 名、專案清單、貼在底部的 Add project 與 Settings。Add project 與 Settings SHALL 在同一排：Add project 靠左，有圖示與文字，圖示後面有一塊淡色的圓底，文字與專案名稱左緣對齊；Settings 靠右，只有齒輪圖示，停留時 SHALL 說明是 `Settings`，輔助工具也 SHALL 讀得到。兩者靜止時 MUST NOT 有整排的底色，滑鼠移上去才有。有更新卡片時（見 `app-update`），卡片 SHALL 在這一排的上方。目前專案底下 SHALL 列出四頁的入口（見 `page-navigation`）。各段之間 MUST NOT 畫分隔線。專案清單太長時 SHALL 只有清單自己捲動，底部的項目留在原位。Settings 是覆蓋層：點擊 SHALL 開啟 Settings，MUST NOT 改變目前的頁，該項也 MUST NOT 有目前頁的底色。

#### Scenario: 由上到下的順序
- **WHEN** 使用者開啟 App，側欄有兩個專案
- **THEN** 由上到下為品牌記號與 `Specrun`、`Projects` 標題、專案清單、貼底的一排，左邊是 Add project、右邊是 Settings；目前專案底下多出四頁

#### Scenario: Add project 的外觀
- **WHEN** 側欄呈現
- **THEN** Add project 的加號在淡色圓底裡，文字對齊上面的專案名稱，沒有整排的底色，也沒有外框

#### Scenario: 專案很多
- **WHEN** 專案清單長到側欄放不下
- **THEN** 專案清單自己捲動，Add project 與 Settings 仍在底部

#### Scenario: 開啟 Settings
- **WHEN** 使用者在 Specs 頁點擊 Settings
- **THEN** Settings 開啟，主區仍為 Specs 頁，側欄目前頁的底色仍在 Specs

#### Scenario: Settings 的齒輪
- **WHEN** 使用者把滑鼠停在底部右側的齒輪上
- **THEN** 齒輪變亮並出現圓形底色，說明文字為 `Settings`
