# Spec Delta

## MODIFIED Requirements

### Requirement: 打開與收起 History
專案目前簽出的位置或任何一條本地分支有 commit 時，Git 區的標題右側 SHALL 有 `History` 按鈕，不論下面有哪些按鈕、有沒有動作在進行。按下 SHALL 從右側滑出面板，浮在主區上方，MUST NOT 推動底下的內容。按關閉鈕或按 Esc SHALL 收起，焦點回到 `History` 按鈕。面板 MAY 蓋住 `History` 按鈕；用鍵盤把焦點移回這顆按鈕再按一次，也 SHALL 收起。切換專案或換到別頁時 SHALL 收起。面板開著時 SHALL 仍能操作側欄，`History` 按鈕 SHALL 有灰底，表示已經打開。打開時焦點 SHALL 放在面板上，不用先點面板就能按 Esc。收起時 `History` 按鈕不在畫面上的話，焦點 SHALL 回到 `Details` 按鈕，也沒有的話回到主區。

#### Scenario: 打開
- **WHEN** 使用者按下 Git 區的 `History`
- **THEN** 面板從右側滑出，標題為 `History`，顯示 `My branches` 的樹狀圖，`History` 按鈕變成有灰底

#### Scenario: 逐層收起
- **WHEN** 面板右側正顯示一筆 commit 的內容，使用者按兩次 Esc
- **THEN** 第一次收起 commit 的內容，第二次收起面板

#### Scenario: 切換專案
- **WHEN** 面板開著，使用者在側欄點另一個專案
- **THEN** 面板收起，畫面切換到那個專案

#### Scenario: 合併做到一半
- **WHEN** Git 區因為衝突只有 `Copy`
- **THEN** `History` 仍在，可以打開

#### Scenario: 右欄在面板開著時消失
- **WHEN** 使用者收起過 `Details`，專案沒有進行中的 change，面板開著時多出一筆 change
- **THEN** 右欄收起，面板、展開的部分與正在看的 commit 都維持；收起面板後焦點在 `Details` 按鈕

#### Scenario: 還沒有 commit
- **WHEN** 專案的 git 沒有任何 commit，或不是 git repo
- **THEN** 沒有 `History` 按鈕

### Requirement: Fetch 失敗
Fetch 失敗時，面板上方 SHALL 寫出是哪個遠端，並提供 `Show details` 與 `Try again`，MUST NOT 使用提示（toast），MUST NOT 影響 Git 區的按鈕。樹狀圖 SHALL 保留原本的內容。下一次成功後訊息 SHALL 消失。遠端網址裡的帳號密碼 MUST NOT 出現在畫面上。知道上次 fetch 的時間時，SHALL 跟失敗的訊息同時顯示。再試一次進行中 SHALL 只寫 `Fetching…`。其他程式 fetch 成功時，訊息 SHALL 留到 App 自己成功為止。沒有遠端名稱可寫時 SHALL 寫 `Could not fetch`；好幾個遠端失敗時，`Show details` 的每一段 SHALL 寫出是哪個遠端。

#### Scenario: 沒有網路
- **WHEN** 沒有網路時打開面板而自動 fetch 失敗
- **THEN** 樹狀圖照常顯示，上方寫 `Could not fetch origin`，按 `Show details` 看得到 git 的完整輸出

#### Scenario: 兩個遠端都失敗
- **WHEN** `origin` 與 `gitlab` 都連不到，使用者按下 `Fetch`
- **THEN** 上方寫 `Could not fetch gitlab, origin`，`Show details` 分兩段，各自寫出遠端名稱與 git 的輸出

#### Scenario: 再試一次
- **WHEN** 網路恢復後使用者按下 `Try again` 而成功
- **THEN** 失敗的訊息消失，寫 `Fetched just now`
