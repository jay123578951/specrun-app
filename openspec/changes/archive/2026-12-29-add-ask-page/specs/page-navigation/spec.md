# Spec Delta

## ADDED Requirements

### Requirement: 側欄的 Ask
側欄 SHALL 在 `Projects` 上方列出 `Ask`，有圖示與名稱，沒有數量。點了 SHALL 換到 Ask 頁，`Ask` 以灰底標示並讓輔助工具讀得出來，四頁都 MUST NOT 是灰底，目前專案不變。已經在 Ask 頁時點 `Ask` SHALL 沒有反應。沒有任何專案時 MUST NOT 列出 `Ask`。專案清單很長而捲動時，`Ask` SHALL 留在原位。專案清單有專案、但還沒有目前專案時，也 MUST NOT 列出。

#### Scenario: 進入 Ask
- **WHEN** 目前專案為 `ds`，使用者在 Specs 頁點 `Ask`
- **THEN** 主區換成 Ask 頁，`Ask` 為灰底，`ds` 底下的四頁都不是灰底，`ds` 仍是目前專案

#### Scenario: 從 Ask 回到專案
- **WHEN** 使用者在 Ask 頁點目前專案，或點底下的 Changes
- **THEN** 主區換成該專案的 Changes 頁，接著看離開前的那一筆

#### Scenario: 沒有專案
- **WHEN** 專案清單為空
- **THEN** 側欄沒有 `Ask`

### Requirement: 側欄的 Ask 顯示查詢狀態
有問題還在查時，側欄的 `Ask` 右側 SHALL 顯示進行中。都查完後，有還沒看過的結果時 SHALL 改為圓點；回答成功與沒有成功都算結果，使用者自己按 `Stop` 的不算。打開那一題後就算看過，全部看過時圓點 SHALL 消失。Ask 頁左邊清單裡還沒看過的題目 SHALL 也有圓點。MUST NOT 跳出提示。輔助工具 SHALL 讀得出這兩種狀態。圓點 SHALL 只在這次開著 App 時有效，重開後不保留。輔助工具讀到的文字 SHALL 為 `Looking things up` 與 `New result`。

#### Scenario: 在別的頁時查完
- **WHEN** 使用者送出問題後切到 Changes 頁，回答完成
- **THEN** 側欄的 `Ask` 從進行中變成圓點，沒有跳出提示

#### Scenario: 看過之後
- **WHEN** 使用者打開那一題
- **THEN** 側欄與清單的圓點消失

#### Scenario: 正在看那一題時查完
- **WHEN** 使用者停在 Ask 頁看著那一題，回答完成
- **THEN** 進行中消失，沒有圓點

#### Scenario: 還有別題在查
- **WHEN** 一題查完還沒看，另一題還在查
- **THEN** 側欄的 `Ask` 顯示進行中
