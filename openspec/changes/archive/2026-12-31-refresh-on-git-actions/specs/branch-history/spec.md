# Spec Delta

## MODIFIED Requirements

### Requirement: 面板的更新與讀取失敗
面板開著時，切回 App 視窗、openspec 檔案有變動、在別的工具做了 git 動作、fetch 結束後、在 Git 區合併或推送之後 SHALL 重新讀取，內容沒變時 MUST NOT 閃動，有變時捲動位置與展開的部分 SHALL 維持。第一次讀取期間 SHALL 顯示 `Loading…`。讀取失敗而沒有先前的內容時 SHALL 顯示 `Could not read git.` 與 `Try again`。commit 超過 10,000 筆時 SHALL 只讀最近的 10,000 筆，並在最下方寫 `Only the latest 10,000 commits are listed.`，指到更早 commit 的分支與標籤 SHALL 不畫。

#### Scenario: 在別處合併
- **WHEN** 面板開著，使用者在終端機合併並刪掉 `feat/x`，再切回 specrun
- **THEN** `feat/x` 從樹狀圖消失，`dev` 移到新的位置

#### Scenario: 並排時 commit
- **WHEN** 面板開著，App 與終端機並排，使用者在終端機完成 commit，沒有點 App
- **THEN** 約 1 秒後樹狀圖出現新的 commit，捲動位置與展開的部分不變

#### Scenario: 原本最新的 commit 沒有分支名稱了
- **WHEN** 面板開著、展開過中間的 commit，使用者在終端機 commit 一筆新的，原本最新的那一筆不再有分支名稱
- **THEN** 原本最新的那一筆收進只寫數量的那一行，先前展開過的 commit 仍然展開

#### Scenario: 正在看的 commit 不見了
- **WHEN** 重新讀取後，正在看的 commit 已不屬於任何分支
- **THEN** 右側的內容留著，直到使用者關閉
