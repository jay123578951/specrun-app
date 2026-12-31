#!/bin/sh
set -eu

apps=${SPECRUN_APPLICATIONS_DIR:-/Applications}
app=$apps/Specrun.app
archive_url=https://github.com/jay123578951/specrun-app/releases/latest/download/Specrun.app.tar.gz
openspec_command='npm install -g --engine-strict @fission-ai/openspec@latest'
zh=
work=

say() {
  if [ -n "$zh" ]; then echo "$1"; else echo "$2"; fi
}

fail() {
  say "$1" "$2" >&2
  exit 1
}

detect_language() {
  case $(defaults read -g AppleLanguages 2>/dev/null | sed -n '2s/[ ",]//gp') in
    zh* | yue*) zh=1 ;;
  esac
}

check_computer() {
  # hw.optional.arm64 在 Rosetta 底下仍回報 1，Intel Mac 沒有這一項
  [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ] ||
    fail 'Specrun 只支援 Apple 晶片的 Mac，沒有安裝任何東西。' \
      'Specrun only runs on Macs with Apple silicon. Nothing was installed.'
}

download() {
  work=$(mktemp -d) || fail '下載失敗：無法建立暫存資料夾。' 'Download failed: could not create a temporary folder.'
  say '正在下載最新版的 Specrun…' 'Downloading the latest Specrun...'
  curl -fsSL -o "$work/specrun.tar.gz" "$archive_url" ||
    fail '下載失敗，請檢查網路後再執行一次。' 'Download failed. Check your network and run the command again.'
}

verify_download() {
  tar -xzf "$work/specrun.tar.gz" -C "$work" &&
    [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$work/Specrun.app/Contents/Info.plist" 2>/dev/null)" = dev.specrun.app ] ||
    fail '下載到的內容不是 Specrun，沒有安裝。' 'The downloaded file is not Specrun. Nothing was installed.'
}

replace_app() {
  script='
set -eu
new=$1
apps=$2
app=$apps/Specrun.app
stuck_message=$3
stage=
cleanup() {
  [ -n "$stage" ] || return 0
  if [ -e "$stage/previous.app" ] && [ ! -e "$app" ]; then
    mv "$stage/previous.app" "$app" || { echo "$stuck_message $stage/previous.app" >&2; return 0; }
  fi
  rm -rf "$stage" || :
}
trap cleanup EXIT
trap "exit 1" HUP INT TERM
stage=$(mktemp -d "$apps/.specrun-install.XXXXXX")
mv "$new" "$stage/new.app"
if [ -e "$app" ]; then mv "$app" "$stage/previous.app"; fi
mv "$stage/new.app" "$app"
'
  set -- "$work/Specrun.app" "$apps" "$(say '舊版沒有搬回原位，它在：' 'The previous version could not be moved back. It is at:')"

  if [ -w "$apps" ] && { [ ! -e "$app" ] || [ -w "$app" ]; }; then
    sh -c "$script" sh "$@"
  else
    say '需要管理者權限，請在跳出的視窗輸入管理者密碼。' \
      'Administrator access is required. Enter an administrator password in the dialog.'
    # sudo 只問目前帳號自己的密碼；這個視窗可以填另一個管理者帳號
    osascript \
      -e 'on run argv' \
      -e 'set shellCommand to "/bin/sh -c " & quoted form of item 1 of argv & " sh"' \
      -e 'repeat with argument in rest of argv' \
      -e 'set shellCommand to shellCommand & " " & quoted form of argument' \
      -e 'end repeat' \
      -e 'do shell script shellCommand with administrator privileges' \
      -e 'end run' \
      "$script" "$@" >/dev/null
  fi
}

install_app() {
  say "正在安裝到 ${apps}…" "Installing into ${apps}..."
  replace_app ||
    fail "安裝失敗：沒有辦法把 Specrun 放進 ${apps}。" \
      "Installation failed: Specrun could not be placed in ${apps}."
  say 'Specrun 安裝好了。' 'Specrun is installed.'
}

openspec_missing() {
  say "$1" "$2"
  say '之後可以自己執行這行指令安裝 OpenSpec：' 'You can install OpenSpec later with this command:'
  echo "  $openspec_command"
}

install_openspec() {
  if command -v openspec >/dev/null 2>&1; then
    return 0
  fi
  if ! command -v npm >/dev/null 2>&1; then
    openspec_missing 'OpenSpec 沒有裝好：找不到 npm，請先安裝 Node。' \
      'OpenSpec was not installed: npm was not found. Install Node first.'
    return 0
  fi
  say '正在安裝 OpenSpec…' 'Installing OpenSpec...'
  if ! $openspec_command; then
    openspec_missing 'OpenSpec 沒有裝好，原因見上方 npm 的訊息。' \
      'OpenSpec was not installed. See the npm messages above.'
  elif ! openspec --version >/dev/null 2>&1; then
    openspec_missing 'OpenSpec 沒有裝好：裝完之後 openspec 指令仍然無法執行。' \
      'OpenSpec was not installed: the openspec command still does not run.'
  else
    say 'OpenSpec 安裝好了。' 'OpenSpec is installed.'
  fi
}

open_app() {
  if pgrep -x specrun >/dev/null 2>&1; then
    say 'Specrun 正開著。請關掉再重新打開，才會換成新版。' \
      'Specrun is running. Quit and reopen it to switch to the new version.'
  else
    open "$app" ||
      say "沒辦法自動打開，請到 ${apps} 打開 Specrun。" "Could not open Specrun. Open it from ${apps}."
  fi
}

main() {
  trap 'rm -rf "$work"' EXIT
  trap 'exit 1' HUP INT TERM
  detect_language
  check_computer
  download
  verify_download
  install_app
  install_openspec
  open_app
}

# sh 底下的指令會從 pipe 讀走 script 剩下的內容，所以接 /dev/null
main </dev/null
