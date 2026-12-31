# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: 側欄的 Ask`
- TO: `### Requirement: 側欄的 Ask AI`
- FROM: `### Requirement: 側欄的 Ask 顯示查詢狀態`
- TO: `### Requirement: 側欄的 Ask AI 顯示查詢狀態`

## ADDED Requirements

### Requirement: Ask AI 的說明
滑鼠停在 `Ask AI` 上或用鍵盤選到時，名稱下方 SHALL 出現說明 `About your projects`，離開後收起。說明出現與收起時，這一項的高度與下方的內容 MUST NOT 移動。用鍵盤選到時說明 SHALL 直接出現；系統設定為減少動態效果時，名稱 MUST NOT 有移動的過程。輔助工具 SHALL 一直讀得到說明。

#### Scenario: 滑鼠停在 Ask AI 上
- **WHEN** 使用者在 Changes 頁，把滑鼠停在 `Ask AI` 上
- **THEN** 名稱往上移一點，下面出現 `About your projects`；整項有很淡的底色，圖示自己的底消失；`Projects` 標題與清單沒有移動

#### Scenario: 用鍵盤選到
- **WHEN** 使用者用 Tab 選到 `Ask AI`
- **THEN** 說明直接出現，沒有動態

#### Scenario: 滑鼠只是經過
- **WHEN** 滑鼠快速劃過 `Ask AI`，沒有停留
- **THEN** 說明沒有出現

## MODIFIED Requirements

### Requirement: 側欄的 Ask AI
側欄 SHALL 在 `Projects` 上方列出 `Ask AI`，有圖示與名稱，沒有數量。圖示 SHALL 為代表 AI 的星星，後面有一塊淡色的底，MUST NOT 使用問號。名稱 SHALL 與專案名稱左緣對齊。

整項有底色時（滑鼠移上去或停在 Ask 頁），圖示自己的底 SHALL 消失，MUST NOT 疊成兩層。

點了 SHALL 換到 Ask 頁，`Ask AI` 以灰底標示並讓輔助工具讀得出來，四頁都 MUST NOT 是灰底，目前專案不變。已經在 Ask 頁時點 `Ask AI` SHALL 沒有反應。沒有任何專案時 MUST NOT 列出 `Ask AI`。專案清單很長而捲動時，`Ask AI` SHALL 留在原位。專案清單有專案、但還沒有目前專案時，也 MUST NOT 列出。

#### Scenario: 進入 Ask
- **WHEN** 目前專案為 `ds`，使用者在 Specs 頁點 `Ask AI`
- **THEN** 主區換成 Ask 頁，`Ask AI` 為灰底，`ds` 底下的四頁都不是灰底，`ds` 仍是目前專案

#### Scenario: 從 Ask 回到專案
- **WHEN** 使用者在 Ask 頁點目前專案，或點底下的 Changes
- **THEN** 主區換成該專案的 Changes 頁，接著看離開前的那一筆

#### Scenario: 沒有專案
- **WHEN** 專案清單為空
- **THEN** 側欄沒有 `Ask AI`

#### Scenario: 停在 Ask 頁
- **WHEN** 主區在 Ask 頁，滑鼠不在側欄上
- **THEN** `Ask AI` 整項為灰底，圖示沒有自己的底，說明沒有出現

### Requirement: 側欄的 Ask AI 顯示查詢狀態
有問題還在查時，側欄的 `Ask AI` 右側 SHALL 顯示進行中。都查完後，有還沒看過的結果時 SHALL 改為圓點；回答成功與沒有成功都算結果，使用者自己按 `Stop` 的不算。打開那一題後就算看過，全部看過時圓點 SHALL 消失。Ask 頁左邊清單裡還沒看過的題目 SHALL 也有圓點。MUST NOT 跳出提示。輔助工具 SHALL 讀得出這兩種狀態。圓點 SHALL 只在這次開著 App 時有效，重開後不保留。輔助工具讀到的文字 SHALL 為 `Looking things up` 與 `New result`。進行中與圓點 SHALL 為同一種灰色，MUST NOT 隨滑鼠移上去或停在 Ask 頁而改變。

#### Scenario: 在別的頁時查完
- **WHEN** 使用者送出問題後切到 Changes 頁，回答完成
- **THEN** 側欄的 `Ask AI` 從進行中變成圓點，沒有跳出提示

#### Scenario: 看過之後
- **WHEN** 使用者打開那一題
- **THEN** 側欄與清單的圓點消失

#### Scenario: 正在看那一題時查完
- **WHEN** 使用者停在 Ask 頁看著那一題，回答完成
- **THEN** 進行中消失，沒有圓點

#### Scenario: 還有別題在查
- **WHEN** 一題查完還沒看，另一題還在查
- **THEN** 側欄的 `Ask AI` 顯示進行中

#### Scenario: 滑過時狀態的顏色不變
- **WHEN** 有問題還在查，使用者把滑鼠移到 `Ask AI` 上
- **THEN** 進行中的顏色跟平常相同
