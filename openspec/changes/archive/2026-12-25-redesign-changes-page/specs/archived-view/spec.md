# Spec Delta

## MODIFIED Requirements

### Requirement: 封存 change 的詳情（唯讀）
點擊一筆 SHALL 在清單旁打開該封存 change 的詳情，整份唯讀，tasks 的勾選框 MUST NOT 可勾選。分頁 SHALL 現場列舉，順序為 proposal → design → 各 delta spec（名為 `specs/<capability-path>`，字母序）→ tasks → 其他 `*.md`（字母序），只列實際存在的檔案。並排、動畫、版面、分頁外觀與切換另一筆 SHALL 與 `artifact-view` 相同。狀態列 SHALL 為狀態圖示加 `n of m tasks done`、`Archived <日期>`，取不到的項目不顯示。

封存的 change 沒有任務時，狀態列 MUST NOT 顯示圖示與進度。內容讀取中 SHALL 顯示與 change 詳情相同的佔位文字行。

#### Scenario: 打開詳情
- **WHEN** 使用者點擊某筆封存的 change
- **THEN** 清單縮窄，右側出現詳情，分頁依規定順序列出實際存在的檔案，預設顯示第一個

#### Scenario: 狀態列
- **WHEN** 使用者打開 2026-08-14 封存、7/8 完成的 change
- **THEN** 狀態列為橘色圖示、`7 of 8 tasks done`、`Archived 2026-08-14`

#### Scenario: delta spec 分頁
- **WHEN** 該 change 的 `specs/` 下有 `change-list/spec.md`
- **THEN** 分頁含 `specs/change-list`，點擊後唯讀顯示全文

#### Scenario: tasks 唯讀
- **WHEN** 使用者在 tasks 分頁點擊任一勾選框
- **THEN** 勾選狀態不變，沒有任何寫入

#### Scenario: 與 change 詳情一致
- **WHEN** 使用者先後在 Changes 頁與 Archived 頁看同一種檔案
- **THEN** 兩頁的分頁外觀與內文呈現相同；標題列與右欄只有 Changes 頁有
