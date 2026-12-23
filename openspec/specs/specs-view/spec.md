# specs-view Specification

## Purpose

Specs 頁：以清單呈現目標專案的所有 capability spec，並在清單旁顯示單一 spec 全文，涵蓋載入、空、錯誤狀態與鍵盤行為。

## Requirements

### Requirement: Specs 清單
主區切至 Specs 頁時 SHALL 以清單列出目標專案的所有 capability spec，每一筆 SHALL 含 spec 名稱與 requirement 數（如 `15 requirements`），MUST NOT 有狀態圖示；資料 SHALL 來自單次引擎清單呼叫，排序沿用引擎輸出，UI 不自行加工或排序。UI 文案 SHALL 一律使用英文。

#### Scenario: 列表顯示
- **WHEN** 目標專案有 5 個 capability spec
- **THEN** Specs 頁列出 5 筆，各筆顯示名稱與 requirement 數，順序與引擎輸出一致

#### Scenario: 載入中
- **WHEN** Specs 頁首次載入尚未取得資料
- **THEN** 顯示佔位列（見 `change-list`「首次載入顯示佔位列」），不顯示空狀態文案

### Requirement: spec 的詳情
點擊一筆 SHALL 在清單旁打開該 spec 的 Markdown 全文，唯讀，沒有分頁。並排、動畫、版面與切換另一筆 SHALL 與 `artifact-view` 相同。狀態列 SHALL 顯示 requirement 數。再點一次目前這一筆 SHALL 收合。

只有一個 requirement 時 SHALL 寫成 `1 requirement`，清單相同。內容讀取中 SHALL 顯示與 change 詳情相同的佔位文字行。

#### Scenario: 打開詳情
- **WHEN** 使用者點擊某份 spec
- **THEN** 清單縮窄，右側出現該 spec 的全文，該筆為選中的底色

#### Scenario: 狀態列
- **WHEN** 使用者打開有 15 個 requirement 的 spec
- **THEN** 名稱下方顯示 `15 requirements`，沒有狀態圖示

#### Scenario: 再點一次收合
- **WHEN** 詳情開啟中，使用者再點一次目前這一筆
- **THEN** 詳情收合，清單恢復全寬

### Requirement: 鍵盤行為
面板開啟期間 SHALL 支援 ↑↓ 鍵切換相鄰 spec 與 Esc 收合面板，行為與 `artifact-view`「詳情開啟時切換到另一筆」一致；面板未開啟時鍵盤 MUST NOT 搶任何行為。

#### Scenario: 方向鍵切換
- **WHEN** 面板開啟中，使用者按 ↓
- **THEN** 面板切換至清單中的下一個 spec，該筆為選中的底色並捲進視野

#### Scenario: Esc 收合
- **WHEN** 面板開啟中，使用者按 Esc
- **THEN** 面板收合

### Requirement: 切頁即關與重新載入
自 Specs 頁切至其他頁（或切換專案）時 SHALL 關閉開啟中的詳情面板且不保留開啟狀態；每次進入 Specs 頁 SHALL 重新載入清單資料，系統 MUST NOT 為 Specs 頁擴充檔案變動監看。

#### Scenario: 切頁關閉
- **WHEN** Specs 頁面板開啟中，使用者切至 Changes 頁再切回 Specs 頁
- **THEN** 回到 Specs 頁時為全寬清單（面板未開啟），清單資料重新載入

### Requirement: 空與錯誤狀態
目標專案無任何 spec 時 SHALL 顯示空狀態文案；載入失敗時 SHALL 依 gateway 錯誤分類分層呈現，語意與 change 清單的錯誤呈現一致（CLI 不可用為常駐提示、其餘為頁內錯誤狀態），MUST NOT 靜默留白。

#### Scenario: 空狀態
- **WHEN** 目標專案的 specs 目錄不存在或無任何 spec
- **THEN** Specs 頁顯示空狀態文案

#### Scenario: 載入失敗
- **WHEN** 引擎清單呼叫失敗
- **THEN** Specs 頁顯示對應錯誤狀態與訊息，可手動重試
