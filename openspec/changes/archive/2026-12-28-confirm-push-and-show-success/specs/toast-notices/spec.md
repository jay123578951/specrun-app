# Spec Delta

## MODIFIED Requirements

### Requirement: 提示的外觀與位置

提示 SHALL 為兩端圓弧的膠囊，圖示、文字與關閉鈕排在同一行，寬度隨文字改變。文字超過寬度上限時 SHALL 換行並完整顯示，MUST NOT 截斷。提示 SHALL 出現在主區底部的水平中間，Settings 開啟時 SHALL 疊在 Settings 之上。提示分成三種，底色 SHALL 相同，圖示 SHALL 不同：使用者要做的事完成了是成功，用綠色打勾；沒有做成是失敗，用紅色警示圖示；沒出錯、也沒有完成什麼是單純告知，用灰色資訊圖示。完成的事 MUST NOT 使用灰色資訊圖示。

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

### Requirement: 提示能被輔助工具讀到

失敗的提示出現時 SHALL 立即由螢幕閱讀器讀出，成功與單純告知的提示 SHALL 等目前的朗讀結束再讀出。提示出現時 MUST NOT 搶走鍵盤焦點。焦點在任務的 checkbox 上而任務內容重新顯示時，焦點 SHALL 留在同一項任務上；檔案被外部改動而認不出同一項任務時，MUST NOT 把焦點放到別項任務。使用者的系統設定為減少動態效果時，提示的進出場 SHALL 只有淡入淡出，沒有位移。

#### Scenario: 不搶焦點

- **WHEN** 使用者用鍵盤勾選任務而寫入失敗
- **THEN** 失敗提示出現並被讀出，焦點仍在原本的 checkbox 上

#### Scenario: 上方多了一項任務

- **WHEN** 焦點在任務 1.2 的 checkbox 上，外部在它上面插入一項任務
- **THEN** 重新顯示後焦點仍在 1.2，按空白鍵勾選的是 1.2

#### Scenario: 該項任務被外部刪掉

- **WHEN** 焦點在任務 1.2 的 checkbox 上，外部把 1.2 刪掉
- **THEN** 重新顯示後焦點不在任何 checkbox 上，按空白鍵不會勾選任何任務

#### Scenario: 減少動態效果

- **WHEN** 系統設定為減少動態效果，出現一則提示
- **THEN** 提示在原位淡入，沒有由下往上移動
