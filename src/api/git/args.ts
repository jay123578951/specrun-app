import type { GitOperation, GitPushDestination } from './types'

export const GIT_READ_TIMEOUT_MS = 15_000
export const GIT_MERGE_TIMEOUT_MS = 60_000
export const GIT_PUSH_TIMEOUT_MS = 5 * 60_000
export const GIT_MAX_OUTPUT_BYTES = 16 * 1024 * 1024

// `GIT_TERMINAL_PROMPT`、`GCM_INTERACTIVE` 讓 git 與 Git Credential Manager 需要登入時直接失敗，不停下來等輸入。
// `GIT_ASKPASS` 給空字串時，git 不會改用 `core.askPass` 或 `SSH_ASKPASS` 跳出輸入視窗。
// `SSH_ASKPASS_REQUIRE=force` 讓 ssh 不從終端機讀密碼，改執行 `SSH_ASKPASS`，也就是一定失敗的 `false`
export const GIT_ENV = {
  LC_ALL: 'C',
  GIT_TERMINAL_PROMPT: '0',
  GCM_INTERACTIVE: 'never',
  GIT_ASKPASS: '',
  SSH_ASKPASS: 'false',
  SSH_ASKPASS_REQUIRE: 'force',
}

// `--no-optional-locks` 讓 `status` 這類指令不順手重寫 `.git/index`
function read(...args: string[]): string[] {
  return ['--no-optional-locks', ...args]
}

export const GIT_DIR_ARGS = read('rev-parse', '--absolute-git-dir')
// `symbolic-ref --short` 遇到同名的 tag 會回 `heads/<名稱>`，所以拿完整名稱
export const CURRENT_BRANCH_ARGS = read('symbolic-ref', '-q', 'HEAD')
export const HEAD_ARGS = read('rev-parse', '-q', '--verify', 'HEAD')
export const REMOTES_ARGS = read('remote')
export const REMOTE_HEADS_ARGS = read('for-each-ref', '--format=%(refname)%00%(symref)', 'refs/remotes')
// 改名的相似度不到 100% 時，git 要比對檔案內容，在 partial clone 會去遠端抓缺少的內容
export const STATUS_ARGS = read('status', '--porcelain=v1', '-z', '-uall', '--find-renames=100%')

export const ARCHIVE_ROOT = 'openspec/changes/archive/'
export const SHOW_PATHS_ARGS = read('rev-parse', '--show-toplevel', '--show-prefix')
export const ARCHIVE_TREE_ARGS = read('ls-tree', '-d', '--name-only', '-z', 'HEAD', '--', ARCHIVE_ROOT)
// `log` 預設不列合併 commit 的檔案差異
// `diff.relative`、`log.showSignature` 開著時，`log` 會改印相對路徑、多印簽章
export const UNPUSHED_ARCHIVE_ARGS = read('log', 'HEAD', '--not', '--remotes', '--no-renames', '--no-relative', '--no-show-signature', '--diff-filter=A', '--diff-merges=first-parent', '--format=', '--name-only', '-z', '--', ARCHIVE_ROOT)

export function remoteArchiveArgs(dir: string): string[] {
  return read('rev-list', '-1', '--remotes', '--', `:(literal)${ARCHIVE_ROOT}${dir}`)
}

export const REMOTE_TIPS_ARGS = read('for-each-ref', '--sort=-committerdate', '--format=%(objectname)', 'refs/remotes')

export function remoteTreeArgs(tip: string, dirs: string[]): string[] {
  return read('ls-tree', '-d', '--name-only', '-z', tip, '--', ...dirs.map(dir => `${ARCHIVE_ROOT}${dir}`))
}

const BRANCH_FORMAT = [
  '%(refname)',
  '%(objectname)',
  '%(upstream)',
  '%(upstream:remotename)',
  '%(upstream:remoteref)',
  '%(upstream:track,nobracket)',
  '%(worktreepath)',
].join('%00')

export const BRANCHES_ARGS = read('for-each-ref', `--format=${BRANCH_FORMAT}`, 'refs/heads')

export function compareArgs(branch: string): string[] {
  return read('rev-list', '--left-right', '--count', `refs/heads/${branch}...HEAD`, '--')
}

export function compareRemoteArgs(remote: string, branch: string): string[] {
  return read('rev-list', '--left-right', '--count', `refs/remotes/${remote}/${branch}...refs/heads/${branch}`, '--')
}

export const OPERATION_MARKERS: [string, GitOperation][] = [
  ['rebase-merge', 'rebase'],
  ['rebase-apply', 'rebase'],
  ['MERGE_HEAD', 'merge'],
  ['CHERRY_PICK_HEAD', 'cherry-pick'],
  ['REVERT_HEAD', 'revert'],
]

export const REBASE_HEAD_NAME_FILES = ['rebase-merge/head-name', 'rebase-apply/head-name']

export function isAncestorArgs(ancestor: string, descendant: string): string[] {
  return read('merge-base', '--is-ancestor', ancestor, descendant)
}

export function mergeTreeArgs(target: string, head: string): string[] {
  return read('merge-tree', '--write-tree', '-z', '--name-only', '--no-messages', target, head)
}

export function commitTreeArgs(tree: string, parents: string[], message: string): string[] {
  return ['commit-tree', tree, ...parents.flatMap(parent => ['-p', parent]), '-m', message]
}

// `diff.relative` 開著時，路徑會改成相對於目前資料夾，跟 `status` 的路徑對不起來
export function changedPathsArgs(from: string, to: string): string[] {
  return read('diff', '--name-only', '-z', '--no-renames', '--no-relative', from, to, '--')
}

export function branchTipArgs(branch: string): string[] {
  return read('rev-parse', '-q', '--verify', `refs/heads/${branch}`)
}

/** `update-ref` 帶著舊值時，分支已經不在 `from` 就會失敗，不會改動 */
export function moveBranchArgs(branch: string, { from, to, subject }: { from: string, to: string, subject: string }): string[] {
  return ['update-ref', '-m', subject, `refs/heads/${branch}`, to, from]
}

// `submodule.recurse` 開著時，`switch` 預設會連子模組的檔案一起改
// `switch` 預設會直接蓋掉或刪掉被 `.gitignore` 忽略的檔案
export function switchArgs(branch: string): string[] {
  return ['switch', '--no-guess', '--no-recurse-submodules', '--no-overwrite-ignore', '--', branch]
}

export function deleteBranchArgs(branch: string): string[] {
  return ['branch', '-D', '--', branch]
}

// `push.followTags`、`push.recurseSubmodules` 會讓 `push` 多推標籤與子模組
export function pushArgs(branch: string, { remote, branch: remoteBranch, setUpstream }: GitPushDestination): string[] {
  const remoteRef = remoteBranch.startsWith('refs/') ? remoteBranch : `refs/heads/${remoteBranch}`
  return [
    'push',
    '--porcelain',
    '--no-follow-tags',
    '--no-recurse-submodules',
    ...(setUpstream ? ['-u'] : []),
    '--',
    remote,
    `refs/heads/${branch}:${remoteRef}`,
  ]
}
