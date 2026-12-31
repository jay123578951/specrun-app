# Spec Delta

## MODIFIED Requirements

### Requirement: 推上遠端後換走
App 讀到正在看的封存已經推上任何一條遠端分支時，主區 SHALL 換到進行中與還沒推的封存之中最近修改的一筆，從最上面開始；一筆都沒有時 SHALL 顯示 `No active changes`。專案沒有遠端時，封存並 commit 後 SHALL 同樣換走。在 App 或別的工具推送 SHALL 一樣處理；在別的工具推送時 MUST NOT 要求使用者切回 App 視窗。MUST NOT 要求它已經合併，也 MUST NOT 要求分支已經刪除。還不能確定推上去時 MUST NOT 換走。還沒封存的 change MUST NOT 因為推送而換走。

#### Scenario: 在 App 裡推送
- **WHEN** 使用者正在看還沒推的 `add-report`，另有 `fix-login` 進行中，按下 Git 區的 `Push` 且推送成功
- **THEN** 主區換成 `fix-login` 並從最上面開始，使用者不用再按任何東西

#### Scenario: 在別的工具推送
- **WHEN** 使用者正在看還沒推的 `add-report`，在終端機推送成功，再切回 App 視窗
- **THEN** 主區換成最近修改的那一筆

#### Scenario: 並排時推送
- **WHEN** App 與終端機並排，使用者正在看還沒推的 `add-report`，在終端機推送成功，沒有點 App
- **THEN** 約 1 秒後主區換成最近修改的那一筆，並出現 `add-report pushed`

#### Scenario: 分好幾次推送
- **WHEN** App 與終端機並排，使用者正在看還沒推的 `add-report`，另有還沒推的 `fix-login` 是最近修改的，在終端機先推 `add-report`，十幾秒後再推 `fix-login`
- **THEN** 主區先換到 `fix-login` 並出現 `add-report pushed`，之後再換到下一筆並出現 `fix-login pushed`

#### Scenario: 只推了開發分支
- **WHEN** 使用者正在看還沒推的 `add-report`，把 `feat/add-report` 推上遠端，還沒合併進 `dev`
- **THEN** 主區換成最近修改的那一筆，Git 區仍是 `feat/add-report`，`Merge` 照樣能按

#### Scenario: 分支還沒刪
- **WHEN** `feat/add-report` 合併進 `dev` 後沒有刪除，使用者推送 `dev`
- **THEN** 正在看的 `add-report` 照樣換走

#### Scenario: 還沒封存就推送
- **WHEN** 使用者正在看進行中的 `add-report`，把寫好的 proposal 或做到一半的程式碼 commit 並推上遠端
- **THEN** 主區仍是 `add-report`，捲動位置不變

#### Scenario: 推送失敗
- **WHEN** 使用者正在看還沒推的 `add-report`，按下 `Push` 而推送失敗
- **THEN** 主區仍是 `add-report`

#### Scenario: 讀不到 git
- **WHEN** 使用者在終端機推送後切回 App，這次 git 讀取失敗
- **THEN** 主區仍是 `add-report`，下一次讀到它已經推上去時才換走

#### Scenario: 下一筆的資料還在讀
- **WHEN** 正在看的 `add-report` 已推上去，另有一筆剛封存、還沒推，封存清單還沒讀回來
- **THEN** 主區先留在 `add-report`，讀完後直接換到最近修改的那一筆，中途不出現載入中的畫面或別筆。超過 3 秒時換到已經讀到的之中最近修改的一筆

#### Scenario: 等待時自己換走
- **WHEN** 正在看的 `add-report` 已推上去、還在等封存清單，使用者從選單換到 `fix-login`
- **THEN** 主區留在 `fix-login`，之後讀完也不再換

#### Scenario: 沒有遠端
- **WHEN** 專案沒有設定遠端，使用者正在看的 `add-report` 已封存，在終端機 commit 後切回 App
- **THEN** 主區換成最近修改的那一筆
