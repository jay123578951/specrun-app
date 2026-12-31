import type { SpawnSyncOptions } from 'node:child_process'
import { Buffer } from 'node:buffer'
import { spawnSync } from 'node:child_process'
import { createHash, createPublicKey, verify } from 'node:crypto'
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import process from 'node:process'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs } from 'node:util'

const USAGE = '用法：pnpm release [--package-only] <更新說明.md>'
const KEYCHAIN_ITEM = 'specrun-updater'
const projectRoot = join(import.meta.dirname, '..')
const tauriBin = join(projectRoot, 'node_modules/.bin/tauri')

export interface ReleaseArgs {
  notesPath: string
  packageOnly: boolean
}

export interface ReleaseAsset {
  name: string
  size: number
  state: string
  digest: string | null
}

export interface GitHubRelease {
  id: number
  tag_name: string
  name: string | null
  draft: boolean
  assets: ReleaseAsset[]
}

export interface PublishFacts {
  uncommitted: string[]
  onMain: boolean
  releases: GitHubRelease[] | 'not-logged-in'
}

export interface ReleaseFacts {
  versions: Record<string, string | null>
  notes: string | null
  keyFound: boolean
  passwordFound: boolean
  publish: PublishFacts | 'package-only'
}

export interface LocalFile {
  name: string
  size: number
  sha256: string
}

export interface LatestJson {
  version: string
  notes: string
  platforms: { 'darwin-aarch64': { signature: string, url: string } }
}

export function parseReleaseArgs(argv: string[]): ReleaseArgs {
  let parsed
  try {
    parsed = parseArgs({ args: argv, allowPositionals: true, options: { 'package-only': { type: 'boolean', default: false } } })
  }
  catch {
    throw new Error(`看不懂的選項。${USAGE}`)
  }
  if (parsed.positionals.length !== 1)
    throw new Error(`要給一份更新說明。${USAGE}`)
  return { notesPath: resolve(parsed.positionals[0]), packageOnly: parsed.values['package-only'] }
}

export function readCargoTomlVersion(toml: string): string | null {
  return toml.match(/^\[package\][^[]+?^version\s*=\s*"([^"]+)"/m)?.[1] ?? null
}

export function readCargoLockVersion(lock: string): string | null {
  return lock.match(/^name = "specrun"\nversion = "([^"]+)"/m)?.[1] ?? null
}

export function repoFromEndpoint(endpoint: string): string {
  const repo = endpoint.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases\/latest\/download\/latest\.json$/)?.[1]
  if (!repo)
    throw new Error(`tauri.conf.json 的查詢網址不是 GitHub 最新版的 latest.json：${endpoint}`)
  return repo
}

export function draftTitle(version: string): string {
  return `v${version}（pnpm release 上傳中的草稿）`
}

export function leftoverDrafts(releases: GitHubRelease[], version: string): GitHubRelease[] {
  return releases.filter(r => r.draft && r.tag_name === `v${version}` && r.name === draftTitle(version))
}

export function findProblems(facts: ReleaseFacts): string[] {
  const problems: string[] = []
  const versions = Object.values(facts.versions)
  const version = versions[0]

  if (!version || versions.some(v => v !== version)) {
    const listed = Object.entries(facts.versions).map(([file, v]) => `${file} 是 ${v ?? '（讀不到）'}`)
    problems.push(`版本號不一致：${listed.join('、')}`)
  }
  if (!facts.notes?.trim())
    problems.push('更新說明讀不到，或內容是空的')
  if (!facts.keyFound)
    problems.push('讀不到簽名金鑰 ~/.tauri/specrun.key')
  if (!facts.passwordFound)
    problems.push(`鑰匙圈裡讀不到金鑰密碼（項目名稱 ${KEYCHAIN_ITEM}）`)
  if (facts.publish === 'package-only')
    return problems

  const { uncommitted, onMain, releases } = facts.publish
  if (uncommitted.length)
    problems.push(`有未提交的修改：\n${uncommitted.map(line => `    ${line}`).join('\n')}`)
  if (!onMain)
    problems.push('目前的 commit 還沒推上 GitHub 的 main')

  if (releases === 'not-logged-in') {
    problems.push('gh 沒有登入，或連不上 GitHub。執行 gh auth status 查看原因')
    return problems
  }
  const leftovers = leftoverDrafts(releases, version ?? '')
  for (const release of releases.filter(r => r.tag_name === `v${version}` && !leftovers.includes(r))) {
    problems.push(release.draft
      ? `GitHub 上已有一份 v${version} 的草稿「${release.name}」，不是這個指令建立的。先自己處理掉它`
      : `v${version} 已經發佈過，要先改版本號`)
  }
  return problems
}

export function buildLatestJson(input: { version: string, notes: string, signature: string, repo: string, archiveName: string }): LatestJson {
  return {
    version: input.version,
    notes: input.notes,
    platforms: {
      'darwin-aarch64': {
        signature: input.signature,
        url: `https://github.com/${input.repo}/releases/download/v${input.version}/${input.archiveName}`,
      },
    },
  }
}

/**
 * Tauri 的 .sig 與公鑰都是整份 minisign 文字再包一層 base64，第二行才是內容：
 * 簽名是 `ED`＋8 位元組金鑰編號＋64 位元組 Ed25519 簽名，簽的是檔案的 BLAKE2b-512；
 * 公鑰是 `Ed`＋8 位元組金鑰編號＋32 位元組公鑰。
 * 金鑰與公鑰對不上時，Tauri 打包只印警告，不會失敗。
 */
export function isSignedBy(pubkey: string, signature: string, archive: Buffer): boolean {
  const payload = (text: string) => Buffer.from(Buffer.from(text, 'base64').toString('utf8').split('\n')[1] ?? '', 'base64')
  const key = payload(pubkey)
  const sig = payload(signature)
  if (key.length !== 42 || sig.length !== 74 || sig.toString('latin1', 0, 2) !== 'ED')
    return false
  const publicKey = createPublicKey({
    key: { kty: 'OKP', crv: 'Ed25519', x: key.subarray(10).toString('base64url') },
    format: 'jwk',
  })
  return verify(null, createHash('blake2b512').update(archive).digest(), publicKey, sig.subarray(10))
}

export function findDraftProblems(assets: ReleaseAsset[], files: LocalFile[]): string[] {
  return files.flatMap((file) => {
    const asset = assets.find(a => a.name === file.name)
    if (!asset)
      return [`缺少 ${file.name}`]
    if (asset.state !== 'uploaded' || asset.size !== file.size)
      return [`${file.name} 沒有傳完`]
    if (asset.digest !== null && asset.digest !== `sha256:${file.sha256}`)
      return [`${file.name} 的內容和本機的不同`]
    return []
  })
}

async function poll<T>(attempt: () => Promise<T | null>, times: number, delayMs: number): Promise<T | null> {
  for (let i = 0; i < times; i++) {
    if (i > 0)
      await sleep(delayMs)
    const result = await attempt()
    if (result !== null)
      return result
  }
  return null
}

/** GitHub 剛公開時 `/releases/latest` 可能還指向前一版，或回 404，因此讀到對的版本為止 */
export async function confirmPublished(endpoint: string, version: string, times = 24, delayMs = 5000): Promise<void> {
  let lastSeen = ''
  const confirmed = await poll(async () => {
    try {
      const response = await fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(10_000) })
      if (!response.ok) {
        lastSeen = `HTTP ${response.status}`
        return null
      }
      const { version: seen } = await response.json() as Partial<LatestJson>
      lastSeen = `版本 ${seen}`
      return seen === version ? true : null
    }
    catch (error) {
      lastSeen = error instanceof Error ? error.message : String(error)
      return null
    }
  }, times, delayMs)
  if (!confirmed) {
    throw new Error(`v${version} 已經公開，但還沒讀到新的 latest.json（最後一次讀到：${lastSeen}）。`
      + `不要重跑，過幾分鐘打開 ${endpoint} 確認版本號`)
  }
}

function envWithoutSigning(): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('TAURI_SIGNING_')))
}

function run(command: string, args: string[], options: SpawnSyncOptions = {}) {
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    env: envWithoutSigning(),
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
    ...options,
    encoding: 'utf8',
  })
  return {
    ok: result.status === 0,
    stdout: result.stdout ?? '',
    stderr: result.stderr || result.error?.message || '',
  }
}

function runOrThrow(command: string, args: string[], options?: SpawnSyncOptions): string {
  const result = run(command, args, options)
  if (!result.ok)
    throw new Error(`${basename(command)} ${args.slice(0, 2).join(' ')} 失敗\n${result.stderr.trim()}`.trim())
  return result.stdout
}

function readPassword(): string | null {
  const result = run('security', ['find-generic-password', '-s', KEYCHAIN_ITEM, '-w'])
  return result.ok ? result.stdout.replace(/\n$/, '') || null : null
}

function isReadable(path: string): boolean {
  try {
    accessSync(path, constants.R_OK)
    return true
  }
  catch {
    return false
  }
}

function readProjectFile(path: string): string {
  return readFileSync(join(projectRoot, path), 'utf8')
}

function listUncommitted(): string[] {
  return runOrThrow('git', ['status', '--porcelain', '--untracked-files=normal']).split('\n').filter(Boolean)
}

function listReleases(repo: string): GitHubRelease[] {
  const pages = JSON.parse(runOrThrow('gh', ['api', '--paginate', '--slurp', `repos/${repo}/releases?per_page=100`])) as GitHubRelease[][]
  return pages.flat()
}

function gatherPublishFacts(repo: string): PublishFacts {
  runOrThrow('git', ['fetch', '--quiet', 'origin', 'main'])
  return {
    uncommitted: listUncommitted(),
    onMain: run('git', ['merge-base', '--is-ancestor', 'HEAD', 'refs/remotes/origin/main']).ok,
    releases: run('gh', ['auth', 'status', '--active', '--hostname', 'github.com']).ok ? listReleases(repo) : 'not-logged-in',
  }
}

/**
 * `tauri build` 會把環境變數一路傳給 vite 與各套件的 build script，
 * `tauri bundle` 打包 dmg 時叫起的工具也會繼承環境變數，因此密碼只交給產生更新檔的那次 `tauri bundle`。
 */
function buildAndSign(keyPath: string, password: string): void {
  if (!run(tauriBin, ['build', '--no-bundle'], { stdio: ['ignore', 'inherit', 'inherit'] }).ok)
    throw new Error('編譯失敗，原因見上方訊息')

  if (!run(tauriBin, ['bundle', '--bundles', 'dmg'], { stdio: ['ignore', 'inherit', 'inherit'] }).ok)
    throw new Error('打包 dmg 失敗，原因見上方訊息')

  const bundled = run(tauriBin, ['bundle', '--bundles', 'app', '--config', JSON.stringify({ bundle: { createUpdaterArtifacts: true } })], {
    env: { ...envWithoutSigning(), TAURI_SIGNING_PRIVATE_KEY: keyPath, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: password },
  })
  console.log(`${bundled.stdout}${bundled.stderr}`.replaceAll(password, '（密碼已隱藏）').trim())
  if (!bundled.ok)
    throw new Error('打包或簽名失敗，原因見上方訊息')
}

function findUnsealedApps(dmg: string, archive: string): string[] {
  const workDir = mkdtempSync(join(tmpdir(), 'specrun-release-'))
  const mounted = join(workDir, 'dmg')
  const extracted = join(workDir, 'archive')
  const check = (file: string, dir: string) => {
    const result = run('codesign', ['--verify', '--deep', '--strict', join(dir, 'Specrun.app')])
    return result.ok ? [] : [`${basename(file)}：${result.stderr.trim()}`]
  }
  try {
    mkdirSync(mounted)
    mkdirSync(extracted)
    runOrThrow('tar', ['-xzf', archive, '-C', extracted])
    runOrThrow('hdiutil', ['attach', dmg, '-nobrowse', '-readonly', '-mountpoint', mounted])
    try {
      return [...check(dmg, mounted), ...check(archive, extracted)]
    }
    finally {
      runOrThrow('hdiutil', ['detach', mounted, '-force'])
    }
  }
  finally {
    rmSync(workDir, { recursive: true, force: true })
  }
}

function describeFile(path: string): LocalFile {
  const content = readFileSync(path)
  return { name: basename(path), size: content.length, sha256: createHash('sha256').update(content).digest('hex') }
}

async function createDraft(input: { repo: string, version: string, commit: string, notesPath: string, filePaths: string[] }): Promise<number> {
  const { repo, version, commit, notesPath, filePaths } = input
  for (const draft of leftoverDrafts(listReleases(repo), version)) {
    console.log('刪除上次沒做完的草稿')
    runOrThrow('gh', ['api', '--method', 'DELETE', `repos/${repo}/releases/${draft.id}`])
  }

  console.log('建立草稿並上傳檔案')
  runOrThrow('gh', ['release', 'create', `v${version}`, ...filePaths, '--repo', repo, '--draft', '--target', commit, '--title', draftTitle(version), '--notes-file', notesPath])
  const draft = await poll(async () => leftoverDrafts(listReleases(repo), version)[0] ?? null, 5, 2000)
  if (!draft)
    throw new Error('草稿建立了，但在 GitHub 上找不到它')
  const problems = findDraftProblems(draft.assets, filePaths.map(describeFile))
  if (problems.length)
    throw new Error(`草稿裡的檔案不齊：${problems.join('、')}`)
  return draft.id
}

function publishDraft(repo: string, version: string, draftId: number): void {
  console.log('公開')
  runOrThrow('gh', ['api', '--method', 'PATCH', `repos/${repo}/releases/${draftId}`, '-F', 'draft=false', '-f', 'make_latest=true', '-f', `name=Specrun v${version}`])
}

function withAdvice(error: unknown, advice: string): Error {
  return new Error(`${error instanceof Error ? error.message : String(error)}\n${advice}`)
}

async function main(): Promise<void> {
  const { notesPath, packageOnly } = parseReleaseArgs(process.argv.slice(2))
  const updater = JSON.parse(readProjectFile('src-tauri/tauri.conf.json')).plugins.updater as { pubkey: string, endpoints: string[] }
  const endpoint = updater.endpoints[0]
  const repo = repoFromEndpoint(endpoint)
  const version = JSON.parse(readProjectFile('package.json')).version as string
  const keyPath = join(homedir(), '.tauri/specrun.key')
  const notes = isReadable(notesPath) ? readFileSync(notesPath, 'utf8') : null
  const password = readPassword()

  console.log('檢查')
  const problems = findProblems({
    versions: {
      'package.json': version,
      'src-tauri/Cargo.toml': readCargoTomlVersion(readProjectFile('src-tauri/Cargo.toml')),
      'src-tauri/Cargo.lock': readCargoLockVersion(readProjectFile('src-tauri/Cargo.lock')),
    },
    notes,
    keyFound: isReadable(keyPath),
    passwordFound: password !== null,
    publish: packageOnly ? 'package-only' : gatherPublishFacts(repo),
  })
  if (problems.length || notes === null || password === null)
    throw new Error(`沒有打包，也沒有上傳。先處理這些：\n${problems.map(p => `  - ${p}`).join('\n')}`)

  const commit = runOrThrow('git', ['rev-parse', 'HEAD']).trim()
  const bundleDir = join(projectRoot, 'src-tauri/target/release/bundle')
  const dmg = join(bundleDir, `dmg/Specrun_${version}_aarch64.dmg`)
  const archive = join(bundleDir, 'macos/Specrun.app.tar.gz')
  const signature = `${archive}.sig`
  const latestJson = join(bundleDir, 'latest.json')

  for (const path of [dmg, archive, signature, latestJson])
    rmSync(path, { force: true })

  console.log('打包並簽名')
  buildAndSign(keyPath, password)
  const missing = [dmg, archive, signature].filter(path => !existsSync(path))
  if (missing.length)
    throw new Error(`打包完成，但找不到這些檔案：\n${missing.map(path => `  - ${path}`).join('\n')}`)

  const signatureText = readFileSync(signature, 'utf8')
  if (!isSignedBy(updater.pubkey, signatureText, readFileSync(archive)))
    throw new Error('更新檔的簽名和 tauri.conf.json 的公開金鑰對不上，已安裝的 App 會拒絕這次更新')
  const unsealed = findUnsealedApps(dmg, archive)
  if (unsealed.length)
    throw new Error(`這些檔案裡的 App 簽名不完整，沒有上傳：\n${unsealed.map(line => `  - ${line}`).join('\n')}`)
  writeFileSync(latestJson, `${JSON.stringify(buildLatestJson({ version, notes, signature: signatureText, repo, archiveName: basename(archive) }), null, 2)}\n`)

  if (packageOnly) {
    console.log(`只打包，沒有上傳：\n${[dmg, archive, signature, latestJson].map(path => `  - ${path}`).join('\n')}`)
    return
  }

  if (listUncommitted().length || runOrThrow('git', ['rev-parse', 'HEAD']).trim() !== commit)
    throw new Error('打包期間專案的檔案有變動，打包的內容可能和 commit 不同。沒有上傳')

  const draftId = await createDraft({ repo, version, commit, notesPath, filePaths: [dmg, archive, latestJson] }).catch((error: unknown) => {
    throw withAdvice(error, '沒有公開，使用者查到的仍是前一版。GitHub 上可能留著草稿，重跑時會自動刪掉重建')
  })
  try {
    publishDraft(repo, version, draftId)
  }
  catch (error) {
    throw withAdvice(error, `公開這一步沒有得到成功的回應。直接重跑：沒公開的話會重做，已經公開的話會回報 v${version} 已經發佈過`)
  }

  console.log('讀回 latest.json 確認版本號')
  await confirmPublished(endpoint, version)
  console.log(`v${version} 發佈完成：https://github.com/${repo}/releases/tag/v${version}`)
}

// Node 23.6 到 24.1 沒有 import.meta.main
if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  main().catch((error: unknown) => {
    console.error(`\n發版中止：${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  })
}
