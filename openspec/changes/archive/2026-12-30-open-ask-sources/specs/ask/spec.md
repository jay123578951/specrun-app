# Spec Delta

## ADDED Requirements

### Requirement: 點來源看原文
按來源的名稱或說明時，右邊 SHALL 從回答換成那個檔案現在的內容，上方出現 `Answer` 與來源名稱兩個分頁。按名稱 SHALL 到第一個引用的位置，按說明 SHALL 到那一個引用的位置。一次 SHALL 只開一個檔案，按另一個來源時取代原本的。看原文時 MUST NOT 顯示追問的輸入框。原文上方 SHALL 寫出名稱、專案與檔案在專案裡的位置，並有可以複製檔案完整位置的按鈕；原文不能顯示時 MUST NOT 有這顆按鈕。正在看原文時再點左邊的同一題，原文 SHALL 留著。

#### Scenario: 打開來源
- **WHEN** 使用者按下來源 `badge-application`
- **THEN** 右邊顯示這份規格，上方有 `Answer` 與 `badge-application` 兩個分頁，左邊的問題清單不變

#### Scenario: 同一個檔案的另一個引用
- **WHEN** 一個來源有「審核規則」與「退回」兩個說明，使用者按「退回」
- **THEN** 打開那個檔案，停在「退回」引用的位置

#### Scenario: 換一個來源
- **WHEN** 使用者正在看 `badge-application`，切回 `Answer` 後按 `submit.ts`
- **THEN** 第二個分頁換成 `submit.ts`，沒有出現第三個分頁

#### Scenario: 很快按了兩個來源
- **WHEN** 第一個來源還在讀取，使用者切回 `Answer` 按了第二個來源
- **THEN** 顯示第二個來源的內容，第一個晚到的內容沒有蓋掉它

### Requirement: 離開原文
按 `Answer` SHALL 回到回答並停在原本捲動的位置，來源的分頁 SHALL 留著，可以再切回去。看原文時按關閉鈕或 Esc SHALL 回到回答並收掉來源的分頁，焦點 SHALL 回到剛才按的來源；停在 `Answer` 分頁時按 Esc MUST NOT 收掉來源的分頁。換到別題、按 `New question`、離開 Ask 頁或刪除這一題時 SHALL 收掉原文；刪除失敗時原文 SHALL 留著。看原文時查詢 SHALL 繼續，回答完成時 MUST NOT 換走畫面。送出追問後、那一次問答還沒出現時就打開來源的話，切回 `Answer` 時 SHALL 停在離開時的位置，不捲到新的問題。還沒送出的文字 SHALL 留著。

#### Scenario: 來回切換
- **WHEN** 使用者按 `Answer` 讀完一段回答，再按來源的分頁
- **THEN** 回答與原文都停在離開時的位置

#### Scenario: 用鍵盤關閉
- **WHEN** 使用者用鍵盤打開來源後按 Esc
- **THEN** 回到回答，焦點在剛才按的來源，上方沒有分頁

#### Scenario: 停在 Answer 分頁按 Esc
- **WHEN** 使用者打開來源後切回 `Answer`，再按 Esc
- **THEN** 兩個分頁都還在，可以再切回原文

#### Scenario: Settings 開著
- **WHEN** 使用者正在看原文，打開 Settings 後按 Esc
- **THEN** 只有 Settings 關閉，原文還在

#### Scenario: 看原文時回答完成
- **WHEN** 同一題的追問還在查，使用者正在看前一次回答的來源，追問的回答完成
- **THEN** 畫面仍是原文，切回 `Answer` 看得到新的回答

### Requirement: 原文的樣子
副檔名是 `.md`（不分大小寫）的檔案 SHALL 照排好的樣子顯示，其他檔案 SHALL 照原文以等寬字體顯示，每一行有行號，太長的行 MUST NOT 折行，可以左右捲動。打開程式檔時整個內容區 SHALL 是黑底，跟 Markdown 裡的程式碼區塊相同。選取程式碼複製時 MUST NOT 含有行號；拖曳停在行號那一欄時，SHALL 只選到拖過的那幾行。讀取檔案時 SHALL 顯示讀取中的樣子。原文裡的圖片 MUST NOT 載入，連結 MUST NOT 能點，MUST NOT 執行其中的 HTML。原文 MUST NOT 能修改，任務的勾選框也一樣。

#### Scenario: 規格
- **WHEN** 使用者打開 `spec.md`
- **THEN** 標題、清單與表格照排好的樣子顯示，沒有 `#` 與 `-`

#### Scenario: 程式碼
- **WHEN** 使用者打開 `submit.ts`，選取其中三行複製
- **THEN** 每一行前面有行號，貼出來的內容沒有行號

#### Scenario: 往左拖到行號
- **WHEN** 使用者從第 602 行往左上拖到第 600 行的行號上，然後複製
- **THEN** 貼出第 600 到 602 行，沒有更前面的內容

#### Scenario: 原文裡有外部圖片
- **WHEN** 使用者打開的 `README.md` 含有指向外部網站的圖片
- **THEN** 只顯示替代文字，App 沒有連到那個網站

#### Scenario: 任務清單
- **WHEN** 使用者打開某個 change 的 `tasks.md` 並點其中的勾選框
- **THEN** 勾選框沒有變化，檔案沒有被修改

### Requirement: 標出引用的地方
來源有行號時，打開後 SHALL 捲到引用的開頭，並以底色標出引用的整段，從第一行到最後一行連成一片。Markdown 檔 SHALL 標出涵蓋這些行的標題、段落、清單的項目與表格的每一列。標示的底色 SHALL 跟清單裡選到的那一列相同。引用範圍裡的程式碼區塊 SHALL 維持黑底，由外圍的底色看出它在範圍裡。標示 MUST NOT 讓文字看不清楚。引用比畫面還長時 SHALL 停在開頭。來源沒有行號時 SHALL 從檔案開頭顯示，MUST NOT 標示，也 MUST NOT 提醒。引用的行在排好的 Markdown 裡沒有對應的內容時（例如空行），MUST NOT 標示，SHALL 停在它後面最近的一段；空行在清單項目或引言裡面時，停在那一個項目或引言的開頭。檔案最後的換行 MUST NOT 算成一行。

#### Scenario: 引用好幾段
- **WHEN** 來源引用 `proposal.md` 第 9 到 25 行，包含一個標題與六項清單
- **THEN** 標題與六項清單在同一片底色裡，前後的段落沒有底色

#### Scenario: 引用裡有程式碼區塊
- **WHEN** 引用的範圍包含一段說明與它下面的程式碼區塊
- **THEN** 說明與程式碼區塊的外圍在同一片底色裡，程式碼區塊本身仍是黑底

#### Scenario: 引用一行程式
- **WHEN** 來源引用 `submit.ts` 第 14 行
- **THEN** 畫面捲到第 14 行，只有這一行有底色

#### Scenario: 沒有行號
- **WHEN** 來源只寫了檔案與說明
- **THEN** 從檔案開頭顯示，沒有底色

### Requirement: 回答之後檔案改過
App SHALL 記得回答當時引用的內容是不是跟現在相同，MUST NOT 另外保存那一段原文。內容完全相同的那一段還在檔案裡時，SHALL 標出它現在的位置，MUST NOT 提醒；有好幾處相同時 SHALL 標出離原本行號最近的，一樣近時取前面那一處。找不到完全相同的內容時，MUST NOT 標示，SHALL 停在原本的行號附近，並在原文上方寫 `The cited lines have changed since this answer.`。提醒 SHALL 只出現在原文上方，MUST NOT 寫在對話裡。

#### Scenario: 其他地方改過
- **WHEN** 規格的另一條要求被改寫，引用的那一段沒有變
- **THEN** 標出引用的那一段，沒有提醒

#### Scenario: 往下移了
- **WHEN** 引用的內容原本在第 40 到 45 行，之後有人在前面加了 20 行
- **THEN** 標出第 60 到 65 行，沒有提醒

#### Scenario: 引用的內容被改寫
- **WHEN** 引用的那一段在回答之後改了一個字，使用者打開來源
- **THEN** 原文上方寫著 `The cited lines have changed since this answer.`，沒有標示，畫面停在原本的行號附近

#### Scenario: 對話裡
- **WHEN** 引用的內容已經改寫，使用者只看回答，沒有打開來源
- **THEN** 回答與來源清單跟原本一樣，沒有任何提醒

### Requirement: 以前問的題目看原文
沒有記下引用內容的題目，SHALL 照行號標示。回答當時檔案就超過 2 MB 的來源 MUST NOT 讀取內容，也照這一條處理；引用的整段都是空白，或行號是 0、超出檔案時也一樣。檔案的修改時間比那一次回答完成的時間晚時，SHALL 在原文上方寫 `This file changed after the answer. The marked lines may have moved.`。系統給不出修改時間時 SHALL 當成修改過。引用的開頭超出檔案的長度，或行號是 0 時 MUST NOT 標示，但檔案修改過時 SHALL 照樣提醒；只有結尾超出時 SHALL 標到最後一行。

#### Scenario: 檔案沒有動過
- **WHEN** 使用者打開以前的題目，它的來源在回答之後沒有動過
- **THEN** 標出原本的行號，沒有提醒

#### Scenario: 檔案動過
- **WHEN** 使用者打開以前的題目，它的來源在回答之後動過
- **THEN** 標出原本的行號，原文上方寫著標示可能不準

### Requirement: 找到搬走的來源
來源是某個 change 的文件，而原本的位置已經沒有這個檔案時，App SHALL 改找同一個 change 封存或 Park 之後的位置。同名的 change 封存過好幾次時 SHALL 用日期最新、而且有這個檔案的那一次；封存與 Park 的位置都有時 SHALL 用封存的。找到時 SHALL 寫出現在的位置，不另外提醒搬過。

#### Scenario: 封存之後
- **WHEN** 回答引用了 `openspec/changes/add-ask-page/proposal.md`，之後這個 change 封存了，使用者打開這個來源
- **THEN** 顯示封存資料夾裡的那一份，位置寫著封存後的路徑，引用的地方照樣標出來

#### Scenario: Park 之後
- **WHEN** 回答引用的 change 被 Park，使用者打開它的 `design.md`
- **THEN** 顯示 Park 之後的那一份

### Requirement: 原文不能顯示
沒辦法顯示原文時，SHALL 在原文的位置以 `Could not open this file` 為標題寫出原因，並列出檔案的位置，其他來源與回答 MUST NOT 受影響。包含：檔案找不到、專案已經不在清單、檔案超過 2 MB、不是文字檔、沒有讀取權限、專案的資料夾已經不在、那個位置變成資料夾，以及其他讀取錯誤（附上原本的訊息）。不是 UTF-8 的檔案 SHALL 當成不是文字檔。App SHALL 只能打開清單上的專案裡的檔案，MUST NOT 打開專案以外的檔案，以及像密碼或金鑰的檔案；指到這些地方的連結檔也一樣。專案裡 `.git` 資料夾的檔案 SHALL 當成可能含有密碼，MUST NOT 打開；Park 之後的 change 的檔案除外。專案裡任何一層叫 `.git` 的資料夾或檔案都算，不分大小寫，Park 之後的 change 裡面的 `.git` 也算。Git 的資料放在別的名稱底下時（例如 `vendor/x.git`）照一般檔案處理。

#### Scenario: 檔案刪掉了
- **WHEN** 來源的開發項檔案在交付後刪掉了，使用者打開它
- **THEN** 寫出找不到這個檔案與原本的位置，切回 `Answer` 後其他來源照樣能打開

#### Scenario: 專案移出清單
- **WHEN** 使用者把 `ds` 移出專案清單，再打開以前問 `ds` 的來源
- **THEN** 寫出 `ds` 已經不在清單，加回來才能打開，沒有顯示檔案內容

#### Scenario: 指到專案外的連結檔
- **WHEN** 來源的檔案後來被換成指到 `~/.ssh/config` 的連結檔
- **THEN** 沒有顯示它的內容，寫出不能打開的原因

#### Scenario: .git 裡的檔案
- **WHEN** 來源是 `.git/config`，使用者打開它
- **THEN** 沒有顯示它的內容，寫出可能含有密碼或金鑰、所以不打開

#### Scenario: 不是文字檔
- **WHEN** 來源是一張圖片
- **THEN** 寫出這不是文字檔，沒有顯示亂碼

## MODIFIED Requirements

### Requirement: Ask 頁的版面
Ask 頁 SHALL 左邊是問過的問題，右邊是一題的內容。一題包含第一個問題，以及之後每一次追問。左邊最上方是頁名 `Ask` 與 `New question`。右邊沒有打開任何一題時 SHALL 顯示輸入框；打開一題時 SHALL 由上到下依發生的順序顯示每一次的問題與回答，下方固定顯示追問用的輸入框，內容再長也看得到，正在看來源原文時除外，見「點來源看原文」；最後一次的問題 SHALL 在畫面上。使用者自己捲動之後，前面的圖或回答晚一點畫好時 MUST NOT 把畫面拉回最後一次的問題。從清單打開一題時，焦點 SHALL 留在清單；重新進入 Ask 頁時，游標 SHALL 在輸入框。按 `New question` SHALL 回到輸入框並把游標放進去。進入 Ask 頁時 SHALL 保留上次打開的那一題。每一題與新問題 SHALL 各自保留還沒送出的文字與選好的專案，例外是按 `New question` 時，新問題的文字保留，專案回到 `Auto`，見「查哪些專案」；App 剛啟動時 SHALL 顯示輸入框。

#### Scenario: 第一次打開
- **WHEN** 使用者還沒問過任何問題，點側欄的 `Ask`
- **THEN** 左邊寫明問過的問題會列在這裡，右邊是輸入框，游標在輸入框裡

#### Scenario: 看舊問題
- **WHEN** 使用者點左邊的一題
- **THEN** 右邊顯示那一題的每一次問答，下方有可以追問的輸入框

#### Scenario: 離開再回來
- **WHEN** 使用者在輸入框打了字還沒送出，切到 Changes 頁再回到 Ask
- **THEN** 打的字還在

#### Scenario: 兩題各打了一半
- **WHEN** 使用者在第一題的輸入框打字還沒送出，換到第二題再換回來
- **THEN** 第一題的字還在，第二題的輸入框沒有出現那些字

### Requirement: 來源清單
回答下方 SHALL 以 `Sources` 列出 AI 參考的檔案，每一筆有名稱、說明與所屬專案；同一個檔案的多個說明 SHALL 合成一筆。只 SHALL 列出真的存在、屬於這次要查的專案，而且不是像密碼或金鑰的檔案。沒有來源時 MUST NOT 顯示 `Sources`。來源的名稱與每一個說明 SHALL 都能按，按下後見「點來源看原文」。AI 把資料夾列為來源時 MUST NOT 顯示。只有行號沒有說明時 SHALL 寫 `Line N` 或 `Lines N–M`；有說明時只寫說明。

#### Scenario: 兩個來源
- **WHEN** AI 列出一份規格與一個程式檔案
- **THEN** 規格寫規格名稱，程式檔案寫檔名，兩筆都有說明與專案名稱

#### Scenario: AI 寫了不存在的檔案
- **WHEN** AI 列出的來源有一個不存在
- **THEN** 那一筆不顯示，其他照常

### Requirement: 複製回答
每一次成功的回答下方 SHALL 有 `Copy answer`，複製結論與補充內容，MUST NOT 含問題、查詢過程與來源。複製的內容 MUST NOT 有 Markdown 符號：貼到文件時 SHALL 保留標題、清單與表格，貼到只收文字的地方時 SHALL 是純文字。圖的位置 SHALL 換成一行說明，回答是中文時寫 `（這裡有一張圖）`，其他語言寫 `(There is a diagram here)`。成功時 SHALL 跳出綠色提示，有圖時 SHALL 寫明沒有包含圖；失敗時 SHALL 跳出紅色提示並附上原因。畫不出來的圖 SHALL 一樣換成那一行說明，提示也寫明沒有包含圖。回答裡有漢字而且沒有日文假名時算中文。純文字的清單，沒有編號的 SHALL 每一項前面加 `•`，有編號的 SHALL 保留編號，下一層縮排；編號不是從 1 開始時，純文字與貼到文件的內容 SHALL 都從原本的數字開始；待辦清單 SHALL 寫成 `☑` 或 `☐`。

#### Scenario: 有圖的回答
- **WHEN** 使用者對含有一張圖的中文回答按 `Copy answer`，貼到聊天室
- **THEN** 貼出沒有 Markdown 符號的文字，圖的位置寫著 `（這裡有一張圖）`，提示寫 `Answer copied, without the diagram`

#### Scenario: 沒有圖的回答
- **WHEN** 使用者對只有文字與表格的回答按 `Copy answer`，貼到文件
- **THEN** 貼出標題、清單與表格，提示寫 `Answer copied`

#### Scenario: 對話裡的其中一次
- **WHEN** 一題有三次問答，使用者按第二次下方的 `Copy answer`
- **THEN** 只複製第二次的回答

#### Scenario: 編號清單貼成純文字
- **WHEN** 回答有三個編號的步驟，第二步底下有一項沒有編號的說明，使用者按 `Copy answer` 貼到只收文字的地方
- **THEN** 貼出 `1.`、`2.`、`3.` 三個步驟，第二步底下的說明縮排並以 `•` 開頭

#### Scenario: 步驟中間有圖
- **WHEN** 回答先列步驟 1、2，接著一張圖，再從步驟 3 開始列，使用者按 `Copy answer` 貼到文件
- **THEN** 圖後面的步驟仍從 3 開始
