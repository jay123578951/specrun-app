# Spec Delta

## ADDED Requirements

### Requirement: 四頁列在目前專案底下
側欄 SHALL 在目前專案的正下方列出四頁：Changes、Specs、Archived、Roadmap，順序固定，每一項有圖示、名稱與數量。其他專案底下 MUST NOT 列出。目前的頁 SHALL 以灰底標示，並讓輔助工具讀得出來。點擊另一頁 SHALL 切換過去並收合開啟中的詳情；點擊目前的頁 SHALL 沒有反應，MUST NOT 重新載入。詳情開啟時四頁 SHALL 仍看得到、點得到。

#### Scenario: 開啟 App
- **WHEN** 側欄有兩個專案，目前專案為 `specrun-app`，主區在 Changes 頁
- **THEN** `specrun-app` 底下依序列出四頁，Changes 為灰底；另一個專案底下沒有

#### Scenario: 切換頁面
- **WHEN** 使用者在 Changes 頁點擊側欄的 Archived
- **THEN** 主區換成 Archived 頁，灰底移到 Archived

#### Scenario: 詳情開啟時切換
- **WHEN** 詳情開啟中，使用者點擊側欄的 Specs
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

### Requirement: 側欄各頁的數量
側欄 SHALL 在各頁名稱右側顯示數量：Changes 為 active change 數，Specs 為 spec 數，Archived 為封存數，Roadmap 為規劃檔數。使用者不必先進入該頁就看得到。數量 SHALL 在背景取得，MUST NOT 延後 Changes 清單的顯示。取不到時 SHALL 留空，MUST NOT 顯示 0 或錯誤，也 MUST NOT 跳出提示。

#### Scenario: 啟動後
- **WHEN** 目標專案有 6 個 active change、12 份 spec、46 筆封存、7 份規劃檔，使用者開啟 App 停在 Changes 頁
- **THEN** 清單先出現，隨後四頁右側依序顯示 6、12、46、7

#### Scenario: 還沒取得
- **WHEN** Archived 的數量還在取得
- **THEN** 該項右側留空，名稱與位置不變，數字到達時不推動其他內容

#### Scenario: 取不到
- **WHEN** openspec CLI 版本過舊，取不到封存清單
- **THEN** Archived 右側留空，沒有跳出提示；進入該頁時才顯示原本的說明

#### Scenario: 真的是 0
- **WHEN** 專案沒有任何規劃檔
- **THEN** Roadmap 右側顯示 0

### Requirement: 側欄數量的更新時機
Changes 的數量 SHALL 隨清單即時更新。Specs、Archived、Roadmap 的數量 SHALL 在下列時機更新：App 啟動、切換專案、該頁載入或刷新完成、以及收到變動通知後 change 的組成有變（有 change 新增、移除或封存）。系統 MUST NOT 為了數量擴充檔案監看，也 MUST NOT 輪詢。切換專案後，前一個專案晚到的數量 MUST NOT 顯示在新專案上。

Park 與 Restore 也算 change 的組成有變。使用者換了 openspec CLI 時 SHALL 重新取得。重新取得失敗時 SHALL 改為留空，MUST NOT 保留舊數字。使用者停在 Specs 或 Archived 頁而數量在背景更新時，側欄先顯示新數字，該頁的清單與總數等使用者按 refresh 才更新。搬移進行中，Changes 的數量 SHALL 與 `Active n` 一致。

#### Scenario: 封存一筆 change
- **WHEN** 使用者停在 Changes 頁，外部執行 `openspec archive`
- **THEN** 短暫延遲後 Changes 的數量減 1，Archived 的數量加 1

#### Scenario: 只改了任務
- **WHEN** 外部工具只勾選了某 change 的一個任務
- **THEN** 系統不重新取得 Specs 與 Archived 的數量

#### Scenario: 快速切換專案
- **WHEN** 使用者切到專案 B，專案 A 的數量之後才回來
- **THEN** 側欄顯示的是 B 的數量

#### Scenario: 停在 Archived 頁時外部封存
- **WHEN** 使用者停在 Archived 頁，外部封存了一筆 change
- **THEN** 側欄 Archived 的數量加 1，頁名旁的總數在使用者按 refresh 後才加 1

### Requirement: 頁首
主區頂端 SHALL 為一行：左邊是頁名，右邊是圓形的 refresh。Specs 與 Archived 的總數 SHALL 接在頁名後面，字較小較淡；Changes 與 Roadmap 的數字 SHALL 只在各組標題，MUST NOT 接在頁名後面。頁首 MUST NOT 顯示專案名稱，MUST NOT 有切換頁面的控制。清單往下捲時頁首 SHALL 留在原位。

#### Scenario: Specs 頁
- **WHEN** 目標專案有 12 份 spec，使用者進入 Specs 頁
- **THEN** 頁首為 `Specs` 與較小的 `12`，右端是圓形 refresh

#### Scenario: Changes 頁
- **WHEN** 有 6 個 active、1 個 parked change
- **THEN** 頁首只有 `Changes`，`Active 6` 與 `Parked 1` 在各組標題

#### Scenario: 往下捲
- **WHEN** 清單比面板長，使用者往下捲
- **THEN** 頁名與 refresh 留在原位，清單在它們下方捲動

### Requirement: 沒有目標專案時的頁面切換
沒有目標專案時，側欄 MUST NOT 列出四頁，主區 MUST NOT 呈現頁首，只呈現加入專案的引導。加入專案後主區 SHALL 落在 Changes 頁。

#### Scenario: 沒有專案
- **WHEN** 專案清單為空
- **THEN** 側欄沒有四頁，主區只有加入專案的引導

#### Scenario: 加入專案後
- **WHEN** 使用者從空狀態加入一個專案
- **THEN** 側欄出現該專案與四頁，主區為 Changes 頁

## REMOVED Requirements

### Requirement: 麵包屑呈現
**Reason**: 四頁的入口移進側欄，頁首不再有麵包屑與下拉。
**Migration**: 由「四頁列在目前專案底下」與「頁首」承接。專案名稱改由側欄表達。

### Requirement: 頁切換下拉
**Reason**: 四頁的入口移進側欄，頁首不再有麵包屑與下拉。
**Migration**: 由「四頁列在目前專案底下」承接。舊規定不顯示各頁數量，改由「側欄各頁的數量」規範。

### Requirement: 下拉的鍵盤與 focus
**Reason**: 下拉已不存在。
**Migration**: 側欄的四頁是一般按鈕，用 Tab 與 Enter 操作。

### Requirement: 無目標專案時不呈現
**Reason**: 四頁的入口移進側欄，頁首不再有麵包屑與下拉。
**Migration**: 由「沒有目標專案時的頁面切換」承接。

### Requirement: 與詳情面板的關係
**Reason**: 詳情不再覆蓋頁首。
**Migration**: 由「四頁列在目前專案底下」承接，切頁時收合詳情的行為不變。
