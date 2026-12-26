# Spec Delta

## MODIFIED Requirements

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
