# archived-view Specification

## Purpose

Archived 頁：以清單呈現目標專案的 archived change（名稱、歸檔日期、任務進度），並在清單旁以唯讀詳情回顧單一 archived change 的各 artifact 與 delta spec，涵蓋載入、空、錯誤狀態與鍵盤行為。

## Requirements

### Requirement: Archived 清單
主區切至 Archived 頁時 SHALL 列出目標專案 `openspec/changes/archive/` 下的所有 archived change；清單與進度 SHALL 來自 openspec CLI 的 archived 清單（見 openspec-gateway「archived 清單以單次 CLI 呼叫取得」），MUST NOT 自行列舉目錄或解析 `tasks.md` 取得清單與進度。每一筆 SHALL 以狀態圖示開頭，並顯示：change 名稱（目錄名去除 `YYYY-MM-DD-` 日期前綴）、archived 日期（由該前綴解析；解析不到則不顯示日期，MUST NOT 顯示佔位文字）、tasks 進度（CLI 回報的完成數／總數；總數為 0 則不顯示進度）。日期 MUST NOT 取自 CLI 回報的修改時間——那是檔案最後修改的時刻，不是歸檔日。全完成的圖示與進度 SHALL 為灰色，未全完成的圖示 SHALL 為橘色（歸檔時未完成是值得一眼看到的異常訊號）。每一筆的排法 SHALL 與 `change-list`「清單每一筆的內容」相同，但沒有摘要。UI 文案 SHALL 一律使用英文。

#### Scenario: 列表顯示
- **WHEN** archive 目錄下有 10 個 archived change 目錄
- **THEN** Archived 頁列出 10 筆，各筆顯示狀態圖示、去前綴名稱、任務進度與日期

#### Scenario: 未完成即醒目
- **WHEN** 某 archived change 的 tasks.md 為 7/9 完成
- **THEN** 該筆的圖示為橘色的圓圈加扇形，與全完成的灰色打勾分得出來

#### Scenario: 目錄名無日期前綴
- **WHEN** 某 archived change 目錄名不含 `YYYY-MM-DD-` 前綴
- **THEN** 該筆顯示完整目錄名為名稱、不顯示日期，清單仍正常呈現

#### Scenario: 日期不受檔案修改時間影響
- **WHEN** 目錄 `2026-08-14-add-x` 內的檔案在 2026-10-01 被修改過
- **THEN** 該筆顯示的日期為 2026-08-14，排序位置也依 2026-08-14 決定

#### Scenario: 進度與 Changes 頁同一套算法
- **WHEN** 同一份 tasks.md 內容分別出現在一個進行中 change 與一個 archived change
- **THEN** 兩頁顯示的完成數與總數相同

#### Scenario: 載入中
- **WHEN** Archived 頁首次載入尚未取得資料
- **THEN** 顯示佔位列（見 `change-list`「首次載入顯示佔位列」），不顯示空狀態文案

### Requirement: 清單排序
清單 SHALL 依 archived 日期新→舊排序；同日期依名稱字母序；無法解析日期者排在最後（依名稱字母序）。UI MUST NOT 提供排序切換。

#### Scenario: 混合排序
- **WHEN** 清單含兩筆同日、一筆較舊、一筆無日期前綴的 archived change
- **THEN** 順序為：同日兩筆（名稱字母序）→ 較舊一筆 → 無日期一筆

### Requirement: 封存 change 的詳情（唯讀）
點擊一筆 SHALL 在清單旁打開該封存 change 的詳情，整份唯讀，tasks 的勾選框 MUST NOT 可勾選。分頁 SHALL 現場列舉，順序為 proposal → design → 各 delta spec（名為 `specs/<capability-path>`，字母序）→ tasks → 其他 `*.md`（字母序），只列實際存在的檔案。並排、動畫、版面、分頁外觀與切換另一筆 SHALL 與 `artifact-view` 相同。狀態列 SHALL 為狀態圖示加 `n of m tasks done`、`Archived <日期>`，取不到的項目不顯示。

封存的 change 沒有任務時，狀態列 MUST NOT 顯示圖示與進度。內容讀取中 SHALL 顯示與 change 詳情相同的佔位文字行。

#### Scenario: 打開詳情
- **WHEN** 使用者點擊某筆封存的 change
- **THEN** 清單縮窄，右側出現詳情，分頁依規定順序列出實際存在的檔案，預設顯示第一個

#### Scenario: 狀態列
- **WHEN** 使用者打開 2026-08-14 封存、7/8 完成的 change
- **THEN** 狀態列為橘色圖示、`7 of 8 tasks done`、`Archived 2026-08-14`

#### Scenario: delta spec 分頁
- **WHEN** 該 change 的 `specs/` 下有 `change-list/spec.md`
- **THEN** 分頁含 `specs/change-list`，點擊後唯讀顯示全文

#### Scenario: tasks 唯讀
- **WHEN** 使用者在 tasks 分頁點擊任一勾選框
- **THEN** 勾選狀態不變，沒有任何寫入

#### Scenario: 與 change 詳情一致
- **WHEN** 使用者先後在 Changes 頁與 Archived 頁看同一種檔案
- **THEN** 兩頁的分頁外觀與內文呈現相同；標題列與右欄只有 Changes 頁有

### Requirement: 鍵盤行為
面板開啟期間 SHALL 支援 ↑↓ 鍵切換相鄰 archived change 與 Esc 收合面板，行為與 `artifact-view`「詳情開啟時切換到另一筆」一致；面板未開啟時鍵盤 MUST NOT 搶任何行為。

#### Scenario: 方向鍵切換
- **WHEN** 面板開啟中，使用者按 ↓
- **THEN** 面板切換至清單中的下一個 archived change，該筆為選中的底色並捲進視野

#### Scenario: Esc 收合
- **WHEN** 面板開啟中，使用者按 Esc
- **THEN** 面板收合

### Requirement: 切頁即關與重新載入
自 Archived 頁切至其他頁（或切換專案）時 SHALL 關閉開啟中的詳情面板且不保留開啟狀態；每次進入 Archived 頁 SHALL 重新載入清單資料，系統 MUST NOT 為 Archived 頁擴充檔案變動監看。

#### Scenario: 切頁關閉
- **WHEN** Archived 頁面板開啟中，使用者切至 Changes 頁再切回 Archived 頁
- **THEN** 回到 Archived 頁時為全寬清單（面板未開啟），清單資料重新載入

### Requirement: 空與錯誤狀態
目標專案無 archive 目錄或其下無任何 archived change 時 SHALL 顯示空狀態文案；無目標專案、非 openspec 專案、讀取失敗各情境 SHALL 分層呈現，語意與 Specs 頁的分層一致，MUST NOT 靜默留白。讀取失敗 SHALL 可手動重試。

CLI 不可用與 CLI 版本低於 1.14 SHALL 各自呈現，兩者都 SHALL 附開啟 Settings 的入口，MUST NOT 提供重試——兩者都要使用者換或升級 CLI 才解得開。版本過舊的說明 SHALL 指出 Archived 頁需要 openspec 1.14 以上。系統 MUST NOT 在 CLI 版本過舊時改以直接讀取目錄呈現清單。

#### Scenario: 空狀態
- **WHEN** 目標專案的 `openspec/changes/archive/` 不存在或為空
- **THEN** Archived 頁顯示空狀態文案，不顯示錯誤

#### Scenario: 讀取失敗
- **WHEN** 清單讀取因 CLI 呼叫或解析失敗未完成
- **THEN** Archived 頁顯示錯誤狀態與訊息，可手動重試

#### Scenario: 單一 change 讀取失敗不拖垮清單
- **WHEN** 清單中某個 archived change 的 tasks.md 讀取失敗
- **THEN** 該卡仍顯示名稱與日期（不顯示進度），其他卡片正常

#### Scenario: CLI 不可用
- **WHEN** 找不到 openspec 執行檔時進入 Archived 頁
- **THEN** Archived 頁顯示 CLI 不可用的說明與 Open settings 入口，不顯示重試

#### Scenario: CLI 版本過舊
- **WHEN** 目前生效的 openspec 為 1.13.2 時進入 Archived 頁
- **THEN** Archived 頁說明需要 openspec 1.14 以上並附 Open settings 入口，不顯示重試，也不顯示任何 archived 卡片

#### Scenario: 升級後回到 Archived 頁
- **WHEN** 使用者在終端機把 openspec 升到 1.14 以上，再從其他頁切回 Archived 頁
- **THEN** 清單重新載入並正常呈現，不再顯示版本過舊
