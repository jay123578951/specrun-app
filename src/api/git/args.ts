import type { GitOperation, GitPushDestination } from './types'

export const GIT_READ_TIMEOUT_MS = 15_000
export const GIT_MERGE_TIMEOUT_MS = 60_000
export const GIT_PUSH_TIMEOUT_MS = 5 * 60_000
export const GIT_FETCH_TIMEOUT_MS = 60_000
export const GIT_COMMIT_TIMEOUT_MS = 5 * 60_000
export const GIT_MAX_OUTPUT_BYTES = 16 * 1024 * 1024
export const GIT_GRAPH_LIMIT = 10_000

// 只收完整的 commit 編號：其他字串放進 git 的參數會被當成選項或分支名稱
export const COMMIT_ID = /^(?:[\da-f]{40}|[\da-f]{64})$/

// 這些變數會讓 git 改去操作別的 repo，不看執行時的資料夾
export const REPO_OVERRIDES = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_NAMESPACE']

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

export function unpushedCountArgs(branch: string): string[] {
  return read('rev-list', '--count', `refs/heads/${branch}`, '--not', '--remotes', '--')
}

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

const GRAPH_REF_FORMAT = ['%(refname)', '%(objectname)', '%(*objectname)', '%(symref)', '%(upstream)'].join('%00')

export const GRAPH_REFS_ARGS = read('for-each-ref', `--format=${GRAPH_REF_FORMAT}`, 'refs/heads', 'refs/remotes', 'refs/tags')

// `config --get` 沒有設定時以 1 結束
export const USER_NAME_ARGS = read('config', '--get', 'user.name')

export const FETCH_HEAD_PATH_ARGS = read('rev-parse', '--path-format=absolute', '--git-path', 'FETCH_HEAD')

export function graphLogArgs(hasHead: boolean): string[] {
  return read('log', '--date-order', '--no-show-signature', `--max-count=${GIT_GRAPH_LIMIT + 1}`, '--format=%H%x00%P%x00%ct%x00%an%x00%s', '--branches', '--remotes', ...(hasHead ? ['HEAD'] : []), '--')
}

// `i18n.logOutputEncoding` 會改變 `log` 輸出的編碼
export const RECENT_MESSAGES_ARGS = read('log', '--max-count=10', '--no-show-signature', '--encoding=UTF-8', '-z', '--format=%B', 'HEAD', '--')

export function commitMessageArgs(sha: string): string[] {
  return read('show', '-s', '--no-show-signature', '--format=%H%x00%P%x00%an%x00%ae%x00%ct%x00%s%x00%b', `${sha}^{commit}`, '--')
}

// `log.showRoot` 關掉時，`show` 不列第一筆 commit 的檔案；`diff.relative` 開著時，路徑會改成相對於目前資料夾
export function commitFilesArgs(sha: string, format: '--numstat' | '--name-status'): string[] {
  return read('show', '--no-show-signature', '--root', '--diff-merges=first-parent', '--no-renames', '--no-relative', '-z', '--format=', format, `${sha}^{commit}`, '--')
}

// `config --get-all` 沒有設定時以 1 結束
export function fetchRefspecsArgs(remote: string): string[] {
  return read('config', '--get-all', `remote.${remote}.fetch`)
}

export function mayWriteLocalBranch(refspec: string): boolean {
  const destination = refspec.startsWith('^') ? undefined : refspec.split(':')[1]
  if (!destination)
    return false
  // git 把 `heads/`、`tags/`、`remotes/` 開頭的簡寫補上 `refs/`，其他沒有 `refs/` 開頭的當成本地分支
  const full = destination.startsWith('refs/')
    ? destination
    : /^(?:heads|tags|remotes)\//.test(destination) ? `refs/${destination}` : `refs/heads/${destination}`
  const prefix = full.split('*')[0]!
  return prefix.startsWith('refs/heads/') || (full.includes('*') && 'refs/heads/'.startsWith(prefix))
}

// `fetch.prune`、`fetch.pruneTags`、`fetch.recurseSubmodules` 會讓 `fetch` 多刪紀錄或多拿子模組
export function fetchArgs(remote: string, configuredRefspecs: string[]): string[] {
  const options = ['--no-prune', '--no-prune-tags', '--no-recurse-submodules', '--no-auto-maintenance']
  if (!configuredRefspecs.some(mayWriteLocalBranch))
    return ['fetch', ...options, '--', remote]
  // `--refmap=` 讓 `fetch` 不套用設定裡的 refspec 對應
  return ['fetch', ...options, '--refmap=', '--', remote, `+refs/heads/*:refs/remotes/${remote}/*`]
}

export const TOP_LEVEL_ARGS = read('rev-parse', '--show-toplevel')

// `-m` 保留沒改過的檔案的時間與大小，之後 git 不用重新比對內容
// 沒有 `-i` 時，暫存後又改過的檔案會讓 `read-tree -m` 以 `not uptodate` 失敗
export function buildIndexArgs(head: string, output: string): string[] {
  return ['read-tree', `--index-output=${output}`, '-i', '-m', head]
}

// `--index-info` 只看傳入的內容，不看資料夾裡的檔案，路徑相對於 repo 根目錄
export const EDIT_INDEX_ARGS = ['update-index', '-z', '--index-info']
export const REFRESH_INDEX_ARGS = ['update-index', '-q', '--refresh']

// `diff-files` 把上層資料夾換成 symlink 的檔案也列為刪除，`update-index --stdin` 遇到這種路徑會失敗
export const MISSING_FILES_ARGS = read('diff-files', '--name-only', '-z', '--diff-filter=D', '--ignore-submodules=dirty')

// `update-index --stdin` 的路徑不當成萬用字元，也不包含底下的檔案，相對於執行時的資料夾
export function stageFilesArgs(topLevel: string): string[] {
  return ['-C', topLevel, 'update-index', '--add', '--remove', '--replace', '-z', '--stdin']
}

// `diff.noprefix`、`diff.mnemonicPrefix`、`diff.submodule`、`color.ui` 會改變輸出的格式
export function worktreeDiffArgs(head: string, { paths = [], namesOnly = false }: { paths?: string[], namesOnly?: boolean } = {}): string[] {
  return read(
    '-c',
    'core.quotePath=false',
    // 超過 `core.bigFileThreshold` 的檔案，git 當成不是文字，只印內容的代碼
    ...namesOnly ? ['-c', 'core.bigFileThreshold=1'] : [],
    'diff',
    '--no-color',
    '--src-prefix=a/',
    '--dst-prefix=b/',
    '--submodule=short',
    '--full-index',
    '--no-renames',
    '--no-ext-diff',
    '--no-textconv',
    '--no-relative',
    head,
    '--',
    ...paths.map(path => `:(top,literal)${path}`),
  )
}

// `--quiet` 在有差異時以 1 結束
export function hasStagedArgs(head: string): string[] {
  return read('diff', '--cached', '--quiet', '--no-ext-diff', head, '--')
}

// 沒有設定名字與 email 時，git 預設會用電腦的帳號與主機名稱湊一個，`user.useConfigOnly` 讓它直接失敗
export const COMMIT_ARGS = ['-c', 'user.useConfigOnly=true', 'commit', '-F', '-', '--cleanup=whitespace']

export function commitsSinceArgs(head: string): string[] {
  return read('rev-list', '--first-parent', '--parents', `${head}..HEAD`, '--')
}

export const WRITE_TREE_ARGS = ['write-tree']

export function treesSinceArgs(head: string): string[] {
  return read('log', '--first-parent', '--no-show-signature', '--format=%T', `${head}..HEAD`, '--')
}

export function commitParentsArgs(commit: string): string[] {
  return read('rev-list', '--parents', '-1', commit, '--')
}

// `diff.ignoreSubmodules` 會讓 `diff-tree` 漏掉子模組
export function committedEntriesArgs(from: string, to: string): string[] {
  return read('diff-tree', '-r', '-z', '--no-renames', '--no-relative', '--ignore-submodules=none', from, to, '--')
}
