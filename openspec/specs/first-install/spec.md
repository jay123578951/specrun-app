# first-install Specification

## Purpose

讓第一次使用 specrun 的人順利把 App 裝進電腦並打開。規範下載安裝檔時 macOS 的反應，以及安裝指令在各種電腦狀況下的行為。

## Requirements

### Requirement: 安裝檔不被判定為損毀

從瀏覽器下載安裝檔安裝的 App，第一次打開時 macOS MUST NOT 顯示「已損毀」。使用者 SHALL 能在「系統設定 → 隱私權與安全性」放行後打開它，MUST NOT 需要使用終端機。

#### Scenario: 下載安裝檔後第一次打開

- **WHEN** 使用者用瀏覽器下載安裝檔，把 App 拖進「應用程式」後點開
- **THEN** macOS 擋下並說明無法驗證開發者，沒有出現「已損毀」

#### Scenario: 在系統設定放行

- **WHEN** 使用者被擋下後，到「隱私權與安全性」按下強制打開並確認
- **THEN** App 正常打開，之後再打開不會被擋

### Requirement: 一行指令完成安裝

專案 SHALL 提供一行可以貼到終端機執行的安裝指令。它 SHALL 把最新發佈的 specrun 裝進「應用程式」資料夾，使用者 MUST NOT 需要再執行其他指令或到系統設定放行，App 就能打開。

#### Scenario: 全新的電腦

- **WHEN** 使用者在沒有 specrun、已有 OpenSpec 的 Mac 上執行安裝指令
- **THEN** 「應用程式」裡有最新版的 specrun，並且已經打開，過程中 macOS 沒有擋下它

#### Scenario: 指令本身沒有下載完整

- **WHEN** 網路中斷，安裝程式只下載到一半
- **THEN** 不執行任何安裝步驟，電腦上沒有任何變動

### Requirement: 不支援的電腦先說明再停止

安裝指令 SHALL 在下載 App 之前確認電腦是 Apple 晶片的 Mac。不是時 SHALL 說明原因並以失敗結束，MUST NOT 下載或變動任何檔案。

#### Scenario: Intel Mac

- **WHEN** 使用者在 Intel Mac 上執行安裝指令
- **THEN** 顯示只支援 Apple 晶片的 Mac，沒有下載 App

#### Scenario: 終端機以 Rosetta 執行

- **WHEN** Apple 晶片的 Mac 上，終端機設定成以 Rosetta 執行，使用者執行安裝指令
- **THEN** 照常安裝

### Requirement: 已安裝過時換成最新版

「應用程式」裡已有 specrun 時，安裝指令 SHALL 用最新發佈的版本取代它，MUST NOT 留下第二份 App。使用者的設定與專案清單 MUST NOT 改變。App 正開著時 SHALL 照常安裝，MUST NOT 關閉它。

#### Scenario: 已安裝舊版

- **WHEN** 電腦上有舊版且沒有開著，使用者執行安裝指令
- **THEN** 「應用程式」裡只有一份 specrun，是最新版，打開後專案清單與原本相同

#### Scenario: 安裝時 App 正開著

- **WHEN** specrun 開著，使用者執行安裝指令
- **THEN** 視窗維持開啟並照常可用，指令結束時提醒重新打開 specrun 才會換成新版

#### Scenario: 舊版的檔名是小寫

- **WHEN** 「應用程式」裡是小寫檔名的 `specrun.app`，使用者執行安裝指令
- **THEN** 裝好後只有一份，檔名是 `Specrun.app`

#### Scenario: 同名的是別的 App

- **WHEN** 「應用程式」裡的 `Specrun.app` 不是這個專案的 App，使用者執行安裝指令
- **THEN** 不另外詢問，直接用 specrun 取代它

#### Scenario: 刪不掉舊版

- **WHEN** 新版已經放好，但舊版有檔案刪不掉
- **THEN** 仍算安裝成功並繼續後面的步驟，舊版留在「應用程式」底下的隱藏資料夾

### Requirement: 安裝失敗時保留原狀

下載失敗、下載內容不是 specrun，或無法放進「應用程式」時，安裝指令 SHALL 說明是哪一步失敗並以失敗結束。原本已安裝的版本 SHALL 維持可用，MUST NOT 留下不完整的 App。

#### Scenario: 下載途中斷線

- **WHEN** 已安裝舊版，安裝指令下載 App 時網路中斷
- **THEN** 顯示下載失敗，舊版仍能打開

#### Scenario: 換掉舊版時失敗

- **WHEN** 舊版已經移開，新版卻無法放進「應用程式」
- **THEN** 舊版回到原位且能打開，顯示失敗原因

#### Scenario: 舊版也搬不回原位

- **WHEN** 新版無法放進「應用程式」，舊版也搬不回原位
- **THEN** 顯示舊版目前的位置並以失敗結束，沒有刪除舊版，也沒有說原本的版本沒有變動

### Requirement: 需要管理者權限時詢問密碼

目前的使用者不能寫入「應用程式」資料夾，或不能變動裡面原有的 specrun 時，安裝指令 SHALL 由系統詢問管理者密碼。使用者取消、密碼錯誤或系統無法顯示密碼視窗 SHALL 視為安裝失敗。兩者都能寫入時 MUST NOT 詢問密碼。裝好的 App SHALL 屬於執行安裝指令的帳號。

#### Scenario: 非管理者帳號

- **WHEN** 目前的帳號不能寫入「應用程式」，使用者執行安裝指令並輸入正確的管理者密碼
- **THEN** 安裝完成

#### Scenario: 一般情況

- **WHEN** 目前的帳號可以寫入「應用程式」，裡面沒有 specrun，或原有的那一份也可以寫入
- **THEN** 整個安裝過程沒有詢問密碼

#### Scenario: 舊版是別的帳號裝的

- **WHEN** 目前的帳號可以寫入「應用程式」，但原有的 specrun 不能寫入
- **THEN** 系統詢問管理者密碼，輸入正確後換成最新版

#### Scenario: 遠端連線

- **WHEN** 需要管理者密碼，但使用者是從另一台電腦連線執行，系統跳不出密碼視窗
- **THEN** 顯示安裝失敗，原本的版本仍可用

### Requirement: 沒有 OpenSpec 時一起安裝

specrun 裝好之後，安裝指令 SHALL 檢查電腦上有沒有 `openspec` 指令。沒有時 SHALL 顯示正在安裝 OpenSpec 並安裝最新版。已經有時 MUST NOT 安裝、更新或變動它。

#### Scenario: 沒有 OpenSpec

- **WHEN** 電腦上沒有 `openspec`，Node 版本符合 OpenSpec 的要求，使用者執行安裝指令
- **THEN** 畫面顯示正在安裝 OpenSpec，結束後 `openspec` 可以執行，specrun 打開後讀得到它

#### Scenario: 已有舊版的 OpenSpec

- **WHEN** 電腦上有較舊版本的 `openspec`
- **THEN** 安裝結束後它的版本與位置都沒有改變

### Requirement: OpenSpec 裝不起來時不影響 specrun

沒有 npm、Node 版本太舊、沒有寫入權限或安裝失敗時，安裝指令 SHALL 說明 OpenSpec 沒有裝好，並顯示之後可以自己執行的安裝指令。specrun SHALL 仍然裝好並打開，整個指令 SHALL 以成功結束。顯示的指令 SHALL 在 Node 版本太舊時也會停下，不會裝上不能用的版本。MUST NOT 主動以管理者權限安裝 OpenSpec；使用者自己以管理者權限執行整個安裝指令時不另外檢查。

#### Scenario: 沒有 Node

- **WHEN** 電腦上沒有 `openspec` 也沒有 npm
- **THEN** specrun 裝好並打開，畫面說明要先安裝 Node，並列出安裝 OpenSpec 的指令

#### Scenario: Node 版本太舊

- **WHEN** Node 版本低於 OpenSpec 的要求
- **THEN** 沒有裝上無法使用的 OpenSpec，畫面顯示原因與之後要執行的指令，specrun 照常打開

### Requirement: 裝完自動打開

安裝結束時 specrun 沒有開著的話，安裝指令 SHALL 打開它。打開 SHALL 在 OpenSpec 的檢查與安裝結束之後。打不開時 SHALL 提醒使用者自己打開，並仍以成功結束。

#### Scenario: 裝完打開

- **WHEN** specrun 沒有開著，安裝完成
- **THEN** specrun 視窗出現，且不顯示找不到 OpenSpec

#### Scenario: 打不開

- **WHEN** 安裝完成，但系統沒辦法打開 App
- **THEN** 提醒使用者到「應用程式」自己打開，整個指令以成功結束

#### Scenario: 開發版正開著

- **WHEN** 電腦上開著的是開發中的 specrun，使用者執行安裝指令
- **THEN** 視為 specrun 正開著，不自動打開，並提醒重新打開

### Requirement: 文字依電腦語言顯示

安裝指令的文字 SHALL 依 macOS 的第一順位語言顯示：任何一種中文（包含粵語）顯示繁體中文，其他語言或讀不到設定時顯示英文。進度、錯誤原因與提醒 SHALL 兩種語言都有。

#### Scenario: 系統語言是繁體中文

- **WHEN** macOS 的第一順位語言是繁體中文
- **THEN** 安裝過程的文字是繁體中文

#### Scenario: 系統語言是日文

- **WHEN** macOS 的第一順位語言是日文，第二順位是中文
- **THEN** 安裝過程的文字是英文
