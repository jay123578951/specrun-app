# Spec Delta

## ADDED Requirements

### Requirement: 傳內容給外部指令
外部指令執行通道 SHALL 讓呼叫端選擇傳一段文字給指令的 stdin，傳完後關閉 stdin。沒有傳內容時行為 MUST NOT 改變。指令沒有讀完就結束時 MUST NOT 視為執行失敗，結果照指令自己的結束代碼。傳送期間逾時、取消與輸出上限 SHALL 照常有效。

#### Scenario: 傳很長的內容
- **WHEN** 前端傳 2 MB 的中文給一個會把 stdin 原樣印出來的指令
- **THEN** 印出的內容跟傳入的完全相同

#### Scenario: 指令不讀 stdin
- **WHEN** 前端傳 2 MB 給一個不讀 stdin、馬上以 0 結束的指令
- **THEN** 得到結束代碼 0，沒有錯誤

#### Scenario: 指令一直不讀
- **WHEN** 前端傳 2 MB 給一個不讀 stdin、也不結束的指令
- **THEN** 到了逾時上限時行程被終止，呼叫端得到逾時結果

### Requirement: 讀取個人的 AI 規則文件
外殼 SHALL 提供讀取使用者個人的 `~/.claude/CLAUDE.md` 與 `~/.codex/AGENTS.md` 的通道，只能讀這兩個檔案，MUST NOT 因此讓前端能讀取同一個資料夾的其他檔案。檔案不存在時 SHALL 回傳沒有內容，MUST NOT 視為錯誤。

#### Scenario: 只有其中一份
- **WHEN** 使用者有 `~/.claude/CLAUDE.md`，沒有 `~/.codex/AGENTS.md`
- **THEN** 前者回傳內容，後者回傳沒有內容

#### Scenario: 其他檔案
- **WHEN** 前端要求讀取 `~/.claude/settings.json`
- **THEN** 該要求被拒絕
