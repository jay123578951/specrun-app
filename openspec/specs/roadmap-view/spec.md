# roadmap-view Specification

## Purpose

Roadmap 頁：以分組清單呈現目標專案 `openspec/roadmap/` 下的開發項追蹤檔（格式依 srun:roadmap），並在清單旁唯讀顯示單一規劃檔；閱讀時重排開頭段與拆分表、把引用轉成可跳轉的連結，涵蓋載入、空、錯誤狀態與鍵盤行為。

## Requirements

### Requirement: 規劃檔清單
主區切至 Roadmap 頁時 SHALL 列出目標專案 `openspec/roadmap/` 目錄頂層的所有 `*.md` 檔，每檔一張卡片。子目錄、非 `.md` 檔與以 `.` 開頭的檔案 MUST NOT 列入。資料 SHALL 來自檔案層直讀（目錄列舉、檔案內容與檔案修改時刻）與 git 紀錄（見「更新時刻的依據」），MUST NOT 依賴 openspec CLI；CLI 不可用時 Roadmap 頁 SHALL 照常運作，且 MUST NOT 顯示 CLI 不可用的提示。

每檔的**標題**與**狀態字**取自檔案中第一個以 `# ` 開頭的行：
- 該行去掉 `# ` 後，若含連續兩個以上的空白，最後一段連續空白之後的文字為狀態字，之前的文字為標題；
- 不含這種空白時，整段為標題、狀態字為空；
- 檔案沒有這一行時，標題為檔名去掉 `.md`、狀態字視為不存在。

UI 文案 SHALL 一律使用英文；規劃檔內容本身照原文呈現。

#### Scenario: 列出規劃檔
- **WHEN** `openspec/roadmap/` 下有 18 個 `.md` 檔與一個 `notes.txt`
- **THEN** Roadmap 頁列出 18 張卡片，`notes.txt` 不出現

#### Scenario: 標題與狀態字
- **WHEN** 某檔第一個 `# ` 行為 `# 培訓機構管理        1/4`
- **THEN** 該卡標題為「培訓機構管理」，狀態字為 `1/4`

#### Scenario: CLI 不可用不影響
- **WHEN** openspec CLI 無法執行，使用者切到 Roadmap 頁
- **THEN** 清單照常列出，頁面不出現 CLI 不可用的提示

### Requirement: 清單分組
清單 SHALL 依下列規則分成四組，依序呈現為 In progress、Available、Blocked、Other；每組 SHALL 顯示組名與該組項目數，沒有項目的組 MUST NOT 呈現。

- **Blocked**：狀態字為 `卡著`。
- **In progress**：狀態字為 `N/M`（N、M 為整數），且 0 < N < M。
- **Available**：符合下列任一：
  - 狀態字為 `0/M`（含 `0/0`）；
  - 狀態字為空，且內文含 `## 開始的條件`、`## 拆分與進度`、`## 動工前必知`、`## 已否決的做法` 四個段落標題中的至少一個。段落標題以開頭相符判斷，標題後接其他文字（如 `## 開始的條件（補充）`）也算；fenced code block 內的行不算。
- **Other**：不符合以上三組的一律歸此組，包括：
  - 沒有 `# ` 標題行；
  - 狀態字不是上述三種形式；
  - 狀態字為空但內文不含任何一個上述段落標題；
  - 狀態字為 `N/M` 且 N 等於 M；
  - 狀態字為 `N/M` 且 N 大於 M。

組內 SHALL 依更新時刻（見「更新時刻的依據」）由新到舊排列；更新時刻相同時依檔名字母序。取不到更新時刻的檔 SHALL 排在該組所有取得到更新時刻的檔之後，彼此依檔名字母序。更新時刻為 0 SHALL 視為取得到更新時刻，依值排序；更新時刻不是有限數字（如 NaN、Infinity）SHALL 視為取不到更新時刻。UI MUST NOT 提供排序或分組切換。

#### Scenario: 總覽檔歸入 Other
- **WHEN** `00-執行順序.md` 的標題行無狀態字，內文只有「交接主線」「卡著（前置未解除）」等自訂段落標題
- **THEN** 該檔出現在 Other 組，不出現在 Available 組

#### Scenario: 一般單段項歸入 Available
- **WHEN** 某檔標題行無狀態字，內文含 `## 動工前必知`
- **THEN** 該檔出現在 Available 組

#### Scenario: 全數完成未刪檔
- **WHEN** 某檔狀態字為 `4/4`
- **THEN** 該檔出現在 Other 組

#### Scenario: 無此組項目
- **WHEN** 目標專案沒有任何狀態字為 `卡著` 的檔
- **THEN** 清單不呈現 Blocked 組標題

#### Scenario: 進度字的邊界值
- **WHEN** 某檔狀態字為 `0/0`，另一檔狀態字為 `5/3`
- **THEN** `0/0` 的檔出現在 Available 組，`5/3` 的檔出現在 Other 組

#### Scenario: 段落標題後接補充文字
- **WHEN** 某檔標題行無狀態字，內文唯一的規定段落標題寫成 `## 開始的條件（補充）`
- **THEN** 該檔出現在 Available 組

#### Scenario: 組內最近修改的排最前
- **WHEN** Available 組有 `a.md`（三天前修改）與 `b.md`（五分鐘前修改）
- **THEN** 該組內 `b.md` 排在 `a.md` 之前

#### Scenario: 修改時刻相同時依檔名
- **WHEN** 同一組的 `b.md` 與 `a.md` 更新時刻完全相同
- **THEN** 該組內 `a.md` 排在 `b.md` 之前

#### Scenario: 取不到修改時刻的檔排在組尾
- **WHEN** Other 組有 `00-執行順序.md`（取不到更新時刻）與 `z.md`（一年前修改）
- **THEN** 該組內 `z.md` 排在 `00-執行順序.md` 之前

#### Scenario: 修改時刻為 0 仍算取得到
- **WHEN** 同一組有 `a.md`（更新時刻為 0）、`b.md`（一年前修改）與 `c.md`（取不到更新時刻）
- **THEN** 該組內依序為 `b.md`、`a.md`、`c.md`

#### Scenario: 修改時刻不是有限數字時當作取不到
- **WHEN** 同一組有 `a.md`（更新時刻為 NaN）與 `b.md`（一年前修改）
- **THEN** 該組內 `b.md` 排在 `a.md` 之前

#### Scenario: 存檔後跳到組內第一個
- **WHEN** In progress 組原本 `a.md` 在 `b.md` 之前，使用者在編輯器修改並存檔 `b.md`，App 重新讀到清單
- **THEN** 該組內 `b.md` 排在第一個

#### Scenario: 同一個 commit 改到的卡片依檔名
- **WHEN** 同一組的 `b.md` 與 `a.md` 都沒有未提交的修改，最後一次提交是同一個 commit
- **THEN** 兩張卡片顯示相同時間，該組內 `a.md` 排在 `b.md` 之前

### Requirement: 規劃檔每一筆的內容
每一筆 SHALL 顯示標題（行內 code 以行內 code 樣式呈現）與更新時間（格式與 change 相同，滑鼠停留時提供完整時刻）。依組別另外顯示：

- **In progress**：狀態圖示、`N/M`，以及第二行 `Next: <範圍>`。範圍取自 `## 拆分與進度` 表格中「狀態」欄含 `⬅` 那一列的「範圍」欄，照原文呈現。
- **Blocked**：Blocked 圖示，滑鼠停留時顯示 `Blocked`，以及第二行 `Needs: <前置>`。前置取自開頭段 `- **前置**：` 那一行，去除行內 code 與粗體標記。
- **子項**（`- **屬於**：` 的第一個 `*.md` 引用對得到清單中的規劃檔）：`part of <標題>` 標籤。

沒有圖示的 SHALL 留空，讓各筆標題對齊。取不到的資訊 MUST NOT 呈現，也 MUST NOT 以佔位文字代替。

`part of` 標籤最寬 SHALL 為名稱那一行的一半，放不下時省略結尾。

#### Scenario: 進行中的項目
- **WHEN** 某檔狀態字為 `1/4`，拆分表中「停用機構的下游影響」那列的狀態欄為 `⬅ 接下來`
- **THEN** 該筆顯示填了四分之一的黃色圖示與 `1/4`，第二行為 `Next: 停用機構的下游影響`

#### Scenario: 卡著的項目
- **WHEN** 某檔狀態字為 `卡著`，開頭段含 `- **前置**：業主確認重新輔導的實際運作流程（見下）`
- **THEN** 該筆顯示橘色的 Blocked 圖示，第二行為 `Needs: 業主確認重新輔導的實際運作流程（見下）`

#### Scenario: 標題對齊
- **WHEN** 清單同時有 In progress、Available 與 Blocked 的項目
- **THEN** 各筆標題的左緣在同一條直線上，Available 的圖示位置留空

#### Scenario: 缺件不佔位
- **WHEN** 某檔狀態字為 `卡著` 但沒有 `前置` 那一行
- **THEN** 該筆只有一行，不顯示 `Needs`

#### Scenario: 取不到更新時刻
- **WHEN** 某規劃檔沒有提交時間可用，檔案修改時刻也讀取失敗
- **THEN** 該筆不顯示更新時間，其餘照常

#### Scenario: Next 範圍含行內 code
- **WHEN** 進行中項目的 `⬅` 列範圍欄原文為 `` 串接 `badge-api` ``
- **THEN** 第二行照原文顯示為 `` Next: 串接 `badge-api` ``，反引號保留

### Requirement: 規劃檔的詳情（唯讀）
點擊一筆 SHALL 在清單旁打開該規劃檔，內容為去除第一個 `# ` 標題行後的全文，以 Markdown 唯讀渲染，渲染與外部連結沿用 `artifact-view`。MUST NOT 有分頁，MUST NOT 顯示檔案路徑，MUST NOT 提供編輯。並排、動畫、版面與切換另一筆 SHALL 與 `artifact-view` 相同。

#### Scenario: 打開詳情
- **WHEN** 使用者點擊某規劃檔
- **THEN** 清單縮窄，右側出現詳情，上方是該檔標題，內文不重複顯示標題行

#### Scenario: 切換另一筆
- **WHEN** 詳情開啟中，使用者點擊清單的另一筆
- **THEN** 詳情原地換成該規劃檔，清單的寬度不變

### Requirement: 規劃檔詳情的狀態列
標題下方的狀態列 SHALL 依序顯示：In progress 為狀態圖示加 `N of M done`，Blocked 為 Blocked 圖示加 `Blocked`，Available 與 Other 為組別名稱；子項另加 `part of <標題>`；最後為 `Updated ` 接不含年份的月日與 24 小時制時分，滑鼠停留時提供含年份的完整時刻。取不到的項目 MUST NOT 呈現。MUST NOT 顯示建立時刻，因為規劃檔的存檔方式會重寫檔案。

#### Scenario: 進行中的項目
- **WHEN** 使用者打開 1/4、最後修改於 2026-09-21 14:52 的規劃檔
- **THEN** 狀態列為黃色圖示、`1 of 4 done`、`Updated 09-21 14:52`，不顯示 `Created`

#### Scenario: 卡著的項目
- **WHEN** 使用者打開 Blocked 組的規劃檔
- **THEN** 狀態列為橘色 Blocked 圖示與 `Blocked`

#### Scenario: 複製標題
- **WHEN** 使用者按下詳情右上角的複製鈕
- **THEN** 複製的內容與清單上複製標題的結果相同，反引號已去除

### Requirement: 更新時間隨時間更新
App 開著且規劃檔沒有變動時，清單卡片的更新時間 SHALL 比照 change 卡片時間欄位隨時間更新（見 `change-list`「時間欄位隨時間更新」）：延遲 SHALL 不超過一分鐘，視窗從看不見變回看得見時 SHALL 立即重算。滑鼠停留時提供的完整時刻不受影響。

#### Scenario: 開著不動跨過午夜
- **WHEN** 某規劃檔於今日 18:38 修改，卡片顯示「18:38」，App 停在 Roadmap 頁不動，時間來到隔日
- **THEN** 一分鐘內該卡片更新時間改為相對寫法，MUST NOT 繼續顯示「18:38」

#### Scenario: 視窗切回來立即重算
- **WHEN** App 視窗隱藏期間經過數天，使用者之後讓視窗重新可見
- **THEN** 視窗可見的當下，更新時間即依當下時刻顯示

### Requirement: 卡片的複製標題
清單的每一筆 SHALL 提供複製標題的控制，其呈現與互動 SHALL 與 change 清單的複製名稱控制一致，清單因詳情開啟而變窄時同樣不出現：
- 靜置時隱藏，hover 或鍵盤聚焦時浮現；
- 點擊 MUST NOT 同時打開詳情；
- 複製成功後短暫呈現完成狀態。

複製內容 SHALL 為標題的純文字，行內 code 的反引號 MUST 去除。

#### Scenario: 複製標題
- **WHEN** 使用者在標題為 ``色彩透明度寫法失效（`/N`）`` 那一筆上點擊複製控制
- **THEN** 剪貼簿內容為 `色彩透明度寫法失效（/N）`，詳情面板不開啟

### Requirement: 開頭段重排
第一個 `## ` 段落標題之前的內容稱為開頭段，面板 SHALL 將它拆成兩塊，呈現於內容區最前面：
- **關係欄**：開頭段中形如 `- **欄名**：內容` 的行（冒號可為全形或半形），欄名為 1 到 6 個非空白字元。這些行 SHALL 收進一個有框的區塊，每行一列、左為欄名、右為內容，依原檔順序排列；內容中的引用連結規則照常適用。沒有這類行時 MUST NOT 出現該區塊。
- **導言**：開頭段其餘的內容 SHALL 呈現在關係欄區塊之上，字色比正文低一階。

欄名 MUST NOT 限定為固定清單。

#### Scenario: 關係欄收框
- **WHEN** 開頭段含 `- **規格**：…`、`- **相關**：…` 兩行與一段說明文字
- **THEN** 內容區最上方是說明文字，其下是含「規格」「相關」兩列的框

#### Scenario: 非規定欄名
- **WHEN** 開頭段含 `- **順序與現況**：\`00-執行順序.md\``
- **THEN** 該行出現在關係欄框中，欄名為「順序與現況」

#### Scenario: 沒有關係欄
- **WHEN** 開頭段只有說明文字
- **THEN** 內容區最上方只有導言，不出現空框

### Requirement: 拆分與進度提前與狀態圖示
內文含 `## 拆分與進度` 段落時，該段 SHALL 呈現在開頭段之後、其他段落之前；其餘段落 SHALL 依原檔順序。

該段內表頭為「狀態」的欄位，下列值 SHALL 以圖示呈現，並於滑鼠停留時提供英文說明：

| 原文 | 呈現 | 說明文字 | 該列文字 |
|------|------|---------|---------|
| `✅` | 淡底圓點的勾，完成色 | `Done` | 降一階 |
| `⬅ 接下來` | 實心 accent 底圓點的箭頭，全表最醒目 | `Next up` | 加重 |
| `卡著` | 淡底圓點的鎖，「需要處理」的顏色（見 visual-language） | `Blocked` | 不變 |

其餘值 SHALL 照原文呈現。該欄 MUST NOT 折行。

以上處理 MUST NOT 套用到 `## 拆分與進度` 段以外的表格。

#### Scenario: 段落提前
- **WHEN** 原檔段落順序為 開始的條件 → 拆分與進度 → 動工前必知
- **THEN** 面板呈現順序為 開頭段 → 拆分與進度 → 開始的條件 → 動工前必知

#### Scenario: 狀態圖示
- **WHEN** 拆分表三列的狀態欄分別為 `⬅ 接下來`、`✅`、`卡著`
- **THEN** 三列分別呈現箭頭、勾、鎖圖示；箭頭列文字加重，勾列文字降階

#### Scenario: 不認得的狀態
- **WHEN** 拆分表某列狀態欄為 `暫緩`
- **THEN** 該格照原文顯示「暫緩」

#### Scenario: 其他表格不受影響
- **WHEN** 規劃檔另有一段表頭含「狀態」欄的表格，不在 `## 拆分與進度` 段內
- **THEN** 該表格照原文呈現，不換圖示

### Requirement: 引用連結
面板內容中的行內 code，對得到實際存在的目標時 SHALL 呈現為可點連結；對不到時 SHALL 維持一般行內 code 樣式，MUST NOT 可互動。code block 內的文字 MUST NOT 轉為連結。

依以下規則比對，採第一條成立者：
1. 形如 `名稱.md`、不含 `/`，且 `openspec/roadmap/` 下存在該檔 → 規劃檔。
2. 含 `archive/YYYY-MM-DD-名稱`（前面有無 `changes/` 等路徑皆可），且該目錄存在於封存目錄 → 封存 change。
3. 整段為 `YYYY-MM-DD-名稱`，且該目錄存在於封存目錄 → 封存 change。
4. 含 `specs/<id>/spec.md`，且目標專案存在該 spec → spec。
5. 整段為小寫英數與連字號組成、至少含一個連字號的名稱，依序比對：
   1. 目標專案的 spec → spec；
   2. Changes 頁上的 change（含 parked）→ change；
   3. 封存目錄中去掉日期前綴後同名的封存 change → 封存 change。

連結目標是別頁時（spec、change、封存 change），連結 SHALL 附上目標頁名的提示（如 `Specs ↗`）；目標是規劃檔時不附提示。

#### Scenario: 撞名時規格優先
- **WHEN** 內容含 `resilient-community-lifecycle`，目標專案同時有同名 spec 與名為 `2026-08-10-resilient-community-lifecycle` 的封存 change
- **THEN** 該引用連到 Specs 頁的 `resilient-community-lifecycle`

#### Scenario: 短的封存路徑
- **WHEN** 內容含 `archive/2026-09-02-badge-issuance-roster/`，且該封存 change 存在
- **THEN** 該引用為連到 Archived 頁的連結

#### Scenario: 對不到的名稱不成連結
- **WHEN** 內容含 `no-restricted-imports`，目標專案沒有同名的 spec、change 或封存 change
- **THEN** 該文字以一般行內 code 呈現，點擊無反應

#### Scenario: 不存在的規劃檔
- **WHEN** 內容含 `已刪除的項目.md`，roadmap 目錄下沒有該檔
- **THEN** 該文字以一般行內 code 呈現，點擊無反應

### Requirement: 引用連結的跳轉
點擊規劃檔連結 SHALL 在面板內原地切換為該規劃檔，清單上對應的那一筆 SHALL 為選中的底色並捲進視野。

點擊別頁連結 SHALL 依以下順序跳轉：
1. 主區切換至目標頁（Specs、Changes 或 Archived），Roadmap 的面板隨切頁關閉；
2. 目標頁照其自身規則載入清單；
3. 載入後打開目標項的詳情，該項在清單上高亮並帶進視野；目標是 Changes 頁時直接顯示該筆的內容。

目標頁載入後找不到該項時（例如期間被封存或刪除），SHALL 停在該頁的清單（Changes 頁則照平常打開一筆，見 `changes-page`），並以非阻斷提示告知找不到，提示文案為 `Could not find "<名稱>". It may have been moved or removed.`。

目標頁清單讀取失敗時，SHALL 放棄開啟該項，只呈現該頁自身的錯誤狀態，MUST NOT 另出找不到的提示。

目標頁尚未載入完成、使用者就切到其他頁（或切換專案）時，SHALL 放棄開啟該項且不提示；之後再進入該頁 MUST NOT 自動打開它。

跳轉 MUST NOT 提供返回 Roadmap 的捷徑；回到 Roadmap 頁 SHALL 照「切頁即關與重新載入」為關閉面板的清單。

#### Scenario: 規劃檔互跳
- **WHEN** 面板開啟中，使用者點擊內容中的 `防災士名冊契約化.md`
- **THEN** 面板內容換成「防災士名冊契約化」，清單上該筆為選中的底色

#### Scenario: 跳到封存 change
- **WHEN** 使用者點擊 `2026-09-22-dpo-role-switcher-unification`
- **THEN** 主區切至 Archived 頁，並打開該封存 change 的詳情

#### Scenario: 目標已不存在
- **WHEN** 使用者點擊一個 change 連結，而該 change 已經被刪除，或封存後已經推上遠端
- **THEN** 主區切到 Changes 頁，顯示離開前或最近修改的那一筆，並出現找不到該 change 的非阻斷提示

#### Scenario: 目標頁讀取失敗
- **WHEN** 使用者點擊一個 spec 連結，Specs 頁清單讀取失敗
- **THEN** 主區停在 Specs 頁並顯示其讀取錯誤狀態，不開面板，不出現找不到的提示

#### Scenario: 跳轉途中離開目標頁
- **WHEN** 使用者點擊一個 spec 連結，Specs 頁尚未載入完成就切到 Changes 頁，之後再從側欄進入 Specs 頁
- **THEN** Specs 頁不自動打開該 spec，也不出現找不到的提示

#### Scenario: 進行中的清單讀取失敗
- **WHEN** Changes 頁的清單正處於讀取失敗的狀態（例如 openspec 無法執行），原本有打開的內容，使用者點擊一個 change 連結
- **THEN** 不打開連結指的那一筆，即使它是讀得到的 Parked；原本那一筆留著，不出現找不到的提示

#### Scenario: 目標剛封存
- **WHEN** 使用者點擊一個 change 連結，而該 change 已經封存、還沒推上遠端
- **THEN** 主區切到 Changes 頁並顯示該筆，不出現找不到的提示

#### Scenario: 剛封存、清單還沒讀回來
- **WHEN** 使用者點擊的 change 剛封存，git 已讀到、封存清單還沒讀回來
- **THEN** 主區為載入中的畫面，讀完後打開它，不出現找不到的提示；封存清單讀取失敗時顯示原本那一筆，並出現找不到的提示

#### Scenario: 同名的 change 不只一筆
- **WHEN** 連結指的名稱同時有進行中、Parked 與還沒推的封存
- **THEN** 依進行中、Parked、還沒推的封存的順序，打開第一個符合的

### Requirement: 鍵盤行為
面板開啟期間 SHALL 支援：
- ↑↓ 鍵依清單呈現順序（跨組連續）切換相鄰規劃檔；
- Esc 收合面板。

行為與 `artifact-view`「詳情開啟時切換到另一筆」一致；面板未開啟時鍵盤 MUST NOT 搶任何行為。

#### Scenario: 跨組切換
- **WHEN** 面板開著 In progress 組的最後一項，使用者按 ↓
- **THEN** 面板切換至 Available 組的第一項

#### Scenario: Esc 收合
- **WHEN** 面板開啟中，使用者按 Esc
- **THEN** 面板收合

### Requirement: 切頁即關與重新載入
自 Roadmap 頁切至其他頁（或切換專案）時 SHALL 關閉開啟中的面板，且不保留開啟狀態。

每次進入 Roadmap 頁 SHALL 重新載入清單；頁首 SHALL 提供手動刷新。

使用者停在 Roadmap 頁期間的檔案變動 SHALL 依「變動時自動重載」處理，不需切頁或手動刷新。

#### Scenario: 切頁關閉
- **WHEN** Roadmap 頁面板開啟中，使用者切至 Specs 頁再切回 Roadmap 頁
- **THEN** 回到 Roadmap 頁時為全寬清單，清單資料重新載入

#### Scenario: 背景變動不自動更新
- **WHEN** 使用者停在 Changes 頁（Roadmap 頁不在畫面上），外部工具修改了某規劃檔的狀態字
- **THEN** 系統不在背景讀取規劃檔；使用者之後切到 Roadmap 頁時，進頁載入的清單已是修改後的內容

### Requirement: 變動時自動重載
使用者停在 Roadmap 頁期間收到 gateway 變動通知，清單 SHALL 自動重新載入。重載期間與完成後 SHALL 保留既有清單內容：MUST NOT 清空清單、顯示載入佔位，或讓刷新控制顯示進行中。資料有差異時 SHALL 原地更新，各筆所在的組與組內位置依既有分組與排序規則；變動的那一筆 MUST NOT 另加視覺提示。重載結果屬「空與錯誤狀態」所列的正常情境（停用、沒有 roadmap）時 SHALL 換成該情境的呈現。使用者不在 Roadmap 頁時，通知 MUST NOT 觸發 Roadmap 的讀取。

自動重載與進頁載入或手動刷新同時進行時，畫面 SHALL 以較晚發出的那一次讀取結果為準：較晚發出的讀取已經把結果呈現之後，較早發出的讀取才回來，其結果 MUST NOT 覆寫畫面，失敗也 MUST NOT 清空清單或顯示錯誤狀態。自動重載 MUST NOT 提前結束進頁載入的載入佔位或手動刷新的進行中顯示，兩者 SHALL 維持到進頁載入或手動刷新自己結束。

#### Scenario: 進頁載入尚未完成時收到通知
- **WHEN** 使用者剛進 Roadmap 頁，進頁載入尚未回來時收到變動通知，且自動重載先成功回來
- **THEN** 載入佔位維持到進頁載入結束；結束後清單顯示的是自動重載的結果，較早發出的進頁載入結果不覆寫它

#### Scenario: 手動刷新與自動重載同時進行
- **WHEN** 使用者按下刷新後、結果尚未回來時收到變動通知，自動重載先成功回來，之後手動刷新才回來
- **THEN** 畫面維持自動重載的結果，刷新控制在手動刷新結束時停止顯示進行中

#### Scenario: 外部修改狀態字
- **WHEN** 使用者停在 Roadmap 頁，外部工具把 Available 組某規劃檔的狀態字由 `0/4` 改為 `1/4`
- **THEN** 短暫延遲後該筆移到 In progress 組，使用者不需手動刷新或重新進頁，過程中清單不清空、不出現載入佔位

#### Scenario: 外部新增規劃檔
- **WHEN** 使用者停在 Roadmap 頁，外部工具在 `openspec/roadmap/` 新增一個規劃檔
- **THEN** 短暫延遲後清單多出該檔的那一筆，所屬組與側欄 Roadmap 的數量跟著加一

#### Scenario: 剛修改的卡片依排序規則移動
- **WHEN** 使用者停在 Roadmap 頁，外部工具修改了某組排在最後的規劃檔內文
- **THEN** 短暫延遲後該筆移到該組最前，更新時間顯示新的時刻

#### Scenario: 內容沒有差異
- **WHEN** 使用者停在 Roadmap 頁，通知來自某個 change 的檔案變動，規劃檔與引用名稱都沒有改變
- **THEN** 清單與開啟中的面板維持原樣，不閃爍、不重繪

#### Scenario: 專案在開著時被停用
- **WHEN** 使用者停在 Roadmap 頁，外部工具移除 `openspec/roadmap/` 並建立 `openspec/roadmap.off`
- **THEN** 短暫延遲後 Roadmap 頁改為顯示此專案選擇不使用 roadmap 的說明，不顯示錯誤

#### Scenario: 不在 Roadmap 頁
- **WHEN** 使用者停在 Changes 頁，外部工具修改了某規劃檔
- **THEN** 系統不讀取規劃檔清單

### Requirement: 自動重載失敗時靜默
變動通知觸發的自動重載失敗時 SHALL 完全靜默：MUST NOT 顯示 toast、banner 或錯誤狀態，既有卡片與開啟中的面板 SHALL 保留，由下一次通知或手動刷新自然重試。畫面原本停在讀取失敗的錯誤狀態時，自動重載成功 SHALL 直接換成清單。本需求只適用於通知觸發的重載；進頁載入與手動刷新的失敗仍依「空與錯誤狀態」呈現。

#### Scenario: 寫檔瞬間讀取失敗
- **WHEN** 清單已顯示，通知觸發的重載因寫檔瞬間的暫態失敗
- **THEN** 清單與面板維持原內容，不出現任何錯誤提示

#### Scenario: 錯誤狀態自行復原
- **WHEN** Roadmap 頁停在讀取失敗的錯誤狀態，之後收到變動通知且這次讀取成功
- **THEN** 錯誤狀態消失，換成規劃檔清單

### Requirement: 變動時面板隨之更新
詳情面板開啟期間的自動重載 SHALL 讓面板內容跟著清單一起更新：該規劃檔內容有差異時面板 SHALL 原地換成新內容並保留捲動位置，無差異 MUST NOT 重繪。引用連結能否點擊 SHALL 依重載後的名稱清單重新判斷。開啟中的規劃檔在重載後已不在清單上（被刪除或改名）時，面板 SHALL 關閉並回到全寬清單，MUST NOT 顯示錯誤或找不到的提示。

#### Scenario: 開啟中的規劃檔被外部修改
- **WHEN** 面板開啟某規劃檔並已向下捲動，外部工具在該檔末尾補了一段
- **THEN** 短暫延遲後面板出現新段落，捲動位置不變，狀態列的更新時刻換成新的

#### Scenario: 其他規劃檔變動
- **WHEN** 面板開啟規劃檔 A，外部工具修改了規劃檔 B
- **THEN** 面板內容不重繪，清單上 B 那一筆更新

#### Scenario: 開啟中的規劃檔被刪除
- **WHEN** 面板開啟某規劃檔，外部工具刪除了該檔
- **THEN** 短暫延遲後面板關閉，清單不再含該檔，不出現任何提示

#### Scenario: 引用的 change 剛被建立
- **WHEN** 面板內文以行內 code 寫到一個尚不存在的 change 名稱，外部工具之後建立了該 change
- **THEN** 短暫延遲後該名稱變成可點擊的 change 連結

#### Scenario: 引用的 spec 剛被建立
- **WHEN** 面板內文以行內 code 寫到一個尚不存在的 spec 名稱，外部工具之後只在 `openspec/specs/` 建立了該 spec
- **THEN** 該名稱維持原樣，直到下一次變動通知、手動刷新或重新進頁才變成可點擊的 spec 連結

### Requirement: 空與錯誤狀態
Roadmap 頁 SHALL 依下列情境分層呈現，MUST NOT 靜默留白：
- **專案停用 roadmap**：目標專案沒有 `openspec/roadmap/` 目錄，但有 `openspec/roadmap.off`。SHALL 顯示「此專案選擇不使用 roadmap」的說明。
- **沒有 roadmap**：沒有 `openspec/roadmap/` 目錄也沒有 `roadmap.off`，或目錄下沒有任何 `.md` 檔。SHALL 顯示「尚無 roadmap」的說明，並指出規劃檔的存放位置。
- **目錄與停用標記同時存在**：以目錄為準，照常列出。
- **無目標專案、非 openspec 專案**：語意與 Specs 頁的分層一致。
- **讀取失敗**：顯示錯誤狀態，可手動重試。
- **單一規劃檔內容讀取失敗**：MUST NOT 拖垮清單。該檔 SHALL 以檔名為標題列入 Other 組，其餘卡片正常。
- **首次載入尚未取得資料**：SHALL 顯示載入佔位，MUST NOT 顯示空狀態文案。

#### Scenario: 專案停用 roadmap
- **WHEN** 目標專案有 `openspec/roadmap.off`、沒有 `openspec/roadmap/`
- **THEN** Roadmap 頁顯示此專案選擇不使用 roadmap 的說明，不顯示錯誤

#### Scenario: 尚無 roadmap
- **WHEN** 目標專案沒有 `openspec/roadmap/` 也沒有 `roadmap.off`
- **THEN** Roadmap 頁顯示尚無 roadmap 的說明與 `openspec/roadmap/` 位置

#### Scenario: 單檔讀取失敗
- **WHEN** 清單中某個規劃檔讀取失敗
- **THEN** 該檔以檔名出現在 Other 組，其他卡片正常分組

### Requirement: 讀取範圍
Roadmap 頁 SHALL 只讀取以下內容：
- 目標專案 `openspec/roadmap/` 頂層 `.md` 檔的內容與修改時刻；
- `openspec/roadmap.off` 是否存在；
- `openspec/roadmap/` 底下檔案的提交時間，哪些檔案有未提交的修改，以及哪些檔案被 git 追蹤。

讀取 git 紀錄 MUST NOT 寫入 repo 的任何內容，包含 git 的索引檔。

為了解析引用連結，SHALL 只列舉以下目錄的名稱，MUST NOT 讀取其中任何檔案的內容：
- `openspec/specs/`；
- `openspec/changes/`；
- `openspec/changes/archive/`；
- App 自身存放的 parked change（只取名稱）。

讀取通道 MUST NOT 接受呼叫端給定的檔名或路徑。每次讀取的範圍固定為上述內容，由系統自行列舉。

上列任一目錄列舉失敗時，該類名稱 SHALL 視同空清單：對應的引用不成連結，MUST NOT 讓規劃檔清單跟著失敗。

#### Scenario: 不依呼叫端路徑讀檔
- **WHEN** Roadmap 頁載入或刷新
- **THEN** 系統只讀 `openspec/roadmap/` 頂層列舉到的 `.md` 檔，不存在「指定檔名讀取」的通道

#### Scenario: 名稱清單不含內容
- **WHEN** 系統為解析引用列舉 `openspec/specs/`
- **THEN** 回應只含各 spec 的名稱，不含任何 spec 的內容

#### Scenario: 名稱目錄列舉失敗
- **WHEN** `openspec/changes/archive/` 列舉失敗
- **THEN** Roadmap 清單照常呈現，封存 change 的引用維持一般行內 code、不成連結

#### Scenario: 讀取 git 紀錄不寫入 repo
- **WHEN** Roadmap 頁載入或刷新
- **THEN** repo 的 commit、暫存內容與 git 索引檔都維持原狀

### Requirement: 更新時刻的依據
每個規劃檔的更新時刻 SHALL 是最後一次改到該檔的 commit 的作者時間。檔案有未提交的修改（已暫存或未暫存）、還沒被 git 追蹤、被 git 忽略，或沒有提交紀錄時，更新時刻 SHALL 改用檔案修改時刻。清單的更新時間、組內排序與詳情狀態列的更新時刻 SHALL 使用同一個值。

未提交的修改 SHALL 以內容比對判斷：內容與最後一次提交相同的檔案，即使被重寫過，也 MUST NOT 算作有未提交的修改。改檔名的 commit SHALL 視為改到新檔名的檔案，MUST NOT 往前追溯舊檔名的紀錄。

專案位於 repo 的子目錄或 git worktree 時，SHALL 同樣依上述規則。

#### Scenario: 重寫檔案但內容沒變
- **WHEN** 某工具重寫了所有規劃檔，只有 `a.md` 內容改變且尚未提交，`b.md` 的內容與最後一次提交相同
- **THEN** `a.md` 顯示檔案修改時刻，`b.md` 仍顯示最後一次提交的作者時間

#### Scenario: 切換分支
- **WHEN** 切換分支後 `a.md` 的檔案修改時刻變成現在，且沒有未提交的修改
- **THEN** `a.md` 顯示目前分支上最後改到它的 commit 的作者時間

#### Scenario: rebase 後時間不變
- **WHEN** 改到 `a.md` 的 commit 被 rebase，作者時間不變、提交時間變成現在
- **THEN** `a.md` 的更新時刻不變

#### Scenario: 編輯中還沒提交
- **WHEN** `a.md` 存檔後還沒提交
- **THEN** `a.md` 顯示檔案修改時刻

#### Scenario: 提交之後
- **WHEN** `a.md` 提交後，使用者重新進入 Roadmap 頁或按 Refresh
- **THEN** `a.md` 顯示該 commit 的作者時間

#### Scenario: 新增還沒追蹤的檔案
- **WHEN** `new.md` 還沒被 git 追蹤
- **THEN** `new.md` 顯示檔案修改時刻

#### Scenario: 被 git 忽略的檔案
- **WHEN** `openspec/roadmap/` 被 `.gitignore` 忽略，且其中的檔案沒有提交紀錄
- **THEN** 這些項目都顯示檔案修改時刻

#### Scenario: 曾提交後移除追蹤或被忽略
- **WHEN** `a.md` 曾被提交，之後被 `git rm --cached` 移除追蹤或被 `.gitignore` 忽略，移除的 commit 仍列出 `a.md`
- **THEN** `a.md` 顯示檔案修改時刻，不是移除那次 commit 的作者時間

#### Scenario: 改檔名
- **WHEN** 某 commit 把 `old.md` 改名為 `new.md`，之後沒有再改動
- **THEN** `new.md` 顯示該 commit 的作者時間

#### Scenario: 子目錄的同名檔不影響頂層卡片
- **WHEN** `openspec/roadmap/sub/a.md` 有較新的提交，`openspec/roadmap/a.md` 沒有
- **THEN** 清單上的 `a.md` 顯示頂層 `a.md` 自己的提交時間

#### Scenario: 專案在 repo 的子目錄
- **WHEN** 目標專案是某個 repo 的子目錄，`openspec/roadmap/` 下的檔案有提交紀錄
- **THEN** 清單各筆顯示各自最後一次提交的作者時間

#### Scenario: 面板與卡片一致
- **WHEN** 清單顯示 `a.md` 的提交時間，使用者開啟 `a.md` 的詳情
- **THEN** 詳情狀態列的 `Updated` 顯示同一個時刻

#### Scenario: 只改檔案權限
- **WHEN** `a.md` 內容與最後一次提交相同，只有檔案權限改變且尚未提交
- **THEN** `a.md` 算作有未提交的修改，顯示檔案修改時刻

#### Scenario: 有未提交修改但取不到檔案修改時刻
- **WHEN** `a.md` 有未提交的修改，且檔案修改時刻讀取失敗
- **THEN** `a.md` 不顯示更新時間，MUST NOT 改用提交時間

#### Scenario: 內容讀取失敗但有提交紀錄
- **WHEN** `a.md` 的內容讀取失敗，但它有提交紀錄且沒有未提交的修改
- **THEN** `a.md` 顯示最後一次提交的作者時間

### Requirement: git 紀錄不可用時退回檔案修改時刻
專案沒有使用 git、電腦沒有可用的 git，或讀取 git 紀錄失敗（含逾時）時，整份清單的更新時刻 SHALL 全部使用檔案修改時刻。此時 UI MUST NOT 顯示錯誤或提示，規劃檔清單的其他內容 SHALL 照常呈現。

#### Scenario: 專案沒有使用 git
- **WHEN** 目標專案不在任何 git repo 內
- **THEN** 所有卡片顯示檔案修改時刻，頁面不出現錯誤

#### Scenario: 讀取失敗不混用
- **WHEN** 讀取提交時間成功，但判斷未提交修改的那一步失敗
- **THEN** 所有卡片都顯示檔案修改時刻，MUST NOT 有部分卡片顯示提交時間

#### Scenario: 電腦沒有 git
- **WHEN** 電腦上沒有可用的 git
- **THEN** 清單照常列出，所有卡片顯示檔案修改時刻，App MUST NOT 因此跳出系統的安裝提示

#### Scenario: repo 還沒有任何 commit
- **WHEN** 目標專案的 repo 還沒有任何 commit
- **THEN** 所有卡片顯示檔案修改時刻，頁面不出現錯誤

#### Scenario: 提交紀錄沒有改到規劃檔
- **WHEN** repo 有 commit，但沒有任何 commit 改到 `openspec/roadmap/`
- **THEN** 所有卡片顯示檔案修改時刻

#### Scenario: git 輸出無法解析
- **WHEN** git 指令成功，但輸出格式無法解析
- **THEN** 所有卡片都顯示檔案修改時刻，MUST NOT 有部分卡片顯示提交時間

#### Scenario: git 執行過久或輸出過大
- **WHEN** 任一條 git 指令超過 5 秒，或輸出超過 16MB
- **THEN** 視為讀取失敗，所有卡片顯示檔案修改時刻

#### Scenario: macOS 開發工具檢查沒有成功
- **WHEN** macOS 桌面版檢查開發工具時結束碼非 0、執行失敗或超過 5 秒
- **THEN** 這次 App 執行期間都不呼叫 git，所有卡片顯示檔案修改時刻，重新開啟 App 才再檢查
