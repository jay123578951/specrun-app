# Spec Delta

## MODIFIED Requirements

### Requirement: 補介紹不影響正在問的問題
問題 SHALL 馬上開始查，MUST NOT 等介紹寫好。這一題開始查之後才寫好的介紹，SHALL 從之後送出的問題開始使用。停止、刪除那一題，或那一題沒有回答成功時，補介紹 SHALL 繼續。補介紹 MUST NOT 讓側欄的 `Ask AI` 顯示進行中，也 MUST NOT 跳出提示。

#### Scenario: 不等介紹
- **WHEN** 使用者送出問題，有 8 個專案要補介紹
- **THEN** 那一題馬上顯示查詢過程

#### Scenario: 停止問題
- **WHEN** 正在補介紹時，使用者按 `Stop` 停止那一題
- **THEN** 那一題停止，介紹繼續寫

#### Scenario: 沒寫成
- **WHEN** 使用者停在 Ask 頁，某個專案的介紹沒寫成
- **THEN** 沒有跳出提示，正在查的問題不受影響
