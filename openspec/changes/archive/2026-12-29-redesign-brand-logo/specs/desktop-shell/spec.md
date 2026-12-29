# Spec Delta

## ADDED Requirements

### Requirement: App 內的名稱寫法

App 的畫面、提示與要複製給 AI 的文字提到自己時，SHALL 一律寫成 `Specrun`。路徑、資料夾名稱、專案名稱與網址 SHALL 維持原本的寫法。

#### Scenario: 找不到 openspec 資料夾

- **WHEN** 使用者開啟的專案裡沒有 `openspec/`
- **THEN** 說明以 `Specrun found no openspec/ directory at this path.` 開頭

#### Scenario: 專案剛好叫 specrun-app

- **WHEN** 側欄裡有一個資料夾名稱是 `specrun-app` 的專案
- **THEN** 該專案的名稱維持 `specrun-app`

## MODIFIED Requirements

### Requirement: 打包產物的身分

打包後的 App SHALL 以單一名稱 `Specrun` 對外呈現，第一個字母大寫，其餘小寫：作業系統的程式集、應用程式切換器與系統視窗選單裡的視窗標題 SHALL 顯示同一個名稱。發佈產物的檔名與發佈頁面的標題 SHALL 使用同一個名稱。

作業系統用來識別這個 App 的字串 MUST NOT 隨顯示名稱變動。使用者的設定與專案清單的存放位置繫於該字串，換掉它等於既有設定整批消失、所有專案要重新加入——顯示名稱是給人看的，識別字串是給系統認的，兩者的生命週期不同。

App 版本 SHALL 只有一個真值來源。使用者在 App 內看到的版本與發佈產物對外標示的版本 SHALL 為同一個值：兩處對不起來時，使用者無從判斷自己裝的是哪一版，回報問題時說出來的版本也是錯的。

打包產物內實際執行的程式 SHALL 以可辨識為本 App 的名稱出現在作業系統的行程清單中，MUST NOT 沿用建置工具的預設名稱——使用者查「是誰在吃資源」時看到的是那個名稱。

#### Scenario: 名稱在系統各處一致

- **WHEN** 使用者啟動已安裝的 App，並查看程式集、應用程式切換器與系統的視窗選單
- **THEN** 三處顯示同一個名稱

#### Scenario: 改顯示名稱不動既有設定

- **WHEN** App 的顯示名稱變更後重新打包，使用者以新版本啟動
- **THEN** 先前加入的專案仍在側欄清單中、先前指定的 CLI 路徑仍生效，使用者不需重新加入任何專案

#### Scenario: App 內的版本與下載到的產物一致

- **WHEN** 使用者下載某個版本的發佈產物、安裝後在 App 內查看版本
- **THEN** App 內顯示的版本與該產物對外標示的版本相同

#### Scenario: 行程清單中認得出來

- **WHEN** 使用者在作業系統的行程清單中尋找這個 App
- **THEN** 它以可辨識為本 App 的名稱出現，MUST NOT 呈現為建置工具的預設名稱

#### Scenario: 從名稱是小寫的舊版更新

- **WHEN** 使用者在顯示名稱為 `specrun` 的舊版裡按下更新，並重新開啟
- **THEN** App 以新版開啟，選單列顯示 `Specrun`，先前加入的專案與設定都還在，「應用程式」資料夾裡沒有多出第二份
