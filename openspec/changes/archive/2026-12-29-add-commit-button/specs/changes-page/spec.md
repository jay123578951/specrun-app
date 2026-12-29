# Spec Delta

## MODIFIED Requirements

### Requirement: 換走時的提示
因為推上遠端而換走時，SHALL 出現一則成功的提示，寫出換走的那一筆，例如 `add-report pushed`。專案沒有遠端時 SHALL 寫 `add-report committed`。名稱 MUST NOT 含日期前綴。一次換走 SHALL 只有一則提示；在 App 裡推送或 commit 而換走時，SHALL 取代 `Pushed to origin/main` 或 `Committed to main` 那一則，MUST NOT 兩則同時出現。推送時不在 Changes 頁，或還在等封存清單時離開的，回來後 3 秒內讀到它已經推上去時 SHALL 直接顯示別筆，MUST NOT 出現提示。3 秒內沒讀到或讀不到 git 時先留在原本那一筆，之後換走 SHALL 照樣出現提示。

#### Scenario: 推送成功
- **WHEN** 使用者正在看的 `2026-12-26-add-report` 推上遠端，主區換成 `fix-login`
- **THEN** 內容區底部中間出現綠色打勾的 `add-report pushed`，6 秒後消失

#### Scenario: 在 App 裡推送
- **WHEN** 使用者正在看還沒推的 `add-report`，在 Git 區推送 `main` 成功，主區換成 `fix-login`
- **THEN** 畫面上只有一則 `add-report pushed`，沒有 `Pushed to origin/main`

#### Scenario: 一次推好幾筆
- **WHEN** 有 3 筆還沒推的封存，使用者正在看其中的 `add-report`，一次推送成功
- **THEN** 只有一則 `add-report pushed`

#### Scenario: 沒有別筆可看
- **WHEN** 使用者正在看唯一一筆封存的 `add-report`，沒有進行中的 change，推送成功
- **THEN** 主區為 `No active changes`，提示照樣出現，不蓋住右欄

#### Scenario: 專案沒有遠端
- **WHEN** 專案沒有設定遠端，正在看的 `add-report` 封存並 commit 後換走
- **THEN** 提示為 `add-report committed`

#### Scenario: 人在別的頁面
- **WHEN** 使用者看著還沒推的 `add-report` 切到 Specs 頁，期間它被推上遠端，之後回到 Changes 頁
- **THEN** 主區為最近修改的那一筆，沒有提示

#### Scenario: 回來時讀得很慢
- **WHEN** 使用者從 Specs 頁回到 Changes 頁，等超過 3 秒而先留在 `add-report`，之後才讀到它已經推上去
- **THEN** 這時主區換到最近修改的那一筆，並出現 `add-report pushed`

#### Scenario: 回來時讀不到 git
- **WHEN** 使用者看著還沒推的 `add-report` 切到 Specs 頁，期間它被推上遠端，回到 Changes 頁時 git 讀取失敗，下一次才讀到
- **THEN** 主區先留在 `add-report`，讀到時換到最近修改的那一筆，並出現 `add-report pushed`

#### Scenario: 等待時離開 Changes 頁
- **WHEN** 正在看的 `add-report` 已推上去、還在等封存清單，使用者切到 Specs 頁再回來
- **THEN** 主區換到最近修改的那一筆，沒有提示

#### Scenario: 動作還沒結束就讀到已經推上去
- **WHEN** 使用者正在看 `add-report`，App 裡的合併或推送還在進行，這時讀到它已經推上去
- **THEN** 主區先留在 `add-report`，動作結束後才換走並出現 `add-report pushed`

#### Scenario: 在 App 裡 commit
- **WHEN** 專案沒有設定遠端，使用者看著剛封存的 `add-report`，在 Git 區 commit 成功
- **THEN** 畫面上只有一則 `add-report committed`，沒有 `Committed to main`
