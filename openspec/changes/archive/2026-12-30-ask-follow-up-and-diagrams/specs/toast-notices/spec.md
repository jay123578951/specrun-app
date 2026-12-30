# Spec Delta

## MODIFIED Requirements

### Requirement: 提示的外觀與位置

提示 SHALL 為兩端圓弧的膠囊，圖示、文字與關閉鈕排在同一行，寬度隨文字改變。文字超過寬度上限時 SHALL 換行並完整顯示，MUST NOT 截斷。提示 SHALL 出現在主區底部的水平中間；Ask 頁打開一題、底部有輸入框時，SHALL 改為出現在輸入框上方，MUST NOT 蓋住輸入框，輸入框上方列出工具清單時 SHALL 出現在清單上方；Settings 開啟時 SHALL 疊在 Settings 之上。提示分成三種，底色 SHALL 相同，圖示 SHALL 不同：使用者要做的事完成了是成功，用綠色打勾；沒有做成是失敗，用紅色警示圖示；沒出錯、也沒有完成什麼是單純告知，用灰色資訊圖示。完成的事 MUST NOT 使用灰色資訊圖示。

#### Scenario: 只有一句話的失敗

- **WHEN** 使用者點 proposal 裡的外部連結而開啟失敗
- **THEN** 主區底部中間出現一個單行的膠囊，由左到右為紅色警示圖示、`Could not open this link.`、關閉鈕

#### Scenario: 單純告知

- **WHEN** 使用者加入一個已經在清單裡的專案
- **THEN** 出現的膠囊使用灰色資訊圖示，底色與失敗的提示相同

#### Scenario: 成功
- **WHEN** 使用者推送 `main` 成功
- **THEN** 出現的膠囊使用綠色打勾，文字為 `Pushed to origin/main`，底色與其他提示相同

#### Scenario: 名稱很長

- **WHEN** 要跳去的 change 名為 `2026-09-08-badge-save-gate-and-case-visibility` 而且找不到
- **THEN** 膠囊換成兩行，名稱與後面的說明都完整顯示

#### Scenario: Settings 開著

- **WHEN** Settings 開啟中，使用者按下開啟所在位置而失敗
- **THEN** 提示出現在 Settings 之上，看得到也關得掉

#### Scenario: 視窗很窄

- **WHEN** 視窗寬度為 900px 且提示文字超過一行
- **THEN** 膠囊縮窄並換行，不超出主區左右兩側

#### Scenario: Ask 頁的輸入框
- **WHEN** 使用者在 Ask 頁打開一題，按下 `Copy image` 成功
- **THEN** 提示出現在輸入框上方，輸入框與它的按鈕都看得到也按得到
