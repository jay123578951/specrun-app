# Spec Delta

## MODIFIED Requirements

### Requirement: 記號的尺寸與它對側欄版面的影響

記號 SHALL 佔 50×50px。此尺寸高於 wordmark 的行盒，側欄品牌列的高度 SHALL 由記號決定，MUST NOT 被壓縮。

側欄寬度 MUST NOT 因記號而改變，品牌列 MUST NOT 換行，記號與 wordmark MUST NOT 被裁切。

#### Scenario: 品牌列加高

- **WHEN** 側欄呈現
- **THEN** 品牌列高度為 70px（記號 50px，上 6px、下 14px），專案清單緊接在下

#### Scenario: 一列放得下

- **WHEN** 側欄以既有寬度呈現
- **THEN** 記號與 wordmark 並排於同一列，兩者皆完整可見，該列不換行

### Requirement: 記號的組成

側欄品牌記號 SHALL 由兩部分組成：一圈由細點排成的環，以及位於環中央的終端機提示符號。記號 SHALL 取用既有語意色體系的 accent 色階，MUST NOT 引入新色票。

記號 MUST NOT 以旋轉作為動態——環的輪廓在任何時刻 SHALL 維持固定的大小與角度，動的只有環上各點的位置與明暗。

#### Scenario: 記號呈現

- **WHEN** 使用者開啟 App
- **THEN** 側欄品牌列由左至右為：一個帶終端機提示符號的點環，以及 wordmark "specrun"

#### Scenario: 記號不旋轉

- **WHEN** 記號正在動
- **THEN** 環不旋轉、外緣大小維持不變，中央的提示符號也不隨之移動或轉動；只有環上點的疏密與明暗緩慢流動

### Requirement: 記號的動態與 App 狀態無關

記號的動態 SHALL 恆定不變，MUST NOT 隨載入、刷新、外部檔案變動、任務進度或任何 App 狀態改變速度、形態或方向。記號 MUST NOT 被用作任何狀態指示，也 MUST NOT 被賦予「正在處理」的語意。

#### Scenario: 外部改動不影響記號

- **WHEN** watcher 偵測到外部改檔，清單靜默重載、變更的那一筆高亮、狀態圖示的扇形補間
- **THEN** 記號的動態完全不變

#### Scenario: 載入中不影響記號

- **WHEN** 首次載入顯示佔位列，或使用者按下手動刷新
- **THEN** 記號的動態完全不變

#### Scenario: 錯誤狀態不影響記號

- **WHEN** CLI 不可用，主區呈現常駐錯誤 banner
- **THEN** 記號的動態完全不變
