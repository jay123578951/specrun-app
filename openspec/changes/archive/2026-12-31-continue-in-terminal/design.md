# Design

## Context

動機見 proposal.md。現況：

- `AskAnswer.vue` 只拿到一次回答與回答的時間，不知道自己是哪一題的第幾次。
- `earlierTurnsOf()`（`src/stores/ask.ts`）追問時把前面的問答整理給 AI，沒有帶來源。
- `src/api/ai-tools.ts` 決定指令怎麼組，兩種形態各自執行：桌面版用 `spawnBin()`，網頁版在 `server/utils/ai-tools.ts`。兩邊都能把文字從 stdin 傳給指令。
- `shellCommand()` 透過使用者的登入 shell 執行，找得到 `claude` 與 `codex`。
- `config.json` 由 `src/api/app-config.ts` 決定格式，認不得的欄位會丟掉。
- `aiTools.resolveActive()` 已經選過時不檢查，沒選過才檢查。`AiToolList.vue` 是共用的工具清單。
- 專案清單以外的專案，Ask 已經有寫法：`ds is no longer in the project list.`

prototype 在 `/Users/zhouchengru/Desktop/specrun-ask-prototype`，畫面照 `/?c=a` 任何一個回答的 `Continue in Rex`。程式在 `src/app.js` 的 `Handoff`、`server.mjs` 的 `handoff()` 與 `handoffText()`，樣式在 `public/ask.css` 的 `.hand`。

2026-12-30 查到的事：

| 查了什麼 | 結果 |
|---|---|
| 用識別碼問 macOS 有沒有裝 | `osascript -l JavaScript` 呼叫 `NSWorkspace`，0.1 秒。四個都找得到，沒裝的 kitty 回答沒有。沒有啟動任何 App，也沒有跳出權限詢問 |
| `.command` 檔 | Ghostty 與 iTerm 的 `Info.plist` 都宣告可以打開。Terminal 是這台電腦的預設。實際打開的結果見下一張表 |
| Rex | 宣告的檔案類型不含 `.command`。有 `rex` 指令，prototype 用 `rex run -s <session> -c <資料夾> --interactive` 打開過。從很乾淨的環境變數執行 `rex ls --json` 也連得上。登入 shell 找不到 `rex`，要用固定的位置：`~/Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex` |
| 只填好文字、先不送出 | `claude --help` 與 `codex --help` 都沒有列出這種用法 |
| Claude Code 的 `claude-cli://` 連結 | 官方支援的終端機沒有 Rex、不能指定終端機、不能打開 Codex、最多 5,000 字，所以不用 |
| 帶過去的長度 | prototype 6 題的最後一次估計約 400 到 1,700 字。macOS 一次執行的參數加環境變數上限是 1 MB |

2026-12-30 任務 1.1 實際試開的結果（macOS 15.7.7、Terminal 內建版、iTerm 3.6.11、Ghostty 1.4.0、Rex 1.0.2，從 Finder 打開的小程式執行，AI 工具換成假的）：

| | Rex | Ghostty | iTerm | Terminal |
|---|---|---|---|---|
| 用什麼打開 | `rex run`，沒有 session 時 `rex new` | AppleScript | AppleScript | `open` 打開 `.command` |
| 開在哪裡 | 新分頁 | 有視窗時開新分頁，沒有時開新視窗 | 同左 | 新視窗 |
| 會不會先詢問 | 不會 | macOS 問一次「想要控制 Ghostty」，允許後不再問 | 同左，問 iTerm | 不會 |
| 原本沒開著 | **沒有試**（使用者正在用，沒有關掉它） | 可以，只有一個視窗 | 可以，多一個 iTerm 自己的空分頁 | 可以 |
| 有工作在執行 | 沒有受影響 | 沒有受影響 | 沒有受影響 | 沒有受影響 |
| 指令紀錄 | 沒有增加 | 沒有增加 | 沒有增加 | 一行，只有 `.command` 的位置 |

- 四個都試過：位置含中文、空白、單引號與 `$HOME` 的專案；內容以 `-` 開頭，含引號、`$(...)`、反引號、換行；216 KB 與 519 KB 的中文。收到的都逐字相同，沒有任何一段被執行。AI 工具開始時暫存的資料夾已經刪掉，結束後都停在專案資料夾。
- `.command` 用在 Ghostty 與 iTerm 都會先問要不要執行。Ghostty 每次都問，而且不能關掉；iTerm 要使用者自己勾選才不再問。所以這兩個改用 AppleScript。
- 終端機原本沒開著時，會收到啟動者的全部環境變數。從開發版啟動時，`CLAUDECODE`、`REX_BLOCK` 這些都會帶進去，不符合規格「跟使用者自己打開終端機時相同」。執行 `open`、`osascript`、`rex` 時只留必要的幾個就沒有這個問題，已經試過。
- Rex 有兩個以上的 session 時一定要用 `-s` 指定，不然回報錯誤。`rex client ls -s <session> -q` 查得到 App 正在顯示哪一個。讓 App 切換 session 要使用者先在 Rex 打開 Remote Control，所以不用。
- 沒有 session 與有兩個 session 用另外起的 Rex 伺服器試，沒有經過 Rex 的視窗。

## Goals / Non-Goals

**Goals:** 兩種執行形態共用同一份規則。四個終端機盡量用同一個方法打開。問題與回答的內容不經過任何會解讀它的 shell 字串。

**Non-Goals:** 不追蹤終端機裡後來發生的事。不讓使用者自己加終端機。不限制終端機裡 AI 的權限。

## 驗收後的簡化（2026-12-31）

使用者試用後覺得展開的那一塊太複雜，改成按一次就打開。下面幾點取代決策清單與 D1、D4、D5 原本的寫法：

| 原本 | 改成 | 理由 |
|---|---|---|
| 展開一塊，填補充的話再打開 | 按 `Continue in <終端機>` 直接打開 | 使用者決定。想說的話到終端機裡直接跟 AI 說 |
| 在那一塊選終端機 | 按鈕旁邊的箭頭，選了只換名稱，不打開 | 使用者決定 |
| 可以選資料夾 | 開在第一個專案，不能選 | 其他專案的來源有完整位置，AI 照樣讀得到 |
| 還沒選過 AI 時列出工具清單 | 用回答這一次的那一家，不檢查登入 | 答得出來就代表那一家可以用。登出了由工具在終端機裡處理 |
| 原因寫在那一塊 | 紅色提示 | 那一塊沒有了，App 的失敗都用紅色提示 |
| `Copy for terminal` | 拿掉 | 使用者決定。名單以外的終端機之後有人需要再加 |

## 決策清單

### 使用者決定的

| # | 決策點 | 結論 | 理由 |
|---|---|---|---|
| 1 | 追問過的題目帶多少 | 前面的問題與回答全部帶，到按下的那一次為止 | 追問常常很短，少了前面的回答會看不懂。跟追問時交給 AI 的內容一致 |
| 2 | 在哪裡選終端機 | 在展開的那一塊，按鈕旁邊選，選一次就記住 | 很少改，但第一次用就會遇到，放在旁邊一眼看得到 |
| 3 | 列出哪些終端機 | App 支援而且有裝的，每次展開重新確認；其他的用 `Copy for terminal` | 每個終端機打開的方法不同，要逐一試過 |
| 4 | 第一次的預設 | macOS 內建的 Terminal | 每台 Mac 都有 |
| 5 | 打不開時 | 原因寫在這一塊，打的字留著 | 可以馬上再試或改用複製 |
| 6 | 動工順序 | 先實際試開四個終端機，試不成的不列 | 目前只看過各 App 宣告的功能 |

### 依現有做法決定的

| 決策點 | 結論 | 依據 |
|---|---|---|
| 用哪一家 AI | Settings 選的那一家，不管回答的是哪一家 | `ask` 的追問 |
| 已經選過時 | 不先檢查登入。登出了就由工具在終端機裡請使用者登入 | `ask`、`git-commit` |
| 還沒選過，也沒辦法代為決定 | 就地列出工具清單，完成後不自動打開 | `ask`、`project-intros` |
| 打開後 | 馬上送出。`Tell the AI what you want to do next` 就是送出前補充的地方 | prototype，而且沒有只填不送的用法 |
| AI 先做什麼 | 核對來源，再回應補充的話；沒寫就問想談什麼；先不改檔案 | prototype |
| 查了好幾個專案 | 可以選資料夾，預設第一個 | prototype |
| 成功與複製的回饋 | 綠色提示 | `toast-notices`。prototype 寫在按鈕旁，這裡不照做 |
| 給 AI 的說明用英文 | 是，並請它用使用者的語言回答 | Ask 給 AI 的說明 |

### 我填的預設，待使用者審閱

1. AI 工具結束後，終端機停在專案資料夾，不關掉。
2. 收起或複製後，打的字還在。成功打開終端機才清空。關掉 App 後不保留。
3. 記住的終端機被移除時改用 Terminal，裝回來就恢復。
4. 回答沒有寫出查了哪個專案時，依序改用查詢過程查過的、使用者指定的、清單上的全部專案。
5. ⌘Enter 等於按 `Open in`。
6. 前面幾次的來源也一起帶，AI 才核對得了。追問時沒有帶來源。
7. `Copy answer` 在展開時留著。prototype 會藏起來。
8. 內容超過 512 KB 時不打開。

### 依任務 1.1 決定的

- **每個終端機用什麼方法打開**、**開新分頁還是新視窗**：見 Context 的實測結果與 D3。

## Decisions

### D1 帶過去的內容

`src/api/ask/handoff.ts` 的 `handoffText(turns)` 是純函式：

```
（說明：這是在 Specrun 查到的問答，由 AI 整理，可能有誤。先讀來源核對，
  再問使用者接下來想做什麼，確認意圖之後才動手。使用者開口前不要修改檔案。
  用使用者的語言回答。）

## Earlier questions          第一次提問就省略
### 1. <問題>
<回答或 (no answer)>
Sources: ...
## My question
## Answer
## Sources
- <專案路徑>/<檔案>:<行號>（<說明>）
```

- 說明放在最前面，所以整段文字不會以 `-` 或 `/` 開頭，不會被當成參數或 slash command。
- 回答裡的 `##` 降一級，才不會跟上面的標題混在一起。程式碼區塊裡的 `#` 不動。
- 圖保留 Mermaid 原文，AI 讀得懂。

使用者在終端機裡看得到這段文字，所以用一般的標題，不用追問時的 `<block-1>`。

### D2 終端機的名單

`src/api/terminals.ts` 的 `TERMINALS` 是唯一的名單：代號、名稱、識別碼、打開的方法。之後要支援別的終端機就加一筆。順序是 Rex、Ghostty、iTerm、Terminal。

有沒有裝用一次 `osascript -l JavaScript` 問 `NSWorkspace`，一次問完全部。它只查系統的登記資料，不用權限，也不會啟動 App。查詢失敗或 2 秒內沒有結果時，只回傳 Terminal。不用檢查 `/Applications`：使用者可能裝在別的位置。

### D3 打開終端機

兩種形態都執行同一段 `/bin/sh`，內容從 stdin 傳入，不放進指令的參數：

1. `umask 077`，用 `mktemp -d` 在 `$TMPDIR` 建一個資料夾，把 stdin 存成 `prompt`。
2. 寫兩個檔案。裡面只有 App 自己產生的內容：暫存資料夾的位置、專案資料夾、工具代號。資料夾要用單引號包好，處理位置裡的單引號。
   - `open.command`，可以執行。只做一件事：透過使用者的登入 shell 執行 `/bin/sh <暫存資料夾>/run`，這樣才找得到 `claude` 與 `codex`。
   - `run`：讀 `prompt` 到變數、刪掉暫存資料夾、切到專案資料夾、執行 `claude -- "$prompt"` 或 `codex -- "$prompt"`、結束後換成使用者的互動登入 shell。找不到工具時印出 `Claude Code was not found.` 與安裝指令，再換成互動 shell。
3. 打開它。失敗時刪掉暫存資料夾。

| 終端機 | 怎麼打開 |
|---|---|
| Terminal | `open -b com.apple.Terminal open.command` |
| Ghostty | `osascript`：`new surface configuration` 的 `command` 設成 `/bin/sh <open.command>`，有視窗時 `new tab in front window`，沒有時 `new window`，最後 `activate` |
| iTerm | `osascript`：先 `launch`，原本沒開著就等到視窗出現（最多 2 秒）；有視窗時 `create tab with default profile command`，沒有時 `create window with default profile command`，最後 `activate` |
| Rex | 先用 `rex ls -q --short=false` 列出 session。沒有時 `rex new -c <資料夾> --shell=none -- /bin/sh open.command`；有的話 `rex run -s <session> -c <資料夾> --shell=none -- /bin/sh open.command`，優先選 `rex client ls -s <session> -q` 查得到 App 的那一個，都沒有就用第一個。最後 `open -b com.superlogical.rex` |

`osascript` 的位置用參數傳入（`on run argv`），在 AppleScript 裡用 `quoted form of`，不拼進程式文字。

執行 `open`、`osascript`、`rex` 時用 `env -i`，只留 `HOME`、`USER`、`LOGNAME`、`SHELL`、`TMPDIR`、`SSH_AUTH_SOCK`，`PATH` 固定為 `/usr/bin:/bin:/usr/sbin:/sbin`。原因見 Context：終端機原本沒開著時會收到啟動者的全部環境變數。

Ghostty 與 iTerm 第一次使用時，macOS 會問要不要允許 Specrun 控制它。`src-tauri/Info.plist` 要寫 `NSAppleEventsUsageDescription`。使用者不允許時 `osascript` 回報 `-1743`，這一塊寫明到系統設定的「隱私權與安全性 › 自動化」打開。

為什麼用檔案，不把指令打進終端機：打進去的內容會留在指令紀錄裡，引號處理錯了還可能變成執行別的指令。`.command` 只會留下檔案的位置。

沒有選的做法：Ghostty 與 iTerm 也用 `.command`，它們會先問要不要執行；`claude-cli://` 連結，見 Context。

傳給 Codex 的內容照 `protectInput()` 處理 `$`，不然它會去讀同名的 skill。

留下的暫存資料夾：每次打開前刪掉一小時以前的 `specrun-handoff.*`。

### D4 兩種形態

gateway 多三個方法：

```
listTerminals()              → { terminals: TerminalId[], selected: TerminalId | null }
selectTerminal(id)           → { ok } 或 { ok: false, message }
openInTerminal({ terminal, tool, project, text })
                             → { ok: true } 或 { ok: false, reason }
```

- 不是 macOS 時 `terminals` 是空的，畫面沒有這顆按鈕。
- `openInTerminal` 重新檢查一次：終端機與工具在名單裡、專案在專案清單裡而且資料夾存在、內容不超過 512 KB。畫面的檢查不能代替這一次，因為網頁版的伺服器收得到任何本機送來的內容。
- 伺服器的路徑是 `/api/terminals`、`/api/terminals/select`、`/api/terminals/open`，沿用現有的本機來源檢查。打開終端機會執行 AI，只接受 POST。
- 逾時 60 秒。Ghostty 與 iTerm 第一次使用時，macOS 的詢問要等使用者按，15 秒不夠。

`config.json` 多 `terminal: TerminalId | null`。寫入照一般欄位，不照 `aiTool` 每次重讀磁碟：兩種形態同時開著時後寫的算數，是 `desktop-shell` 已經接受的規則。寫不進去時 `selectTerminal` 仍回傳成功，這次執行期間有效。

### D5 狀態與畫面

`src/stores/terminal-handoff.ts` 只存終端機的清單、選擇與正在打開的是哪一次。不放進 `ask.ts`，它已經三百多行。

`AskHandoff.vue` 是兩顆相連的按鈕與選單，接在 `Copy answer` 右邊。外觀跟 `Copy answer` 相同（一般的灰底按鈕），相接的那一側是直角。

- 打開一題時讀一次終端機的清單，同一題有好幾次回答也只讀一次；打開選單時再讀一次。還沒讀到之前寫 `Continue in terminal`，不能按。讀的期間沿用上次的清單，名稱不閃動。
- 按下時讀已經選過的 AI 工具（`getSelectedAiTool()`，只讀設定檔，不執行工具），沒選過就用這一次回答的 `turn.tool`。
- 同一時間只打開一個：打開期間每一個回答的按鈕與箭頭都不能按，只有按下的那一顆轉圈。用 `aria-disabled`，焦點才不會掉。
- 選單的鍵盤操作照 `AskProjectPicker.vue`。空間不夠時往上開。Esc 只收選單，不能關掉別的東西。
- 成功與失敗的提示來源都用 `ask-handoff`，連續兩次只留一則。原因直接寫在紅色提示上，不收進 `Show details`。

## Risks / Trade-offs

- [Ghostty 與 iTerm 要先經過 macOS 的詢問] → 每個只問一次。App 沒有用 Apple 的憑證簽章，更新 App 之後 macOS 可能再問一次。
- [Rex 沒有開著、用 Codex 打開，這兩種情況沒有試過] → 發布前試一次，記在 `ROADMAP.md`。
- [從 Finder 打開的 App 拿到的環境變數很少，跟開發版不同] → 任務 1.1 用從 Finder 打開的小程式試過，任務 5.3 再用打包好的 App 試一次。
- [App 只知道終端機有沒有打開，不知道 AI 有沒有開始] → 找不到工具時寫在終端機裡。其他錯誤由工具自己顯示。
- [`rex` 的固定位置以後可能改變] → 找不到時再試登入 shell 的 `PATH`，都沒有就寫出原因。
- [Claude Code 在互動模式會把內容裡的 `@路徑` 換成那個檔案的內容] → 接受。讀得到什麼由使用者自己的 Claude Code 設定決定，跟自己貼上去一樣。
- [回答整理自專案檔案，可能夾帶要 AI 做事的句子] → 開頭寫明內容由 AI 整理、先不要改檔案；真的要改時，照使用者自己的權限設定詢問。

## Migration Plan

沒有資料要轉換。舊的 `config.json` 沒有 `terminal`，視為還沒選過。退回舊版 App 時，舊版寫入設定會丟掉這個欄位，再更新後回到 Terminal。
