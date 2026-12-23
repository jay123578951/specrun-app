# Spec Delta

## ADDED Requirements

### Requirement: 拖曳專案時四頁跟著走
目前專案底下的四頁 SHALL 視為該專案的一部分：拖曳或以鍵盤移動目前專案時，四頁 SHALL 跟著一起移動；移動其他專案經過目前專案時，SHALL 越過整組，MUST NOT 停在目前專案與它的四頁之間。從四頁按下 MUST NOT 開始拖曳。

拖曳中的專案 SHALL 在越過對方的中線、或自己的邊緣到達對方的邊緣時換到對方的另一側，兩者任一成立即可，因為帶著四頁的專案比其他專案高。

#### Scenario: 拖曳目前專案
- **WHEN** 清單為 A、B、C，目前專案為 A，使用者把 A 拖到最下面
- **THEN** A 與它的四頁一起移到最下面，順序變成 B、C、A

#### Scenario: 別的專案越過目前專案
- **WHEN** 目前專案為 A，使用者把 B 拖到 A 的上方
- **THEN** B 落在 A 的上方，A 與它的四頁仍連在一起

#### Scenario: 在四頁上按住移動
- **WHEN** 使用者在 Specs 那一項按住並上下移動
- **THEN** 專案不移動

## MODIFIED Requirements

### Requirement: 每專案徽章弱一致
目前專案以外的每一項 SHALL 顯示該專案未 archive 的 change 數；目前專案的這個數字 SHALL 改由它底下的 Changes 那一項顯示（見 `page-navigation`），專案那一行 MUST NOT 重複顯示。以下稱這個數字為徽章。徽章 SHALL 於 App 啟動時刷新一輪、並於每次切換專案時刷新；目前專案的徽章 SHALL 隨其變動通知即時更新；非目前專案的變動 MAY 延遲至下次刷新時機才反映。無法取得數字的專案（路徑失效、CLI 失敗）MUST NOT 顯示編造的數字。

#### Scenario: 啟動刷新
- **WHEN** App 啟動且清單有三個專案
- **THEN** 目前專案的 Changes 與另外兩個專案各顯示自己當下的未 archive change 數

#### Scenario: 非目前專案延遲反映
- **WHEN** 外部工具 archive 了非目前專案的一個 change
- **THEN** 該專案徽章允許暫不更新，於下次啟動或切換過去時反映新數字

#### Scenario: 取數失敗不編數字
- **WHEN** 清單中某專案路徑已失效
- **THEN** 該項不顯示數字徽章
