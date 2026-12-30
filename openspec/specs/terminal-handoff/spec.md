# terminal-handoff Specification

## Purpose

讓使用者把 Ask 的一次問答帶到終端機裡的 AI 工具接著談，不用自己切換資料夾，也不用把問題、結論與來源重講一遍。

## Requirements

### Requirement: 帶到終端機的入口
每一次成功的回答下方 SHALL 有 `Continue in <終端機>`，排在 `Copy answer` 右邊，以前問過的題目也有。查詢中、已停止與沒有回答成功的那一次 MUST NOT 有。按下 SHALL 直接打開終端機，MUST NOT 先要使用者輸入或選擇。App 不在 macOS 上執行時 MUST NOT 有這顆按鈕。

#### Scenario: 按一次就打開
- **WHEN** 使用者選過 Rex，按下回答下方的 `Continue in Rex`
- **THEN** Rex 直接打開，畫面沒有展開任何東西

#### Scenario: 沒有回答成功
- **WHEN** 一次提問被使用者停止
- **THEN** 那一次下方沒有 `Continue in Rex`

### Requirement: 帶過去的內容
帶過去的內容 SHALL 有這一次的問題、回答與來源。回答 SHALL 是原文，圖保留產生它的文字；第二到第五級的標題 SHALL 降一級，才不會跟帶過去內容的段落標題混在一起，程式碼區塊裡的 `#` 不動。來源 SHALL 寫出檔案的完整位置、行號與說明，同一個檔案有好幾條說明時一條一行。沒有來源時 SHALL 省略那一段。交給 Codex 時 MAY 在 `$名稱` 的 `$` 後面加一個看不見的字元。

#### Scenario: 有來源的回答
- **WHEN** 使用者在一個有兩個來源的回答按下 `Continue in Rex`
- **THEN** AI 收到問題、回答，以及每個來源的完整位置與行號

#### Scenario: 內容含有特殊符號
- **WHEN** 問題以 `-` 開頭，回答含有引號、`$(...)`、反引號與換行
- **THEN** AI 收到原樣的文字，其中沒有任何一段被當成指令執行

#### Scenario: 回答裡有標題
- **WHEN** 回答有一個 `## 步驟` 的標題與一段含 `# 註解` 的程式碼
- **THEN** AI 收到 `### 步驟`，程式碼裡的 `# 註解` 不變

### Requirement: 帶過去前面的問答
追問過的題目，SHALL 一併帶前面每一次的問題、回答與來源，到按下的那一次為止，之後的 MUST NOT 帶。前面沒有回答成功的那一次 SHALL 寫明沒有回答。查詢過程 MUST NOT 帶。

#### Scenario: 按第三次的回答
- **WHEN** 一題有四次問答，使用者在第三次的回答打開終端機
- **THEN** AI 收到第一到第三次的問題與回答，沒有第四次

#### Scenario: 前面有一次停止
- **WHEN** 第二次提問被停止，使用者在第三次的回答打開終端機
- **THEN** AI 收到第二次的問題，並寫明沒有回答

### Requirement: 請 AI 先問使用者想做什麼
帶過去的內容 SHALL 寫明回答是 AI 整理的、可能有誤，並請 AI 先讀來源核對，再問使用者接下來想做什麼，確認意圖之後才動手。SHALL 請 AI 在使用者開口之前不要修改檔案，並用使用者的語言回答。

#### Scenario: 打開之後
- **WHEN** 使用者按下 `Continue in Rex`
- **THEN** 帶過去的內容請 AI 先核對來源，再問使用者接下來想做什麼

### Requirement: 選擇終端機
`Continue in <終端機>` 旁 SHALL 有一顆箭頭，按下列出可以用的終端機。選了 SHALL 立即換掉每一個回答的按鈕名稱並記住，MUST NOT 直接打開。選擇 SHALL 在重開 App 後保留、所有專案共用，網頁版與桌面版共用同一個。還沒選過時 SHALL 是 Terminal。只有一個可以用時 MUST NOT 有箭頭。記不住時 SHALL 照樣使用這次的選擇。

#### Scenario: 選一次就記住
- **WHEN** 使用者選了 Rex，重開 App 後打開另一題
- **THEN** 按鈕寫著 `Continue in Rex`

#### Scenario: 只是選
- **WHEN** 使用者在選單點 Ghostty
- **THEN** 選單收起，按鈕變成 `Continue in Ghostty`，沒有打開任何終端機

#### Scenario: 設定檔不能寫入
- **WHEN** 設定檔不能寫入，使用者選了 Rex
- **THEN** 這次執行期間都是 `Continue in Rex`，重開 App 後回到原本的

### Requirement: 列出哪些終端機
選單 SHALL 只列 App 支援、而且這台電腦有裝的終端機。每次打開一題與打開選單時 SHALL 重新確認。確認時 MUST NOT 啟動任何終端機。第一次還沒查到之前，按鈕 SHALL 寫 `Continue in terminal`，不能按。記住的終端機已經移除時 SHALL 改用 Terminal，裝回來之後 SHALL 恢復。查不出有裝哪些，或網頁版連不到伺服器時 SHALL 只列 Terminal。

#### Scenario: 剛裝好
- **WHEN** App 開著時使用者裝好 Ghostty，再打開選單
- **THEN** 選單裡有 Ghostty，不用重開 App

#### Scenario: 沒裝的
- **WHEN** 這台電腦沒有 iTerm
- **THEN** 選單裡沒有 iTerm

#### Scenario: 記住的被移除
- **WHEN** 使用者選過 Rex，之後移除 Rex，再打開一題
- **THEN** 按鈕寫著 `Continue in Terminal`

### Requirement: 開在哪個資料夾
SHALL 開在回答列出的第一個專案的資料夾。回答沒有寫出查了哪個專案時，SHALL 依序改用查詢過程中查過的、使用者指定的、側欄目前的專案。查詢過程中查過、不在清單上、使用者也沒有指定的專案 SHALL 略過。滑鼠移到按鈕上時 SHALL 寫出會開在哪個專案。側欄目前開著、還沒加進清單的專案也 SHALL 可以打開。

#### Scenario: 好幾個專案
- **WHEN** 回答查了 `ds` 與 `ui`，使用者按下 `Continue in Rex`
- **THEN** 終端機開在 `ds` 的資料夾，帶過去的內容有兩個專案的來源

#### Scenario: 沒有寫出專案
- **WHEN** 回答沒有寫出查了哪個專案，查詢過程查過 `ui`
- **THEN** 終端機開在 `ui` 的資料夾

### Requirement: 用哪一家 AI
SHALL 打開 `ai-tools` 選定的那一家，即使回答的是另一家。還沒選過時 SHALL 用回答這一次的那一家。MUST NOT 檢查登入狀態；還沒登入時由那個工具在終端機裡請使用者登入。

#### Scenario: 選了另一家
- **WHEN** 回答是 Claude Code 寫的，使用者之後在 Settings 改選 Codex，再按下 `Continue in Rex`
- **THEN** 打開的是 Codex

#### Scenario: 還沒選過
- **WHEN** 使用者沒選過用哪一家，在 Claude Code 寫的回答按下 `Continue in Rex`
- **THEN** 打開的是 Claude Code

#### Scenario: 已經登出
- **WHEN** 使用者選過 Claude Code，但它已經登出，按下 `Continue in Rex`
- **THEN** 照樣打開 Rex，由 Claude Code 在裡面請使用者登入

### Requirement: 打開終端機
按 `Continue in <終端機>` SHALL 讓選定的終端機移到最前面，在專案資料夾啟動 AI 工具，並把內容當成第一句話送出。MUST NOT 影響終端機裡已經開著的工作。環境 SHALL 跟使用者自己打開終端機時相同。AI 工具結束後，終端機 SHALL 留在專案資料夾，可以繼續打指令。Rex 有好幾個 session 時 SHALL 開在 Rex 視窗正在顯示的那一個，查不出來就用第一個。終端機打開後才發現進不了專案資料夾時，MUST NOT 在別的資料夾執行 AI 工具，SHALL 停在可以打指令的狀態。成功後 SHALL 跳出綠色提示。打開期間按鈕 SHALL 顯示進行中，按鈕與箭頭 SHALL 不能再按。

#### Scenario: 打開 Rex
- **WHEN** 使用者選 Rex 並按下 `Continue in Rex`
- **THEN** Rex 移到最前面，新的分頁在專案資料夾裡執行 Claude Code，AI 已經開始讀來源；App 跳出 `Opened in Rex`

#### Scenario: 終端機裡有別的工作
- **WHEN** Terminal 裡有一個正在執行的指令，使用者按下 `Continue in Terminal`
- **THEN** 那個指令繼續執行，新的對話在另一個分頁或視窗

#### Scenario: 終端機沒有開著
- **WHEN** Rex 沒有在執行，使用者按下 `Continue in Rex`
- **THEN** Rex 啟動並開始新的對話

#### Scenario: 結束 AI 工具
- **WHEN** 使用者在打開的終端機裡結束 Claude Code
- **THEN** 終端機沒有關掉，停在專案資料夾

#### Scenario: 連按兩次
- **WHEN** 使用者很快地按了兩次 `Continue in Rex`
- **THEN** 只多一個分頁

### Requirement: 打不開的時候
沒有打開時 SHALL 跳出紅色提示並寫出原因，按鈕 SHALL 可以再按。成功與失敗的提示 SHALL 只留最後一則。60 秒內沒有打開 SHALL 算打不開。macOS 不允許 Specrun 控制那個終端機時，SHALL 寫出要到系統設定的哪裡打開。專案已經移出清單、資料夾不存在，或內容超過 512 KB 時，MUST NOT 打開終端機，SHALL 寫出原因。終端機打開後才發現 AI 工具沒有安裝時，SHALL 在終端機裡寫明。

#### Scenario: 終端機回報錯誤
- **WHEN** Rex 回報錯誤而沒有打開
- **THEN** 跳出紅色提示並寫出原因，按鈕可以再按

#### Scenario: 專案移出清單
- **WHEN** 使用者把 `ds` 移出專案清單，再從以前的回答按 `Continue in Rex`
- **THEN** 紅色提示寫明 `ds` 已經不在專案清單，沒有打開終端機

#### Scenario: AI 工具已經移除
- **WHEN** 使用者選過 Codex，之後移除了 Codex，按下 `Continue in Terminal`
- **THEN** 終端機打開並寫明找不到 Codex，停在專案資料夾

#### Scenario: 不允許控制終端機
- **WHEN** macOS 詢問要不要允許 Specrun 控制 Ghostty，使用者按了不允許
- **THEN** 紅色提示寫明到 `System Settings › Privacy & Security › Automation` 打開

### Requirement: 內容不外流
內容 MUST NOT 出現在終端機的指令紀錄裡。為了交給終端機而暫時存下來的檔案，SHALL 只有使用者自己讀得到，AI 工具開始後 SHALL 刪除。打不開時 SHALL 一併刪除。終端機沒有用到的，下次打開時 SHALL 清掉一小時以前留下的，MUST NOT 刪到另一個正在啟動的終端機要用的。App 只 SHALL 把內容交給選定的 AI 工具。

#### Scenario: 查看指令紀錄
- **WHEN** 使用者打開過終端機，結束 AI 工具後按 ↑ 查看之前的指令
- **THEN** 沒有出現問題或回答的內容

#### Scenario: 暫存的檔案
- **WHEN** AI 工具已經開始讀來源
- **THEN** 暫存的檔案已經不在
