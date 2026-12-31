# Spec Delta

## ADDED Requirements

### Requirement: 切換專案後的焦點
用鍵盤切換專案時，焦點 SHALL 從頭到尾留在按下的那個專案上，切換失敗時也一樣。切換途中其他專案 SHALL 維持變淡，按下 MUST NOT 有任何反應，也 MUST NOT 出現提示。切換途中按原本的目前專案 SHALL 回到它的 Changes 頁，MUST NOT 取消切換，也 MUST NOT 出現提示。

#### Scenario: 用鍵盤切換
- **WHEN** 焦點在側欄的另一個專案上，使用者按 Enter，切換完成
- **THEN** 主區為該專案的 Changes 頁，焦點仍在該專案上；再按 Tab 移到它的下一個項目

#### Scenario: 切換失敗
- **WHEN** 使用者用鍵盤切換專案而切換失敗
- **THEN** 出現失敗的提示，焦點仍在剛才按下的專案上

#### Scenario: 切換途中按別的專案
- **WHEN** 切換還沒完成，使用者按下第三個專案
- **THEN** 沒有反應，也沒有提示；完成後目前專案是第一次按下的那個
