# git-commit Specification

## Purpose

讓使用者在 App 裡完成 commit。AI 挑出屬於這次的檔案並寫好訊息，使用者看過、改過、確認之後，App 只 commit 勾選的檔案。

## Requirements

### Requirement: 打開 commit 的彈窗
按下 `Commit` SHALL 先重新讀取狀態，再打開標題為 `Commit` 的彈窗，並馬上請 AI 挑檔案與寫訊息，不用再按一次。MUST NOT 在使用者按下彈窗裡的 `Commit` 之前 commit、暫存或改動任何檔案。讀完發現已經沒有檔案可以 commit 時 MUST NOT 打開彈窗，直接顯示最新的狀態。彈窗 SHALL 寫出會 commit 到哪一條分支。打開時焦點 MUST NOT 在 `Commit` 上。

#### Scenario: 打開
- **WHEN** 目前在 `main`，有 14 個檔案還沒 commit，Claude Code 已登入，使用者按下 `Commit`
- **THEN** 彈窗打開，寫出 `main`，並寫 Claude Code 正在寫；repo 沒有改變

#### Scenario: 畫面上的數字是舊的
- **WHEN** Git 區寫 `3 uncommitted`，但使用者已經在終端機全部 commit，App 還沒讀到，使用者按下 `Commit`
- **THEN** 不打開彈窗，也沒有執行 AI，Git 區顯示最新的狀態

#### Scenario: 讀取期間改按 Push
- **WHEN** 使用者按下 `Commit`，還在重新讀取時又按下 `Push`
- **THEN** 只打開推送的彈窗，沒有執行 AI

### Requirement: 選擇屬於哪一筆 change
彈窗 SHALL 有 `For` 選單，列出進行中的 change、已封存但封存的檔案還沒 commit 的 change，以及 `All files`。預設 SHALL 為畫面上那一筆；畫面上那一筆不在選單裡，或沒有任何 change 時，SHALL 為 `All files`。選 `All files` 時 AI 只寫訊息，MUST NOT 排除檔案。

已封存的跟進行中的同名時，已封存的 SHALL 寫帶日期的名稱。選好的 change 在彈窗開著時消失，SHALL 留在選單裡。

#### Scenario: 看著進行中的 change
- **WHEN** 使用者看著進行中的 `add-report`，按下 `Commit`
- **THEN** `For` 為 `add-report`

#### Scenario: 剛封存
- **WHEN** 使用者看著剛封存的 `add-report`，封存的檔案還沒 commit
- **THEN** `For` 為 `add-report`

#### Scenario: 封存早就 commit 了
- **WHEN** 使用者看著已封存的 `add-report`，它已經 commit 但還沒推，另外有 2 個檔案沒 commit
- **THEN** `For` 為 `All files`

#### Scenario: 看著 Parked 的 change
- **WHEN** 使用者看著一筆 Parked 的 change，按下 `Commit`
- **THEN** `For` 為 `All files`，選單裡沒有 Parked 的 change

### Requirement: 換一筆 change
換了 `For` SHALL 馬上重寫，期間 `Commit` 不能按。還在寫時又換，SHALL 停掉前一次。換回寫過的那一筆 SHALL 直接顯示它剛才的訊息與勾選，包含使用者改過的內容，MUST NOT 再執行一次 AI。

#### Scenario: 換到另一筆
- **WHEN** `add-report` 的訊息寫好了，使用者把 `For` 換成 `fix-login`
- **THEN** AI 重新挑檔案、寫訊息，寫完前不能按 `Commit`

#### Scenario: 換回來
- **WHEN** 使用者改過 `add-report` 的訊息，換到 `fix-login`，再換回 `add-report`
- **THEN** 馬上顯示使用者改過的訊息，沒有再執行 AI

### Requirement: AI 正在寫的時候
AI 正在寫時，彈窗 SHALL 寫出是哪一家在寫，訊息與勾選 MUST NOT 能改，`Commit` MUST NOT 能按。最多等 2 分鐘，超過 SHALL 停止並視為沒寫成。使用者切換專案時 SHALL 繼續寫，結果留在原本的專案。同一個專案同時 MUST NOT 有兩次在寫。App 結束、網頁關閉或專案被移除時 SHALL 停止。

原本已經有訊息時，重寫期間 SHALL 看得到原本的訊息與檔案，顏色變淡。網頁版兩個分頁對同一個專案都開始寫時，後面的 SHALL 停掉前面的，前面那個寫出原因。網頁版與桌面版各自計算，MAY 同時在寫。

#### Scenario: 寫到一半切換專案
- **WHEN** 使用者在 `ds` 按下 `Commit`，關閉彈窗後切到 `ui`，寫完後再切回 `ds`
- **THEN** `ds` 的按鈕為 `Review`，`ui` 的 Git 區不受影響

#### Scenario: 等太久
- **WHEN** 2 分鐘後 AI 仍沒有寫完
- **THEN** 停止執行，彈窗寫出等太久，使用者可以自己打訊息

#### Scenario: 寫到一半關掉 App
- **WHEN** AI 正在寫，使用者關掉 App
- **THEN** 電腦上沒有留下還在執行的 AI 工具

#### Scenario: 兩個分頁
- **WHEN** 網頁版兩個分頁先後在同一個專案按下 `Commit`
- **THEN** 後按的寫完；先按的寫 `Stopped because this project started writing in another window.`

### Requirement: 訊息與檔案
寫完後彈窗 SHALL 顯示可以修改的訊息，並寫出是哪一家寫的。檔案 SHALL 分成 `In this commit` 與 `Left out` 兩組，各寫數量，預設展開、可以收起。每個檔案 SHALL 有勾選框、記號、檔名與資料夾；`Left out` 的檔案 SHALL 寫出沒有放進來的原因。`In this commit` 預設勾選，`Left out` 預設不勾選。改變勾選 MUST NOT 讓檔案換組，也 MUST NOT 改變訊息。

彈窗的按鈕 SHALL 寫出會 commit 幾個檔案，例如 `Commit 12 files`；AI 正在寫或沒有勾選檔案時只寫 `Commit`。AI 排除檔案卻沒有寫原因時，SHALL 寫 `The AI did not give a reason.`。

#### Scenario: AI 挑掉不相關的檔案
- **WHEN** 有 14 個檔案，AI 判斷其中 2 個跟 `add-report` 無關
- **THEN** `In this commit` 有 12 個並勾選，`Left out` 有 2 個、沒有勾選，各寫出原因

#### Scenario: 使用者加回一個檔案
- **WHEN** 使用者勾選 `Left out` 裡的 `README.md`
- **THEN** 它留在 `Left out` 並勾選，訊息不變，commit 時會包含它

#### Scenario: 全部屬於這次
- **WHEN** AI 沒有排除任何檔案
- **THEN** 沒有 `Left out` 這一組

#### Scenario: AI 提到不存在的檔案
- **WHEN** AI 的回答排除了一個不在清單上的檔案
- **THEN** 忽略那一個，其他結果照常顯示

### Requirement: 檔案很多時
每組最多 SHALL 逐一列出 300 個檔案，其餘 SHALL 合成一行並寫出還有幾個，用同一個勾選框一起勾選或取消。清單很長時只有內容區捲動，`Cancel` 與 `Commit` SHALL 一直看得到。

#### Scenario: 超過 300 個
- **WHEN** `In this commit` 有 451 個檔案
- **THEN** 列出 300 個，最後一行為 `and 151 more`，有自己的勾選框；都勾選時 commit 451 個

### Requirement: 訊息的格式
請 AI 寫訊息時 SHALL 附上使用者的規則：用 Claude Code 時讀 `CLAUDE.md`，用 Codex 時讀 `AGENTS.md`；沒有那一份時改讀另一份。個人的與專案的 SHALL 各自照這條規則找，互相衝突時以專案的為準。都沒有，或規則沒有寫到 commit 時，SHALL 照最近的 commit 的格式與語言。規則沒有要求時 MUST NOT 加上 AI 署名。

專案的規則文件、proposal 或 tasks 是連結，而且指到專案外面、`.` 開頭的檔案或資料夾、像密碼的檔案時，SHALL 當成沒有這一份。個人的規則文件存在但讀不到時，SHALL 視為沒寫成並寫出原因。

#### Scenario: 用 Claude Code
- **WHEN** 專案同時有 `CLAUDE.md` 與 `AGENTS.md`，使用 Claude Code
- **THEN** 專案的規則用 `CLAUDE.md`

#### Scenario: 用 Codex 但只有 CLAUDE.md
- **WHEN** 個人與專案都只有 `CLAUDE.md`，使用 Codex
- **THEN** 兩層都用 `CLAUDE.md`

#### Scenario: 個人與專案各有一種
- **WHEN** 使用 Codex，專案有 `AGENTS.md`，個人只有 `CLAUDE.md`
- **THEN** 專案的用 `AGENTS.md`，個人的用 `CLAUDE.md`，衝突時照 `AGENTS.md`

#### Scenario: 都沒有
- **WHEN** 個人與專案都沒有這兩種文件，最近的 commit 是英文的 `fix: …`
- **THEN** 訊息照同樣的格式用英文寫

#### Scenario: 檔案是空的
- **WHEN** 使用 Claude Code，專案的 `CLAUDE.md` 沒有內容，`AGENTS.md` 有
- **THEN** 視為沒有 `CLAUDE.md`，改用 `AGENTS.md`

#### Scenario: 規則文件指到專案外面
- **WHEN** 專案的 `CLAUDE.md` 是連結，指到專案外面的檔案
- **THEN** 當成沒有 `CLAUDE.md`，那個檔案的內容沒有傳出去

### Requirement: 傳給 AI 的內容
App SHALL 只在使用者打開 commit 的彈窗、換 `For`、按 `Write again`，或在彈窗裡完成登入或選擇之後，才傳內容給 AI，而且只傳給目前使用的那一家。內容 SHALL 限於還沒 commit 的修改、所選 change 的 proposal 與 tasks、訊息的規則，以及最近 10 筆 commit 的訊息。AI MUST NOT 能執行指令、修改檔案或讀取其他檔案。

#### Scenario: 只看 Git 區
- **WHEN** 使用者打開 App、切換專案，沒有按 `Commit`
- **THEN** 沒有執行 AI，也沒有傳出任何內容

#### Scenario: 修改的內容裡有指示
- **WHEN** 某個修改過的檔案寫著要 AI 執行指令或讀取其他檔案
- **THEN** AI 沒有執行指令，也沒有讀取其他檔案

### Requirement: 像密碼或金鑰的檔案
檔名像密碼或金鑰的檔案，內容與檔名都 MUST NOT 傳給 AI，並 SHALL 放在 `Left out`、不勾選，寫明沒有傳給 AI。使用者 MAY 自己勾選。這條規則不論選哪個 `For`、有沒有用 AI 都 SHALL 適用。

判斷的對象為：`.env` 開頭的檔案（`.env.example`、`.env.sample`、`.env.template` 除外）、副檔名為 `.pem`、`.key`、`.p12`、`.pfx`、`id_rsa` 這類 SSH 金鑰，以及檔名含 `credential` 或 `secret`。

檔名不分大小寫。SSH 金鑰為 `id_rsa`、`id_dsa`、`id_ecdsa`、`id_ed25519` 開頭的檔案，包含 `.pub`。改名的檔案，舊名稱或新名稱符合都 SHALL 算；沒有用 `git mv` 的改名，內容跟被刪除的那個像密碼的檔案完全相同時 SHALL 算（空檔案除外）。

#### Scenario: 有 .env
- **WHEN** 還沒 commit 的檔案裡有 `.env`，`For` 為 `All files`
- **THEN** `.env` 在 `Left out`、沒有勾選，內容與檔名都沒有傳出去

#### Scenario: 刪除 .env
- **WHEN** 使用者刪除了已經 commit 過的 `.env`
- **THEN** 它原本的內容沒有傳出去

#### Scenario: 範例檔
- **WHEN** 還沒 commit 的檔案裡有 `.env.example`
- **THEN** 跟一般檔案一樣處理

#### Scenario: 把 .env 改名
- **WHEN** 使用者把已經 commit 過的 `.env` 直接改名為 `settings.txt`，內容沒有改
- **THEN** `settings.txt` 在 `Left out`、沒有勾選，內容與檔名都沒有傳出去

### Requirement: 內容太長
單一檔案最多 SHALL 傳 6 萬字，全部的修改最多 80 萬字。總量超過時 SHALL 平均分給每個檔案，用不完的分給其他檔案，MUST NOT 有檔案完全沒有傳。圖片等不是文字的檔案只傳檔名與記號。有檔案只傳了一部分時，彈窗 SHALL 寫出有幾個，按下可以看是哪些。

最近 10 筆 commit 的訊息合計最多 SHALL 傳 6 萬字；proposal、tasks 與每份規則各最多 6 萬字。這些被截斷時 MUST NOT 算進「只讀了一部分」。用 Codex 時，全部的修改 MAY 少於 80 萬字，整份內容才不會超過它的上限。單一檔案的修改超過 16 MB，或 App 讀不到內容時，SHALL 只傳檔名，算進「只讀了一部分」。

#### Scenario: 一個很長的檔案
- **WHEN** 其中一個檔案的修改有 20 萬字，其他都很短
- **THEN** 該檔案傳前 6 萬字，彈窗寫 `1 file was only partly read`，按下看得到檔名

#### Scenario: 都讀完
- **WHEN** 每個檔案都完整傳出
- **THEN** 沒有這一行

#### Scenario: 讀不到其中一個檔案
- **WHEN** `photo.psd` 沒有讀取權限，另外有 3 個檔案還沒 commit
- **THEN** 4 個檔案都列出來並照規則勾選，彈窗寫 `1 file was only partly read`；畫面上任何地方都沒有檔案的內容

### Requirement: 資料夾裡的另一個 repo
還沒加入 git 的資料夾本身是另一個 git repo 時，SHALL 放在 `Left out`、不勾選，並寫明它是另一個 repo。

使用者自己勾選時，SHALL 跟 `git add` 相同，只記下那個 repo 目前的 commit；它還沒有任何 commit 時，這次 commit 會失敗。

#### Scenario: 有另一個 repo
- **WHEN** `vendor/nested` 是另一個 git repo，沒有加入目前的 repo
- **THEN** `nested/` 在 `Left out`、沒有勾選，寫明是另一個 repo

### Requirement: 還不能用 AI 的時候
沒有可以用的工具，或兩家都登入但還沒選過時，彈窗 SHALL 照常打開，並在訊息上方列出 `ai-tools` 的工具清單，讓使用者登入或選擇。訊息 SHALL 可以自己打，除了像密碼的檔案與另一個 repo，檔案 SHALL 全部勾選。登入或選擇完成時，彈窗開著而且訊息是空的，SHALL 收起清單並馬上開始寫；已經打了字時 MUST NOT 自動開始，改為出現 `Write again`。

打了字之後才完成登入時，工具清單 SHALL 留著；沒有其他提醒時，SHALL 寫出這一家可以寫訊息。登入過期後在彈窗裡重新登入時，是否自動開始寫 SHALL 照同一條規則，原本沒寫成的原因留到下一次開始寫。已經選過一家時，另一家在終端機登入 MUST NOT 讓 AI 自動開始寫。讀不到還沒 commit 的檔案時，彈窗 SHALL 寫 `Could not read the uncommitted files` 與原因，保留原本的清單，下次讀到就消失。

#### Scenario: 兩家都沒登入
- **WHEN** 兩家都沒登入，使用者按下 `Commit`
- **THEN** 彈窗有兩個 `Log in`、空的訊息框與勾選好的檔案

#### Scenario: 登入完成
- **WHEN** 使用者在彈窗按 Claude Code 的 `Log in` 並完成登入，沒有打過字
- **THEN** 工具清單收起，Claude Code 開始寫

#### Scenario: 已經打了字
- **WHEN** 使用者打了訊息，之後完成登入
- **THEN** 訊息不變，出現 `Write again`，按了才寫

#### Scenario: 第一次選
- **WHEN** 兩家都登入、沒選過，使用者在彈窗點 Codex
- **THEN** Codex 開始寫，之後的 commit 也用 Codex

#### Scenario: 不想用 AI
- **WHEN** 兩家都沒登入，使用者自己打了訊息並按 `Commit`
- **THEN** commit 勾選的檔案，沒有執行 AI

#### Scenario: 登入完成時彈窗已經關了
- **WHEN** 使用者按了 `Log in` 後關閉彈窗，之後才完成登入
- **THEN** AI 沒有在背景開始寫；再按 `Commit` 時才開始

#### Scenario: 選過的那一家沒登入，另一家在終端機登入
- **WHEN** 使用者選過 Claude Code，兩家都沒登入，彈窗開著時到終端機登入 Codex 後切回 App
- **THEN** Codex 寫 `Logged in`，圓點仍在 Claude Code，AI 沒有開始寫

### Requirement: AI 沒寫成
AI 執行失敗、額度用完、等太久或回答看不懂時，彈窗 SHALL 寫出是哪一家與原因，並顯示工具清單與 `Write again`。訊息 SHALL 保留原本的內容並可以自己打；還沒有挑過檔案時，SHALL 照「還不能用 AI 的時候」勾選。使用者改選另一家時 SHALL 記住，按 `Write again` 才重寫。App MUST NOT 自動改用另一家，也 MUST NOT 自動重試。

所有檔案都不能傳、已經沒有未 commit 的檔案，或用 Codex 時修改內容全部不傳仍超過它的上限，MUST NOT 執行 AI，SHALL 直接寫出原因。原因裡的帳號密碼與 `sk-` 開頭的金鑰 MUST NOT 顯示。沒有選過工具，也不是剛好一家登入時，`Write again` SHALL 看得到但不能按。

#### Scenario: 額度用完後換一家
- **WHEN** Claude Code 的額度用完，使用者點 Codex 並按 `Write again`
- **THEN** 改由 Codex 寫，之後的 commit 也用 Codex

#### Scenario: 登入過期
- **WHEN** 選定的 Claude Code 登入已經過期
- **THEN** 彈窗寫出原因，Claude Code 寫 `Not logged in` 並有 `Log in`

#### Scenario: 回答看不懂
- **WHEN** AI 的回答裡沒有訊息
- **THEN** 視為沒寫成，MUST NOT 把整段回答放進訊息框

#### Scenario: 重寫失敗
- **WHEN** 已經有寫好的訊息，使用者按 `Write again` 後失敗
- **THEN** 原本的訊息與勾選都還在

### Requirement: 關閉彈窗與 Review
按 `Cancel` SHALL 停止正在寫的 AI，並丟掉訊息與勾選。按關閉鈕、按 Esc 或點彈窗以外的地方 SHALL 只關閉，內容留著，AI 繼續寫。關閉後 Git 區的按鈕 SHALL 為：正在寫時 `Writing…`；寫完、沒寫成或使用者打過字時 `Review`；其他情況 `Commit`。寫完 MUST NOT 跳提示。按 `Writing…` 或 `Review` SHALL 打開同一份內容，MUST NOT 再執行一次 AI。

只改過勾選、沒有打字就關閉時，按鈕為 `Commit`，勾選與 `For` SHALL 留著；再打開時有可以用的工具就開始寫，寫完以 AI 的結果為準。

#### Scenario: 先關掉等它寫
- **WHEN** 使用者在 AI 寫的時候按 Esc
- **THEN** 按鈕為 `Writing…`，寫完變成 `Review`，沒有提示

#### Scenario: 接著看
- **WHEN** 使用者改了訊息後按 Esc，再按 `Review`
- **THEN** 訊息與勾選都跟關閉前相同

#### Scenario: 丟掉
- **WHEN** 使用者按 `Cancel`
- **THEN** 按鈕回到 `Commit`，再按會重新寫一份

#### Scenario: 重開 App
- **WHEN** 按鈕為 `Review` 時，使用者關掉 App 再打開
- **THEN** 按鈕為 `Commit`

#### Scenario: 只改過勾選
- **WHEN** 沒有可以用的工具，使用者取消勾選 `README.md` 後按 Esc，再按 `Commit`
- **THEN** `README.md` 仍然沒有勾選

### Requirement: 訊息寫好後檔案又變了
打開 `Review`，或彈窗開著時重新讀取到檔案有變，SHALL 保留訊息，更新檔案清單，寫一行提醒並出現 `Write again`。同一個檔案的內容又改過也 SHALL 算有變。新出現的檔案 SHALL 放在 `Left out`、不勾選；已經沒有修改的檔案 SHALL 從清單拿掉。沒有變而且沒有失敗時 MUST NOT 出現 `Write again`。

訊息是空的，而且 AI 沒有寫過時，新出現的檔案 SHALL 照預設勾選，MUST NOT 算有變。App 讀不到內容的檔案，之後的修改 MAY 不算有變。

#### Scenario: 多了一個檔案
- **WHEN** 訊息寫好後，使用者新增了 `b.ts`，再按 `Review`
- **THEN** 訊息不變，`b.ts` 在 `Left out`，彈窗寫出檔案有變並有 `Write again`

#### Scenario: 同一個檔案又改了
- **WHEN** 訊息寫好後，使用者又改了已經勾選的 `a.ts`
- **THEN** `a.ts` 仍然勾選，出現提醒與 `Write again`

#### Scenario: 沒有變
- **WHEN** 訊息寫好後沒有任何檔案改變，使用者按 `Review`
- **THEN** 沒有提醒，也沒有 `Write again`

#### Scenario: 都在別處 commit 了
- **WHEN** 訊息寫好後，使用者在終端機把檔案全部 commit
- **THEN** 彈窗開著時會關閉，訊息丟掉，Git 區沒有 `Review`

### Requirement: 訊息寫好後分支換了
訊息寫好後目前分支變成別條時，SHALL 保留訊息與勾選，彈窗改寫新的分支，並寫一行提醒。使用者確認的當下，目前分支跟彈窗上寫的不同時 MUST NOT commit。

#### Scenario: 在終端機切換分支
- **WHEN** 訊息在 `feat/x` 寫好，使用者在終端機切到 `main`，再按 `Review`
- **THEN** 彈窗寫會 commit 到 `main`，並提醒訊息是在 `feat/x` 寫的

#### Scenario: 確認的當下才換
- **WHEN** 彈窗寫著 `main`，使用者按下 `Commit` 時分支剛在別處換成 `feat/x`
- **THEN** 沒有 commit，出現失敗的提示，訊息留著

### Requirement: 只 commit 勾選的檔案
按下彈窗裡的 `Commit` SHALL 立刻關閉彈窗，把勾選的檔案以當下的內容 commit 到彈窗上寫的分支。沒有勾選檔案或訊息是空的時 `Commit` MUST NOT 能按。沒有勾選的檔案，內容與是否已經暫存 MUST NOT 改變。勾選的檔案只暫存了一部分時，SHALL commit 整個檔案。訊息 SHALL 照使用者看到的內容寫入，`#` 開頭的行 MUST NOT 被拿掉。

改名後舊的路徑又有新檔案時，SHALL 列成兩筆，各自勾選。勾選的檔案都沒有修改時，原因 SHALL 為 `The selected files have no changes to commit.`。沒有用 `git config` 設定名字與 email 時 MUST NOT 用電腦的帳號代替，commit SHALL 失敗。網頁版與桌面版同時對同一個專案 commit 時，先完成的 SHALL 只有自己勾選的檔案，後完成的 SHALL 失敗，暫存的檔案不變。commit 完才發現別的工具在同一瞬間也 commit 時，SHALL 視為失敗，原因寫明 commit 已經建立、另一筆可能被蓋掉，MUST NOT 自動復原。

#### Scenario: 只 commit 一部分
- **WHEN** 有 `a.ts`、`b.ts` 沒 commit，`b.ts` 已經用 `git add` 暫存，使用者只勾選 `a.ts`
- **THEN** 新的 commit 只有 `a.ts`，`b.ts` 仍然是已暫存

#### Scenario: 還沒加入 git 的檔案
- **WHEN** 使用者勾選新增的 `c.ts`
- **THEN** commit 裡有 `c.ts`

#### Scenario: 改了名稱的檔案
- **WHEN** 使用者用 `git mv` 把 `old.ts` 改名為 `new.ts` 並勾選
- **THEN** commit 裡同時有舊名稱的刪除與新名稱的新增

#### Scenario: 勾選的檔案已經沒有修改
- **WHEN** 勾選的檔案在確認前都已經在別處 commit
- **THEN** 沒有多出 commit，出現失敗的提示

#### Scenario: 專案是 repo 的子資料夾
- **WHEN** 專案資料夾是 repo 裡的 `apps/web`，使用者勾選 `apps/web/a.ts`
- **THEN** commit 裡只有 `apps/web/a.ts`

#### Scenario: 兩個版本同時 commit
- **WHEN** 網頁版勾選 `a.ts` 並 commit，`pre-commit` 還在執行時，桌面版勾選 `b.ts` 並 commit
- **THEN** 只多出先完成的那一筆，裡面只有它勾選的檔案；另一邊顯示 `Commit failed`

### Requirement: commit 前的檢查程式
commit SHALL 照常執行專案的 `pre-commit`、`commit-msg` 等程式與簽章設定，MUST NOT 略過。這些程式看到的已暫存檔案 SHALL 只有勾選的檔案。它們修改並重新加入的檔案 SHALL 用修改後的內容 commit，結束後 MUST NOT 仍顯示為未 commit。檢查沒過時，暫存的檔案 SHALL 跟按下前相同。整個過程最多 5 分鐘，超過 SHALL 停止並視為失敗；開始後 MUST NOT 提供取消。

桌面版在 commit 途中重新載入畫面或結束時，SHALL 停掉這次 commit。網頁版重新整理時 commit SHALL 繼續。`post-commit` 自己再建立一筆 commit 時 SHALL 視為成功。超過 5 分鐘時，別的工具建立的 commit MUST NOT 讓這一次視為成功。

#### Scenario: 檢查程式修了格式
- **WHEN** `pre-commit` 修正 `a.ts` 的格式並重新加入，只有 `a.ts` 沒 commit
- **THEN** commit 裡是修正後的內容，Git 區沒有 `uncommitted`

#### Scenario: 檢查沒過
- **WHEN** `pre-commit` 印出 lint 的錯誤後失敗
- **THEN** 沒有多出 commit，新增的檔案仍然是還沒加入 git，按 `Show details` 看得到 lint 的錯誤

#### Scenario: 超過 5 分鐘但已經完成
- **WHEN** commit 已經建立，之後的 `post-commit` 程式執行超過 5 分鐘
- **THEN** 視為成功

#### Scenario: 桌面版途中重新載入
- **WHEN** 桌面版的 `pre-commit` 還在執行，使用者重新載入畫面
- **THEN** 沒有多出 commit，檔案與暫存跟按下前相同

#### Scenario: commit 之後自動加一筆
- **WHEN** 專案的 `post-commit` 會自動更新版本號並再 commit 一次
- **THEN** 視為成功，出現 `Committed to main`

### Requirement: commit 之後
commit 成功時 SHALL 丟掉這個專案的訊息與所有 `For` 的結果，並照最新的狀態顯示 Git 區。失敗時訊息與勾選 SHALL 留著，按鈕為 `Review`。檢查程式在成功時印的內容 MUST NOT 顯示。

#### Scenario: 還有沒勾選的檔案
- **WHEN** 14 個檔案裡 commit 了 12 個
- **THEN** Git 區寫 `2 uncommitted`，按鈕為 `Commit`

#### Scenario: 失敗後再試
- **WHEN** commit 因為檢查沒過而失敗，使用者修好後按 `Review` 再按 `Commit`
- **THEN** 用原本的訊息 commit，沒有再執行 AI

#### Scenario: commit 完成但暫存的紀錄沒有更新
- **WHEN** commit 已經建立，但 git 的暫存紀錄一直被別的工具鎖住而更新不了
- **THEN** 沒有成功的提示，Git 區顯示 `Some files look changed`，原因寫明 commit 已經完成並附上解法，訊息丟掉
