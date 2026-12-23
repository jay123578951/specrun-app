# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: 引用連結的跳轉
點擊規劃檔連結 SHALL 在面板內原地切換為該規劃檔，清單上對應的那一筆 SHALL 為選中的底色並捲進視野。

點擊別頁連結 SHALL 依以下順序跳轉：
1. 主區切換至目標頁（Specs、Changes 或 Archived），Roadmap 的面板隨切頁關閉；
2. 目標頁照其自身規則載入清單；
3. 載入後打開目標項的詳情，該項在清單上高亮並帶進視野。

目標頁載入後找不到該項時（例如期間被封存或刪除），SHALL 停在該頁的清單，並以非阻斷提示告知找不到，提示文案為 `Could not find "<名稱>". It may have been moved or removed.`。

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
- **WHEN** 使用者點擊一個 change 連結，而該 change 在 Changes 頁重新載入後已不在清單上
- **THEN** 主區停在 Changes 頁清單、不開面板，並出現找不到該 change 的非阻斷提示

#### Scenario: 目標頁讀取失敗
- **WHEN** 使用者點擊一個 spec 連結，Specs 頁清單讀取失敗
- **THEN** 主區停在 Specs 頁並顯示其讀取錯誤狀態，不開面板，不出現找不到的提示

#### Scenario: 跳轉途中離開目標頁
- **WHEN** 使用者點擊一個 spec 連結，Specs 頁尚未載入完成就切到 Changes 頁，之後再從側欄進入 Specs 頁
- **THEN** Specs 頁不自動打開該 spec，也不出現找不到的提示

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

### Requirement: 卡片的複製標題
清單的每一筆 SHALL 提供複製標題的控制，其呈現與互動 SHALL 與 change 清單的複製名稱控制一致，清單因詳情開啟而變窄時同樣不出現：
- 靜置時隱藏，hover 或鍵盤聚焦時浮現；
- 點擊 MUST NOT 同時打開詳情；
- 複製成功後短暫呈現完成狀態。

複製內容 SHALL 為標題的純文字，行內 code 的反引號 MUST 去除。

#### Scenario: 複製標題
- **WHEN** 使用者在標題為 ``色彩透明度寫法失效（`/N`）`` 那一筆上點擊複製控制
- **THEN** 剪貼簿內容為 `色彩透明度寫法失效（/N）`，詳情面板不開啟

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

## REMOVED Requirements

### Requirement: 清單卡片內容
**Reason**: 進度條與標記換成狀態圖示。
**Migration**: 由「規劃檔每一筆的內容」承接，Next、Needs、part of 的取得規則不變。

### Requirement: 詳情 slideover（唯讀）
**Reason**: 詳情改成與清單並排。
**Migration**: 由「規劃檔的詳情（唯讀）」承接。

### Requirement: 詳情 header
**Reason**: 狀態移到標題下方的狀態列，詳情不再有自己的 refresh。
**Migration**: 由「規劃檔詳情的狀態列」承接；重新整理改用清單的 refresh。
