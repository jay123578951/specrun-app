# Spec Delta

## MODIFIED Requirements

### Requirement: 無正常 git 目錄時 park 降級
目標專案無正常 `.git/` 目錄時（非 git repo，或 `.git` 為檔案的 git worktree），park 動作 SHALL 為禁用狀態並附說明提示；MUST NOT 靜默失敗或改存他處。此禁用 SHALL 涵蓋標題列與切換選單裡的每一顆 Park 按鈕，說明提示 SHALL 陳述同一個原因。

兩種降級原因 SHALL 在所有執行形態下都分辨得出來，且該判定 MUST NOT 依賴對 `.git` 本身的存取授權——在以白名單管理檔案存取的執行形態中，`.git` 是檔案時不會落在放行範圍內，直接查詢它會把 git worktree 誤報為非 git repository，提示因而陳述錯誤的原因。

判定所需的專案資料夾內容本身取得不到時（存取被拒、資料夾已被搬走），SHALL 歸入「非 git repo」這一種降級，MUST NOT 另立第三種提示——使用者在這個情境能做的事與真的沒有 `.git` 時相同。`.git` 存在但既非一般資料夾也非檔案時（例如指向他處的連結），SHALL 視為可 park；park 若因此在後續步驟失敗，失敗訊息照「操作失敗呈現」呈現，MUST NOT 靜默改存他處。

#### Scenario: 非 git repo
- **WHEN** 目標專案沒有 `.git`
- **THEN** 進行中 change 的 park 動作呈禁用狀態，附「非 git repository 不可 park」語意的英文提示

#### Scenario: git worktree
- **WHEN** 目標專案的 `.git` 是檔案（worktree）
- **THEN** park 動作同樣禁用並提示不支援

#### Scenario: 降級時拖曳一併禁用
- **WHEN** 目標專案無正常 `.git/` 目錄，使用者按住切換選單裡的一筆移動
- **THEN** 沒有任何搬移發生，每一顆 Park 按鈕說明的原因都相同

#### Scenario: worktree 在桌面形態不被誤報
- **WHEN** 以打包後的桌面 App 開啟一個 `.git` 為檔案的 git worktree 專案
- **THEN** park 呈禁用狀態且提示陳述的是 worktree 不支援，MUST NOT 陳述為「這個專案沒有 .git」

#### Scenario: 專案資料夾內容取得不到
- **WHEN** 判定 park 可用性時連專案資料夾的內容都列不出來（存取被拒或資料夾已被搬走）
- **THEN** park 呈禁用狀態，提示陳述為非 git repository，MUST NOT 出現第三種說法
