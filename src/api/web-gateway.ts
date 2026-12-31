import type { AiToolId, AiToolLoginResult } from './ai-tools'
import type { AskLine } from './ask/ask'
import type { AskRecordActionResult, AskRecordsResult, AskResult, AskSourceResult, ProjectIntroResult, ProjectIntrosResult } from './ask/types'
import type { CommitDraftResult } from './commit/types'
import type { GitActionResult, GitChangesResult, GitCommitResult, GitFetchResult, GitHistoryResult, GitMergePreview, GitStateResult } from './git/types'
import type { OpenTerminalRequest, OpenTerminalResult, TerminalId } from './terminals'
import type {
  AiToolsCheckResult,
  AiToolSelectResult,
  AppUpdateCheck,
  AppUpdateInstallResult,
  ArchivedDetailProbe,
  ArchivedListProbe,
  ArchivedListResult,
  ChangeDetailProbe,
  ChangeDetailResult,
  ChangeListProbe,
  ChangeListResult,
  CliApplyResult,
  CliSettings,
  CliUpdateCheck,
  EnvironmentDiagnostics,
  OpenSpecGateway,
  OpenUrlOutcome,
  ParkActionResult,
  ParkedDetailProbe,
  ParkedListProbe,
  ParkedListResult,
  PickFolderOutcome,
  ProjectActionResult,
  RevealOutcome,
  RoadmapListProbe,
  RoadmapListResult,
  SpecContentProbe,
  SpecContentResult,
  SpecListProbe,
  SpecListResult,
  TaskToggleInput,
  TerminalListResult,
  TerminalSelectResult,
  ToggleResult,
  WorkflowFilesListResult,
  WorkflowFilesUpdateResult,
} from './types'
import { isAiToolId } from './ai-tools'
import { normalizeChangeDetail, normalizeChangeList, normalizeSpecContent, normalizeSpecList } from './normalize'
import { normalizeArchivedDetail, normalizeArchivedList } from './normalize-archived'
import { normalizeParkedDetail, normalizeParkedList } from './normalize-parked'
import { normalizeRoadmapList } from './normalize-roadmap'

let watchSource: EventSource | null = null
const watchSubscriptions = new Set<AbortController>()

function listenToWatch(listen: (source: EventSource, options: { signal: AbortSignal }) => void): () => void {
  watchSource ??= new EventSource('/api/watch')
  const subscription = new AbortController()
  watchSubscriptions.add(subscription)
  listen(watchSource, { signal: subscription.signal })

  return () => {
    subscription.abort()
    watchSubscriptions.delete(subscription)
    if (watchSubscriptions.size === 0) {
      watchSource?.close()
      watchSource = null
    }
  }
}

/** web（Vite dev／Nitro 部署）版 gateway：向本地 route 取 CLI 原始輸出，再交給 shared normalize */
export const webGateway: OpenSpecGateway = {
  async listChanges(): Promise<ChangeListResult> {
    let probe: ChangeListProbe
    try {
      probe = await fetchProbe<ChangeListProbe>('/api/changes')
    }
    catch (error) {
      // 連本地 route 都到不了（server 沒起、網路層失敗）——歸「呼叫失敗」，不是 CLI 缺失
      return {
        ok: false,
        targetPath: '',
        error: {
          kind: 'call-failed',
          message: 'Could not read the change list.',
          detail: describe(error),
        },
      }
    }
    return normalizeChangeList(probe)
  },

  async getChangeDetail(name: string): Promise<ChangeDetailResult> {
    let probe: ChangeDetailProbe
    try {
      probe = await fetchProbe<ChangeDetailProbe>(`/api/changes/${encodeURIComponent(name)}`)
    }
    catch (error) {
      return {
        ok: false,
        error: {
          kind: 'call-failed',
          message: 'Could not load this change.',
          detail: describe(error),
        },
      }
    }
    return normalizeChangeDetail(probe)
  },

  async toggleTask(name: string, input: TaskToggleInput): Promise<ToggleResult> {
    try {
      // body 即 TaskToggleInput：一或多行的 edits 原樣送出，由 route 端一次寫回
      const res = await fetch(`/api/changes/${encodeURIComponent(name)}/tasks/toggle`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      })

      // route 的三分結果原樣轉送（409／500 的 body 同樣是 ToggleResult）；
      // 狀態碼只給網路層看，分類一律以 body 為準
      const result = await res.json() as ToggleResult
      if (typeof result?.ok !== 'boolean')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch (error) {
      return {
        ok: false,
        kind: 'failed',
        message: 'Could not save this task.',
        detail: describe(error),
      }
    }
  },

  subscribeToChanges(onChange: () => void): () => void {
    return listenToWatch((source, options) => {
      // 斷線後才需要補償；首次建連（掛載載入已涵蓋）不算，靠這個旗標分辨兩者
      let reconnecting = false
      source.addEventListener('message', () => onChange(), options)
      source.addEventListener('error', () => {
        // EventSource 自帶重連：斷線期間不通知、全程不對外拋錯
        reconnecting = true
      }, options)
      source.addEventListener('open', () => {
        // 斷線期間的變動可能已遺失且不會重播，重連成功視同收到一次通知，補一次重載補齊
        if (reconnecting) {
          reconnecting = false
          onChange()
        }
      }, options)
    })
  },

  subscribeToGitChanges(onChange: () => void): () => void {
    return listenToWatch((source, options) => {
      source.addEventListener('git', () => onChange(), options)
    })
  },

  listProjects(): Promise<ProjectActionResult> {
    return projectRequest('/api/projects', {}, 'Could not read the project list.')
  },

  addProject(path: string): Promise<ProjectActionResult> {
    return projectRequest(
      '/api/projects',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path }) },
      'Could not add this project.',
    )
  },

  removeProject(path: string): Promise<ProjectActionResult> {
    return projectRequest(
      `/api/projects?path=${encodeURIComponent(path)}`,
      { method: 'DELETE' },
      'Could not remove this project.',
    )
  },

  reorderProjects(paths: string[]): Promise<ProjectActionResult> {
    return projectRequest(
      '/api/project/reorder',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ paths }) },
      'Could not save the project order.',
    )
  },

  switchProject(path: string): Promise<ProjectActionResult> {
    return projectRequest(
      '/api/project/switch',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path }) },
      'Could not switch to this project.',
    )
  },

  async listSpecs(): Promise<SpecListResult> {
    let probe: SpecListProbe
    try {
      probe = await fetchProbe<SpecListProbe>('/api/specs')
    }
    catch (error) {
      return {
        ok: false,
        targetPath: '',
        error: {
          kind: 'call-failed',
          message: 'Could not read the spec list.',
          detail: describe(error),
        },
      }
    }
    return normalizeSpecList(probe)
  },

  async getSpecContent(id: string): Promise<SpecContentResult> {
    let probe: SpecContentProbe
    try {
      probe = await fetchProbe<SpecContentProbe>(`/api/specs/${encodeURIComponent(id)}`)
    }
    catch (error) {
      return {
        ok: false,
        error: {
          kind: 'call-failed',
          message: 'Could not load this spec.',
          detail: describe(error),
        },
      }
    }
    return normalizeSpecContent(probe)
  },

  async listParked(): Promise<ParkedListResult> {
    let probe: ParkedListProbe
    try {
      probe = await fetchProbe<ParkedListProbe>('/api/parked')
    }
    catch (error) {
      return {
        ok: false,
        error: {
          kind: 'call-failed',
          message: 'Could not read the parked list.',
          detail: describe(error),
        },
      }
    }
    return normalizeParkedList(probe)
  },

  parkChange(name: string): Promise<ParkActionResult> {
    return parkRequest(`/api/changes/${encodeURIComponent(name)}/park`, 'Could not park this change.')
  },

  unparkChange(name: string): Promise<ParkActionResult> {
    return parkRequest(`/api/parked/${encodeURIComponent(name)}/unpark`, 'Could not restore this change.')
  },

  async getParkedDetail(name: string): Promise<ChangeDetailResult> {
    let probe: ParkedDetailProbe
    try {
      probe = await fetchProbe<ParkedDetailProbe>(`/api/parked/${encodeURIComponent(name)}`)
    }
    catch (error) {
      return {
        ok: false,
        error: {
          kind: 'call-failed',
          message: 'Could not load this parked change.',
          detail: describe(error),
        },
      }
    }
    return normalizeParkedDetail(probe)
  },

  async listArchived(): Promise<ArchivedListResult> {
    let probe: ArchivedListProbe
    try {
      probe = await fetchProbe<ArchivedListProbe>('/api/archived')
    }
    catch (error) {
      return {
        ok: false,
        targetPath: '',
        error: {
          kind: 'call-failed',
          message: 'Could not read the archived list.',
          detail: describe(error),
        },
      }
    }
    return normalizeArchivedList(probe)
  },

  async getArchivedDetail(dir: string): Promise<ChangeDetailResult> {
    let probe: ArchivedDetailProbe
    try {
      probe = await fetchProbe<ArchivedDetailProbe>(`/api/archived/${encodeURIComponent(dir)}`)
    }
    catch (error) {
      return {
        ok: false,
        error: {
          kind: 'call-failed',
          message: 'Could not load this archived change.',
          detail: describe(error),
        },
      }
    }
    return normalizeArchivedDetail(probe)
  },

  async listRoadmap(): Promise<RoadmapListResult> {
    let probe: RoadmapListProbe
    try {
      probe = await fetchProbe<RoadmapListProbe>('/api/roadmap')
    }
    catch (error) {
      return {
        ok: false,
        targetPath: '',
        error: {
          kind: 'call-failed',
          message: 'Could not read the roadmap list.',
          detail: describe(error),
        },
      }
    }
    return normalizeRoadmapList(probe)
  },

  /**
   * dialog 由本機 server 開（macOS 走 osascript）：平台不支援、取消、失敗都由 body 的
   * status 表達，這裡只在連 route 都到不了時自己造 failed——結果同樣是一則 toast。
   */
  async pickFolder(): Promise<PickFolderOutcome> {
    try {
      const res = await fetch('/api/pick-folder', { method: 'POST' })
      const result = await res.json() as PickFolderOutcome
      if (typeof result?.status !== 'string')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch {
      return { status: 'failed' }
    }
  },

  getCliSettings(): Promise<CliSettings> {
    return cliRequest('/api/cli', {}, 'Could not read the CLI setting.')
  },

  redetectCli(): Promise<CliSettings> {
    return cliRequest('/api/cli/detect', { method: 'POST' }, 'Could not run detection.')
  },

  /** 驗證失敗的 body 同樣是 CliApplyResult（一律 200）；只有連 route 都到不了才自己造訊息 */
  async applyCliPath(path: string): Promise<CliApplyResult> {
    try {
      const res = await fetch('/api/cli', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path }),
      })
      const result = await res.json() as CliApplyResult
      if (typeof result?.ok !== 'boolean')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch (error) {
      return { ok: false, message: `Could not apply this path. ${describe(error)}` }
    }
  },

  /** 取不到就是 null：診斷區以佔位呈現，不編一份看起來像真的假資料 */
  async getDiagnostics(): Promise<EnvironmentDiagnostics | null> {
    try {
      return await fetchProbe<EnvironmentDiagnostics>('/api/diagnostics')
    }
    catch {
      return null
    }
  },

  async revealPath(path: string): Promise<RevealOutcome> {
    try {
      const res = await fetch('/api/reveal', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path }),
      })
      const result = await res.json() as RevealOutcome
      if (typeof result?.status !== 'string')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch {
      return { status: 'failed' }
    }
  },

  /**
   * 開新分頁必須是這個方法內的第一件事、且是同步呼叫，不能排在任何 `await`
   * 之後——瀏覽器只把「使用者點擊觸發的同步呼叫」當成使用者手勢，插進任何
   * 等待都會被彈窗攔截擋下（design 的 Risks 第二項）。`window.open` 開不起來
   * 時回傳 `null`，不會拋錯；仍包一層 try/catch，收住萬一拋出的例外，兩者
   * 都收成失敗而不是未處理的例外。
   *
   * `window.open` 帶 `noopener` 或 `noreferrer` 時，分頁開成功也一律回傳
   * `null`，分不出有沒有被擋下，所以改成開好之後自己清掉 `opener`。
   */
  openUrl(url: string): Promise<OpenUrlOutcome> {
    let opened: Window | null = null
    try {
      opened = window.open(url, '_blank')
      if (opened)
        opened.opener = null
    }
    catch {
      opened = null
    }
    return Promise.resolve(opened ? { status: 'opened' } : { status: 'failed' })
  },

  async checkCliUpdate(): Promise<CliUpdateCheck> {
    try {
      const res = await fetch('/api/cli/update-check')
      if (!res.ok)
        return { status: 'unavailable' }
      return await res.json() as CliUpdateCheck
    }
    catch {
      return { status: 'unavailable' }
    }
  },

  async listWorkflowFiles(): Promise<WorkflowFilesListResult> {
    try {
      const res = await fetch('/api/workflow-files')
      const result = await res.json() as WorkflowFilesListResult
      if (typeof result?.ok !== 'boolean')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch (error) {
      return { ok: false, message: `Could not read the workflow files: ${describe(error)}` }
    }
  },

  async updateWorkflowFiles(path: string): Promise<WorkflowFilesUpdateResult> {
    try {
      const res = await fetch('/api/workflow-files/update', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path }),
      })
      const result = await res.json() as WorkflowFilesUpdateResult
      if (typeof result?.ok !== 'boolean')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch (error) {
      return { ok: false, message: `Could not update the workflow files: ${describe(error)}` }
    }
  },

  async getGitState(projectPath, { compareAll = false, countAll = false, rememberedTarget } = {}): Promise<GitStateResult> {
    try {
      const query = new URLSearchParams({ path: projectPath, ...(compareAll && { compare: 'all' }), ...(countAll && { count: 'all' }), ...(rememberedTarget && { target: rememberedTarget }) })
      const res = await fetch(`/api/git?${query}`)
      const result = await res.json() as GitStateResult
      if (typeof result?.kind !== 'string')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch (error) {
      return { kind: 'read-failed', output: describe(error) }
    }
  },

  async previewMerge(projectPath, commits): Promise<GitMergePreview> {
    try {
      const res = await fetch('/api/git/merge-preview', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path: projectPath, ...commits }),
      })
      const result = await res.json() as GitMergePreview
      if (typeof result?.kind !== 'string')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch {
      return { kind: 'unknown' }
    }
  },

  mergeBranch(projectPath, request): Promise<GitActionResult> {
    return gitRequest('merge', { path: projectPath, ...request })
  },

  pushBranch(projectPath, request): Promise<GitActionResult> {
    return gitRequest('push', { path: projectPath, ...request })
  },

  getUncommittedChanges(projectPath): Promise<GitChangesResult> {
    return gitQuery('changes', { path: projectPath })
  },

  commitFiles(projectPath, request): Promise<GitActionResult> {
    return gitRequest('commit', { path: projectPath, ...request })
  },

  async draftCommitMessage(projectPath, request, signal): Promise<CommitDraftResult> {
    try {
      const res = await fetch('/api/git/draft-message', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path: projectPath, ...request }),
        signal,
      })
      const result = await res.json() as CommitDraftResult
      if (typeof result?.kind !== 'string')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch (error) {
      return signal.aborted ? { kind: 'cancelled' } : { kind: 'failed', reason: `Could not reach the Specrun server: ${describe(error)}` }
    }
  },

  getGitHistory(projectPath): Promise<GitHistoryResult> {
    return gitQuery('history', { path: projectPath })
  },

  getGitCommit(projectPath, sha): Promise<GitCommitResult> {
    return gitQuery('commit', { path: projectPath, sha })
  },

  async fetchRemotes(projectPath): Promise<GitFetchResult> {
    try {
      const res = await fetch('/api/git/fetch', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path: projectPath }),
      })
      const result = await res.json() as GitFetchResult
      if (!Array.isArray(result?.failures))
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch (error) {
      return { failures: [{ remote: null, output: describe(error) }] }
    }
  },

  async checkAiTools(): Promise<AiToolsCheckResult> {
    try {
      const res = await fetch('/api/ai-tools')
      const result = await res.json() as AiToolsCheckResult
      if (typeof result?.ok !== 'boolean')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch (error) {
      return { ok: false, message: `Could not check the AI tools: ${describe(error)}` }
    }
  },

  async getSelectedAiTool(): Promise<AiToolId | null> {
    try {
      const res = await fetch('/api/ai-tools/selected')
      const { selected } = await res.json() as { selected?: unknown }
      return isAiToolId(selected) ? selected : null
    }
    catch {
      return null
    }
  },

  async selectAiTool(id: AiToolId): Promise<AiToolSelectResult> {
    try {
      const res = await fetch('/api/ai-tools/select', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id }),
      })
      const result = await res.json() as AiToolSelectResult
      if (typeof result?.ok !== 'boolean')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch (error) {
      return { ok: false, message: `Could not switch the AI tool: ${describe(error)}` }
    }
  },

  async loginAiTool(id: AiToolId): Promise<AiToolLoginResult> {
    try {
      const res = await fetch('/api/ai-tools/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id }),
      })
      const result = await res.json() as AiToolLoginResult
      if (typeof result?.kind !== 'string')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch (error) {
      return { kind: 'failed', reason: `Could not reach the Specrun server: ${describe(error)}` }
    }
  },

  async cancelAiToolLogin(): Promise<void> {
    await fetch('/api/ai-tools/cancel-login', { method: 'POST' }).catch(() => {})
  },

  async listTerminals(): Promise<TerminalListResult> {
    try {
      const res = await fetch('/api/terminals')
      const result = await res.json() as TerminalListResult
      if (!Array.isArray(result?.terminals))
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch {
      return { terminals: ['terminal'], selected: null }
    }
  },

  async selectTerminal(id: TerminalId): Promise<TerminalSelectResult> {
    try {
      const res = await fetch('/api/terminals/select', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id }),
      })
      const result = await res.json() as TerminalSelectResult
      if (typeof result?.ok !== 'boolean')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch (error) {
      return { ok: false, message: `Could not switch the terminal: ${describe(error)}` }
    }
  },

  async openInTerminal(request: OpenTerminalRequest): Promise<OpenTerminalResult> {
    try {
      const res = await fetch('/api/terminals/open', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request),
      })
      const result = await res.json() as OpenTerminalResult
      if (typeof result?.ok !== 'boolean')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch (error) {
      return { ok: false, reason: `Could not reach the Specrun server: ${describe(error)}` }
    }
  },

  async askQuestion(request, onStep, signal): Promise<AskResult> {
    try {
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request),
        signal,
      })
      for await (const line of linesOf(res)) {
        const message = JSON.parse(line) as AskLine
        if ('step' in message)
          onStep(message.step)
        else if (typeof message.result?.kind === 'string')
          return message.result
      }
      throw new TypeError(res.ok ? 'The connection closed before the answer finished.' : `Unexpected response: ${res.status}`)
    }
    catch (error) {
      return signal.aborted ? { kind: 'cancelled' } : { kind: 'failed', reason: `Could not reach the Specrun server: ${describe(error)}`, toolFailed: false }
    }
  },

  async listAskRecords(): Promise<AskRecordsResult> {
    try {
      const res = await fetch('/api/ask/records')
      const result = await res.json() as AskRecordsResult
      if (typeof result?.ok !== 'boolean')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch (error) {
      return { ok: false, message: `Could not read the saved questions: ${describe(error)}` }
    }
  },

  saveAskRecord(record): Promise<AskRecordActionResult> {
    return askRecordRequest(
      '/api/ask/records',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(record) },
      'Could not save this question',
    )
  },

  deleteAskRecord(id): Promise<AskRecordActionResult> {
    return askRecordRequest(`/api/ask/records/${encodeURIComponent(id)}`, { method: 'DELETE' }, 'Could not delete this question')
  },

  async readAskSource(projectPath, path): Promise<AskSourceResult> {
    try {
      const res = await fetch(`/api/ask/source?project=${encodeURIComponent(projectPath)}&path=${encodeURIComponent(path)}`)
      const result = await res.json() as AskSourceResult
      if (typeof result?.ok !== 'boolean')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch (error) {
      return { ok: false, reason: `Could not reach the Specrun server: ${describe(error)}` }
    }
  },

  async writeProjectIntro(request, signal): Promise<ProjectIntroResult> {
    try {
      const res = await fetch('/api/ask/intros/write', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request),
        signal,
      })
      const result = await res.json() as ProjectIntroResult
      if (typeof result?.kind !== 'string')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch (error) {
      return signal.aborted ? { kind: 'cancelled' } : { kind: 'failed', reason: `Could not reach the Specrun server: ${describe(error)}`, toolFailed: false }
    }
  },

  async listProjectIntros(): Promise<ProjectIntrosResult> {
    try {
      const res = await fetch('/api/ask/intros')
      const result = await res.json() as ProjectIntrosResult
      if (typeof result?.ok !== 'boolean')
        throw new TypeError(`Unexpected response: ${res.status}`)
      return result
    }
    catch (error) {
      return { ok: false, message: `Could not read the project intros: ${describe(error)}` }
    }
  },

  saveProjectIntro(path, text): Promise<AskRecordActionResult> {
    return askRecordRequest(
      '/api/ask/intros',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path, text }) },
      'Could not save this intro',
    )
  },

  checkAppUpdate(): Promise<AppUpdateCheck> {
    return Promise.resolve({ status: 'unsupported' })
  },

  installAppUpdate(): Promise<AppUpdateInstallResult> {
    return Promise.resolve({ ok: false, message: 'Updating is not available in the browser.' })
  },

  restartApp(): Promise<void> {
    return Promise.resolve()
  },
}

/**
 * 兩個回 CliSettings 的端點共同形狀：連不到 route 時自己造一個失敗態的解析結果
 * ——狀態列因此永遠有話可說，呼叫端不必為傳輸層失敗另開分支。
 */
async function cliRequest(url: string, init: RequestInit, failureMessage: string): Promise<CliSettings> {
  try {
    const res = await fetch(url, init)
    const result = await res.json() as CliSettings
    if (typeof result?.mode !== 'string')
      throw new TypeError(`Unexpected response: ${res.status}`)
    return result
  }
  catch (error) {
    return { mode: 'auto', bin: null, version: null, message: `${failureMessage} ${describe(error)}` }
  }
}

/**
 * 四個 project 端點的共同形狀：成功與驗證失敗都以 body 為準（400 的 body 同樣是
 * ProjectActionResult，與 toggle route 同一套姿態），只有連 route 都到不了才自己造錯誤。
 */
async function projectRequest(
  url: string,
  init: RequestInit,
  failureMessage: string,
): Promise<ProjectActionResult> {
  try {
    const res = await fetch(url, init)
    const result = await res.json() as ProjectActionResult
    if (typeof result?.ok !== 'boolean')
      throw new TypeError(`Unexpected response: ${res.status}`)
    return result
  }
  catch (error) {
    return { ok: false, message: failureMessage, detail: describe(error) }
  }
}

/**
 * park／unpark 的共同形狀：與 project 端點同一套姿態——分類一律以 body 為準
 * （400 的 body 同樣是 ParkActionResult），只有連 route 都到不了才自己造訊息。
 */
async function parkRequest(url: string, failureMessage: string): Promise<ParkActionResult> {
  try {
    const res = await fetch(url, { method: 'POST' })
    const result = await res.json() as ParkActionResult
    if (typeof result?.ok !== 'boolean')
      throw new TypeError(`Unexpected response: ${res.status}`)
    return result
  }
  catch (error) {
    return { ok: false, message: failureMessage, detail: describe(error) }
  }
}

async function gitQuery<T extends GitHistoryResult | GitCommitResult | GitChangesResult>(query: 'history' | 'commit' | 'changes', params: Record<string, string>): Promise<T | { kind: 'read-failed', output: string }> {
  try {
    const res = await fetch(`/api/git/${query}?${new URLSearchParams(params)}`)
    const result = await res.json() as T
    if (typeof result?.kind !== 'string')
      throw new TypeError(`Unexpected response: ${res.status}`)
    return result
  }
  catch (error) {
    return { kind: 'read-failed', output: describe(error) }
  }
}

async function gitRequest(action: 'merge' | 'push' | 'commit', body: object): Promise<GitActionResult> {
  try {
    const res = await fetch(`/api/git/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const result = await res.json() as GitActionResult
    if (typeof result?.ok !== 'boolean')
      throw new TypeError(`Unexpected response: ${res.status}`)
    return result
  }
  catch (error) {
    return { ok: false, failure: { action, reason: 'Could not reach the Specrun server.', output: describe(error) } }
  }
}

async function* linesOf(res: Response): AsyncGenerator<string> {
  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  let unfinished = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      const lines = (unfinished + decoder.decode(value, { stream: !done })).split('\n')
      unfinished = done ? '' : lines.pop()!
      yield* lines.filter(line => line.trim())
      if (done)
        return
    }
  }
  finally {
    void reader.cancel().catch(() => {})
  }
}

async function askRecordRequest(url: string, init: RequestInit, failureMessage: string): Promise<AskRecordActionResult> {
  try {
    const res = await fetch(url, init)
    const result = await res.json() as AskRecordActionResult
    if (typeof result?.ok !== 'boolean')
      throw new TypeError(`Unexpected response: ${res.status}`)
    return result
  }
  catch (error) {
    return { ok: false, message: `${failureMessage}: ${describe(error)}` }
  }
}

async function fetchProbe<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok)
    throw new Error(`GET ${url} failed: ${res.status}`)
  return await res.json() as T
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
