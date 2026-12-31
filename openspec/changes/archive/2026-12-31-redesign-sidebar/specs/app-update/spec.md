# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: 側欄的更新列`
- TO: `### Requirement: 側欄的更新卡片`

## ADDED Requirements

### Requirement: 視窗很矮時的更新卡片

視窗高度低於 640px 時，卡片 SHALL 縮成一排，只有圖示、標題與按鈕（下載中為進度條），不顯示說明；視窗拉高後 SHALL 恢復。文字 MUST NOT 被截斷，側欄 MUST NOT 變寬。

#### Scenario: 視窗很矮

- **WHEN** 有新版，使用者把視窗高度從 800px 拉到 600px
- **THEN** 卡片縮成一排，由左到右為圖示、`New version` 與 `Update`，按下 `Update` 一樣開始下載；拉回 800px 後恢復完整的卡片

#### Scenario: 縮成一排時更新完成

- **WHEN** 視窗高 600px，新版已換好
- **THEN** 一排裡完整看得到 `Update ready` 與 `Restart`

## MODIFIED Requirements

### Requirement: 檢查新版的時機

App SHALL 在三個時機檢查自己有沒有新版：App 打開時、Settings 打開時，以及距離上次查到結果滿 6 小時。電腦睡眠的時間 SHALL 計入這 6 小時。檢查 SHALL 在背景進行，MUST NOT 延後任何畫面的顯示。下載中與等待重新開啟時 MUST NOT 檢查。

#### Scenario: 打開 App 時檢查

- **WHEN** 使用者打開 0.7.1，GitHub 上最新版為 0.8.0
- **THEN** change 清單照常顯示，隨後側欄出現 `Specrun 0.8.0 is available`

#### Scenario: 一直開著也查得到

- **WHEN** App 開著沒關，上次檢查之後發佈了 0.8.0，且距離上次檢查滿 6 小時
- **THEN** 使用者不做任何操作，側欄出現 `Specrun 0.8.0 is available`

#### Scenario: 睡眠後補查

- **WHEN** 上次檢查後電腦睡眠 8 小時，使用者喚醒電腦並看到 App 視窗
- **THEN** App 隨即檢查一次，不需再等 6 小時

#### Scenario: 等待重新開啟時不再檢查

- **WHEN** 0.8.0 已換好、等待重新開啟，此時又發佈了 0.8.1
- **THEN** 側欄維持 `Update ready`；重新開啟成 0.8.0 之後才顯示 `Specrun 0.8.1 is available`

### Requirement: 沒查成時不打擾使用者

檢查因離線、逾時或回應無法解讀而沒有結果時，側欄 MUST NOT 顯示任何東西，也 MUST NOT 跳出提示。先前已查到的新版 SHALL 保留。App SHALL 在 30 分鐘後再查一次，不等滿 6 小時。查詢超過 15 秒沒有回應 SHALL 視為沒有結果。

#### Scenario: 離線時打開 App

- **WHEN** 使用者在沒有網路時打開 App
- **THEN** 側欄沒有更新卡片，也沒有任何提示

#### Scenario: 之後連上網路

- **WHEN** 打開 App 時離線，隨後連上網路，而且有新版
- **THEN** 最晚 30 分鐘後側欄出現更新卡片

#### Scenario: 已知有新版時檢查失敗

- **WHEN** 側欄已顯示 `Specrun 0.8.0 is available`，下一次檢查因離線失敗
- **THEN** 側欄仍顯示 `Specrun 0.8.0 is available`

### Requirement: 只有安裝好的桌面 App 才檢查

以瀏覽器開啟或以開發指令啟動時，App MUST NOT 檢查新版，側欄 MUST NOT 出現更新卡片。

#### Scenario: 瀏覽器形態

- **WHEN** 使用者在瀏覽器中開啟 App，且 GitHub 上有更新的版本
- **THEN** 側欄沒有更新卡片，也沒有發出檢查請求

#### Scenario: 以開發指令啟動

- **WHEN** 開發者以桌面開發指令啟動 App
- **THEN** 側欄沒有更新卡片，也沒有發出檢查請求

### Requirement: 側欄的更新卡片

側欄 SHALL 在 Add project 那一排的上方，以一張卡片呈現更新狀態：有新版、下載中、等待重新開啟、失敗。卡片由上到下 SHALL 為圖示、標題、說明與一顆整排寬的按鈕，按鈕 SHALL 為灰底。沒有新版時 MUST NOT 顯示卡片，也 MUST NOT 留下空位。

| 狀態 | 標題 | 說明 | 最下面 |
|------|------|------|--------|
| 有新版 | `New version` | `Specrun <新版版號> is available` | `Update` |
| 下載中 | `Downloading…` | `You can keep working` | 進度條 |
| 等待重新開啟 | `Update ready` | `Restart to use <新版版號>` | `Restart` |
| 失敗 | `Update failed` | `You're still on <目前版號>` | `Retry` |

四種狀態的卡片高度 SHALL 相同。

卡片 MUST NOT 遮住主區、專案清單或打斷進行中的操作，專案清單 SHALL 縮短並自己捲動。狀態改變 SHALL 讓輔助工具讀得出來。下載中時，輔助工具 SHALL 把這顆按鈕讀成 `Downloading…`，說明為 `You can keep working`，MUST NOT 讀出百分比。用鍵盤按下按鈕後，焦點 SHALL 留在同一個位置，MUST NOT 因為狀態改變而跑掉。

#### Scenario: 有新版

- **WHEN** 查到新版 0.8.0
- **THEN** Add project 上方出現卡片，寫著 `New version`、`Specrun 0.8.0 is available` 與 `Update`，主區內容與開啟中的詳情不變

#### Scenario: 已是最新版

- **WHEN** 檢查結果為沒有新版
- **THEN** 專案清單下方直接接著 Add project 那一排，沒有卡片也沒有空位

#### Scenario: 用鍵盤更新

- **WHEN** 使用者以 Tab 移到 `Update` 並按 Enter
- **THEN** 開始下載，效果與滑鼠點擊相同，焦點留在進度條的位置；下載完變成 `Restart` 時焦點仍在那裡

#### Scenario: 專案很多

- **WHEN** 專案清單放不下，又有新版
- **THEN** 清單縮短並自己捲動，卡片、Add project 與 Settings 都完整看得到

### Requirement: 下載新版

使用者按下更新後 App SHALL 開始下載，更新卡片的按鈕 SHALL 換成進度條，中間寫百分比，並從左邊依百分比填滿，且 MUST NOT 能再次觸發下載。還沒有百分比時（剛按下、重試時重新檢查、下載回應沒有提供檔案大小），進度條 SHALL 為空的，MUST NOT 寫任何文字。下載期間 App 的其他操作 SHALL 照常可用。App MUST NOT 在使用者按下更新之前下載新版。下載中的文案 SHALL 為 `Downloading…`。一次下載超過 10 分鐘仍未完成 SHALL 視為更新失敗。

#### Scenario: 下載中繼續使用

- **WHEN** 新版下載到 40%，使用者切換專案並勾選一項任務
- **THEN** 兩個操作照常完成，更新卡片的百分比繼續增加

#### Scenario: 不自動下載

- **WHEN** 側欄顯示 `Specrun 0.8.0 is available`，使用者沒有按下
- **THEN** App 不下載新版

#### Scenario: 不知道總大小

- **WHEN** 下載回應沒有提供檔案大小
- **THEN** 卡片寫著 `Downloading…`，進度條一直是空的，不顯示百分比

#### Scenario: 剛按下更新

- **WHEN** 使用者按下 `Update`，還沒收到任何資料
- **THEN** 進度條是空的；收到第一筆資料後出現百分比並開始填滿

### Requirement: 下載完就換掉舊版

確認通過後 App SHALL 立刻換掉已安裝的舊版，不等使用者重新開啟。換好之後執行中的 App SHALL 照常可用。系統要求管理者權限時 SHALL 由作業系統詢問密碼。使用者的設定與專案清單 MUST NOT 因更新而改變。

#### Scenario: 沒按重新開啟就關掉

- **WHEN** 更新卡片顯示 `Update ready`，使用者直接關掉 App，之後再打開
- **THEN** 打開的是新版，不需再下載

#### Scenario: 換好之後繼續使用

- **WHEN** 更新卡片顯示 `Update ready`，使用者沒有重新開啟，繼續開啟詳情與切換頁面
- **THEN** 這些操作照常可用

#### Scenario: 新版打得開

- **WHEN** 使用者更新後打開 App
- **THEN** App 直接開啟，不出現「已損毀」，使用者不需執行任何終端機指令

#### Scenario: 設定保留

- **WHEN** 使用者由 0.8.0 更新到 0.8.1
- **THEN** 側欄的專案與順序、指定的 CLI 路徑都與更新前相同

### Requirement: 由使用者決定何時重新開啟

換好舊版後更新卡片 SHALL 顯示 `Update ready` 與 `Restart`，使用者按下 `Restart` 時 App SHALL 關閉並以新版重新開啟。App MUST NOT 自行重新開啟。

#### Scenario: 按下重新開啟

- **WHEN** 使用者按下 `Restart`
- **THEN** App 關閉後自動以新版打開，更新卡片消失

#### Scenario: 不自行重新開啟

- **WHEN** 更新卡片顯示 `Update ready` 而使用者沒有按下
- **THEN** App 維持開啟，畫面不中斷

### Requirement: 更新失敗

下載、確認或換掉舊版任一步失敗時，更新卡片 SHALL 顯示 `Update failed` 與 `Retry`，舊版 SHALL 照常可用。失敗狀態 SHALL 留著直到使用者重試或關閉 App。按下 Retry SHALL 重新檢查一次再下載當時的最新版，重新檢查期間 SHALL 已顯示為下載中。卡片的說明 SHALL 寫出目前仍在使用的版本。失敗期間背景檢查的結果 MUST NOT 改變更新卡片。

#### Scenario: 下載中斷

- **WHEN** 下載到一半斷線
- **THEN** 更新卡片顯示 `Update failed` 與 `Retry`，App 其他功能照常

#### Scenario: 使用者拒絕輸入密碼

- **WHEN** 系統詢問管理者密碼，使用者按下取消
- **THEN** 更新卡片顯示 `Update failed` 與 `Retry`，已安裝的 App 仍是原版本且能正常打開

#### Scenario: 重試時已有更新的版本

- **WHEN** 0.8.0 更新失敗後發佈了 0.8.1，使用者按下 Retry
- **THEN** App 下載並安裝 0.8.1

#### Scenario: 重試時查不到結果

- **WHEN** 0.8.0 更新失敗，使用者在離線時按下 Retry
- **THEN** 更新卡片回到 `Update failed` 與 `Retry`，Settings 的失敗原因為 `Can't check for updates right now.`

#### Scenario: 重試時已沒有新版

- **WHEN** 0.8.0 更新失敗後該版本被撤下，使用者按下 Retry
- **THEN** 更新卡片消失
