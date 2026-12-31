# Spec Delta

## MODIFIED Requirements

### Requirement: 四頁列在目前專案底下
側欄 SHALL 在目前專案的正下方列出四頁：Changes、Specs、Archived、Roadmap，順序固定，每一項有名稱與數量，MUST NOT 有圖示。名稱 SHALL 與專案名稱左緣對齊，並以分支線接回該專案的資料夾圖示：每一頁各有一段線，頂端透明、往下漸漸變清楚，以圓角彎向該頁，最後一頁之後 MUST NOT 再有線。目前專案出現移除確認時，第一段線 SHALL 從確認框的下緣開始，MUST NOT 疊在框上。其他專案底下 MUST NOT 列出。目前的頁 SHALL 以灰底標示，灰底 SHALL 從分支線的右側開始，MUST NOT 跟第一層項目一樣寬，並讓輔助工具讀得出來。點擊另一頁 SHALL 切換過去。離開 Specs、Archived、Roadmap 時 SHALL 收合開啟中的詳情；離開 Changes 時 SHALL 記住正在看的那一筆，回來時接著看（見 `changes-page`）。點擊目前的頁 SHALL 沒有反應，MUST NOT 重新載入。詳情開啟時四頁 SHALL 仍看得到、點得到。

#### Scenario: 開啟 App
- **WHEN** 側欄有兩個專案，目前專案為 `specrun-app`，主區在 Changes 頁
- **THEN** `specrun-app` 底下依序列出四頁，各有一段分支線接回 `specrun-app` 的圖示，Changes 為灰底；另一個專案底下沒有

#### Scenario: 切換頁面
- **WHEN** 使用者在 Changes 頁點擊側欄的 Archived
- **THEN** 主區換成 Archived 頁，灰底移到 Archived

#### Scenario: 詳情開啟時切換
- **WHEN** Archived 頁的詳情開啟中，使用者點擊側欄的 Specs
- **THEN** 詳情收合，主區換成全寬的 Specs 清單

#### Scenario: 點擊目前的頁
- **WHEN** 使用者在 Specs 頁點擊側欄的 Specs
- **THEN** 清單不重新載入，開啟中的詳情維持開啟

#### Scenario: 切換專案
- **WHEN** 使用者點擊另一個專案
- **THEN** 四頁移到該專案底下，主區為該專案的 Changes 頁

#### Scenario: 鍵盤操作
- **WHEN** 使用者以 Tab 移到側欄的 Roadmap 並按 Enter
- **THEN** 主區換成 Roadmap 頁，焦點留在該項

#### Scenario: 跟其他專案分得出來
- **WHEN** 目前專案的上面與下面都有別的專案
- **THEN** 專案前面都有資料夾圖示，四頁前面沒有圖示、只有分支線；Roadmap 之後的線結束，與下一個專案之間的距離比四頁彼此之間大

#### Scenario: 拖曳目前的專案
- **WHEN** 使用者拖曳目前的專案調整順序
- **THEN** 四頁與分支線跟著該專案一起移動
