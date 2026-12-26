# Spec Delta

## MODIFIED Requirements

### Requirement: tasks 全部勾選
tasks artifact tab SHALL 提供一個批次勾選入口，一次將當前 tasks 檔案中所有未勾選的 task 行標記為完成；已勾選的項目 MUST NOT 因此變動。批次為單向操作：系統 MUST NOT 提供「全部取消勾選」的反向入口，亦 MUST NOT 提供批次的復原（undo）——個別項目仍可由使用者單點改回。

入口 SHALL 與 artifact tabs 同列，位於該列右端複製名稱控制的左邊，且 SHALL 位於不隨 artifact 內容捲動的區域——tasks 內容捲至任何位置時入口皆保持可見。入口 SHALL 標示文字；只有視窗寬 960px 以下放不下時，才只留圖示並提供說明文字。

入口的出現條件 SHALL 與該 tab 內 checkbox 可互動的條件同源：唯有非 parked 且非封存的 change、當前 tab 為 tasks、且該 artifact 恰有單一檔案時才出現；任一條件不成立時入口 MUST NOT 出現（唯讀情境下 MUST NOT 出現任何批次寫入入口）。當前 tasks 檔案已無未勾選項（含完全沒有 task 行的情形）時，入口 SHALL 呈現為停用狀態，MUST NOT 隱藏。

#### Scenario: 一次勾完剩餘項目
- **WHEN** tasks 檔案有 10 個 task 行、其中 3 個已勾選，使用者觸發批次勾選
- **THEN** 其餘 7 行全部標記為完成，原已勾選的 3 行不變，寫入以單次請求完成

#### Scenario: 捲動後仍可觸發
- **WHEN** 使用者將 tasks 內容捲動至底部
- **THEN** 批次勾選入口仍在畫面上可見且可觸發，MUST NOT 需要先捲回頂端

#### Scenario: 全部已完成時停用
- **WHEN** 當前 tasks 檔案的所有 task 行皆已勾選
- **THEN** 批次勾選入口仍在原位但呈現停用，觸發它不產生任何寫入請求

#### Scenario: 非 tasks tab 不出現
- **WHEN** 使用者切換至 proposal、design 或 specs 等其他 artifact tab
- **THEN** 批次勾選入口不出現，且該列其他控制項的位置 MUST NOT 因此位移

#### Scenario: parked change 不出現
- **WHEN** 使用者檢視 parked change 的 tasks tab
- **THEN** 批次勾選入口不出現，該份 tasks 維持整份唯讀

#### Scenario: 封存的 change 不出現
- **WHEN** 使用者檢視還沒推的封存的 tasks 分頁
- **THEN** 批次勾選入口不出現，該份 tasks 維持整份唯讀

## REMOVED Requirements

### Requirement: 檢視中 change 消失自動關閉

**Reason**: 它寫的是清單與詳情並排時的 Changes 頁。Changes 頁已經改成直接顯示一筆，沒有全寬清單可以回去；而且正在看的 change 被封存之後，現在要留在畫面上。

**Migration**: 改看 `changes-page` 的「正在看的那一筆離開進行中之後」，它規範封存、刪除與 Park 之後主區顯示什麼，並要求不出現錯誤。
