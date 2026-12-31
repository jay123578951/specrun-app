import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

const SCRIPT = readFileSync(join(import.meta.dirname, '../install.sh'), 'utf8')
const ARCHIVE_URL = 'https://github.com/jay123578951/specrun-app/releases/latest/download/Specrun.app.tar.gz'
const OPENSPEC_COMMAND = 'npm install -g --engine-strict @fission-ai/openspec@latest'

const REAL_TOOLS = ['/bin/sh', '/usr/bin/tar', '/bin/mv', '/bin/rm', '/usr/bin/sed']

const FAKES = {
  // macOS 的 mktemp -d 沒給樣板時不看 TMPDIR，補上樣板才檢查得到暫存資料夾有沒有清掉
  mktemp: `[ "$*" = -d ] && exec /usr/bin/mktemp -d "$TMPDIR/tmp.XXXXXX"
exec /usr/bin/mktemp "$@"`,
  sysctl: `[ "$*" = '-n hw.optional.arm64' ] && [ -z "$FAKE_INTEL" ] || exit 1
echo 1`,
  uname: `echo x86_64`,
  defaults: `[ "$*" = 'read -g AppleLanguages' ] && [ -n "$FAKE_LANGUAGES" ] || exit 1
printf '(\\n'
for language in $FAKE_LANGUAGES; do printf '    "%s",\\n' "$language"; done
printf ')\\n'`,
  curl: `echo "curl $*" >> "$LOG"
while [ "$1" != -o ]; do shift; done
/bin/cp "$FIXTURE" "$2"
exit "\${FAKE_CURL_EXIT:-0}"`,
  pgrep: `[ "$*" = '-x specrun' ] && [ -n "$FAKE_RUNNING" ]`,
  open: `echo "open $*" >> "$LOG"`,
  osascript: `echo osascript >> "$LOG"
[ -n "$FAKE_PASSWORD_CANCEL" ] && { echo 'execution error: User canceled. (-128)' >&2; exit 1; }
while [ "$1" = -e ]; do shift 2; done
script=$1; shift
/bin/chmod u+w "$2"
exec /bin/sh -c "$script" sh "$@"`,
}

const FAKE_NPM = `echo "npm $*" >> "$LOG"
/bin/cat > /dev/null
[ -n "$FAKE_NPM_FAIL" ] && { echo 'npm error code EBADENGINE' >&2; exit 1; }
printf '#!/bin/sh\\nexit %s\\n' "\${FAKE_OPENSPEC_EXIT:-0}" > "$BIN/openspec"
/bin/chmod +x "$BIN/openspec"`

let fakes: string
let root: string
let bin: string
let apps: string

function writeExecutable(path: string, body: string): void {
  rmSync(path, { force: true })
  writeFileSync(path, `#!/bin/sh\n${body}\n`, { mode: 0o755 })
}

function makeApp(path: string, version: string, identifier = 'dev.specrun.app'): void {
  mkdirSync(join(path, 'Contents'), { recursive: true })
  writeFileSync(join(path, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>${identifier}</string></dict></plist>`)
  writeFileSync(join(path, 'Contents/version'), version)
}

function makeArchive(name = 'Specrun.app', identifier?: string): string {
  const source = mkdtempSync(join(root, 'source-'))
  makeApp(join(source, name), '新版', identifier)
  const archive = join(source, 'app.tar.gz')
  execFileSync('/usr/bin/tar', ['-czf', archive, '-C', source, name])
  return archive
}

function install(env: Record<string, string> = {}, script = SCRIPT) {
  const logPath = join(root, 'log')
  writeFileSync(logPath, '')
  const result = spawnSync('/bin/sh', [], {
    input: script,
    encoding: 'utf8',
    env: {
      PATH: bin,
      BIN: bin,
      LOG: logPath,
      TMPDIR: join(root, 'tmp'),
      // 終端機的語系是 UTF-8 時，/bin/sh 會把緊接在變數後面的中文當成變數名稱的一部分
      LANG: 'zh_TW.UTF-8',
      SPECRUN_APPLICATIONS_DIR: apps,
      FIXTURE: join(root, 'fixture.tar.gz'),
      FAKE_LANGUAGES: 'zh-Hant-TW en-TW',
      ...env,
    },
  })
  return {
    status: result.status,
    output: `${result.stdout}${result.stderr}`,
    log: readFileSync(logPath, 'utf8').split('\n').filter(Boolean),
  }
}

function useArchive(path: string): void {
  execFileSync('/bin/cp', [path, join(root, 'fixture.tar.gz')])
}

function installedVersion(name = 'Specrun.app'): string {
  return readFileSync(join(apps, name, 'Contents/version'), 'utf8')
}

function breakMv(body: string): void {
  writeExecutable(join(bin, 'mv'), `${body}\nexec /bin/mv "$@"`)
}

function setUp(): void {
  root = mkdtempSync(join(tmpdir(), 'install-'))
  bin = join(root, 'bin')
  apps = join(root, 'Applications')
  for (const dir of [bin, apps, join(root, 'tmp')])
    mkdirSync(dir)
  for (const tool of REAL_TOOLS)
    symlinkSync(tool, join(bin, tool.slice(tool.lastIndexOf('/') + 1)))
  for (const name of [...Object.keys(FAKES), 'openspec'])
    symlinkSync(join(fakes, name), join(bin, name))
  useArchive(makeArchive())
}

function cleanUp(): void {
  execFileSync('/bin/chmod', ['-R', 'u+w', root])
  rmSync(root, { recursive: true, force: true })
}

// macOS 第一次執行新寫出來的執行檔會先做安全檢查（數百毫秒），同一個檔案之後執行（含經由 symlink）不再檢查
beforeAll(() => {
  fakes = mkdtempSync(join(tmpdir(), 'install-fakes-'))
  for (const [name, body] of Object.entries({ ...FAKES, openspec: 'exit 0' }))
    writeExecutable(join(fakes, name), body)
})

beforeEach(setUp)

afterEach(cleanUp)

afterAll(() => rmSync(fakes, { recursive: true, force: true }))

describe('安裝 specrun', () => {
  it('全新安裝：下載最新版、放進應用程式、打開，不詢問密碼', () => {
    const { status, log } = install()

    expect(status).toBe(0)
    expect(installedVersion()).toBe('新版')
    expect(readdirSync(apps)).toEqual(['Specrun.app'])
    expect(log).toEqual([expect.stringContaining(ARCHIVE_URL), `open ${apps}/Specrun.app`])
    expect(readdirSync(join(root, 'tmp'))).toEqual([])
  })

  it.each(['Specrun.app', 'specrun.app'])('取代舊版 %s，只留一份', (oldName) => {
    makeApp(join(apps, oldName), '舊版')

    expect(install().status).toBe(0)
    expect(readdirSync(apps)).toEqual(['Specrun.app'])
    expect(installedVersion()).toBe('新版')
  })

  it('下載內容裡的 App 是小寫檔名（0.8.0）也能安裝', () => {
    useArchive(makeArchive('specrun.app'))

    expect(install().status).toBe(0)
    expect(readdirSync(apps)).toEqual(['Specrun.app'])
  })

  it('遇到 Intel Mac 時說明原因並停止，沒有下載', () => {
    const { status, output, log } = install({ FAKE_INTEL: '1' })

    expect(status).not.toBe(0)
    expect(output).toContain('只支援 Apple 晶片的 Mac')
    expect(log).toEqual([])
    expect(readdirSync(apps)).toEqual([])
  })

  it('下載失敗時保留舊版', () => {
    makeApp(join(apps, 'Specrun.app'), '舊版')

    const { status, output, log } = install({ FAKE_CURL_EXIT: '56' })

    expect(status).not.toBe(0)
    expect(output).toContain('下載失敗')
    expect(installedVersion()).toBe('舊版')
    expect(log).toHaveLength(1)
    expect(readdirSync(join(root, 'tmp'))).toEqual([])
  })

  it.each([
    ['不是壓縮檔', () => writeFileSync(join(root, 'fixture.tar.gz'), '<html>Not Found</html>')],
    ['是別的 App', () => useArchive(makeArchive('Specrun.app', 'com.example.other'))],
    ['裡面沒有 Specrun.app', () => useArchive(makeArchive('Other.app'))],
  ])('內容不是 specrun（%s）時不安裝', (_, prepare) => {
    makeApp(join(apps, 'Specrun.app'), '舊版')
    prepare()

    const { status, output } = install()

    expect(status).not.toBe(0)
    expect(output).toContain('下載到的內容不是 Specrun')
    expect(installedVersion()).toBe('舊版')
    expect(readdirSync(apps)).toEqual(['Specrun.app'])
  })

  it('新版放不進正式位置時舊版歸位', () => {
    makeApp(join(apps, 'Specrun.app'), '舊版')
    breakMv(`case $1 in */new.app) echo 'mv: 模擬失敗' >&2; exit 1 ;; esac`)

    const { status, output, log } = install()

    expect(status).not.toBe(0)
    expect(output).toContain('安裝失敗')
    expect(output).toContain('模擬失敗')
    expect(installedVersion()).toBe('舊版')
    expect(readdirSync(apps)).toEqual(['Specrun.app'])
    expect(log).toHaveLength(1)
  })

  it('舊版移開後被中斷，舊版歸位', () => {
    makeApp(join(apps, 'Specrun.app'), '舊版')
    breakMv(`case $2 in */previous.app) /bin/mv "$@"; kill -TERM $PPID; exit 0 ;; esac`)

    expect(install().status).not.toBe(0)
    expect(installedVersion()).toBe('舊版')
    expect(readdirSync(apps)).toEqual(['Specrun.app'])
  })

  it('舊版搬不回去時留著它，並說出位置', () => {
    makeApp(join(apps, 'Specrun.app'), '舊版')
    breakMv(`case $1 in */new.app | */previous.app) exit 1 ;; esac`)

    const { status, output } = install()

    expect(status).not.toBe(0)
    const [staging] = readdirSync(apps)
    expect(installedVersion(`${staging}/previous.app`)).toBe('舊版')
    expect(output).toContain(`${apps}/${staging}/previous.app`)
    expect(output).not.toContain('沒有變動')
  })

  it('新版放好、舊版刪不掉時仍算安裝成功，照常打開 App', () => {
    const locked = join(apps, 'Specrun.app/Contents/locked')
    makeApp(join(apps, 'Specrun.app'), '舊版')
    mkdirSync(locked)
    writeFileSync(join(locked, 'file'), '')
    chmodSync(locked, 0o555)

    const { status, output, log } = install()

    expect(status).toBe(0)
    expect(installedVersion()).toBe('新版')
    expect(output).toContain('Specrun 安裝好了')
    expect(log.at(-1)).toBe(`open ${apps}/Specrun.app`)
    expect(readdirSync(apps)).toHaveLength(2)
  })

  it('不能寫入應用程式時由系統詢問密碼，之後裝得起來', () => {
    makeApp(join(apps, 'Specrun.app'), '舊版')
    chmodSync(apps, 0o555)

    const { status, log } = install()

    expect(status).toBe(0)
    expect(log).toContain('osascript')
    expect(installedVersion()).toBe('新版')
    expect(readdirSync(apps)).toEqual(['Specrun.app'])
  })

  it('取消輸入密碼視為安裝失敗', () => {
    makeApp(join(apps, 'Specrun.app'), '舊版')
    chmodSync(apps, 0o555)

    const { status, output } = install({ FAKE_PASSWORD_CANCEL: '1' })

    expect(status).not.toBe(0)
    expect(output).toContain('安裝失敗')
    expect(installedVersion()).toBe('舊版')
  })

  it('目前的帳號動不了原本那一份 App 時詢問密碼', () => {
    makeApp(join(apps, 'Specrun.app'), '舊版')
    chmodSync(join(apps, 'Specrun.app'), 0o555)
    writeExecutable(join(bin, 'osascript'), `echo osascript >> "$LOG"
/bin/chmod u+w "$SPECRUN_APPLICATIONS_DIR/Specrun.app"
while [ "$1" = -e ]; do shift 2; done
script=$1; shift
exec /bin/sh -c "$script" sh "$@"`)

    const { status, log } = install()

    expect(status).toBe(0)
    expect(log).toContain('osascript')
    expect(installedVersion()).toBe('新版')
    expect(readdirSync(apps)).toEqual(['Specrun.app'])
  })

  it('交給系統的指令遇到空格、引號、中文的路徑仍裝得起來', () => {
    writeExecutable(join(bin, 'osascript'), `echo osascript >> "$LOG"
found=
count=$#
while [ "$count" -gt 0 ]; do
  argument=$1; shift; count=$((count - 1))
  if [ "$argument" = 'do shell script shellCommand with administrator privileges' ]; then
    argument='do shell script shellCommand'; found=1
  fi
  set -- "$@" "$argument"
done
[ -n "$found" ] || exit 97
/bin/chmod u+w "$SPECRUN_APPLICATIONS_DIR"
exec /usr/bin/osascript "$@"`)
    apps = join(root, `我的 App's "資料夾" $HOME`)
    mkdirSync(apps)
    makeApp(join(apps, 'Specrun.app'), '舊版')
    chmodSync(apps, 0o555)

    const { status, output, log } = install()

    expect(output).not.toContain('execution error')
    expect(status).toBe(0)
    expect(log).toContain('osascript')
    expect(installedVersion()).toBe('新版')
    expect(readdirSync(apps)).toEqual(['Specrun.app'])
  })

  it('下載途中被中斷時清掉暫存檔，舊版不動', () => {
    makeApp(join(apps, 'Specrun.app'), '舊版')
    writeExecutable(join(bin, 'curl'), `while [ "$1" != -o ]; do shift; done
echo half > "$2"
kill -INT $PPID
exit 0`)

    expect(install().status).not.toBe(0)
    expect(installedVersion()).toBe('舊版')
    expect(readdirSync(apps)).toEqual(['Specrun.app'])
    expect(readdirSync(join(root, 'tmp'))).toEqual([])
  })

  const lastLine = SCRIPT.lastIndexOf('\nmain </dev/null') + 1
  const cuts = [...SCRIPT.slice(0, lastLine).matchAll(/\n/g)].flatMap((m, i, all) => {
    const previous = i === 0 ? 0 : all[i - 1].index + 1
    return [m.index + 1, Math.floor((previous + m.index) / 2)]
  })
  cuts.push(lastLine + 3)
  const groups = Array.from({ length: 8 }, (_, group) => cuts.filter((_, i) => i % 8 === group))

  it.each(groups.map((group, i) => [i + 1, group] as const))('程式只下載一半時沒有任何變動（第 %i 組）', (_, group) => {
    makeApp(join(apps, 'Specrun.app'), '舊版')
    expect(lastLine).toBeGreaterThan(0)

    for (const cut of group) {
      const { log } = install({}, SCRIPT.slice(0, cut))
      expect(log, `切在第 ${cut} 個字`).toEqual([])
      expect(installedVersion()).toBe('舊版')
      expect(readdirSync(apps)).toEqual(['Specrun.app'])
    }
  })
})

describe('安裝 OpenSpec 與打開 App', () => {
  const withoutOpenspec = () => rmSync(join(bin, 'openspec'))
  const withNpm = () => writeExecutable(join(bin, 'npm'), FAKE_NPM)

  it('已有 OpenSpec 時沒有呼叫 npm', () => {
    withNpm()

    const { status, log } = install()

    expect(status).toBe(0)
    expect(log.filter(line => line.startsWith('npm'))).toEqual([])
  })

  it('沒有時會安裝，裝完才打開 App', () => {
    withoutOpenspec()
    withNpm()

    const { status, output, log } = install()

    expect(status).toBe(0)
    expect(output).toContain('正在安裝 OpenSpec')
    expect(output).toContain('OpenSpec 安裝好了')
    expect(log.slice(1)).toEqual([OPENSPEC_COMMAND, `open ${apps}/Specrun.app`])
  })

  it.each([
    ['沒有 npm', {}, false, '請先安裝 Node'],
    ['npm 失敗', { FAKE_NPM_FAIL: '1' }, true, 'EBADENGINE'],
    ['裝完仍跑不起來', { FAKE_OPENSPEC_EXIT: '1' }, true, '仍然無法執行'],
  ])('%s：以成功結束、照常打開 App、列出之後要執行的指令', (_, env, hasNpm, reason) => {
    withoutOpenspec()
    if (hasNpm)
      withNpm()

    const { status, output, log } = install(env)

    expect(status).toBe(0)
    expect(output).toContain(reason)
    expect(output).toContain(`  ${OPENSPEC_COMMAND}`)
    expect(log.at(-1)).toBe(`open ${apps}/Specrun.app`)
  })

  it('安裝資料夾需要密碼時，OpenSpec 仍用目前的帳號安裝', () => {
    withoutOpenspec()
    withNpm()
    chmodSync(apps, 0o555)

    const { status, log } = install()

    expect(status).toBe(0)
    expect(log.slice(1)).toEqual(['osascript', OPENSPEC_COMMAND, `open ${apps}/Specrun.app`])
  })

  it('開著 App 時不打開也不關閉，提醒重開', () => {
    makeApp(join(apps, 'Specrun.app'), '舊版')

    const { status, output, log } = install({ FAKE_RUNNING: '1' })

    expect(status).toBe(0)
    expect(output).toContain('請關掉再重新打開')
    expect(installedVersion()).toBe('新版')
    expect(output).not.toContain('not found')
    expect(log.filter(line => !line.startsWith('curl'))).toEqual([])
  })

  it('打不開時說明要自己打開，安裝仍算成功', () => {
    writeExecutable(join(bin, 'open'), 'exit 1')

    const { status, output } = install()

    expect(status).toBe(0)
    expect(output).toContain('沒辦法自動打開')
    expect(existsSync(join(apps, 'Specrun.app'))).toBe(true)
  })
})

describe('顯示的語言', () => {
  it.each(['zh-Hant-TW', 'zh-Hans-CN', 'yue-Hant-HK'])('%s 顯示繁體中文', (language) => {
    const { output } = install({ FAKE_LANGUAGES: language })

    expect(output).toContain('正在下載最新版的 Specrun')
    expect(output).not.toContain('Downloading')
  })

  it.each([
    ['英文', 'en-US'],
    ['日文在前、中文在後', 'ja-JP zh-Hant-TW'],
    ['讀不到設定', ''],
  ])('%s 顯示英文', (_, languages) => {
    const { output } = install({ FAKE_LANGUAGES: languages })

    expect(output).toContain('Downloading the latest Specrun')
    expect(output).toContain('Specrun is installed.')
    expect(output).not.toMatch(/\p{Script=Han}/u)
  })
})

describe('每一句進度、錯誤與提醒都有兩種語言', () => {
  const old = () => makeApp(join(apps, 'Specrun.app'), '舊版')
  const noOpenspec = () => rmSync(join(bin, 'openspec'))
  const npm = () => writeExecutable(join(bin, 'npm'), FAKE_NPM)
  const cases: [string, Record<string, string>, () => void, RegExp?][] = [
    ['安裝成功', {}, () => {}],
    ['Intel Mac', { FAKE_INTEL: '1' }, () => {}],
    ['下載失敗', { FAKE_CURL_EXIT: '56' }, () => {}],
    ['無法建立暫存資料夾', {}, () => writeExecutable(join(bin, 'mktemp'), 'exit 1')],
    ['內容不是 specrun', {}, () => useArchive(makeArchive('Other.app'))],
    ['放不進正式位置', {}, () => breakMv(`case $1 in */new.app) exit 1 ;; esac`)],
    ['舊版搬不回去', {}, () => {
      old()
      breakMv(`case $1 in */new.app | */previous.app) exit 1 ;; esac`)
    }, /unchanged|沒有變動/],
    ['需要密碼', {}, () => chmodSync(apps, 0o555)],
    ['安裝 OpenSpec 成功', {}, () => {
      noOpenspec()
      npm()
    }],
    ['沒有 npm', {}, noOpenspec],
    ['npm 失敗', { FAKE_NPM_FAIL: '1' }, () => {
      noOpenspec()
      npm()
    }],
    ['OpenSpec 跑不起來', { FAKE_OPENSPEC_EXIT: '1' }, () => {
      noOpenspec()
      npm()
    }],
    ['App 開著', { FAKE_RUNNING: '1' }, () => {}],
    ['打不開', {}, () => writeExecutable(join(bin, 'open'), 'exit 1')],
  ]

  const sentences = (output: string) => output.split('\n')
    .filter(line => line && !line.startsWith('  npm install') && !line.startsWith('npm error'))

  it.each(cases)('%s', (_, env, prepare, forbidden) => {
    prepare()
    const english = sentences(install({ ...env, FAKE_LANGUAGES: 'en-US' }).output)

    cleanUp()
    setUp()
    prepare()
    const chinese = sentences(install(env).output)

    expect(english.length).toBeGreaterThan(0)
    expect(chinese).toHaveLength(english.length)
    for (const line of english)
      expect(line).not.toMatch(/\p{Script=Han}/u)
    for (const line of chinese)
      expect(line).toMatch(/\p{Script=Han}/u)
    for (const line of [...english, ...chinese]) {
      expect(line).not.toMatch(/(?<![./-])\bspecrun\b(?![/-]|\.\w)/)
      if (forbidden)
        expect(line).not.toMatch(forbidden)
    }
  })
})
