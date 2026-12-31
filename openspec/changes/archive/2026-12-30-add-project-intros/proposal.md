# Proposal

## Why

沒有指定專案就提問時，AI 要先看每個專案的說明，判斷問題屬於哪一個。現在的說明只取 `CLAUDE.md` 等固定檔案的開頭，內容不合用時 AI 就認不出專案，使用者也看不到、改不了。例如 `project-1` 的 `CLAUDE.md` 只有其他工具寫入的內容，讀出來是空的。

這筆改成由 AI 看過專案後寫一段介紹。發布前要用 8 題測試 AI 會不會找錯專案，所以在那之前做。

## What Changes

**介紹自動補上**

- 送出問題時，App 檢查這次要查的專案有沒有介紹。有空的就另外叫 AI 在背後寫，每個專案各一個，同時最多 3 個，寫完一個就接下一個。
- 正在問的那一題馬上開始查，不等介紹。還沒有介紹的專案，這一題照現在的方式讀；下一題開始使用寫好的介紹。
- 介紹用送出的問題的語言寫。沒寫成的維持空的，下次送出問題時再補。
- 寫好之後不會自動重寫。

**看得到、改得掉**

- 選專案的選單，第二行從資料夾位置改成介紹。還沒有介紹的照舊顯示位置。
- 選單最下面多一項 `Edit project intros`，打開 `Project intros` 視窗。

```
+-- Project intros -------------------------- (x) +
| AI reads these first to find the project your   |
| question is about.                              |
|                                                 |
| ds                                    (Rewrite) |
| [ 會員申請與審核的正式系統...                 ] |
|                                                 |
| project-1               (o) Reading the project |
| [                                             ] |
|                                                 |
| web-app                               (Rewrite) |
| [                                             ] |
| ! Could not write this intro.                   |
|   Claude Code did not finish within 5 minutes.  |
+-------------------------------------------------+
```

- 文字可以直接改，點到別處就存。清空的會在下次送出問題時由 AI 補上。
- `Rewrite` 請 AI 重寫那一個。使用者自己改過的，先確認才會蓋掉。
- 補介紹的進度與失敗只在這個視窗顯示，不跳提示。

**要知道的事**

- 補介紹會用到使用者的額度，每個專案一次。第一次送出問題時會補全部專案。
- 專案內容只傳給使用者選定的那一家 AI，讀取範圍的限制跟提問時相同。

**不在這次範圍**

- 帶到終端機接著談。這是下一筆。
- 專案改了之後自動重寫介紹。
- 加入專案時就寫介紹。
- 停止正在寫的介紹。
- 收起或調寬問題清單、`⌘K`、在 App 裡選模型。

## Capabilities

### New Capabilities

- `project-intros`：每個專案的一段介紹。包含什麼時候由 AI 寫、寫什麼、怎麼看與怎麼改，以及存在哪裡

### Modified Capabilities

- `ask`：交給 AI 的專案說明，有介紹時用介紹
- `ai-tools`：在 `Project intros` 視窗按 `Rewrite` 時，也可能檢查登入狀態

## Impact

- `src/api/ask/`：新增寫介紹的內容與解析、介紹的存取；`overview.ts` 與 `prompt.ts` 改用介紹
- 兩個 gateway 各多三個方法：列出、儲存、請 AI 寫。伺服器多 `GET`、`POST /api/ask/intros` 與 `POST /api/ask/intros/write`
- 新增 `src/stores/project-intros.ts` 與 `Project intros` 視窗的元件；`src/stores/ask.ts` 在送出問題時通知它；`AskProjectPicker.vue` 顯示介紹
- App 設定資料夾的 `ask` 資料夾多一個 `intros.json`。專案的檔案不變
- 不新增套件，不改 Rust
- `docs/ui-structure-decisions.md`、`ROADMAP.md`（只在本機，不在 repo 裡）
