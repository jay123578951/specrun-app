import type { GitHubRelease, ReleaseAsset, ReleaseFacts } from './release.ts'
import { Buffer } from 'node:buffer'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildLatestJson,
  confirmPublished,
  draftTitle,
  findDraftProblems,
  findProblems,
  isSignedBy,
  parseReleaseArgs,
  readCargoLockVersion,
  readCargoTomlVersion,
  repoFromEndpoint,
} from './release.ts'

const { productName } = JSON.parse(readFileSync(join(import.meta.dirname, '../src-tauri/tauri.conf.json'), 'utf8')) as { productName: string }
const REPO = 'someone/some-app'
const ENDPOINT = `https://github.com/${REPO}/releases/latest/download/latest.json`
const PASSWORD = 'fake-password-for-test'
const KEY_CONTENT = 'fake-private-key-content'

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const KEY_ID = Buffer.from('12345678')

function minisignBox(payload: Buffer): string {
  return Buffer.from(`untrusted comment: test\n${payload.toString('base64')}\n`).toString('base64')
}

const PUBKEY = minisignBox(Buffer.concat([
  Buffer.from('Ed'),
  KEY_ID,
  Buffer.from(publicKey.export({ format: 'jwk' }).x!, 'base64url'),
]))

function signArchive(content: string): string {
  const digest = createHash('blake2b512').update(content).digest()
  return minisignBox(Buffer.concat([Buffer.from('ED'), KEY_ID, sign(null, digest, privateKey)]))
}

function release(overrides: Partial<GitHubRelease>): GitHubRelease {
  return { id: 1, tag_name: 'v0.8.0', name: 'v0.8.0', draft: false, assets: [], ...overrides }
}

function facts(overrides: Partial<ReleaseFacts> = {}): ReleaseFacts {
  return {
    versions: { 'package.json': '0.8.0', 'src-tauri/Cargo.toml': '0.8.0' },
    notes: '這版改了什麼',
    keyFound: true,
    passwordFound: true,
    publish: { uncommitted: [], onMain: true, releases: [release({ tag_name: 'v0.7.1' })] },
    ...overrides,
  }
}

const okPublish = { uncommitted: [], onMain: true, releases: [] }

describe('parseReleaseArgs', () => {
  it('讀出更新說明與只打包的選項', () => {
    expect(parseReleaseArgs(['/tmp/notes.md'])).toEqual({ notesPath: '/tmp/notes.md', packageOnly: false })
    expect(parseReleaseArgs(['--package-only', '/tmp/notes.md'])).toEqual({ notesPath: '/tmp/notes.md', packageOnly: true })
  })

  it.each([[[]], [['a.md', 'b.md']], [['--package-onyl', 'a.md']]])('%j 會中止並印出用法', (argv) => {
    expect(() => parseReleaseArgs(argv)).toThrow('用法：pnpm release')
  })
})

describe('讀版本號與發佈位置', () => {
  it('只讀 [package] 底下的 version，不誤讀相依套件的', () => {
    expect(readCargoTomlVersion('[package]\nname = "specrun"\n# 說明\nversion = "0.8.0"\n\n[dependencies]\nx = { version = "9" }\n')).toBe('0.8.0')
    expect(readCargoTomlVersion('[package]\nname = "specrun"\n\n[dependencies.x]\nversion = "9.9.9"\n')).toBeNull()
  })

  it('從 Cargo.lock 找出這個 App 自己的版本', () => {
    expect(readCargoLockVersion('[[package]]\nname = "serde"\nversion = "1.0.0"\n\n[[package]]\nname = "specrun"\nversion = "0.8.0"\n')).toBe('0.8.0')
  })

  it('發佈位置取自 App 的查詢網址，不是 GitHub 最新版的網址就中止', () => {
    expect(repoFromEndpoint(ENDPOINT)).toBe(REPO)
    expect(() => repoFromEndpoint('http://127.0.0.1:8000/latest.json')).toThrow('查詢網址')
  })
})

describe('findProblems', () => {
  it('都符合時沒有問題', () => {
    expect(findProblems(facts())).toEqual([])
  })

  it.each<[string, Partial<ReleaseFacts>, string[]]>([
    ['版本號不同', { versions: { 'package.json': '0.8.0', 'src-tauri/Cargo.toml': '0.7.1' } }, ['版本號不一致', 'package.json 是 0.8.0', 'src-tauri/Cargo.toml 是 0.7.1']],
    ['讀不到其中一處版本號', { versions: { 'package.json': '0.8.0', 'src-tauri/Cargo.toml': null } }, ['src-tauri/Cargo.toml 是 （讀不到）']],
    ['缺更新說明', { notes: null }, ['更新說明']],
    ['更新說明是空的', { notes: ' \n' }, ['更新說明']],
    ['缺金鑰', { keyFound: false }, ['specrun.key']],
    ['缺密碼', { passwordFound: false }, ['specrun-updater']],
    ['有未提交的修改', { publish: { ...okPublish, uncommitted: [' M src/App.vue'] } }, ['未提交', 'src/App.vue']],
    ['還沒推上 main', { publish: { ...okPublish, onMain: false } }, ['main']],
    ['gh 沒登入', { publish: { ...okPublish, releases: 'not-logged-in' } }, ['gh auth status']],
    ['該版本已發佈', { publish: { ...okPublish, releases: [release({})] } }, ['v0.8.0 已經發佈過']],
    ['有不是這個指令建立的草稿', { publish: { ...okPublish, releases: [release({ draft: true, name: '我寫到一半的' })] } }, ['我寫到一半的']],
  ])('%s', (_, overrides, expected) => {
    const problems = findProblems(facts(overrides))
    expect(problems).toHaveLength(1)
    for (const text of expected)
      expect(problems[0]).toContain(text)
  })

  it('上次沒做完留下的草稿不擋重跑', () => {
    const leftover = release({ draft: true, name: draftTitle('0.8.0') })
    expect(findProblems(facts({ publish: { ...okPublish, releases: [leftover] } }))).toEqual([])
  })

  it('多個問題一次列完', () => {
    expect(findProblems(facts({ notes: null, keyFound: false, publish: { ...okPublish, onMain: false } }))).toHaveLength(3)
  })

  it('只打包時仍檢查版本號、更新說明、金鑰與密碼', () => {
    expect(findProblems(facts({ publish: 'package-only' }))).toEqual([])
    expect(findProblems({
      versions: { a: '1.0.0', b: '1.0.1' },
      notes: null,
      keyFound: false,
      passwordFound: false,
      publish: 'package-only',
    })).toHaveLength(4)
  })
})

describe('buildLatestJson', () => {
  it('下載網址指向該版本，不用 latest', () => {
    expect(buildLatestJson({ version: '0.8.0', notes: '說明', signature: 'SIG', repo: REPO, archiveName: 'Specrun.app.tar.gz' })).toEqual({
      version: '0.8.0',
      notes: '說明',
      platforms: {
        'darwin-aarch64': {
          signature: 'SIG',
          url: 'https://github.com/someone/some-app/releases/download/v0.8.0/Specrun.app.tar.gz',
        },
      },
    })
  })
})

describe('isSignedBy', () => {
  it('只接受同一把金鑰對同一份內容的簽名', () => {
    const other = generateKeyPairSync('ed25519').publicKey.export({ format: 'jwk' }).x!
    const otherPubkey = minisignBox(Buffer.concat([Buffer.from('Ed'), KEY_ID, Buffer.from(other, 'base64url')]))
    expect(isSignedBy(PUBKEY, signArchive('內容'), Buffer.from('內容'))).toBe(true)
    expect(isSignedBy(PUBKEY, signArchive('內容'), Buffer.from('被換過'))).toBe(false)
    expect(isSignedBy(otherPubkey, signArchive('內容'), Buffer.from('內容'))).toBe(false)
    expect(isSignedBy(PUBKEY, '', Buffer.from('內容'))).toBe(false)
  })
})

describe('findDraftProblems', () => {
  const file = { name: 'a.dmg', size: 3, sha256: 'abc' }
  const asset = { name: 'a.dmg', size: 3, state: 'uploaded', digest: 'sha256:abc' }

  it.each([
    ['齊全', [asset], []],
    ['GitHub 沒給 digest 時只比大小', [{ ...asset, digest: null }], []],
    ['少一個檔', [], ['缺少 a.dmg']],
    ['還沒傳完', [{ ...asset, state: 'open' }], ['a.dmg 沒有傳完']],
    ['大小不同', [{ ...asset, size: 2 }], ['a.dmg 沒有傳完']],
    ['內容不同', [{ ...asset, digest: 'sha256:xyz' }], ['a.dmg 的內容和本機的不同']],
  ])('%s', (_, assets, expected) => {
    expect(findDraftProblems(assets, [file])).toEqual(expected)
  })
})

describe('confirmPublished', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('剛公開時讀到 404、舊版或斷線，會繼續讀到新版為止', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 404 }))
      .mockResolvedValueOnce(Response.json({ version: '0.7.1' }))
      .mockRejectedValueOnce(new Error('斷線'))
      .mockResolvedValueOnce(Response.json({ version: '0.8.0' }))
    vi.stubGlobal('fetch', fetchMock)
    await confirmPublished(ENDPOINT, '0.8.0', 10, 0)
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('一直讀到舊版時說明已經公開，並請人不要重跑', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ version: '0.7.1' })))
    await expect(confirmPublished(ENDPOINT, '0.8.0', 3, 0)).rejects.toThrow(/已經公開.*0\.7\.1.*不要重跑/)
  })
})

const FAKE_COMMON = `#!/usr/bin/env node
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const statePath = process.env.FAKE_STATE
const state = JSON.parse(fs.readFileSync(statePath, 'utf8'))
const save = () => fs.writeFileSync(statePath, JSON.stringify(state))
const args = process.argv.slice(2)
const command = path.basename(process.argv[1])
const signingEnv = Object.keys(process.env).filter(k => k.startsWith('TAURI_SIGNING_'))
const leaked = Object.values(process.env).some(v => v.includes(${JSON.stringify(PASSWORD)}))
state.calls.push({ command, args, signingEnv, leaked })
save()
const fail = message => { console.error(message); process.exit(1) }
`

const FAKE_SECURITY = `${FAKE_COMMON}
if (state.noPassword) fail('not found')
console.log(${JSON.stringify(PASSWORD)})
`

const FAKE_TAURI = `${FAKE_COMMON}
const step = args[0] === 'bundle' ? args[2] : args[0]
const productName = ${JSON.stringify(productName)}
if (state.fail === step) fail('tauri 壞了，密碼是 ' + process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD)
const bundle = path.join(process.cwd(), 'src-tauri/target/release/bundle')
if (step === 'dmg' && state.fail !== 'no-output') {
  fs.mkdirSync(path.join(bundle, 'dmg'), { recursive: true })
  fs.writeFileSync(path.join(bundle, 'dmg', productName + '_0.8.0_aarch64.dmg'), 'dmg 內容')
}
if (step === 'app' && state.fail !== 'no-output') {
  fs.mkdirSync(path.join(bundle, 'macos'), { recursive: true })
  fs.writeFileSync(path.join(bundle, 'macos', productName + '.app.tar.gz'), state.archive)
  if (state.fail !== 'no-sig') fs.writeFileSync(path.join(bundle, 'macos', productName + '.app.tar.gz.sig'), state.signature)
  if (state.fail === 'dirty') fs.writeFileSync('src-tauri/tauri.conf.json', '{}')
  console.log('密碼是 ' + process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD)
}
`

const FAKE_HDIUTIL = `${FAKE_COMMON}
if (args[0] === 'attach') {
  if (state.fail === 'attach') fail('hdiutil: attach failed')
  const app = path.join(args[args.indexOf('-mountpoint') + 1], 'Specrun.app')
  fs.mkdirSync(app, { recursive: true })
  fs.writeFileSync(path.join(app, 'source'), 'dmg')
}
`

const FAKE_TAR = `${FAKE_COMMON}
if (state.fail === 'extract') fail('tar: Error opening archive')
const app = path.join(args[args.indexOf('-C') + 1], 'Specrun.app')
fs.mkdirSync(app, { recursive: true })
fs.writeFileSync(path.join(app, 'source'), 'archive')
`

const FAKE_CODESIGN = `${FAKE_COMMON}
const source = fs.readFileSync(path.join(args.at(-1), 'source'), 'utf8')
if (state.unsealed?.includes(source)) fail('code has no resources but signature indicates they must be present')
`

const FAKE_GH = `${FAKE_COMMON}
const asset = (file) => {
  const content = fs.readFileSync(file)
  return { name: path.basename(file), size: content.length, state: 'uploaded', digest: 'sha256:' + crypto.createHash('sha256').update(content).digest('hex'), content: content.toString() }
}
const option = name => args[args.indexOf(name) + 1]
if (args[0] === 'auth') {
  if (state.fail === 'auth') fail('not logged in')
}
else if (args[0] === 'release' && args[1] === 'create') {
  const files = args.slice(3, args.indexOf('--repo'))
  const uploaded = state.fail === 'upload' || state.fail === 'silent-upload' ? files.slice(0, 1) : files
  state.releases.unshift({ id: state.nextId++, tag_name: args[2], name: option('--title'), draft: args.includes('--draft'), target: option('--target'), body: fs.readFileSync(option('--notes-file'), 'utf8'), assets: uploaded.map(asset) })
  save()
  if (state.fail === 'upload') fail('網路中斷')
}
else if (args.includes('DELETE')) {
  state.releases = state.releases.filter(r => r.id !== Number(args.at(-1).split('/').at(-1)))
  save()
}
else if (args.includes('PATCH')) {
  if (state.fail === 'publish') fail('網路中斷')
  const target = state.releases.find(r => r.id === Number(args[3].split('/').at(-1)))
  target.draft = !args.includes('draft=false')
  target.name = args.find(a => a.startsWith('name=')).slice(5)
  save()
}
else if (args.includes('--slurp')) {
  console.log(JSON.stringify([state.releases]))
}
else fail('假的 gh 不認得這個指令：' + args.join(' '))
`

const FAKE_FETCH = `
import fs from 'node:fs'
globalThis.fetch = async () => {
  const { releases } = JSON.parse(fs.readFileSync(process.env.FAKE_STATE, 'utf8'))
  const latest = releases.find(r => !r.draft)?.assets.find(a => a.name === 'latest.json')
  return latest ? new Response(latest.content) : new Response('', { status: 404 })
}
`

interface FakeState {
  calls: { command: string, args: string[], signingEnv: string[], leaked: boolean }[]
  releases: (GitHubRelease & { body?: string, target?: string })[]
  nextId: number
  archive: string
  signature: string
  fail?: string
  noPassword?: boolean
  unsealed?: ('dmg' | 'archive')[]
}

describe('整條流程', { timeout: 30_000 }, () => {
  let root: string
  let project: string
  let notesPath: string
  const statePath = () => join(root, 'state.json')
  const bundlePath = (path: string) => join(project, 'src-tauri/target/release/bundle', path)
  const readState = () => JSON.parse(readFileSync(statePath(), 'utf8')) as FakeState
  const setState = (changes: Partial<FakeState>) => writeFileSync(statePath(), JSON.stringify({ ...readState(), ...changes }))
  const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' }
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: project, env: gitEnv, encoding: 'utf8' }).trim()

  function writeExecutable(path: string, content: string): void {
    writeFileSync(path, content, { mode: 0o755 })
  }

  function runRelease(...args: string[]) {
    const result = spawnSync(process.execPath, ['scripts/release.ts', ...args], {
      cwd: project,
      encoding: 'utf8',
      env: {
        ...gitEnv,
        HOME: join(root, 'home'),
        PATH: `${join(root, 'bin')}:${process.env.PATH}`,
        FAKE_STATE: statePath(),
        NODE_OPTIONS: `--import=${join(root, 'fake-fetch.mjs')}`,
        TAURI_SIGNING_PRIVATE_KEY: 'left-over-from-shell',
      },
    })
    const state = readState()
    return {
      code: result.status,
      output: result.stdout + result.stderr,
      state,
      ghWrites: state.calls.filter(c => c.command === 'gh' && (c.args[0] === 'release' || c.args.includes('PATCH') || c.args.includes('DELETE'))),
      tauriCalls: state.calls.filter(c => c.command === 'tauri'),
    }
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'release-'))
    project = join(root, 'project')
    notesPath = join(root, 'notes.md')
    for (const dir of ['bin', 'home/.tauri', 'project/scripts', 'project/src-tauri', 'project/node_modules/.bin'])
      mkdirSync(join(root, dir), { recursive: true })

    writeFileSync(notesPath, '## 這版改了\n\n- 會自己更新\n')
    writeFileSync(join(root, 'home/.tauri/specrun.key'), KEY_CONTENT)
    writeFileSync(join(root, 'fake-fetch.mjs'), FAKE_FETCH)
    writeExecutable(join(root, 'bin/security'), FAKE_SECURITY)
    writeExecutable(join(root, 'bin/gh'), FAKE_GH)
    writeExecutable(join(root, 'bin/hdiutil'), FAKE_HDIUTIL)
    writeExecutable(join(root, 'bin/tar'), FAKE_TAR)
    writeExecutable(join(root, 'bin/codesign'), FAKE_CODESIGN)
    writeExecutable(join(project, 'node_modules/.bin/tauri'), FAKE_TAURI)
    writeFileSync(statePath(), JSON.stringify({ calls: [], releases: [], nextId: 100, archive: '更新檔', signature: signArchive('更新檔') } satisfies FakeState))

    cpSync(join(import.meta.dirname, 'release.ts'), join(project, 'scripts/release.ts'))
    writeFileSync(join(project, '.gitignore'), 'node_modules\ntarget\n')
    writeFileSync(join(project, 'package.json'), JSON.stringify({ type: 'module', version: '0.8.0' }))
    writeFileSync(join(project, 'src-tauri/Cargo.toml'), '[package]\nname = "specrun"\nversion = "0.8.0"\n')
    writeFileSync(join(project, 'src-tauri/Cargo.lock'), '[[package]]\nname = "specrun"\nversion = "0.8.0"\n')
    writeFileSync(join(project, 'src-tauri/tauri.conf.json'), JSON.stringify({ plugins: { updater: { pubkey: PUBKEY, endpoints: [ENDPOINT] } } }))

    git('init', '-q', '-b', 'main')
    git('add', '.')
    git('commit', '-q', '-m', 'init')
    execFileSync('git', ['clone', '-q', '--bare', project, join(root, 'remote.git')], { env: gitEnv })
    git('remote', 'add', 'origin', join(root, 'remote.git'))
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it('三個檔案先進草稿再一起公開，讀回的版本號正確', () => {
    const { code, output, state, ghWrites } = runRelease(notesPath)
    expect(output).toContain('v0.8.0 發佈完成')
    expect(code).toBe(0)
    expect(ghWrites.map(c => c.args.slice(0, 3))).toEqual([['release', 'create', 'v0.8.0'], ['api', '--method', 'PATCH']])
    expect(ghWrites[0].args).toContain('--draft')
    expect(ghWrites[1].args.join(' ')).toContain('-f make_latest=true')
    expect(state.releases).toHaveLength(1)
    expect(state.releases[0]).toMatchObject({ draft: false, name: 'Specrun v0.8.0', target: git('rev-parse', 'HEAD'), body: readFileSync(notesPath, 'utf8') })
    expect(state.releases[0].assets.map(a => a.name)).toEqual(['Specrun_0.8.0_aarch64.dmg', 'Specrun.app.tar.gz', 'latest.json'])
    expect(JSON.parse(readFileSync(bundlePath('latest.json'), 'utf8')).platforms['darwin-aarch64'].signature).toBe(state.signature)
    // macOS 的磁碟不分大小寫，只有列出目錄才看得出實際檔名的大小寫
    expect(readdirSync(bundlePath('dmg'))).toEqual(['Specrun_0.8.0_aarch64.dmg'])
    expect(readdirSync(bundlePath('macos')).sort()).toEqual(['Specrun.app.tar.gz', 'Specrun.app.tar.gz.sig'])
  })

  it('密碼只交給簽名那一步，不出現在輸出、參數與檔案裡', () => {
    const { output, state, tauriCalls } = runRelease(notesPath)
    expect(output).toContain('密碼是 （密碼已隱藏）')
    expect(output).not.toContain(PASSWORD)
    expect(output).not.toContain(KEY_CONTENT)
    const signingCall = [['tauri', 'bundle', '--bundles', 'app']]
    expect(state.calls.filter(c => c.leaked).map(c => [c.command, ...c.args.slice(0, 3)])).toEqual(signingCall)
    expect(state.calls.filter(c => c.signingEnv.length).map(c => [c.command, ...c.args.slice(0, 3)])).toEqual(signingCall)
    expect(tauriCalls.map(c => c.signingEnv.toSorted())).toEqual([[], [], ['TAURI_SIGNING_PRIVATE_KEY', 'TAURI_SIGNING_PRIVATE_KEY_PASSWORD']])
    expect(JSON.stringify(state.calls)).not.toContain(PASSWORD)
    const written = readdirSync(project, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile() && !entry.parentPath.endsWith('node_modules/.bin'))
      .map(entry => join(entry.parentPath, entry.name))
      .filter(path => readFileSync(path).includes(PASSWORD))
    expect(written).toEqual([])
  })

  it('打包失敗時印出的訊息也不含密碼，且沒有上傳', () => {
    setState({ fail: 'app' })
    const { code, output, ghWrites } = runRelease(notesPath)
    expect(code).toBe(1)
    expect(output).toContain('打包或簽名失敗')
    expect(output).toContain('tauri 壞了，密碼是 （密碼已隱藏）')
    expect(output).not.toContain(PASSWORD)
    expect(ghWrites).toEqual([])
  })

  it('打包 dmg 失敗時不進簽名步驟，也沒有上傳', () => {
    setState({ fail: 'dmg' })
    const { code, output, ghWrites, tauriCalls } = runRelease(notesPath)
    expect(code).toBe(1)
    expect(output).toContain('打包 dmg 失敗')
    expect(output).not.toContain(PASSWORD)
    expect(tauriCalls.map(c => c.args.at(-1))).toEqual(['--no-bundle', 'dmg'])
    expect(ghWrites).toEqual([])
  })

  it('版本號不同時指出哪兩處，沒有打包也沒有上傳', () => {
    writeFileSync(join(project, 'src-tauri/Cargo.toml'), '[package]\nname = "specrun"\nversion = "0.7.1"\n')
    for (const args of [[notesPath], ['--package-only', notesPath]]) {
      const { code, output, ghWrites, tauriCalls } = runRelease(...args)
      expect(code).toBe(1)
      expect(output).toContain('package.json 是 0.8.0、src-tauri/Cargo.toml 是 0.7.1')
      expect([...ghWrites, ...tauriCalls]).toEqual([])
    }
  })

  it('未提交的修改、未推上 main、已發佈、缺密碼各自列出，沒有打包', () => {
    git('commit', '-q', '--allow-empty', '-m', '還沒推')
    writeFileSync(join(project, 'new-file.ts'), '')
    setState({ releases: [release({})], noPassword: true })
    const { code, output, tauriCalls } = runRelease(notesPath)
    expect(code).toBe(1)
    for (const text of ['new-file.ts', '還沒推上 GitHub 的 main', 'v0.8.0 已經發佈過', '鑰匙圈'])
      expect(output).toContain(text)
    expect(tauriCalls).toEqual([])
  })

  it('只打包時，有未提交的修改、沒推上 main、版本已發佈也能完成，且完全不碰 GitHub', () => {
    git('commit', '-q', '--allow-empty', '-m', '還沒推')
    writeFileSync(join(project, 'new-file.ts'), '')
    setState({ releases: [release({})] })
    const { code, output, state } = runRelease('--package-only', notesPath)
    expect(code).toBe(0)
    expect(output).toContain('只打包，沒有上傳')
    expect(state.calls.filter(c => c.command === 'gh')).toEqual([])
    for (const path of ['dmg/Specrun_0.8.0_aarch64.dmg', 'macos/Specrun.app.tar.gz', 'macos/Specrun.app.tar.gz.sig', 'latest.json'])
      expect(existsSync(bundlePath(path))).toBe(true)
  })

  it('打包沒有產出檔案時中止，不會拿上次的檔案頂替', () => {
    expect(runRelease('--package-only', notesPath).code).toBe(0)
    setState({ fail: 'no-output' })
    const { code, output, ghWrites } = runRelease(notesPath)
    expect(code).toBe(1)
    expect(output).toContain('找不到這些檔案')
    expect(ghWrites).toEqual([])
  })

  it('簽名和 App 裡的公開金鑰對不上時中止，沒有上傳', () => {
    setState({ signature: signArchive('別的內容') })
    const { code, output, ghWrites } = runRelease(notesPath)
    expect(code).toBe(1)
    expect(output).toContain('公開金鑰對不上')
    expect(ghWrites).toEqual([])
  })

  it('dmg 與更新檔裡的 App 都完整時檢查兩份，並卸載 dmg', () => {
    const { code, state } = runRelease('--package-only', notesPath)
    expect(code).toBe(0)
    expect(state.calls.filter(c => c.command === 'codesign').map(c => c.args.slice(0, 3))).toEqual(Array.from({ length: 2 }, () => ['--verify', '--deep', '--strict']))
    expect(state.calls.filter(c => c.command === 'hdiutil').map(c => c.args[0])).toEqual(['attach', 'detach'])
  })

  it('檢查的是要上傳的 dmg 與更新檔解出來的 App，完成後卸載同一個掛載點並清掉暫存資料夾', () => {
    const { code, state } = runRelease('--package-only', notesPath)
    expect(code).toBe(0)
    const argsOf = (command: string) => state.calls.filter(c => c.command === command).map(c => c.args)
    const [attach, detach] = argsOf('hdiutil')
    const [extract] = argsOf('tar')
    const mounted = attach[attach.indexOf('-mountpoint') + 1]
    const extracted = extract[extract.indexOf('-C') + 1]
    expect(attach).toContain(realpathSync(bundlePath('dmg/Specrun_0.8.0_aarch64.dmg')))
    expect(extract).toContain(realpathSync(bundlePath('macos/Specrun.app.tar.gz')))
    expect(argsOf('codesign').map(args => args.at(-1))).toEqual([join(mounted, 'Specrun.app'), join(extracted, 'Specrun.app')])
    expect(detach[1]).toBe(mounted)
    expect(existsSync(mounted)).toBe(false)
    expect(existsSync(extracted)).toBe(false)
  })

  it('兩份 App 簽名都不完整時兩個檔案都列出來', () => {
    setState({ unsealed: ['dmg', 'archive'] })
    const { code, output, ghWrites } = runRelease(notesPath)
    expect(code).toBe(1)
    expect(output).toContain('- Specrun_0.8.0_aarch64.dmg：')
    expect(output).toContain('- Specrun.app.tar.gz：')
    expect(ghWrites).toEqual([])
  })

  it.each([
    ['dmg 掛載不起來', 'attach', 'hdiutil attach'],
    ['更新檔解不開', 'extract', 'tar -xzf'],
  ])('%s，檢查做不成時中止，沒有上傳', (_, fail, message) => {
    setState({ fail })
    const { code, output, ghWrites } = runRelease(notesPath)
    expect(code).toBe(1)
    expect(output).toContain(message)
    expect(ghWrites).toEqual([])
    expect(existsSync(bundlePath('latest.json'))).toBe(false)
  })

  it.each([
    ['dmg', 'Specrun_0.8.0_aarch64.dmg', 'Specrun.app.tar.gz'],
    ['archive', 'Specrun.app.tar.gz', 'Specrun_0.8.0_aarch64.dmg'],
  ] as const)('只有 %s 裡的 App 簽名不完整時指出是哪個檔案，沒有上傳', (source, named, other) => {
    setState({ unsealed: [source] })
    for (const args of [[notesPath], ['--package-only', notesPath]]) {
      const { code, output, ghWrites } = runRelease(...args)
      expect(code).toBe(1)
      expect(output).toContain('簽名不完整')
      expect(output).toContain(`- ${named}：`)
      expect(output).not.toContain(other)
      expect(ghWrites).toEqual([])
    }
    const hdiutil = readState().calls.filter(c => c.command === 'hdiutil').map(c => c.args[0])
    expect(hdiutil).toEqual(['attach', 'detach', 'attach', 'detach'])
  })

  it('tauri.conf.json 以外的打包設定只在簽名那一步帶入，編譯那一步不打包', () => {
    const { tauriCalls } = runRelease('--package-only', notesPath)
    expect(tauriCalls.map(c => c.args)).toEqual([
      ['build', '--no-bundle'],
      ['bundle', '--bundles', 'dmg'],
      ['bundle', '--bundles', 'app', '--config', JSON.stringify({ bundle: { createUpdaterArtifacts: true } })],
    ])
  })

  it('上傳的 latest.json 指向同一次上傳的更新檔，版本與說明正確', () => {
    const { code, state } = runRelease(notesPath)
    expect(code).toBe(0)
    const assets = state.releases[0].assets as (ReleaseAsset & { content: string })[]
    const latest = JSON.parse(assets.find(a => a.name === 'latest.json')!.content)
    expect(latest).toEqual({
      version: '0.8.0',
      notes: readFileSync(notesPath, 'utf8'),
      platforms: {
        'darwin-aarch64': {
          signature: state.signature,
          url: `https://github.com/${REPO}/releases/download/v0.8.0/Specrun.app.tar.gz`,
        },
      },
    })
  })

  it.each([
    ['package.json', 'package.json', () => JSON.stringify({ type: 'module', version: '0.9.0' })],
    ['src-tauri/Cargo.toml', 'src-tauri/Cargo.toml', () => '[package]\nname = "specrun"\nversion = "0.9.0"\n'],
    ['src-tauri/Cargo.lock', 'src-tauri/Cargo.lock', () => '[[package]]\nname = "specrun"\nversion = "0.9.0"\n'],
  ])('只有 %s 的版本號不同時也中止', (_, file, content) => {
    writeFileSync(join(project, file), content())
    const { code, output, ghWrites, tauriCalls } = runRelease('--package-only', notesPath)
    expect(code).toBe(1)
    expect(output).toContain('版本號不一致')
    expect(output).toContain(`${file} 是 0.9.0`)
    expect([...ghWrites, ...tauriCalls]).toEqual([])
  })

  it('金鑰檔不存在時中止，沒有打包也沒有上傳', () => {
    rmSync(join(root, 'home/.tauri/specrun.key'))
    const { code, output, ghWrites, tauriCalls } = runRelease(notesPath)
    expect(code).toBe(1)
    expect(output).toContain('讀不到簽名金鑰')
    expect([...ghWrites, ...tauriCalls]).toEqual([])
  })

  it('打包沒有產出簽名檔時中止，不會沿用上次的簽名', () => {
    expect(runRelease('--package-only', notesPath).code).toBe(0)
    setState({ fail: 'no-sig' })
    const { code, output, ghWrites } = runRelease(notesPath)
    expect(code).toBe(1)
    expect(output).toContain('Specrun.app.tar.gz.sig')
    expect(ghWrites).toEqual([])
  })

  it('編譯失敗時不進簽名步驟，也沒有上傳', () => {
    setState({ fail: 'build' })
    const { code, output, ghWrites, tauriCalls } = runRelease(notesPath)
    expect(code).toBe(1)
    expect(output).toContain('編譯失敗')
    expect(output).not.toContain(PASSWORD)
    expect(tauriCalls.map(c => c.args[0])).toEqual(['build'])
    expect(ghWrites).toEqual([])
  })

  it('連不上 origin 時中止，沒有打包也沒有上傳', () => {
    git('remote', 'set-url', 'origin', join(root, 'missing.git'))
    const { code, ghWrites, tauriCalls } = runRelease(notesPath)
    expect(code).toBe(1)
    expect([...ghWrites, ...tauriCalls]).toEqual([])
  })

  it('別的版本的草稿不會被當成自己留下的刪掉', () => {
    setState({ releases: [release({ id: 7, tag_name: 'v0.9.0', name: draftTitle('0.9.0'), draft: true })] })
    const { code, state } = runRelease(notesPath)
    expect(code).toBe(0)
    expect(state.releases.map(r => [r.tag_name, r.draft])).toEqual([['v0.8.0', false], ['v0.9.0', true]])
  })

  it('打包期間專案檔案有變動時中止，沒有上傳', () => {
    setState({ fail: 'dirty' })
    const { code, output, ghWrites } = runRelease(notesPath)
    expect(code).toBe(1)
    expect(output).toContain('打包期間專案的檔案有變動')
    expect(ghWrites).toEqual([])
  })

  it.each([
    ['上傳到一半斷線', 'upload', '使用者查到的仍是前一版'],
    ['上傳回報成功但檔案不齊', 'silent-upload', '缺少 Specrun.app.tar.gz、缺少 latest.json'],
    ['公開那一步斷線', 'publish', '直接重跑'],
  ])('%s：只留下草稿，重跑會刪掉它並完成發佈', (_, fail, message) => {
    setState({ fail })
    const failed = runRelease(notesPath)
    expect(failed.code).toBe(1)
    expect(failed.output).toContain(message)
    expect(failed.state.releases.map(r => r.draft)).toEqual([true])

    setState({ fail: undefined })
    const retried = runRelease(notesPath)
    expect(retried.code).toBe(0)
    expect(retried.state.releases.map(r => [r.id, r.draft])).toEqual([[101, false]])
  })
})
