# page-navigation Specification

## Purpose

規範 Changes、Specs、Archived、Roadmap 四頁怎麼切換：側欄在目前專案底下列出四頁與各自的數量，主區頂端的頁首寫出現在在哪一頁。四頁的資料都屬於同一個目標專案，入口放在該專案底下，就是在說明這個從屬關係。

## Requirements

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

Park 與 Restore 也算 change 的組成有變。使用者換了 openspec CLI 時 SHALL 重新取得。重新取得失敗時 SHALL 改為留空，MUST NOT 保留舊數字。使用者停在 Specs 或 Archived 頁而數量在背景更新時，側欄先顯示新數字，該頁的清單與總數等使用者按 refresh 才更新。搬移進行中，Changes 的數量 SHALL 與切換選單 `Active` 組的筆數一致。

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
Specs、Archived、Roadmap 三頁的主區頂端 SHALL 為一行：左邊是頁名，右邊是圓形的 refresh。Specs 與 Archived 的總數 SHALL 接在頁名後面，字較小較淡；Roadmap 的數字 SHALL 只在各組標題，MUST NOT 接在頁名後面。頁首 MUST NOT 顯示專案名稱，MUST NOT 有切換頁面的控制。清單往下捲時頁首 SHALL 留在原位。Changes 頁 MUST NOT 有頁首，最上面是 change 的標題列（見 `changes-page`）。

#### Scenario: Specs 頁
- **WHEN** 目標專案有 12 份 spec，使用者進入 Specs 頁
- **THEN** 頁首為 `Specs` 與較小的 `12`，右端是圓形 refresh

#### Scenario: Changes 頁
- **WHEN** 使用者停在 Changes 頁
- **THEN** 主區最上面是正在看的 change 名稱，沒有 `Changes` 這個頁名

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
