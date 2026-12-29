use std::collections::HashMap;
use std::process::Stdio;
use std::sync::{Arc, Condvar, LazyLock, Mutex};
use std::time::Duration;

use tauri::ipc::{Channel, CommandArg, CommandItem, InvokeError, JavaScriptChannelId};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_fs::FsExt;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::Notify;

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SpawnResult {
  status: Option<i32>,
  stdout: String,
  stderr: String,
  timed_out: bool,
  cancelled: bool,
  truncated: bool,
}

const READ_CHUNK_BYTES: usize = 8 * 1024;

const TERM_GRACE: Duration = Duration::from_secs(5);

const EXIT_GRACE: Duration = Duration::from_secs(1);

const TREE_POLL_MS: u128 = 200;

#[cfg(unix)]
const KILL_TREE: &str = r#"read _
ps -p $$ >/dev/null 2>&1 || { kill -TERM "$1"; sleep 1; kill -KILL "$1"; exit; }
scan() {
  LC_ALL=C ps -A -o pid= -o ppid= -o pgid= -o stat= -o lstart= | awk -v root="$1" -v first="$2" -v known="$3" '
    BEGIN { n = split(known, rows, ";"); for (i = 1; i < n; i++) { split(rows[i], row, "="); start[row[1]] = row[2] } }
    { parent[$1] = $2; group[$1] = $3; state[$1] = $4; time[$1] = $5 $6 $7 $8 $9 }
    END {
      own = first || !(root in time) || start[root] == time[root]
      for (id in time)
        if (start[id] == time[id] || (own && group[id] == root) || (first && id == root)) found[id] = 1
      do {
        more = 0
        for (id in time)
          if (!(id in found) && (parent[id] in found)) { found[id] = 1; more = 1 }
      } while (more)
      for (id in found)
        if (state[id] !~ /^Z/) printf "%s=%s;", id, time[id]
    }'
}
pids() { printf "%s" "$1" | sed "s/=[^;]*;/ /g"; }
found=$(scan "$1" 1 "")
[ -n "$found" ] || exit 0
kill -TERM $(pids "$found")
i=0
while [ $i -lt "$2" ]; do
  sleep 0.2
  i=$((i + 1))
  found=$(scan "$1" 0 "$found")
  [ -n "$found" ] || exit 0
done
kill -KILL $(pids "$found")"#;

#[cfg(unix)]
extern "C" {
  fn setsid() -> i32;
}

/// 只換行程群組（`process_group`）不夠：有控制終端機時，背景群組裡的互動 zsh 會停住
fn start_new_session(command: &mut tokio::process::Command) {
  #[cfg(unix)]
  // SAFETY: `setsid` 是 async-signal-safe，可以在 fork 之後、exec 之前呼叫
  unsafe {
    command.pre_exec(|| match setsid() {
      -1 => Err(std::io::Error::last_os_error()),
      _ => Ok(()),
    });
  }
  #[cfg(not(unix))]
  let _ = command;
}

/// 作業系統會關閉已結束行程的 pipe，App 沒有自己收尾就結束時，`KILL_TREE` 的 `read` 一樣會返回
fn watch_tree(pid: u32, grace: Duration) -> std::io::Result<Option<tokio::process::Child>> {
  #[cfg(unix)]
  {
    let rounds = grace.as_millis().div_ceil(TREE_POLL_MS).to_string();
    let mut command = tokio::process::Command::new("/bin/sh");
    command
      .args(["-c", KILL_TREE, "sh", &pid.to_string(), &rounds])
      .stdin(Stdio::piped())
      .stdout(Stdio::null())
      .stderr(Stdio::null());
    start_new_session(&mut command);
    command.spawn().map(Some)
  }
  #[cfg(not(unix))]
  {
    let _ = (pid, grace, TREE_POLL_MS);
    Ok(None)
  }
}

static RUNNING: LazyLock<RunningCommands> = LazyLock::new(RunningCommands::default);

#[derive(Default)]
struct RunningCommands {
  by_id: Mutex<HashMap<String, RunningCommand>>,
  finished: Condvar,
}

struct RunningCommand {
  cancel: Arc<Notify>,
  pid: Option<u32>,
  tree: bool,
}

struct Registration<'a> {
  commands: &'a RunningCommands,
  id: String,
  cancel: Arc<Notify>,
}

impl RunningCommands {
  fn register(&self, id: String) -> Result<Registration<'_>, String> {
    let mut by_id = self.by_id.lock().unwrap();
    if by_id.contains_key(&id) {
      return Err(format!("a command with the id `{id}` is already running"));
    }
    let cancel = Arc::new(Notify::new());
    by_id.insert(id.clone(), RunningCommand { cancel: cancel.clone(), pid: None, tree: false });
    Ok(Registration { commands: self, id, cancel })
  }

  fn cancel(&self, id: &str) {
    if let Some(command) = self.by_id.lock().unwrap().get(id) {
      command.cancel.notify_one();
    }
  }

  fn cancel_prefixed(&self, prefix: &str) {
    for (id, command) in self.by_id.lock().unwrap().iter() {
      if id.starts_with(prefix) {
        command.cancel.notify_one();
      }
    }
  }

  fn cancel_and_wait(&self, id: &str, limit: Duration) {
    self.cancel(id);
    let by_id = self.by_id.lock().unwrap();
    let _ = self
      .finished
      .wait_timeout_while(by_id, limit, |by_id| by_id.contains_key(id))
      .unwrap();
  }

  fn stop_all(&self, grace: Duration) {
    let by_id = self.by_id.lock().unwrap();
    for command in by_id.values() {
      command.cancel.notify_one();
    }
    let (by_id, _) = self
      .finished
      .wait_timeout_while(by_id, grace, |by_id| !by_id.is_empty())
      .unwrap();
    // zsh 與 bash 以 `-i` 執行時不理會 SIGTERM，載入設定檔的期間只能用 SIGKILL
    #[cfg(unix)]
    for command in by_id.values() {
      let Some(pid) = command.pid.map(|pid| pid.to_string()) else { continue };
      let _ = if command.tree {
        std::process::Command::new("/bin/sh")
          .args(["-c", KILL_TREE, "sh", &pid, "0"])
          .stdin(Stdio::null())
          .status()
      } else {
        std::process::Command::new("/bin/kill").args(["-KILL", &pid]).status()
      };
    }
    #[cfg(not(unix))]
    drop(by_id);
  }
}

impl Registration<'_> {
  fn set_process(&self, pid: Option<u32>, tree: bool) {
    if let Some(command) = self.commands.by_id.lock().unwrap().get_mut(&self.id) {
      command.pid = pid;
      command.tree = tree;
    }
  }
}

impl Drop for Registration<'_> {
  fn drop(&mut self) {
    self.commands.by_id.lock().unwrap().remove(&self.id);
    self.commands.finished.notify_all();
  }
}

/// tokio 的 pipe 讀取本身沒有位元組上限，讀到底等於讓被呼叫的指令決定 App 要
/// 吃多少記憶體。到上限就停手並回報，讓呼叫端把它當成失敗。
async fn read_capped<R: tokio::io::AsyncRead + Unpin>(
  mut reader: R,
  limit: usize,
  collected: &mut Vec<u8>,
) -> std::io::Result<bool> {
  let mut chunk = [0u8; READ_CHUNK_BYTES];
  loop {
    let read = reader.read(&mut chunk).await?;
    if read == 0 {
      return Ok(false);
    }
    collected.extend_from_slice(&chunk[..read]);
    if collected.len() >= limit {
      collected.truncate(limit);
      return Ok(true);
    }
  }
}

type Lines = Channel<Option<String>>;

struct LineChannel(Option<Lines>);

// `Channel` 沒有實作 `Deserialize`，tauri 不接受 `Option<Channel<_>>` 當參數
impl<'de, R: tauri::Runtime> CommandArg<'de, R> for LineChannel {
  fn from_command(command: CommandItem<'de, R>) -> Result<Self, InvokeError> {
    let webview = command.message.webview();
    let id = <Option<JavaScriptChannelId> as CommandArg<'de, R>>::from_command(command)?;
    Ok(Self(id.map(|id| id.channel_on(webview))))
  }
}

fn send_line(lines: &Lines, line: Vec<u8>) {
  let _ = lines.send(Some(String::from_utf8_lossy(&line).into_owned()));
}

async fn read_lines<R: tokio::io::AsyncRead + Unpin>(
  mut reader: R,
  limit: usize,
  lines: &Lines,
  unfinished: &mut Vec<u8>,
) -> std::io::Result<bool> {
  let mut chunk = [0u8; READ_CHUNK_BYTES];
  let mut remaining = limit;
  loop {
    let read = reader.read(&mut chunk).await?;
    if read == 0 {
      return Ok(false);
    }
    let accepted = read.min(remaining);
    let mut rest = &chunk[..accepted];
    while let Some(end) = rest.iter().position(|byte| *byte == b'\n') {
      unfinished.extend_from_slice(&rest[..end]);
      send_line(lines, std::mem::take(unfinished));
      rest = &rest[end + 1..];
    }
    unfinished.extend_from_slice(rest);
    if accepted < read {
      return Ok(true);
    }
    remaining -= accepted;
  }
}

enum ReadStopped {
  Failed(std::io::Error),
  OverLimit,
}

impl From<std::io::Error> for ReadStopped {
  fn from(error: std::io::Error) -> Self {
    Self::Failed(error)
  }
}

/// 動態程式路徑＋動態 cwd 的外部指令執行。shell plugin 白名單是編譯期
/// 靜態的，無法表達使用者設定的 CLI 路徑，故直包行程通道。
///
/// tauri 把 async command 丟到 async runtime，等待期間不佔住主執行緒。逾時的
/// 行程在 Unix 上先收到 SIGTERM：git 收到時會刪掉自己建的 `index.lock`，SIGKILL
/// 則讓鎖檔留下來。過了寬限時間還沒結束，函式照樣返回，Child 隨之 drop，tokio 的
/// kill_on_drop 在該 drop 時強制終止行程。沒有 `input` 時 stdin 接 null 沿用 std 的
/// output() 行為，互動式 shell 才不會停在讀 stdin。
///
/// stdout 與 stderr 必須同時讀：只讀完一邊，另一邊的 pipe 滿了行程就會停在
/// write 上，變成等到逾時才結束。
///
/// `env` 疊加在子行程繼承到的環境之上（不是取代整份環境）：只給要補的變數，
/// 例如借登入 shell 問回來的搜尋路徑（`PATH`）——執行檔可能是一層需要其他
/// 執行環境（如 node）才跑得動的轉接殼，找得到它與跑得動它是兩件事。
///
/// `output_grace_ms` 有值時，行程結束後最多再讀這麼久的輸出：行程在背景啟動的
/// 程式會繼承 pipe，讓 pipe 一直不關閉。
#[allow(clippy::too_many_arguments)]
#[tauri::command]
async fn spawn_bin(
  program: String,
  args: Vec<String>,
  cwd: String,
  timeout_ms: u64,
  max_output_bytes: usize,
  env: Option<HashMap<String, Option<String>>>,
  cancel_id: Option<String>,
  output_grace_ms: Option<u64>,
  input: Option<String>,
  on_line: LineChannel,
) -> Result<SpawnResult, String> {
  let output_grace = output_grace_ms.map(Duration::from_millis);
  let registration = cancel_id.map(|id| RUNNING.register(id)).transpose()?;
  run_bin(program, args, cwd, timeout_ms, max_output_bytes, env, registration, TERM_GRACE, output_grace, input, on_line.0).await
}

// tokio 把被喚醒的 task 排進目前 worker 的 LIFO slot，其他 worker 拿不走：在 worker
// 上擋住等待，被喚醒的那一邊要等到這裡放開才會執行
#[tauri::command]
async fn cancel_bin(cancel_id: String) {
  let _ = tauri::async_runtime::spawn_blocking(move || {
    RUNNING.cancel_and_wait(&cancel_id, TERM_GRACE + EXIT_GRACE);
  })
  .await;
}

enum Stopped {
  Finished(std::io::Result<(Option<i32>, bool)>),
  TimedOut,
  Cancelled,
}

#[allow(clippy::too_many_arguments)]
async fn run_bin(
  program: String,
  args: Vec<String>,
  cwd: String,
  timeout_ms: u64,
  max_output_bytes: usize,
  env: Option<HashMap<String, Option<String>>>,
  registration: Option<Registration<'_>>,
  term_grace: Duration,
  output_grace: Option<Duration>,
  input: Option<String>,
  lines: Option<Lines>,
) -> Result<SpawnResult, String> {
  let mut command = tokio::process::Command::new(&program);
  command
    .args(&args)
    .current_dir(&cwd)
    .stdin(if input.is_some() { Stdio::piped() } else { Stdio::null() })
    .stdout(Stdio::piped())
    .stderr(Stdio::piped())
    .kill_on_drop(true);
  if let Some(vars) = &env {
    for (name, value) in vars {
      match value {
        Some(value) => command.env(name, value),
        None => command.env_remove(name),
      };
    }
  }
  if lines.is_some() {
    start_new_session(&mut command);
  }
  let mut child = command
    .spawn()
    .map_err(|e| format!("failed to spawn `{program}`: {e}"))?;

  let (Some(stdout), Some(stderr)) = (child.stdout.take(), child.stderr.take()) else {
    return Err(format!("failed to capture the output of `{program}`"));
  };

  let stdin = child.stdin.take();

  let pid = child.id();
  let mut watchdog = match pid {
    Some(pid) if lines.is_some() => watch_tree(pid, term_grace).map_err(|e| format!("failed to watch `{program}`: {e}"))?,
    _ => None,
  };
  let watched = watchdog.is_some();
  let stop_tree = Mutex::new(watchdog.as_mut().and_then(|watchdog| watchdog.stdin.take()));
  if let Some(registration) = &registration {
    registration.set_process(pid, watched);
  }
  // 放在等待的 future 外面，逾時丟掉 future 時已經讀到的內容還在
  let mut stdout_bytes = Vec::new();
  let mut stderr_bytes = Vec::new();

  let (status, timed_out, cancelled, truncated) = {
    let write = async {
      if let (Some(mut stdin), Some(input)) = (stdin, input) {
        let _ = stdin.write_all(input.as_bytes()).await;
      }
    };
    let finish = async {
      let read = async {
        let Some(lines) = &lines else {
          let (stdout_capped, stderr_capped) = tokio::join!(
            read_capped(stdout, max_output_bytes, &mut stdout_bytes),
            read_capped(stderr, max_output_bytes, &mut stderr_bytes)
          );
          return Ok::<_, std::io::Error>(stdout_capped? || stderr_capped?);
        };
        let within_limit = |over_limit| if over_limit { Err(ReadStopped::OverLimit) } else { Ok(()) };
        let both = tokio::try_join!(
          async { within_limit(read_lines(stdout, max_output_bytes, lines, &mut stdout_bytes).await?) },
          async { within_limit(read_capped(stderr, max_output_bytes, &mut stderr_bytes).await?) }
        );
        match both {
          Ok(_) => Ok(false),
          Err(ReadStopped::OverLimit) => Ok(true),
          Err(ReadStopped::Failed(error)) => Err(error),
        }
      };
      tokio::pin!(read);
      let truncated = match output_grace {
        None => read.await?,
        Some(grace) => tokio::select! {
          truncated = &mut read => truncated?,
          exited = child.wait() => {
            exited?;
            tokio::time::timeout(grace, &mut read).await.unwrap_or(Ok(false))?
          }
        },
      };
      // 不再收的那一刻起行程就會卡在寫 pipe 上，不主動終止就得等到逾時
      if truncated {
        if watched {
          stop_tree.lock().unwrap().take();
        } else {
          let _ = child.start_kill();
        }
      }
      let status = child.wait().await?;
      Ok::<_, std::io::Error>((status.code(), truncated))
    };
    let run = async {
      tokio::pin!(finish);
      tokio::select! {
        result = &mut finish => result,
        () = write => finish.await,
      }
    };
    tokio::pin!(run);

    let cancel_requested = async {
      match &registration {
        Some(registration) => registration.cancel.notified().await,
        None => std::future::pending().await,
      }
    };
    let stopped = tokio::select! {
      biased;
      result = tokio::time::timeout(Duration::from_millis(timeout_ms), &mut run) => match result {
        Ok(result) => Stopped::Finished(result),
        Err(_) => Stopped::TimedOut,
      },
      () = cancel_requested => Stopped::Cancelled,
    };

    if let Stopped::Finished(result) = stopped {
      let (status, truncated) = result.map_err(|e| format!("failed to run `{program}`: {e}"))?;
      (status, false, false, truncated)
    } else {
      #[cfg(not(unix))]
      let _ = (term_grace, pid);
      #[cfg(unix)]
      if watched {
        stop_tree.lock().unwrap().take();
        let _ = tokio::time::timeout(term_grace, &mut run).await;
      } else if let Some(pid) = pid {
        let sent = tokio::process::Command::new("/bin/kill")
          .args(["-TERM", &pid.to_string()])
          .status()
          .await;
        if sent.is_ok_and(|status| status.success()) {
          let _ = tokio::time::timeout(term_grace, &mut run).await;
        }
      }
      let cancelled = matches!(stopped, Stopped::Cancelled);
      (None, !cancelled, cancelled, false)
    }
  };
  if let Some(watchdog) = &mut watchdog {
    if stop_tree.lock().unwrap().is_some() {
      let _ = watchdog.start_kill();
    }
    let _ = tokio::time::timeout(term_grace + EXIT_GRACE, watchdog.wait()).await;
  }
  if let Some(lines) = &lines {
    let last = std::mem::take(&mut stdout_bytes);
    if !last.is_empty() && !timed_out && !cancelled && !truncated {
      send_line(lines, last);
    }
    let _ = lines.send(None);
  }
  Ok(SpawnResult {
    status,
    stdout: String::from_utf8_lossy(&stdout_bytes).into_owned(),
    stderr: String::from_utf8_lossy(&stderr_bytes).into_owned(),
    timed_out,
    cancelled,
    truncated,
  })
}

/// runtime 擴充 fs scope。遞迴 allow 不含 dotfile 目錄，而 park 機制依賴
/// `.git/specrun-app/` 讀寫，故同一呼叫內對 `.git` 補顯式 allow。
/// 流程檔版本要讀 `.claude/skills/*/SKILL.md`，同理補放行 `.claude/skills`；
/// 不放行整個 `.claude`，因為其下有 `settings.json` 等個人設定。
#[tauri::command]
fn allow_path<R: tauri::Runtime>(app: tauri::AppHandle<R>, path: String) -> Result<(), String> {
  let scope = app.fs_scope();
  scope.allow_directory(&path, true).map_err(|e| e.to_string())?;
  let git = std::path::Path::new(&path).join(".git");
  if git.is_dir() {
    scope.allow_directory(&git, true).map_err(|e| e.to_string())?;
  }
  let skills = std::path::Path::new(&path).join(".claude/skills");
  if skills.is_dir() {
    scope.allow_directory(&skills, true).map_err(|e| e.to_string())?;
  }
  Ok(())
}

/// 只放行這一個路徑本身、不遞迴到底下：tauri 的 `Scope::allow_file` push 的是
/// 該路徑的精確樣式，read_dir 檢查的也是目錄本身在不在 scope 內。
/// 與 allow_path 分開是因為 tauri 的 fs scope 只能加不能減——Scope::forbid_directory
/// 的文件明載它永久優先於 allow，加了就撤不回來。
///
/// 因此非目錄一律先擋下：allow_file 對檔案路徑放行的是它的內容，使用者在「加入
/// 專案」貼進一個檔案路徑（打錯字、貼到 `.env`）不該換來一筆撤不掉的檔案放行。
/// Rust 端的 is_dir 走的是行程自己的檔案系統存取，不受 fs scope 限制。
///
/// 回 `false`＝這不是一個資料夾，一次都沒放行；`Err` 才是真的授權失敗。
/// 兩者對呼叫端是不同的事，錯誤訊息不能指向錯的原因，所以不收成同一個 `Err`。
///
/// tauri 的 fs scope API 只收路徑字串，沒有「對這個已開啟的檔案描述子放行」的形式，
/// 所以 `is_dir()` 與 `allow_file()` 之間必然有空隙：這兩步不是原子的，`is_dir()`
/// 也跟隨 symlink。同一使用者在這個空隙內把路徑換成檔案，該檔案內容就會進 scope。
#[tauri::command]
fn allow_dir_listing<R: tauri::Runtime>(app: tauri::AppHandle<R>, path: String) -> Result<bool, String> {
  if !std::path::Path::new(&path).is_dir() {
    return Ok(false);
  }
  app
    .fs_scope()
    .allow_file(&path)
    .map(|_| true)
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn restart_app<R: tauri::Runtime>(app: tauri::AppHandle<R>) {
  // 在主執行緒呼叫 tauri 的 `restart` 時不會觸發 `RunEvent::Exit`
  RUNNING.stop_all(EXIT_GRACE);
  app.restart();
}

/// 平台由外殼回答：webview 那一側沒有行程環境可問。回的是 Rust
/// `std::env::consts::OS`，即編譯目標的名稱（"macos"／"windows"／"linux"…）。
#[tauri::command]
fn host_platform() -> &'static str {
  std::env::consts::OS
}

/// 解開路徑中的 symlink，回傳它實際指向的位置。走 Rust `std::fs::canonicalize`：
/// 它要求路徑既存，不存在或讀不到時回 `Err`，不編一個路徑出來。
/// 前端只有字串可操作，解不開 symlink，所以這一步只能由外殼做。
///
/// 宣告成 async 是因為 tauri 只把 async command 丟到 async runtime，同步的會在主
/// 執行緒上跑完：這一趟每次讀取都要走一遍，網路磁碟區上的專案會卡住畫面。
#[tauri::command]
async fn canonical_path(path: String) -> Result<String, String> {
  std::fs::canonicalize(&path)
    .map(|resolved| resolved.to_string_lossy().into_owned())
    .map_err(|e| format!("could not resolve `{path}`: {e}"))
}

/// 加入專案的原生資料夾選擇。自有指令包對話框外掛的 **Rust API**
/// （`FileDialogBuilder`），不讓 webview 直接呼叫外掛自己的 JS 指令——外掛的
/// JS 指令在 `directory: true` 時會對選定路徑自動呼叫 `allow_directory`，
/// 把該資料夾第一層的檔案在 `openspec/` 驗證之前就放進 fs scope，且撤不回來。
/// Rust API 不碰 fs scope，兩階段授權（見 `allow_dir_listing`／`allow_path`）
/// 因此仍然成立。
///
/// `set_parent()` 指定 main 視窗：macOS 呈現為附屬的 sheet，其餘平台為以主視窗為
/// 擁有者的強制回應視窗，兩者的共同保證是開啟期間主視窗不接受輸入。取不到
/// main 視窗時仍照開，只是失去附屬關係——不因此讓整個功能不可用。
///
/// 宣告成 async、以一次性通道等待外掛的回呼：理由同 `canonical_path`——tauri
/// 只把 async command 丟到 async runtime，同步的會卡在主執行緒上，選資料夾的
/// 等待長度由使用者決定。外掛的回呼版本自己把開視窗那一步送回主執行緒。
///
/// 回傳 `Ok(Some(path))`＝選定、`Ok(None)`＝取消、`Err`＝開不起來，三者由
/// 前端薄殼映射成既有的 `PickFolderOutcome`。不設起始目錄、標題沿用現行文案。
#[tauri::command]
async fn pick_folder<R: tauri::Runtime>(app: tauri::AppHandle<R>) -> Result<Option<String>, String> {
  let (tx, rx) = tokio::sync::oneshot::channel();

  let mut dialog = app.dialog().file().set_title("Select a project folder");
  if let Some(window) = app.get_webview_window("main") {
    dialog = dialog.set_parent(&window);
  }
  dialog.pick_folder(move |result| {
    let _ = tx.send(result);
  });

  match rx.await {
    Ok(Some(file_path)) => file_path
      .into_path()
      .map(|path| Some(path.to_string_lossy().into_owned()))
      .map_err(|e| format!("could not resolve the picked folder: {e}")),
    Ok(None) => Ok(None),
    Err(e) => Err(format!("folder picker channel closed unexpectedly: {e}")),
  }
}

/// 一個路徑摸起來是資料夾、不是資料夾，還是完全摸不到——不碰任何外掛，只問
/// 檔案系統本身。`std::fs::metadata` 跟隨 symlink（`symlink_metadata` 才是不
/// 跟隨的那個），指向資料夾的 symlink 因此被當成資料夾：使用者按開啟位置那顆
/// 按鈕要看的是那個東西本身，不是指過去的那張便條（design D3）。
#[derive(Debug, PartialEq, Eq)]
enum PathKind {
  Directory,
  NotDirectory,
  Missing,
}

fn path_kind(path: &str) -> PathKind {
  match std::fs::metadata(path) {
    Ok(meta) if meta.is_dir() => PathKind::Directory,
    Ok(_) => PathKind::NotDirectory,
    Err(_) => PathKind::Missing,
  }
}

/// 一個已經解過 symlink 的路徑是不是 macOS 的應用程式包。macOS 的 LaunchServices
/// 只憑 `.app` 這個副檔名認定它，與包內結構無關：本機實測，一個裡面只有純文字檔、
/// 連 `Contents/` 都沒有的 `Foo.app` 目錄，`mdls` 仍報 `com.apple.application-bundle`；
/// 反過來，一個 `Contents/MacOS/` 俱全卻不以 `.app` 結尾的目錄報的是 `public.folder`，
/// 交給 `open` 只會被當成一般資料夾瀏覽。所以判定只看副檔名，不看包內是否有
/// `Contents/Info.plist`。副檔名比對忽略大小寫：實測 `Foo.APP` 一樣被當成應用
/// 程式啟動。
///
/// 收的必須是解過 symlink 的路徑：實測一個指向 `Foo.app`、自己不以 `.app` 結尾的
/// symlink，交給 `open` 一樣會啟動該應用程式。
fn is_application_bundle(resolved: &std::path::Path) -> bool {
  resolved
    .extension()
    .is_some_and(|extension| extension.eq_ignore_ascii_case("app"))
}

#[derive(Debug, PartialEq, Eq)]
enum FileManagerAction {
  /// 帶著解過 symlink 的路徑：判定與開啟用同一個答案，不各自解一次
  Open(std::path::PathBuf),
  Reveal,
  NotFound,
}

/// 摸一次檔案系統、解一次 symlink，回答這個路徑要開起來、要選取，還是根本不在。
/// `std::fs::canonicalize` 解不開時回 `Reveal`，讓不確定的路徑走選取那一條——
/// 選取不執行任何東西。
fn file_manager_action(path: &str) -> FileManagerAction {
  match path_kind(path) {
    PathKind::Directory => match std::fs::canonicalize(path) {
      Ok(resolved) if is_application_bundle(&resolved) => FileManagerAction::Reveal,
      Ok(resolved) => FileManagerAction::Open(resolved),
      Err(_) => FileManagerAction::Reveal,
    },
    PathKind::NotDirectory => FileManagerAction::Reveal,
    PathKind::Missing => FileManagerAction::NotFound,
  }
}

/// 診斷區「開啟檔案所在位置」的桌面實作：判定型別與開啟落在同一趟裡，前端
/// 交出的只是一個路徑字串，不需先講明它是檔案還是資料夾（design D1）。
///
/// 自寫指令包 opener 外掛的 **Rust API**（`open_path`／`reveal_item_in_dir`，
/// 兩者皆為 crate 的公開自由函式），不讓 webview 直接呼叫外掛自己的 JS 指令
/// `open_path`——那條指令對應的 `opener:allow-open-path` 權限本身不帶路徑
/// 範圍，但指令本體要求路徑範圍非空才放行（`tauri-plugin-opener` 2.5.5，
/// `src/commands.rs`、`src/scope.rs`），要配置得能用，範圍必須涵蓋任意專案
/// 路徑，等於把「叫作業系統開啟任何路徑」整個開給 webview。走 Rust API 則連
/// 這道 IPC 門都不開，`capabilities/default.json` 因此一個字都不用動（比照
/// `pick_folder` 對話框外掛的既定做法；design D2 已查證細節）。
///
/// 一般資料夾呼叫 `open_path(…, None::<&str>)`，其餘（摸得到的檔案，以及
/// macOS 的應用程式包——`is_application_bundle` 認定的那些）呼叫
/// `reveal_item_in_dir`：開啟該項所在的資料夾並選取它，不交給任何程式開啟。
/// 摸不到則回 `Err`。只有 `.app` 被擋下來——文件型的套件（`.rtfd`、`.xcodeproj`
/// 等）在檔案系統上也是資料夾，走開起那一條時 macOS 會把它交給對應的程式開啟
/// （本機實測 `open -- Doc.rtfd` 會啟動 TextEdit）；已知並接受，理由記在 design
/// 的 D3 與 Risks。
///
/// 交給 `open_path` 的是判定當下解過 symlink 的那個路徑，不是前端交來的原字串：
/// 否則判定看的是解過的、開啟看的是沒解的，中間被換成一個指向 `.app` 的 symlink
/// 就會啟動它。選取那條不必這樣做——`reveal_item_in_dir` 自己第一件事就是
/// `canonicalize`（`tauri-plugin-opener` 2.5.5，`src/reveal_item_in_dir.rs:13`），
/// 解不開就回 `Err`，不會退成開啟。
///
/// 應用程式包走選取而不走開啟，是因為 macOS 的 `open_path` 對它就是啟動它：
/// `open_path` 內部走 `open` crate，在 macOS 上執行 `/usr/bin/open`，而
/// LaunchServices 收到「開啟一個 `.app`」等同在 Finder 裡按兩下。本機實測過
/// `open -- Foo.app`、`open -a Finder -- Foo.app`、`open -b com.apple.finder
/// -- Foo.app` 三種形態，一律啟動該應用程式——指名 Finder 只換了由誰來開，沒
/// 換「開」這個動作的語意，買不到任何保護。`reveal_item_in_dir` 則走
/// `NSWorkspace::activateFileViewerSelectingURLs`（`tauri-plugin-opener` 2.5.5，
/// `src/reveal_item_in_dir.rs`），只選取、不執行，實測對 `.app` 不會啟動它。
///
/// 宣告成 async 的理由同 `canonical_path`：tauri 只把 async command 丟到
/// async runtime，同步的會在主執行緒上跑完，而 `metadata()` 在網路磁碟區上
/// 的專案會卡住畫面。
#[tauri::command]
async fn open_in_file_manager(path: String) -> Result<(), String> {
  match file_manager_action(&path) {
    FileManagerAction::Open(resolved) => tauri_plugin_opener::open_path(&resolved, None::<&str>).map_err(|e| e.to_string()),
    FileManagerAction::Reveal => tauri_plugin_opener::reveal_item_in_dir(&path).map_err(|e| e.to_string()),
    FileManagerAction::NotFound => Err(format!("path not found: {path}")),
  }
}

#[tauri::command]
async fn read_personal_rules(tool: String) -> Result<Option<String>, String> {
  let home = std::env::home_dir().ok_or("could not find the home folder")?;
  read_rules_in(&home, &tool)
}

fn read_rules_in(home: &std::path::Path, tool: &str) -> Result<Option<String>, String> {
  let path = match tool {
    "claude" => home.join(".claude/CLAUDE.md"),
    "codex" => home.join(".codex/AGENTS.md"),
    _ => return Err(format!("unknown AI tool: `{tool}`")),
  };
  match std::fs::read(&path) {
    Ok(bytes) => Ok(Some(String::from_utf8_lossy(&bytes).into_owned())),
    Err(error) if matches!(error.kind(), std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory) => Ok(None),
    Err(error) => Err(format!("could not read `{}`: {error}", path.display())),
  }
}

fn cancel_page_commands(commands: &RunningCommands) {
  for prefix in ["commit-draft:", "git-commit:", "ask:"] {
    commands.cancel_prefixed(prefix);
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_updater::Builder::new().build())
    .on_page_load(|_, payload| {
      if matches!(payload.event(), tauri::webview::PageLoadEvent::Started) {
        cancel_page_commands(&RUNNING);
      }
    })
    .invoke_handler(tauri::generate_handler![
      spawn_bin,
      cancel_bin,
      allow_path,
      allow_dir_listing,
      host_platform,
      canonical_path,
      pick_folder,
      open_in_file_manager,
      read_personal_rules,
      restart_app
    ])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .build(tauri::generate_context!())
    .expect("error while running tauri application")
    .run(|_, event| {
      // tauri 在這個事件之後就結束行程，tokio 的 `kill_on_drop` 不保證會執行到
      if let tauri::RunEvent::Exit = event {
        RUNNING.stop_all(EXIT_GRACE);
      }
    });
}

#[cfg(test)]
mod tests {
  use super::*;

  const MAX: usize = 1024 * 1024;

  fn block_on<F: std::future::Future>(future: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread()
      .enable_all()
      .build()
      .unwrap()
      .block_on(future)
  }

  #[cfg(unix)]
  #[test]
  fn the_web_server_kills_a_process_tree_with_the_same_script() {
    let source = include_str!("../../server/utils/ai-tools.ts");
    let (_, rest) = source.split_once("const KILL_TREE = String.raw`").unwrap();
    let (script, _) = rest.split_once('`').unwrap();
    assert_eq!(script, KILL_TREE);
  }

  #[test]
  fn spawn_bin_returns_output_within_timeout() {
    let result = block_on(spawn_bin(
      "/bin/echo".into(),
      vec!["hi".into()],
      "/".into(),
      5_000,
      MAX,
      None,
      None,
      None,
      None,
      LineChannel(None),
    ))
    .unwrap();
    assert_eq!(result.status, Some(0));
    assert_eq!(result.stdout, "hi\n");
    assert!(!result.timed_out);
  }

  #[test]
  fn spawn_bin_gives_up_at_the_limit_instead_of_waiting_out_the_command() {
    let started = std::time::Instant::now();
    let result = block_on(spawn_bin(
      "/bin/sleep".into(),
      vec!["5".into()],
      "/".into(),
      1_000,
      MAX,
      None,
      None,
      None,
      None,
      LineChannel(None),
    ))
    .unwrap();
    assert!(result.timed_out);
    assert_eq!(result.status, None);
    assert!(started.elapsed() < std::time::Duration::from_secs(3));
  }

  #[test]
  fn spawn_bin_keeps_what_was_printed_before_the_timeout() {
    let result = block_on(spawn_bin(
      "/bin/sh".into(),
      vec!["-c".into(), "echo out; echo err >&2; exec sleep 5".into()],
      "/".into(),
      1_000,
      MAX,
      None,
      None,
      None,
      None,
      LineChannel(None),
    ))
    .unwrap();

    assert!(result.timed_out);
    assert_eq!(result.status, None);
    assert_eq!(result.stdout, "out\n");
    assert_eq!(result.stderr, "err\n");
  }

  #[test]
  fn spawn_bin_reports_a_missing_program_as_an_error() {
    let Err(error) = block_on(spawn_bin(
      "/nonexistent/openspec".into(),
      vec![],
      "/".into(),
      1_000,
      MAX,
      None,
      None,
      None,
      None,
      LineChannel(None),
    ))
    else {
      panic!("expected a spawn error")
    };
    assert!(error.contains("/nonexistent/openspec"));
  }

  #[test]
  fn spawn_bin_reports_a_non_executable_path_as_an_error() {
    let file = std::env::temp_dir().join(format!("spawn_bin_not_executable_{}", std::process::id()));
    std::fs::write(&file, b"not a script").unwrap();
    use std::os::unix::fs::PermissionsExt;
    let mut perms = std::fs::metadata(&file).unwrap().permissions();
    perms.set_mode(0o644);
    std::fs::set_permissions(&file, perms).unwrap();

    let result = block_on(spawn_bin(
      file.to_string_lossy().into_owned(),
      vec![],
      "/".into(),
      1_000,
      MAX,
      None,
      None,
      None,
      None,
      LineChannel(None),
    ));

    std::fs::remove_file(&file).ok();
    assert!(result.is_err(), "expected an error for a non-executable path");
  }

  /// 只驗 elapsed time 驗不出「行程真的被終止」——即使 kill_on_drop 被拿掉，
  /// tokio::time::timeout 一樣會在上限時放棄等待、回傳逾時結果，elapsed time
  /// 一樣短。要證明行程本身死了，得讓行程在存活時做一件可觀察的事（逾時後
  /// 補寫 marker 檔），逾時後再多等一段，確認 marker 檔沒有出現。
  #[test]
  fn spawn_bin_kills_the_process_on_timeout_not_just_the_wait() {
    let marker = std::env::temp_dir().join(format!("spawn_bin_marker_{}.txt", std::process::id()));
    let _ = std::fs::remove_file(&marker);

    let result = block_on(spawn_bin(
      "/bin/sh".into(),
      vec!["-c".into(), format!("sleep 1 && touch {}", marker.display())],
      "/".into(),
      200,
      MAX,
      None,
      None,
      None,
      None,
      LineChannel(None),
    ))
    .unwrap();
    assert!(result.timed_out);

    // 若行程沒有被真的終止，原本的 `sleep 1 && touch` 會在逾時後約 0.8 秒
    // 補寫出 marker 檔；等超過這個時間點再確認檔案沒出現。
    std::thread::sleep(std::time::Duration::from_millis(1_500));
    let survived = marker.exists();
    let _ = std::fs::remove_file(&marker);
    assert!(!survived, "process kept running after timeout instead of being killed");
  }

  #[test]
  fn spawn_bin_lets_the_process_clean_up_on_sigterm_and_keeps_what_it_prints() {
    let marker = std::env::temp_dir().join(format!("spawn_bin_term_{}.txt", std::process::id()));
    let _ = std::fs::remove_file(&marker);
    let script = format!(
      "trap 'echo cleaned; touch {}; exit 0' TERM; echo started; while :; do sleep 0.1; done",
      marker.display()
    );

    let result = block_on(spawn_bin(
      "/bin/sh".into(),
      vec!["-c".into(), script],
      "/".into(),
      500,
      MAX,
      None,
      None,
      None,
      None,
      LineChannel(None),
    ))
    .unwrap();

    let cleaned = marker.exists();
    let _ = std::fs::remove_file(&marker);
    assert!(cleaned, "the process never got SIGTERM");
    assert!(result.timed_out);
    assert_eq!(result.status, None);
    assert_eq!(result.stdout, "started\ncleaned\n");
  }

  #[test]
  fn run_bin_force_kills_a_process_that_ignores_sigterm() {
    let marker = std::env::temp_dir().join(format!("run_bin_ignore_{}.txt", std::process::id()));
    let _ = std::fs::remove_file(&marker);
    let started = std::time::Instant::now();

    let result = block_on(run_bin(
      "/bin/sh".into(),
      vec!["-c".into(), format!("trap '' TERM; sleep 2; touch {}", marker.display())],
      "/".into(),
      200,
      MAX,
      None,
      None,
      Duration::from_millis(300),
      None,
      None,
      None,
    ))
    .unwrap();

    assert!(result.timed_out);
    assert!(started.elapsed() < Duration::from_millis(1_500), "waited out the process");
    std::thread::sleep(Duration::from_millis(2_000));
    let survived = marker.exists();
    let _ = std::fs::remove_file(&marker);
    assert!(!survived, "process kept running after the grace period");
  }

  fn run_sh<'a>(
    commands: &'a RunningCommands,
    id: &str,
    script: String,
  ) -> impl std::future::Future<Output = Result<SpawnResult, String>> + 'a {
    let registration = commands.register(id.into()).unwrap();
    run_bin(
      "/bin/sh".into(),
      vec!["-c".into(), script],
      "/".into(),
      10_000,
      MAX,
      None,
      Some(registration),
      Duration::from_millis(300),
      None,
      None,
      None,
    )
  }

  fn is_alive(pid: &str) -> bool {
    std::process::Command::new("/bin/kill")
      .args(["-0", pid])
      .stderr(Stdio::null())
      .status()
      .unwrap()
      .success()
  }

  #[test]
  fn cancelling_ends_the_process_and_reports_cancelled_instead_of_timed_out() {
    let commands = RunningCommands::default();
    let started = std::time::Instant::now();

    let result = block_on(async {
      let (result, ()) = tokio::join!(run_sh(&commands, "a", "echo $$; exec sleep 5".into()), async {
        tokio::time::sleep(Duration::from_millis(300)).await;
        commands.cancel("a");
      });
      result.unwrap()
    });

    assert!(result.cancelled);
    assert!(!result.timed_out);
    assert_eq!(result.status, None);
    assert!(started.elapsed() < Duration::from_secs(2));
    assert!(!is_alive(result.stdout.trim()));
  }

  #[test]
  fn cancelling_force_kills_a_process_that_ignores_sigterm() {
    let commands = RunningCommands::default();

    let result = block_on(async {
      let script = "trap '' TERM; echo $$; exec sleep 5";
      let (result, ()) = tokio::join!(run_sh(&commands, "a", script.into()), async {
        tokio::time::sleep(Duration::from_millis(300)).await;
        commands.cancel("a");
      });
      tokio::time::sleep(Duration::from_millis(200)).await;
      result.unwrap()
    });

    assert!(result.cancelled);
    assert!(!is_alive(result.stdout.trim()));
  }

  #[test]
  fn cancelling_a_finished_or_unknown_command_changes_nothing() {
    let commands = RunningCommands::default();
    commands.cancel("never started");

    let result = block_on(run_sh(&commands, "a", "echo done".into())).unwrap();
    commands.cancel("a");

    assert!(!result.cancelled);
    assert_eq!(result.status, Some(0));
    assert_eq!(result.stdout, "done\n");

    let again = block_on(run_sh(&commands, "a", "echo again".into())).unwrap();
    assert!(!again.cancelled);
    assert_eq!(again.stdout, "again\n");
  }

  #[test]
  fn cancelling_before_the_process_is_waited_on_is_not_lost() {
    let commands = RunningCommands::default();
    let run = run_sh(&commands, "a", "exec sleep 5".into());
    commands.cancel("a");
    let started = std::time::Instant::now();

    let result = block_on(run).unwrap();

    assert!(result.cancelled);
    assert!(started.elapsed() < Duration::from_secs(2));
  }

  #[test]
  fn cancel_and_wait_returns_only_after_the_process_ended_and_its_id_is_free() {
    let commands = RunningCommands::default();
    commands.cancel_and_wait("never started", Duration::from_secs(5));

    std::thread::scope(|scope| {
      let running = scope.spawn(|| {
        block_on(run_sh(&commands, "a", "trap '' TERM; echo $$; exec sleep 5".into())).unwrap()
      });
      std::thread::sleep(Duration::from_millis(500));
      let started = std::time::Instant::now();

      commands.cancel_and_wait("a", Duration::from_secs(5));

      assert!(started.elapsed() < Duration::from_secs(2));
      assert!(commands.register("a".into()).is_ok());
      let result = running.join().unwrap();
      assert!(result.cancelled);
      assert!(!is_alive(result.stdout.trim()));
    });
  }

  #[test]
  fn a_cancellable_command_that_times_out_is_not_reported_as_cancelled() {
    let commands = RunningCommands::default();

    let result = block_on(run_bin(
      "/bin/sleep".into(),
      vec!["5".into()],
      "/".into(),
      200,
      MAX,
      None,
      Some(commands.register("a".into()).unwrap()),
      TERM_GRACE,
      None,
      None,
      None,
    ))
    .unwrap();

    assert!(result.timed_out);
    assert!(!result.cancelled);
  }

  #[test]
  fn cancelling_one_command_leaves_the_other_running() {
    let commands = RunningCommands::default();

    let (cancelled, kept) = block_on(async {
      let (cancelled, kept, ()) = tokio::join!(
        run_sh(&commands, "a", "exec sleep 5".into()),
        run_sh(&commands, "b", "sleep 1; echo done".into()),
        async {
          tokio::time::sleep(Duration::from_millis(300)).await;
          commands.cancel("a");
        }
      );
      (cancelled.unwrap(), kept.unwrap())
    });

    assert!(cancelled.cancelled);
    assert!(!kept.cancelled);
    assert_eq!(kept.status, Some(0));
    assert_eq!(kept.stdout, "done\n");
  }

  #[test]
  fn cancelling_by_prefix_stops_only_the_matching_commands() {
    let commands = RunningCommands::default();

    let (cancelled, kept) = block_on(async {
      let (cancelled, kept, ()) = tokio::join!(
        run_sh(&commands, "commit-draft:/a", "exec sleep 5".into()),
        run_sh(&commands, "ai-tool-login", "sleep 1; echo done".into()),
        async {
          tokio::time::sleep(Duration::from_millis(300)).await;
          commands.cancel_prefixed("commit-draft:");
        }
      );
      (cancelled.unwrap(), kept.unwrap())
    });

    assert!(cancelled.cancelled);
    assert!(!kept.cancelled);
    assert_eq!(kept.stdout, "done\n");
  }

  #[test]
  fn reloading_the_page_stops_every_question_and_keeps_the_login() {
    let commands = RunningCommands::default();

    let (first, second, login) = block_on(async {
      let (first, second, login, ()) = tokio::join!(
        run_sh(&commands, "ask:1:a", "exec sleep 5".into()),
        run_sh(&commands, "ask:2:b", "exec sleep 5".into()),
        run_sh(&commands, "ai-tool-login", "sleep 1; echo done".into()),
        async {
          tokio::time::sleep(Duration::from_millis(300)).await;
          cancel_page_commands(&commands);
        }
      );
      (first.unwrap(), second.unwrap(), login.unwrap())
    });

    assert!(first.cancelled && second.cancelled);
    assert!(!login.cancelled);
    assert_eq!(login.stdout, "done\n");
  }

  #[test]
  fn an_id_in_use_cannot_be_registered_twice() {
    let commands = RunningCommands::default();
    let first = commands.register("a".into()).unwrap();
    assert!(commands.register("a".into()).is_err());
    drop(first);
    assert!(commands.register("a".into()).is_ok());
  }

  #[test]
  fn stop_all_ends_every_registered_process_even_one_that_ignores_sigterm() {
    let commands = RunningCommands::default();
    let dir = temp_dir_named("stop_all");
    let pid_file = |name: &str| dir.join(name).display().to_string();

    std::thread::scope(|scope| {
      for (id, trap) in [("polite", ""), ("stubborn", "trap '' TERM; ")] {
        let script = format!("{trap}echo $$ > '{}'; exec sleep 5", pid_file(id));
        let commands = &commands;
        scope.spawn(move || {
          block_on(run_bin(
            "/bin/sh".into(),
            vec!["-c".into(), script],
            "/".into(),
            10_000,
            MAX,
            None,
            Some(commands.register(id.into()).unwrap()),
            TERM_GRACE,
            None,
            None,
            None,
          ))
        });
      }
      std::thread::sleep(Duration::from_millis(500));
      let pids = ["polite", "stubborn"].map(|id| std::fs::read_to_string(pid_file(id)).unwrap());
      assert!(pids.iter().all(|pid| is_alive(pid.trim())));

      let started = std::time::Instant::now();
      commands.stop_all(Duration::from_millis(500));
      assert!(started.elapsed() < Duration::from_secs(2));
      std::thread::sleep(Duration::from_millis(200));
      assert!(pids.iter().all(|pid| !is_alive(pid.trim())));
    });
    std::fs::remove_dir_all(&dir).ok();
  }

  #[test]
  fn quitting_also_ends_what_a_question_started() {
    let commands = RunningCommands::default();
    let (lines, recorded) = recorded_lines();

    std::thread::scope(|scope| {
      let registration = commands.register("ask:1:a".into()).unwrap();
      scope.spawn(move || {
        block_on(run_bin(
          "/bin/sh".into(),
          vec!["-c".into(), "trap '' TERM; sleep 30 >/dev/null 2>&1 & echo $!; wait".into()],
          "/".into(),
          10_000,
          MAX,
          None,
          Some(registration),
          Duration::from_secs(8),
          None,
          None,
          Some(lines),
        ))
      });
      std::thread::sleep(Duration::from_millis(500));
      let pid = texts(&recorded)[0].clone().unwrap();
      assert!(is_alive(&pid));

      commands.stop_all(Duration::from_millis(300));
      std::thread::sleep(Duration::from_millis(300));
      let survived = is_alive(&pid);
      if survived {
        kill(&pid);
      }
      assert!(!survived, "the process started by the question is still running");
    });
  }

  type MockWindow = tauri::WebviewWindow<tauri::test::MockRuntime>;

  fn command_window() -> (tauri::App<tauri::test::MockRuntime>, MockWindow) {
    let app = tauri::test::mock_builder()
      .invoke_handler(tauri::generate_handler![spawn_bin, cancel_bin])
      .build(tauri::test::mock_context(tauri::test::noop_assets()))
      .unwrap();
    let window = tauri::WebviewWindowBuilder::new(&app, "main", Default::default())
      .build()
      .unwrap();
    (app, window)
  }

  fn ipc(window: &MockWindow, cmd: &str, body: serde_json::Value) -> serde_json::Value {
    tauri::test::get_ipc_response(
      window,
      tauri::webview::InvokeRequest {
        cmd: cmd.into(),
        callback: tauri::ipc::CallbackFn(0),
        error: tauri::ipc::CallbackFn(1),
        url: "tauri://localhost".parse().unwrap(),
        body: tauri::ipc::InvokeBody::Json(body),
        headers: Default::default(),
        invoke_key: tauri::test::INVOKE_KEY.to_string(),
      },
    )
    .map(|body| body.deserialize::<serde_json::Value>().unwrap())
    .unwrap()
  }

  fn spawn_body(script: &str, extra: serde_json::Value) -> serde_json::Value {
    let mut body = serde_json::json!({
      "program": "/bin/sh", "args": ["-c", script], "cwd": "/", "timeoutMs": 10_000, "maxOutputBytes": MAX, "env": null
    });
    body.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
    body
  }

  fn kill(pid: &str) {
    let _ = std::process::Command::new("/bin/kill").args(["-KILL", pid]).stderr(Stdio::null()).status();
  }

  #[test]
  fn spawn_bin_can_be_cancelled_from_the_webview_and_still_accepts_calls_without_an_id() {
    let (_app, window) = command_window();

    let plain = ipc(&window, "spawn_bin", spawn_body("echo hi", serde_json::json!({})));
    assert_eq!(plain["status"], 0);
    assert_eq!(plain["stdout"], "hi\n");
    assert_eq!(plain["cancelled"], false);

    let running = {
      let window = window.clone();
      std::thread::spawn(move || {
        let body = spawn_body("echo $$; exec sleep 8", serde_json::json!({ "cancelId": "webview-test" }));
        ipc(&window, "spawn_bin", body)
      })
    };
    std::thread::sleep(Duration::from_millis(500));

    let started = std::time::Instant::now();
    ipc(&window, "cancel_bin", serde_json::json!({ "cancelId": "webview-test" }));
    let waited = started.elapsed();
    assert!(waited < Duration::from_secs(1), "cancel_bin took {waited:?}");

    let again = ipc(&window, "spawn_bin", spawn_body("echo again", serde_json::json!({ "cancelId": "webview-test" })));
    assert_eq!(again["stdout"], "again\n");
    assert_eq!(again["cancelled"], false);

    let cancelled = running.join().unwrap();
    assert_eq!(cancelled["cancelled"], true);
    assert_eq!(cancelled["timedOut"], false);
    assert!(!is_alive(cancelled["stdout"].as_str().unwrap().trim()));

    ipc(&window, "cancel_bin", serde_json::json!({ "cancelId": "webview-test" }));
  }

  #[test]
  fn an_output_grace_returns_soon_after_exit_even_when_a_background_process_holds_the_pipes() {
    let (_app, window) = command_window();
    let script = "sleep 8 & echo $!; echo warned >&2; exit 3";
    let started = std::time::Instant::now();

    let result = ipc(&window, "spawn_bin", spawn_body(script, serde_json::json!({ "outputGraceMs": 500 })));

    let waited = started.elapsed();
    let background = result["stdout"].as_str().unwrap().trim().to_string();
    let still_running = is_alive(&background);
    kill(&background);
    assert!(still_running, "the background process should still hold the pipes");
    assert!(waited >= Duration::from_millis(450) && waited < Duration::from_secs(2), "took {waited:?}");
    assert_eq!(result["status"], 3);
    assert_eq!(result["stderr"], "warned\n");
    assert_eq!(result["timedOut"], false);
    assert_eq!(result["cancelled"], false);
    assert_eq!(result["truncated"], false);
  }

  fn run_with_grace(
    registration: Option<Registration<'_>>,
    timeout_ms: u64,
  ) -> impl std::future::Future<Output = Result<SpawnResult, String>> + '_ {
    run_bin(
      "/bin/sh".into(),
      vec!["-c".into(), "sleep 8 & echo $!; exec sleep 8".into()],
      "/".into(),
      timeout_ms,
      MAX,
      None,
      registration,
      TERM_GRACE,
      Some(Duration::from_millis(500)),
      None,
      None,
    )
  }

  #[test]
  fn a_command_with_an_output_grace_still_reports_a_timeout() {
    let started = std::time::Instant::now();

    let result = block_on(run_with_grace(None, 300)).unwrap();

    kill(result.stdout.trim());
    assert!(result.timed_out);
    assert!(!result.cancelled);
    assert_eq!(result.status, None);
    assert!(!result.stdout.is_empty());
    assert!(started.elapsed() < Duration::from_secs(3));
  }

  #[test]
  fn a_command_with_an_output_grace_still_reports_a_cancel() {
    let commands = RunningCommands::default();
    let started = std::time::Instant::now();

    let result = block_on(async {
      let registration = commands.register("a".into()).unwrap();
      let (result, ()) = tokio::join!(run_with_grace(Some(registration), 10_000), async {
        tokio::time::sleep(Duration::from_millis(300)).await;
        commands.cancel("a");
      });
      result.unwrap()
    });

    kill(result.stdout.trim());
    assert!(result.cancelled);
    assert!(!result.timed_out);
    assert_eq!(result.status, None);
    assert!(!result.stdout.is_empty());
    assert!(started.elapsed() < Duration::from_secs(3));
  }

  /// `env` 疊加在既有環境之上，不是取代整份環境：`/bin/sh` 本身跑得動子行程
  /// 靠的是繼承來的環境，這裡只驗補進去的那一個變數確實傳到了子行程。
  #[test]
  fn spawn_bin_adds_the_given_env_vars_on_top_of_the_inherited_environment() {
    let mut env = HashMap::new();
    env.insert("SPECRUN_TEST_VAR".to_string(), Some("hello".to_string()));

    let result = block_on(spawn_bin(
      "/bin/sh".into(),
      vec!["-c".into(), "printf %s \"$SPECRUN_TEST_VAR\"".into()],
      "/".into(),
      5_000,
      MAX,
      Some(env),
      None,
      None,
      None,
      LineChannel(None),
    ))
    .unwrap();

    assert_eq!(result.stdout, "hello");
  }

  #[test]
  fn an_env_var_set_to_null_is_removed_from_the_inherited_environment() {
    assert!(std::env::var_os("CARGO_MANIFEST_DIR").is_some());
    let (_app, window) = command_window();
    let script = "printf %s \"${CARGO_MANIFEST_DIR-removed} $SPECRUN_TEST_VAR\"";
    let env = serde_json::json!({ "env": { "CARGO_MANIFEST_DIR": null, "SPECRUN_TEST_VAR": "kept" } });

    let result = ipc(&window, "spawn_bin", spawn_body(script, env));

    assert_eq!(result["stdout"], "removed kept");
  }

  fn long_input() -> String {
    "中文內容\n".repeat(160_000)
  }

  #[test]
  fn a_long_input_reaches_the_command_unchanged() {
    let (_app, window) = command_window();
    let input = long_input();
    let extra = serde_json::json!({ "input": input, "maxOutputBytes": 4 * MAX });

    let result = ipc(&window, "spawn_bin", spawn_body("cat", extra));

    assert_eq!(result["status"], 0);
    assert_eq!(result["truncated"], false);
    assert!(result["stdout"] == input.as_str(), "the output differs from the input");
  }

  #[test]
  fn an_input_is_sent_in_full_to_a_command_that_closed_its_output() {
    let (_app, window) = command_window();
    let dir = temp_dir_named("input_closed_output");
    let received = dir.join("received");
    let input = long_input();
    let script = format!("exec >&- 2>&-; sleep 0.3; cat > '{}'", received.display());

    let result = ipc(&window, "spawn_bin", spawn_body(&script, serde_json::json!({ "input": input })));

    let written = std::fs::read_to_string(&received).unwrap();
    std::fs::remove_dir_all(&dir).ok();
    assert_eq!(result["status"], 0);
    assert!(written == input, "received {} of {} bytes", written.len(), input.len());
  }

  #[test]
  fn a_command_that_exits_without_reading_its_input_keeps_its_own_status() {
    let (_app, window) = command_window();

    for status in [0, 3] {
      let script = format!("echo done; exit {status}");
      let result = ipc(&window, "spawn_bin", spawn_body(&script, serde_json::json!({ "input": long_input() })));

      assert_eq!(result["status"], status);
      assert_eq!(result["stdout"], "done\n");
      assert_eq!(result["timedOut"], false);
    }
  }

  #[test]
  fn an_unread_input_held_by_a_background_process_does_not_delay_the_result() {
    let (_app, window) = command_window();
    let script = "exec 3<&0; sleep 8 <&3 >/dev/null 2>&1 & echo $!";
    let started = std::time::Instant::now();

    let result = ipc(&window, "spawn_bin", spawn_body(script, serde_json::json!({ "input": long_input() })));

    let waited = started.elapsed();
    let background = result["stdout"].as_str().unwrap().trim().to_string();
    let still_running = is_alive(&background);
    kill(&background);
    assert!(still_running, "the background process should still hold the input");
    assert_eq!(result["status"], 0);
    assert!(waited < Duration::from_secs(2), "took {waited:?}");
  }

  #[test]
  fn a_command_that_never_reads_its_input_is_ended_at_the_timeout() {
    let (_app, window) = command_window();
    let started = std::time::Instant::now();
    let extra = serde_json::json!({ "input": long_input(), "timeoutMs": 500 });

    let result = ipc(&window, "spawn_bin", spawn_body("echo $$; exec sleep 8", extra));

    assert_eq!(result["timedOut"], true);
    assert_eq!(result["status"], serde_json::Value::Null);
    assert!(started.elapsed() < Duration::from_secs(3));
    assert!(!is_alive(result["stdout"].as_str().unwrap().trim()));
  }

  #[test]
  fn cancelling_while_the_input_is_being_sent_ends_the_process() {
    let commands = RunningCommands::default();
    let started = std::time::Instant::now();

    let result = block_on(async {
      let run = run_bin(
        "/bin/sh".into(),
        vec!["-c".into(), "echo $$; exec sleep 8".into()],
        "/".into(),
        10_000,
        MAX,
        None,
        Some(commands.register("a".into()).unwrap()),
        TERM_GRACE,
        None,
        Some(long_input()),
        None,
      );
      let (result, ()) = tokio::join!(run, async {
        tokio::time::sleep(Duration::from_millis(300)).await;
        commands.cancel("a");
      });
      result.unwrap()
    });

    assert!(result.cancelled);
    assert!(!result.timed_out);
    assert_eq!(result.status, None);
    assert!(started.elapsed() < Duration::from_secs(3));
    assert!(!is_alive(result.stdout.trim()));
  }

  #[test]
  fn the_output_cap_still_applies_while_the_input_is_being_sent() {
    let (_app, window) = command_window();
    let started = std::time::Instant::now();
    let extra = serde_json::json!({ "input": long_input(), "maxOutputBytes": 10_000 });

    for script in ["cat", "exec yes hello"] {
      let result = ipc(&window, "spawn_bin", spawn_body(script, extra.clone()));

      assert_eq!(result["truncated"], true, "{script}");
      assert_eq!(result["timedOut"], false, "{script}");
    }
    assert!(started.elapsed() < Duration::from_secs(3));
  }

  #[test]
  fn without_an_input_the_stdin_is_still_the_null_device() {
    let (_app, window) = command_window();

    for extra in [serde_json::json!({}), serde_json::json!({ "input": null })] {
      let result = ipc(&window, "spawn_bin", spawn_body("test -c /dev/stdin && cat && echo null", extra));

      assert_eq!(result["status"], 0);
      assert_eq!(result["stdout"], "null\n");
    }
  }

  #[test]
  fn an_empty_input_is_still_sent_and_closed() {
    let (_app, window) = command_window();
    let extra = serde_json::json!({ "input": "" });

    let result = ipc(&window, "spawn_bin", spawn_body("test -p /dev/stdin && cat && echo closed", extra));

    assert_eq!(result["status"], 0);
    assert_eq!(result["stdout"], "closed\n");
  }

  #[test]
  fn a_command_that_reads_only_part_of_its_input_keeps_its_own_status() {
    let (_app, window) = command_window();
    let extra = serde_json::json!({ "input": long_input() });

    let result = ipc(&window, "spawn_bin", spawn_body("head -c 6; exit 3", extra));

    assert_eq!(result["status"], 3);
    assert_eq!(result["stdout"], "中文");
  }

  type SentLines = Arc<Mutex<Vec<(Option<String>, std::time::Instant)>>>;

  fn recorded_lines() -> (Lines, SentLines) {
    let sent = SentLines::default();
    let recorder = sent.clone();
    let lines = Channel::new(move |body| {
      recorder.lock().unwrap().push((body.deserialize().unwrap(), std::time::Instant::now()));
      Ok(())
    });
    (lines, sent)
  }

  fn texts(sent: &SentLines) -> Vec<Option<String>> {
    sent.lock().unwrap().iter().map(|(line, _)| line.clone()).collect()
  }

  fn sent(lines: &[&str]) -> Vec<Option<String>> {
    lines.iter().map(|line| Some(line.to_string())).chain([None]).collect()
  }

  fn run_lines<'a>(
    script: &str,
    timeout_ms: u64,
    max_output_bytes: usize,
    registration: Option<Registration<'a>>,
    lines: Lines,
  ) -> impl std::future::Future<Output = Result<SpawnResult, String>> + 'a {
    run_bin(
      "/bin/sh".into(),
      vec!["-c".into(), script.into()],
      "/".into(),
      timeout_ms,
      max_output_bytes,
      None,
      registration,
      Duration::from_millis(300),
      Some(Duration::from_millis(500)),
      None,
      Some(lines),
    )
  }

  #[test]
  fn lines_arrive_while_the_command_is_still_running() {
    let (lines, recorded) = recorded_lines();

    let result = block_on(run_lines("echo one; echo err >&2; sleep 1; echo; echo two", 10_000, MAX, None, lines)).unwrap();

    let finished = std::time::Instant::now();
    assert_eq!(texts(&recorded), sent(&["one", "", "two"]));
    assert!(finished - recorded.lock().unwrap()[0].1 >= Duration::from_millis(900));
    assert_eq!(result.status, Some(0));
    assert_eq!(result.stdout, "");
    assert_eq!(result.stderr, "err\n");
    assert!(!result.truncated);
  }

  #[test]
  fn a_long_line_of_multibyte_text_arrives_whole() {
    let (lines, recorded) = recorded_lines();
    let text = "中文內容".repeat(17_000);
    let result = block_on(run_bin(
      "/bin/cat".into(),
      vec![],
      "/".into(),
      10_000,
      MAX,
      None,
      None,
      TERM_GRACE,
      None,
      Some(format!("{text}\n{text}")),
      Some(lines),
    ))
    .unwrap();

    assert_eq!(result.status, Some(0));
    assert!(texts(&recorded) == sent(&[&text, &text]), "the lines differ from the input");
  }

  #[test]
  fn a_last_line_without_a_newline_arrives_even_when_a_background_process_holds_the_pipes() {
    for script in ["printf 'one\\ntwo'", "sleep 2 & printf 'one\\ntwo'"] {
      let (lines, recorded) = recorded_lines();
      let result = block_on(run_lines(script, 10_000, MAX, None, lines)).unwrap();
      assert_eq!(result.status, Some(0));
      assert_eq!(texts(&recorded), sent(&["one", "two"]), "{script}");
    }
  }

  #[test]
  fn lines_over_the_limit_end_the_process_right_away() {
    for (script, limit, expected) in [
      ("echo one; echo two; echo three; exec sleep 5", 10, vec!["one", "two"]),
      ("printf 123456789012; exec sleep 5", 10, vec![]),
      ("echo one; sleep 0.3; printf 12345678901 >&2; exec sleep 5", 10, vec!["one"]),
    ] {
      let (lines, recorded) = recorded_lines();
      let started = std::time::Instant::now();
      let result = block_on(run_lines(script, 10_000, limit, None, lines)).unwrap();
      assert!(result.truncated, "{script}");
      assert!(!result.timed_out);
      assert_eq!(texts(&recorded), sent(&expected), "{script}");
      assert!(started.elapsed() < Duration::from_secs(2), "{script}");
    }

    let (lines, recorded) = recorded_lines();
    let result = block_on(run_lines("echo one; echo 34567", 10_000, 10, None, lines)).unwrap();
    assert!(!result.truncated);
    assert_eq!(texts(&recorded), sent(&["one", "34567"]));
  }

  #[test]
  fn cancelling_or_timing_out_stops_the_lines() {
    let script = "echo $$; echo two; echo three; printf half; exec sleep 5";
    for cancels in [true, false] {
      let commands = RunningCommands::default();
      let (lines, recorded) = recorded_lines();
      let result = block_on(async {
        let registration = commands.register("a".into()).unwrap();
        let timeout_ms = if cancels { 10_000 } else { 400 };
        let (result, ()) = tokio::join!(run_lines(script, timeout_ms, MAX, Some(registration), lines), async {
          tokio::time::sleep(Duration::from_millis(400)).await;
          if cancels {
            commands.cancel("a");
          }
        });
        result.unwrap()
      });

      assert_eq!((result.cancelled, result.timed_out), (cancels, !cancels));
      let texts = texts(&recorded);
      let pid = texts[0].clone().unwrap();
      assert_eq!(texts, sent(&[&pid, "two", "three"]));
      assert!(!is_alive(&pid));
    }
  }

  fn assert_subprocess_ends(cancels: bool) {
    let commands = RunningCommands::default();
    let (lines, recorded) = recorded_lines();
    let script = "sleep 30 >/dev/null 2>&1 & echo $!; wait";
    block_on(async {
      let registration = commands.register("a".into()).unwrap();
      let timeout_ms = if cancels { 10_000 } else { 400 };
      let (result, ()) = tokio::join!(run_lines(script, timeout_ms, MAX, Some(registration), lines), async {
        tokio::time::sleep(Duration::from_millis(400)).await;
        if cancels {
          commands.cancel("a");
        }
      });
      result.unwrap();
    });

    let pid = texts(&recorded)[0].clone().unwrap();
    std::thread::sleep(Duration::from_millis(500));
    let survived = is_alive(&pid);
    if survived {
      kill(&pid);
    }
    assert!(!survived, "the process started by the command is still running");
  }

  #[test]
  fn cancelling_also_ends_what_the_command_started() {
    assert_subprocess_ends(true);
  }

  #[test]
  fn timing_out_also_ends_what_the_command_started() {
    assert_subprocess_ends(false);
  }

  #[test]
  fn the_webview_can_ask_for_lines() {
    let (_app, window) = command_window();

    let streamed = ipc(&window, "spawn_bin", spawn_body("echo hi", serde_json::json!({ "onLine": "__CHANNEL__:7" })));
    assert_eq!(streamed["status"], 0);
    assert_eq!(streamed["stdout"], "");

    let plain = ipc(&window, "spawn_bin", spawn_body("echo hi", serde_json::json!({ "onLine": null })));
    assert_eq!(plain["stdout"], "hi\n");
  }

  #[test]
  fn spawn_bin_runs_the_command_in_the_given_cwd() {
    let dir = std::env::temp_dir().join(format!("spawn_bin_cwd_test_{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let canonical = std::fs::canonicalize(&dir).unwrap();

    let result = block_on(spawn_bin(
      "/bin/pwd".into(),
      vec![],
      canonical.to_string_lossy().into_owned(),
      5_000,
      MAX,
      None,
      None,
      None,
      None,
      LineChannel(None),
    ))
    .unwrap();

    std::fs::remove_dir_all(&dir).ok();
    assert_eq!(result.stdout.trim(), canonical.to_string_lossy());
  }

  #[test]
  fn spawn_bin_does_not_block_other_work_while_waiting_for_timeout() {
    block_on(async {
      let slow = spawn_bin("/bin/sleep".into(), vec!["5".into()], "/".into(), 300, MAX, None, None, None, None, LineChannel(None));
      let fast = async {
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
        42
      };
      let (slow_result, fast_result) = tokio::join!(slow, fast);
      assert!(slow_result.unwrap().timed_out);
      assert_eq!(fast_result, 42);
    });
  }

  /// `yes hello` 不會自己結束——沒被真的終止的話會一路跑到 timeout_ms 那個外層
  /// 上限，所以這裡把 timeout_ms 設得比預期的截斷時間寬很多（3s），再用 elapsed
  /// 佐證它是被爆量終止而不是耗到逾時。max_output_bytes 刻意挑非 8KiB 倍數，
  /// 用來驗 read_capped 的 truncate() 真的切在位元組上而不是切在整個 chunk 邊界。
  #[test]
  fn spawn_bin_truncates_runaway_output_and_kills_the_process() {
    let started = std::time::Instant::now();
    let result = block_on(spawn_bin(
      "/bin/sh".into(),
      vec!["-c".into(), "yes hello".into()],
      "/".into(),
      3_000,
      10_000,
      None,
      None,
      None,
      None,
      LineChannel(None),
    ))
    .unwrap();

    assert!(result.truncated, "expected the output cap to trip");
    assert!(!result.timed_out, "should stop because of the cap, not the timeout");
    assert_eq!(result.stdout.len(), 10_000);
    assert!(
      started.elapsed() < std::time::Duration::from_secs(2),
      "should stop as soon as the cap is hit, not wait out the 3s timeout"
    );
  }

  /// mock app 只為了拿到一份真的 fs scope——放行與否問的是 scope 自己，
  /// 不是我們記了什麼。scope 只能加不能減，所以「沒放行」要直接對 scope 斷言，
  /// 光看回傳值不算數。
  fn mock_app() -> tauri::App<tauri::test::MockRuntime> {
    tauri::test::mock_builder()
      .plugin(tauri_plugin_fs::init())
      .build(tauri::test::mock_context(tauri::test::noop_assets()))
      .unwrap()
  }

  fn temp_dir_named(name: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("{name}_{}", std::process::id()));
    std::fs::remove_dir_all(&dir).ok();
    std::fs::create_dir_all(&dir).unwrap();
    dir
  }

  /// 遞迴 allow 的樣式不含 dotfile 目錄，而 park 機制要讀寫 `.git/specrun-app/`。
  /// 這一條只有在同一趟裡對 `.git` 另外補一次顯式 allow 才成立，所以拿真的 scope
  /// 問，而不是看我們有沒有呼叫。
  #[test]
  fn allow_path_reaches_into_the_dot_git_directory_too() {
    let app = mock_app();
    let project = temp_dir_named("allow_path_project");
    std::fs::create_dir_all(project.join(".git/specrun-app")).unwrap();
    let parked = project.join(".git/specrun-app/parked.json");
    std::fs::write(&parked, b"{}").unwrap();
    let ordinary = project.join("openspec/changes/a/proposal.md");
    std::fs::create_dir_all(ordinary.parent().unwrap()).unwrap();
    std::fs::write(&ordinary, b"x").unwrap();

    allow_path(app.handle().clone(), project.to_string_lossy().into_owned()).unwrap();

    let scope = app.fs_scope();
    assert!(scope.is_allowed(&ordinary), "the project tree must be readable");
    assert!(
      scope.is_allowed(&parked),
      "park state lives under .git/, which a recursive allow does not cover on its own"
    );
    std::fs::remove_dir_all(&project).ok();
  }

  #[test]
  fn allow_path_reaches_claude_skills_but_not_the_rest_of_dot_claude() {
    let app = mock_app();
    let project = temp_dir_named("allow_path_claude");
    let skill = project.join(".claude/skills/x/SKILL.md");
    std::fs::create_dir_all(skill.parent().unwrap()).unwrap();
    std::fs::write(&skill, b"x").unwrap();
    let settings = project.join(".claude/settings.json");
    std::fs::write(&settings, b"{}").unwrap();

    allow_path(app.handle().clone(), project.to_string_lossy().into_owned()).unwrap();

    let scope = app.fs_scope();
    assert!(scope.is_allowed(&skill), ".claude/skills must be readable");
    assert!(!scope.is_allowed(&settings), ".claude/settings.json must stay unreadable");
    std::fs::remove_dir_all(&project).ok();
  }

  #[test]
  fn allow_path_covers_every_skill_and_no_other_dot_claude_directory() {
    let app = mock_app();
    let project = temp_dir_named("allow_path_claude_many");
    let skills: Vec<_> = ["openspec-explore", "openspec-apply-change", "other"]
      .iter()
      .map(|n| project.join(format!(".claude/skills/{n}/SKILL.md")))
      .collect();
    let outside: Vec<_> = [".claude/agents/a.md", ".claude/commands/c.md", ".claude/settings.local.json"]
      .iter()
      .map(|p| project.join(p))
      .collect();
    let git = project.join(".git/HEAD");
    let ordinary = project.join("src/main.ts");
    for f in skills.iter().chain(outside.iter()).chain([&git, &ordinary]) {
      std::fs::create_dir_all(f.parent().unwrap()).unwrap();
      std::fs::write(f, b"x").unwrap();
    }

    allow_path(app.handle().clone(), project.to_string_lossy().into_owned()).unwrap();

    let scope = app.fs_scope();
    for f in &skills {
      assert!(scope.is_allowed(f), "{f:?} must be readable");
    }
    for f in &outside {
      assert!(!scope.is_allowed(f), "{f:?} must stay unreadable");
    }
    assert!(scope.is_allowed(&git), ".git must remain reachable");
    assert!(scope.is_allowed(&ordinary), "ordinary files must remain reachable");
    std::fs::remove_dir_all(&project).ok();
  }

  #[test]
  fn allow_path_succeeds_for_a_project_without_claude_skills() {
    let app = mock_app();
    let project = temp_dir_named("allow_path_no_claude");
    let file = project.join("openspec/project.md");
    std::fs::create_dir_all(file.parent().unwrap()).unwrap();
    std::fs::write(&file, b"x").unwrap();

    assert_eq!(allow_path(app.handle().clone(), project.to_string_lossy().into_owned()), Ok(()));
    assert!(app.fs_scope().is_allowed(&file));
    std::fs::remove_dir_all(&project).ok();
  }

  /// 沒有 `.git` 的專案不該因此失敗——補 allow 是有才做的事。
  #[test]
  fn allow_path_succeeds_for_a_project_without_a_git_directory() {
    let app = mock_app();
    let project = temp_dir_named("allow_path_no_git");
    let file = project.join("openspec/project.md");
    std::fs::create_dir_all(file.parent().unwrap()).unwrap();
    std::fs::write(&file, b"x").unwrap();

    assert_eq!(allow_path(app.handle().clone(), project.to_string_lossy().into_owned()), Ok(()));
    assert!(app.fs_scope().is_allowed(&file));
    std::fs::remove_dir_all(&project).ok();
  }

  /// 使用者在「加入專案」貼進一個檔案路徑（打錯字、貼到 `.env` 或 `~/.ssh/id_rsa`）
  /// 時，allow_file 放行的會是那個檔案的內容，而 fs scope 撤不回來。守衛要在進
  /// allow_file 之前就擋下，且回的是 Ok(false)＝「這不是資料夾」，不是授權失敗。
  #[test]
  fn allow_dir_listing_refuses_a_file_without_allowing_it() {
    let app = mock_app();
    let dir = temp_dir_named("allow_dir_listing_file");
    let secret = dir.join("id_rsa");
    std::fs::write(&secret, b"PRIVATE KEY").unwrap();

    let outcome = allow_dir_listing(app.handle().clone(), secret.to_string_lossy().into_owned());

    assert_eq!(outcome, Ok(false), "a file is not a folder, and that is not an authorization failure");
    assert!(
      !app.fs_scope().is_allowed(&secret),
      "the file must not be readable by the webview afterwards"
    );
    std::fs::remove_dir_all(&dir).ok();
  }

  /// 路徑根本不存在也走同一個出口：Ok(false)，一次都沒放行。
  #[test]
  fn allow_dir_listing_refuses_a_missing_path_without_allowing_it() {
    let app = mock_app();
    let missing = std::env::temp_dir().join(format!("allow_dir_listing_missing_{}", std::process::id()));
    std::fs::remove_dir_all(&missing).ok();

    let outcome = allow_dir_listing(app.handle().clone(), missing.to_string_lossy().into_owned());

    assert_eq!(outcome, Ok(false));
    assert!(!app.fs_scope().is_allowed(&missing));
  }

  /// 真的資料夾才放行，而且放行的只有這一個路徑本身：底下的檔案不跟著進 scope
  /// （遞迴放行是 allow_path 的事，驗證階段不該先給）。
  #[test]
  fn allow_dir_listing_allows_the_folder_itself_but_not_its_contents() {
    let app = mock_app();
    let dir = temp_dir_named("allow_dir_listing_dir");
    let inside = dir.join("notes.txt");
    std::fs::write(&inside, b"x").unwrap();

    let outcome = allow_dir_listing(app.handle().clone(), dir.to_string_lossy().into_owned());

    assert_eq!(outcome, Ok(true));
    assert!(app.fs_scope().is_allowed(&dir), "the folder itself must be listable");
    assert!(
      !app.fs_scope().is_allowed(&inside),
      "listing a folder must not hand out its files"
    );
    std::fs::remove_dir_all(&dir).ok();
  }

  /// 基準路徑先自己 canonicalize 過一次再往下建：macOS 的 `$TMPDIR` 本身就在
  /// `/private` 底下的 symlink 後面，不先解開的話「原樣回傳」那一條會拿解開後的
  /// 結果去比對沒解開的字串，測到的不是這個指令的行為。
  fn canonical_temp_base(name: &str) -> std::path::PathBuf {
    std::fs::canonicalize(temp_dir_named(name)).unwrap()
  }

  #[test]
  fn canonical_path_resolves_a_symlinked_directory_to_the_real_one() {
    let base = canonical_temp_base("canonical_path_symlink");
    let real = base.join("real");
    std::fs::create_dir_all(&real).unwrap();
    let link = base.join("link");
    std::os::unix::fs::symlink(&real, &link).unwrap();

    let resolved = block_on(canonical_path(link.to_string_lossy().into_owned())).unwrap();

    assert_eq!(resolved, real.to_string_lossy());
    assert_ne!(resolved, link.to_string_lossy(), "the symlink must not come back as-is");
    std::fs::remove_dir_all(&base).ok();
  }

  #[test]
  fn canonical_path_returns_a_plain_directory_at_the_same_location() {
    let base = canonical_temp_base("canonical_path_plain");

    let resolved = block_on(canonical_path(base.to_string_lossy().into_owned())).unwrap();

    assert_eq!(resolved, base.to_string_lossy());
    std::fs::remove_dir_all(&base).ok();
  }

  #[test]
  fn canonical_path_reports_a_missing_path_as_an_error() {
    let missing = std::env::temp_dir().join(format!("canonical_path_missing_{}", std::process::id()));
    std::fs::remove_dir_all(&missing).ok();

    let Err(error) = block_on(canonical_path(missing.to_string_lossy().into_owned())) else {
      panic!("expected an error for a path that does not exist")
    };

    assert!(
      error.contains(&*missing.to_string_lossy()),
      "the error must name the path that could not be resolved: {error}"
    );
  }

  #[test]
  fn personal_rules_are_read_for_each_tool_and_missing_ones_are_not_an_error() {
    let home = temp_dir_named("personal_rules");
    assert_eq!(read_rules_in(&home, "claude"), Ok(None));

    std::fs::create_dir_all(home.join(".claude")).unwrap();
    std::fs::write(home.join(".claude/CLAUDE.md"), "# 規則\n").unwrap();
    std::fs::create_dir_all(home.join(".codex")).unwrap();
    assert_eq!(read_rules_in(&home, "claude"), Ok(Some("# 規則\n".into())));
    assert_eq!(read_rules_in(&home, "codex"), Ok(None));

    std::fs::write(home.join(".codex/AGENTS.md"), "a").unwrap();
    assert_eq!(read_rules_in(&home, "codex"), Ok(Some("a".into())));
    std::fs::remove_dir_all(&home).ok();
  }

  #[test]
  fn personal_rules_refuse_anything_but_a_known_tool() {
    let home = temp_dir_named("personal_rules_refused");
    std::fs::create_dir_all(home.join(".claude")).unwrap();
    std::fs::write(home.join(".claude/settings.json"), "TOKEN").unwrap();
    let absolute = home.join(".claude/settings.json").to_string_lossy().into_owned();

    for tool in ["settings.json", ".claude/settings.json", "~/.claude/settings.json", "claude/../settings.json", "Claude", "", &absolute] {
      let error = read_rules_in(&home, tool).unwrap_err();
      assert!(error.contains("unknown AI tool"), "{tool}: {error}");
    }
    std::fs::remove_dir_all(&home).ok();
  }

  #[test]
  fn personal_rules_that_cannot_be_read_are_reported() {
    let home = temp_dir_named("personal_rules_unreadable");
    std::fs::create_dir_all(home.join(".codex/AGENTS.md")).unwrap();
    let error = read_rules_in(&home, "codex").unwrap_err();
    assert!(error.contains("AGENTS.md"), "{error}");
    std::fs::remove_dir_all(&home).ok();
  }

  #[test]
  fn path_kind_reports_a_directory() {
    let dir = temp_dir_named("path_kind_dir");
    assert_eq!(path_kind(&dir.to_string_lossy()), PathKind::Directory);
    std::fs::remove_dir_all(&dir).ok();
  }

  #[test]
  fn path_kind_reports_a_file_as_not_a_directory() {
    let dir = temp_dir_named("path_kind_file");
    let file = dir.join("config.json");
    std::fs::write(&file, b"{}").unwrap();
    assert_eq!(path_kind(&file.to_string_lossy()), PathKind::NotDirectory);
    std::fs::remove_dir_all(&dir).ok();
  }

  #[test]
  fn path_kind_reports_a_missing_path() {
    let missing = std::env::temp_dir().join(format!("path_kind_missing_{}", std::process::id()));
    std::fs::remove_dir_all(&missing).ok();
    assert_eq!(path_kind(&missing.to_string_lossy()), PathKind::Missing);
  }

  /// `std::fs::metadata` 跟隨 symlink：指向資料夾的 symlink 要被判為資料夾，
  /// 而不是「不是資料夾」。
  #[test]
  fn path_kind_follows_a_symlink_to_a_directory() {
    let base = canonical_temp_base("path_kind_symlink");
    let real = base.join("real");
    std::fs::create_dir_all(&real).unwrap();
    let link = base.join("link");
    std::os::unix::fs::symlink(&real, &link).unwrap();

    assert_eq!(path_kind(&link.to_string_lossy()), PathKind::Directory);
    std::fs::remove_dir_all(&base).ok();
  }

  #[test]
  fn file_manager_action_opens_a_directory() {
    let dir = canonical_temp_base("file_manager_action_dir");
    assert_eq!(
      file_manager_action(&dir.to_string_lossy()),
      FileManagerAction::Open(dir.clone())
    );
    std::fs::remove_dir_all(&dir).ok();
  }

  #[test]
  fn file_manager_action_reveals_a_file() {
    let dir = temp_dir_named("file_manager_action_file");
    let file = dir.join("config.json");
    std::fs::write(&file, b"{}").unwrap();
    assert_eq!(file_manager_action(&file.to_string_lossy()), FileManagerAction::Reveal);
    std::fs::remove_dir_all(&dir).ok();
  }

  #[test]
  fn file_manager_action_reports_a_missing_path() {
    let missing = std::env::temp_dir().join(format!("file_manager_action_missing_{}", std::process::id()));
    std::fs::remove_dir_all(&missing).ok();
    assert_eq!(file_manager_action(&missing.to_string_lossy()), FileManagerAction::NotFound);
  }

  #[test]
  fn file_manager_action_reveals_an_application_bundle() {
    let base = canonical_temp_base("file_manager_action_bundle");
    let bundle = base.join("Probe.app");
    std::fs::create_dir_all(&bundle).unwrap();

    assert_eq!(file_manager_action(&bundle.to_string_lossy()), FileManagerAction::Reveal);
    std::fs::remove_dir_all(&base).ok();
  }

  #[test]
  fn file_manager_action_reveals_an_application_bundle_named_in_upper_case() {
    let base = canonical_temp_base("file_manager_action_bundle_upper");
    let bundle = base.join("Upper.APP");
    std::fs::create_dir_all(&bundle).unwrap();

    assert_eq!(file_manager_action(&bundle.to_string_lossy()), FileManagerAction::Reveal);
    std::fs::remove_dir_all(&base).ok();
  }

  #[test]
  fn file_manager_action_reveals_a_symlink_to_an_application_bundle() {
    let base = canonical_temp_base("file_manager_action_bundle_symlink");
    let bundle = base.join("Linked.app");
    std::fs::create_dir_all(&bundle).unwrap();
    let link = base.join("link-to-bundle");
    std::os::unix::fs::symlink(&bundle, &link).unwrap();

    assert_eq!(file_manager_action(&link.to_string_lossy()), FileManagerAction::Reveal);
    std::fs::remove_dir_all(&base).ok();
  }

  /// 帶出來的必須是解過 symlink 的目標路徑，不是呼叫端交進來的那個 symlink：
  /// 判定與開啟共用同一次解析的答案，中間就沒有空隙可以把路徑換成指向 `.app`
  /// 的 symlink。把實作改回「交原始路徑給 open」時這一條會紅。
  #[test]
  fn file_manager_action_opens_a_symlink_to_a_directory() {
    let base = canonical_temp_base("file_manager_action_symlink");
    let real = base.join("real");
    std::fs::create_dir_all(&real).unwrap();
    let link = base.join("link");
    std::os::unix::fs::symlink(&real, &link).unwrap();

    assert_eq!(
      file_manager_action(&link.to_string_lossy()),
      FileManagerAction::Open(real.clone()),
      "開啟拿到的必須是解過 symlink 的目標，不是原始路徑 {}",
      link.display()
    );
    std::fs::remove_dir_all(&base).ok();
  }

  /// 反過來的那一種：symlink 自己叫 `FakeLink.app`，指向的卻是普通資料夾。本機
  /// 實測 macOS 對它報 `public.folder`、`open` 不啟動任何東西，正確行為是直接開
  /// 起來。判定只能看解過 symlink 之後的路徑——改成「原始路徑或解析後路徑任一
  /// 以 `.app` 結尾就選取」時，這一條會紅。
  #[test]
  fn file_manager_action_opens_a_symlink_named_like_an_application_bundle() {
    let base = canonical_temp_base("file_manager_action_fake_bundle_symlink");
    let real = base.join("plain-folder");
    std::fs::create_dir_all(&real).unwrap();
    let link = base.join("FakeLink.app");
    std::os::unix::fs::symlink(&real, &link).unwrap();

    assert_eq!(
      file_manager_action(&link.to_string_lossy()),
      FileManagerAction::Open(real.clone()),
      "指向普通資料夾的 symlink 就算自己叫 .app 也要開起來"
    );
    std::fs::remove_dir_all(&base).ok();
  }

  #[test]
  fn host_platform_reports_the_actual_compile_target() {
    let reported = host_platform();
    assert_eq!(reported, std::env::consts::OS);
    assert!(
      ["macos", "windows", "linux"].contains(&reported),
      "unexpected platform string: {reported}"
    );
  }

  /// `generate_context!` 讀的是實際出貨的 `tauri.conf.json` 與 `capabilities/`；
  /// `test = true` 讓它不嵌入 Info.plist，才能與 `run()` 那一次並存。
  fn shipped_app() -> tauri::App<tauri::test::MockRuntime> {
    tauri::test::mock_builder()
      .plugin(tauri_plugin_updater::Builder::new().build())
      .build(tauri::generate_context!(test = true))
      .expect("the updater plugin must accept the shipped config")
  }

  #[test]
  fn shipped_config_points_the_updater_at_the_public_release_and_leaves_artifacts_off() {
    let app = shipped_app();
    let config: tauri_plugin_updater::Config =
      serde_json::from_value(app.config().plugins.0["updater"].clone()).unwrap();

    let endpoints: Vec<&str> = config.endpoints.iter().map(|url| url.as_str()).collect();
    assert_eq!(
      endpoints,
      ["https://github.com/jay123578951/specrun-app/releases/latest/download/latest.json"]
    );
    assert!(!config.pubkey.is_empty());
    assert!(config.require_signed_version);
    // generate_context! 嵌入的設定不帶打包欄位，問它永遠是預設值，只能解析檔案
    let written: tauri::utils::config::Config =
      serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
    assert!(matches!(
      written.bundle.create_updater_artifacts,
      tauri::utils::config::Updater::Bool(false)
    ));
  }

  #[test]
  fn main_window_may_check_and_download_and_install_but_not_run_the_two_steps_apart() {
    let app = shipped_app();
    let window = tauri::WebviewWindowBuilder::new(&app, "main", Default::default())
      .build()
      .unwrap();
    let refusal = |command: &str| {
      tauri::test::get_ipc_response(
        &window,
        tauri::webview::InvokeRequest {
          cmd: format!("plugin:updater|{command}"),
          callback: tauri::ipc::CallbackFn(0),
          error: tauri::ipc::CallbackFn(1),
          url: app.config().build.dev_url.clone().unwrap(),
          body: tauri::ipc::InvokeBody::Json(serde_json::json!({ "timeout": "not a number" })),
          headers: Default::default(),
          invoke_key: tauri::test::INVOKE_KEY.to_string(),
        },
      )
      .map(|_| ())
      .expect_err("none of these calls carries usable arguments")
      .to_string()
    };

    for command in ["check", "download_and_install"] {
      let message = refusal(command);
      assert!(message.contains("invalid args"), "{command}: {message}");
    }
    for command in ["download", "install"] {
      let message = refusal(command);
      assert!(message.contains("not allowed"), "{command}: {message}");
    }
  }
}

