# Spec Delta

## MODIFIED Requirements

### Requirement: 專案的簡短說明
每次提問時，App SHALL 把這次可以查的每個專案的名稱、位置、規格名稱、開發項名稱、使用的套件與一段說明交給 AI，讓它判斷要查哪一個。專案有介紹時（見 `project-intros`），說明 SHALL 用那段介紹，MUST NOT 另外附上檔案的開頭。還沒有介紹時，說明 SHALL 取自專案的 `CLAUDE.md` 與 `openspec/config.yaml` 的 `context`；專案沒有 `CLAUDE.md` 時才 SHALL 改用 `README.md`。每個檔案只取開頭，最多 2,000 字。介紹也最多取 2,000 字，中間的換行 SHALL 保留，其餘原樣交給 AI。使用者 MUST NOT 需要自己填寫。名稱像密碼的規格與開發項 SHALL 照樣列出名稱。套件 SHALL 只列正式使用的，不含開發用的。`CLAUDE.md` 是指到專案外的連結時 MUST NOT 讀它，也 MUST NOT 改讀 `README.md`。其他工具寫入的區塊只有開頭沒有結尾時 SHALL 原樣保留。

#### Scenario: 兩個相似的專案
- **WHEN** 兩個專案有同名的規格，都還沒有介紹，其中一個的 `CLAUDE.md` 寫明是展示版
- **THEN** AI 收到的內容看得出哪一個是展示版

#### Scenario: 有 CLAUDE.md 也有 README
- **WHEN** 專案還沒有介紹，同時有 `CLAUDE.md` 與 `README.md`
- **THEN** 只傳 `CLAUDE.md` 的開頭，不傳 `README.md`

#### Scenario: 什麼說明都沒有
- **WHEN** 專案還沒有介紹，也沒有 `CLAUDE.md`、`README.md`，`openspec/config.yaml` 也沒有 `context`
- **THEN** 仍然可以查這個專案，AI 只收到名稱、規格名稱、開發項名稱與套件

#### Scenario: 有介紹
- **WHEN** `ds` 有介紹，也有 `CLAUDE.md`
- **THEN** AI 收到 `ds` 的介紹、規格名稱、開發項名稱與套件，沒有收到 `CLAUDE.md` 的開頭

#### Scenario: 有的還沒有介紹
- **WHEN** `ds` 有介紹、`ui` 還沒有，使用者沒有指定專案就送出問題
- **THEN** `ds` 用介紹，`ui` 用 `CLAUDE.md` 的開頭
