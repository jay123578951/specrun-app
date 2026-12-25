# Spec Delta

## MODIFIED Requirements

### Requirement: 切換專案
點擊側欄專案清單中的專案項 SHALL 一律進入該專案的 Changes 主頁：點擊非目前專案 SHALL 切換過去，主區 SHALL 顯示新專案最近修改的那一筆進行中 change（見 `changes-page`，若在 Specs 等其他頁則回到 Changes 頁），資料 SHALL 全部來自新專案，切換後最後啟用專案的持久化紀錄 SHALL 更新；點擊目前專案時，若主區不在 Changes 頁 SHALL 回到 Changes 頁並接著看離開前的那一筆，已在 Changes 頁則 SHALL 無任何反應。切換至路徑已失效的專案時，SHALL 以既有的「路徑不存在」錯誤語意呈現；系統 MUST NOT 以背景輪詢方式預先偵測清單中各專案的失效。

#### Scenario: 切換成功
- **WHEN** 使用者看著一筆 change 時點擊另一個專案
- **THEN** 主區顯示新專案最近修改的那一筆進行中 change，側欄目前專案標示移至新專案

#### Scenario: 從 Specs 頁點目前專案回主頁
- **WHEN** 主區在 Specs 頁，使用者點擊側欄的目前專案
- **THEN** 主區回到 Changes 頁，專案不變

#### Scenario: 從 Specs 頁切換到另一個專案
- **WHEN** 主區在 Specs 頁，使用者點擊另一個專案
- **THEN** 主區顯示新專案的 Changes 主頁（不停留在 Specs 頁）

#### Scenario: 已在主頁點目前專案
- **WHEN** 主區在 Changes 頁，使用者點擊目前專案
- **THEN** 無任何反應（不重載、無錯誤）

#### Scenario: 切換到已失效的專案
- **WHEN** 清單中某專案的資料夾已被移走，使用者點擊它
- **THEN** 切換發生且主區以「路徑不存在」錯誤呈現，其他專案不受影響
