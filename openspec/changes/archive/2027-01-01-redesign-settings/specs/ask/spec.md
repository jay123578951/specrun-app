# Spec Delta

## MODIFIED Requirements

### Requirement: 用哪一家 AI
提問 SHALL 使用 `ai-tools` 選定的那一家，模型跟著使用者在那個工具裡的設定。已經選過時 SHALL 直接提問，不先檢查登入。每一題 SHALL 寫出是哪一家回答的。問到一半改選另一家時，正在查的問題 SHALL 繼續用原本的那一家。用 Claude Code 時，App SHALL 只沿用使用者設定檔裡的模型，設定檔裡的其他項目（例如公司閘道、取得金鑰的指令）在 Ask 不生效；寫在 shell 設定裡的環境變數照常有效。

#### Scenario: 選過 Codex
- **WHEN** 使用者在 Settings 選了 Codex，送出問題
- **THEN** 由 Codex 查詢並回答，那一題寫著 `OpenAI`

### Requirement: 即時顯示查詢過程
AI 查詢時，那一題 SHALL 顯示進行中、經過的秒數，以及最近 5 個動作。每個動作寫出是讀檔還是搜尋、哪個專案、哪個檔案或搜尋什麼；規格、開發項與 change 的文件 SHALL 寫名稱，其他檔案寫在專案裡的路徑。AI 每做一個動作，畫面 SHALL 在 1 秒內出現，MUST NOT 等到全部查完。回答完成後過程 SHALL 收成一行，寫出查了幾個地方、花了幾秒、哪一家，點了展開全部動作。一個指令讀好幾個檔案時，SHALL 一個檔案算一個動作，同一個指令裡重複的只算一次；被拒絕的讀取也算。只列出檔案而沒有搜尋文字時 SHALL 寫資料夾，整個專案寫 `all files`。認不出的動作 SHALL 只列指令，不寫專案，最多 300 字。還沒有動作時，沒有指定專案的 SHALL 寫 `Finding the right project`，其他寫 `Looking things up`。

#### Scenario: 讀規格
- **WHEN** AI 讀取 `ds` 的 `openspec/specs/badge-application/spec.md`
- **THEN** 畫面出現讀取 `ds` 的規格 `badge-application`，不必等回答完成

#### Scenario: 查完
- **WHEN** AI 做了 8 個動作，花 19 秒回答完
- **THEN** 過程收成 `Looked up 8 places in 19s with Claude`，點了列出 8 個動作

#### Scenario: 認不出的動作
- **WHEN** AI 做了 App 認不出是讀檔還是搜尋的動作
- **THEN** 仍然列出這個動作，查詢不中斷
